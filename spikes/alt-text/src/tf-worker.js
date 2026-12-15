// Transformers.js runner in a dedicated worker, as the design proposes (§6): WebGPU inference off the main thread.
// Bundled by build.mjs into dist/tf-worker.js. ORT's wasm is served locally: Transformers.js otherwise fetches it from
// cdn.jsdelivr.net, which the design's privacy table has to mention.
import { AutoProcessor, AutoModelForImageTextToText, Florence2ForConditionalGeneration, Gemma4ForConditionalGeneration, InterruptableStoppingCriteria, RawImage, StoppingCriteriaList, TextStreamer, env } from '@huggingface/transformers';

env.backends.onnx.wasm.wasmPaths = { mjs: '/ort/ort-wasm-simd-threaded.asyncify.mjs', wasm: '/ort/ort-wasm-simd-threaded.asyncify.wasm' };
env.allowLocalModels = false;

/** Candidates: the smallest WebGPU-friendly weights each model card suggests. `call` is the processor's argument order. */
export const MODELS = {
  // dtype overrides for A/B runs: ?dtype=<json> on the page is passed as `dtype` in the load message
  'smolvlm-256m': { id: 'HuggingFaceTB/SmolVLM-256M-Instruct', cls: AutoModelForImageTextToText, dtype: { embed_tokens: 'fp16', vision_encoder: 'q4', decoder_model_merged: 'q4' }, call: (p, text, image) => p(text, [image]), split: false },
  'florence-2-base': { id: 'onnx-community/Florence-2-base-ft', cls: Florence2ForConditionalGeneration, dtype: { embed_tokens: 'fp16', vision_encoder: 'fp16', encoder_model: 'q4', decoder_model_merged: 'q4' }, florence: '<MORE_DETAILED_CAPTION>' },
  'lfm2.5-vl-450m': { id: 'onnx-community/LFM2.5-VL-450M-ONNX', cls: AutoModelForImageTextToText, dtype: { embed_tokens: 'fp16', vision_encoder: 'fp16', decoder_model_merged: 'q4f16' }, call: (p, text, image) => p(image, text, { add_special_tokens: false }), split: false },
  'gemma-4-e2b': { id: 'onnx-community/gemma-4-E2B-it-ONNX', cls: Gemma4ForConditionalGeneration, dtype: 'q4f16', call: (p, text, image) => p(text, image, null, { add_special_tokens: false }), template: { enable_thinking: false } }
};

let loaded = null; // { key, processor, model }
let stopping = null;

const post = (msg) => self.postMessage(msg);

async function load(key, dtypeOverride) {
  const spec = MODELS[key];
  if (!spec) throw new Error(`unknown model ${key}`);
  if (loaded?.key === key && !dtypeOverride) return { cached: true };
  const files = new Map(); // file → { loaded, total }; bytes fetched from the network (0 when served from Cache Storage)
  let fromCache = 0;
  const progress_callback = (info) => {
    if (info.status === 'progress' && info.file) { files.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 }); }
    if (info.status === 'done' && info.file && !files.has(info.file)) fromCache++;
    const total = [...files.values()].reduce((a, f) => a + f.total, 0);
    const got = [...files.values()].reduce((a, f) => a + f.loaded, 0);
    post({ type: 'progress', loaded: got, total, status: info.status, file: info.file ?? null });
  };
  const t0 = performance.now();
  const processor = await AutoProcessor.from_pretrained(spec.id, { progress_callback });
  if (spec.split === false && processor.image_processor) processor.image_processor.do_image_splitting = false; // one tile: faster, enough for alt text
  const tDownload0 = performance.now();
  const model = await spec.cls.from_pretrained(spec.id, { dtype: dtypeOverride ?? spec.dtype, device: 'webgpu', progress_callback });
  const t1 = performance.now();
  loaded = { key, processor, model };
  const bytes = [...files.values()].reduce((a, f) => a + f.total, 0);
  return { cached: false, ms: t1 - t0, modelMs: t1 - tDownload0, bytes, filesFromCache: fromCache, files: Object.fromEntries([...files].map(([f, v]) => [f, v.total])) };
}

async function describe({ id, bitmap, prompt, maxNewTokens = 80 }) {
  const { key, processor, model } = loaded;
  const spec = MODELS[key];
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = RawImage.fromCanvas(canvas);
  stopping = new InterruptableStoppingCriteria();
  let firstToken = null; let tokens = 0;
  const t0 = performance.now();
  const streamer = new TextStreamer(processor.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: () => { tokens++; firstToken ??= performance.now() - t0; } });
  let raw;
  if (spec.florence) {
    const inputs = await processor(image, processor.construct_prompts(spec.florence));
    const ids = await model.generate({ ...inputs, max_new_tokens: maxNewTokens, repetition_penalty: 1.15, stopping_criteria: new StoppingCriteriaList([stopping]), streamer });
    const text = processor.batch_decode(ids, { skip_special_tokens: false })[0];
    raw = processor.post_process_generation(text, spec.florence, image.size)[spec.florence];
  } else {
    const messages = [{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: prompt }] }];
    const text = processor.apply_chat_template(messages, { add_generation_prompt: true, ...(spec.template ?? {}) });
    const inputs = await spec.call(processor, text, image);
    const out = await model.generate({ ...inputs, max_new_tokens: maxNewTokens, do_sample: false, repetition_penalty: 1.15, stopping_criteria: new StoppingCriteriaList([stopping]), streamer });
    raw = processor.batch_decode(out.slice(null, [inputs.input_ids.dims.at(-1), null]), { skip_special_tokens: true })[0];
  }
  const ms = performance.now() - t0;
  const interrupted = stopping.interrupted;
  stopping = null;
  return { id, raw, ms, firstTokenMs: firstToken, tokens, interrupted };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'probe') {
      const adapter = await navigator.gpu?.requestAdapter?.();
      post({ type: 'probe', webgpu: !!adapter, info: adapter?.info ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture, description: adapter.info.description } : null, maxBufferSize: adapter?.limits?.maxBufferSize ?? null, shaderF16: adapter?.features?.has('shader-f16') ?? false });
    } else if (data.type === 'load') post({ type: 'loaded', dtype: data.dtype ?? MODELS[data.model]?.dtype, ...(await load(data.model, data.dtype)) });
    else if (data.type === 'describe') post({ type: 'described', ...(await describe(data)) });
    else if (data.type === 'interrupt') stopping?.interrupt();
  } catch (err) {
    post({ type: 'error', id: data.id ?? null, message: err?.message ?? String(err), stack: err?.stack ?? null });
  }
};
