# Alt text spike: findings

2026-12-07. Spike for [docs/alt-text-suggestions.md](../../docs/alt-text-suggestions.md) §12 step 1. How to rerun it: [README.md](README.md).

## Setup

**Machine:** an Apple Silicon Mac; WebGPU reports `apple / metal-3` with
`shader-f16`; 16 GB memory, 8 cores. It meets Chrome's Gemini Nano
requirements.

**Browsers:**
- Transformers.js ran in the Claude desktop app's browser pane (Chromium 156).
- The Prompt API ran in Google Chrome 157. The pane has `LanguageModel` but always answers `unavailable`.

**Fixtures (30):**
- 5 synthetic images with known ground truth: a bar chart, a text poster, a
  sign-in screenshot, a logo wordmark, and shapes;
- 7 Eureka demo SVG illustrations;
- 18 single-subject photos converted from macOS `/Library/User Pictures`
  (local only, gitignored).

**Run conditions:** images scaled to a 768 px long edge, one job at a time,
greedy decoding, `repetition_penalty: 1.15`, at most 80 new tokens.

**Automatic checks:**
- the subject named;
- recall of the words in the image;
- numbers not in the image or filename;
- length over 125 characters.

Quality beyond that was read by hand. Every draft is in `results/`; print them
with `node report.mjs`.

## Results

Prompt v2 (§ Prompt), filename given as context.

| Backend | Download | Cold start | Warm start | Median / p90 per image | Subject named | Words in image recalled | Invented numbers | Over 125 chars | Abort lands after |
|---|---|---|---|---|---|---|---|---|---|
| **Chrome Prompt API** (Gemini Nano) | Chrome's own (not reported) | 205 s | 0.5 s | 1.96 / 2.19 s | 100% | 100% | 0 | 0 | < 1 ms |
| **LFM2.5-VL-450M** (q4f16 decoder, fp16 rest) | 548 MB | 13 s | 1.0 s | 0.75 / 0.84 s | 93% | 82% | 0 | 1 | 0.42–0.47 s |
| **Gemma 4 E2B** (q4f16) | 3,401 MB | 78 s | not measured | 3.54 / 3.78 s | 100% | 80% | 0 | 0 | 3.5–3.6 s |
| SmolVLM-256M (q4) | 211 MB | ≈ 6–12 s | 1.1 s | 0.89 / 1.16 s | 78% | 45% | 0 | 6 | 0.64–0.70 s |
| Florence-2-base (q4) | 360 MB | ≈ 4 s* | not measured | 1.13 / 1.31 s | 77% | 86% | 0 | 25 | 0.84–0.89 s |

\* Florence's start was partly warm, because the failed first attempt (see
below) had already cached its fp16 files. SmolVLM's and LFM's cold starts were
mostly network time, at roughly 15–45 MB/s here.

**Read by hand:**

- **Gemini Nano** wrote the best drafts.
  - It read every chart value and quoted the record label's track titles.
  - It named the guitar correctly as a hollow-body with a tortoiseshell
    pickguard; LFM and Gemma both said "acoustic".
  - It got the layout of the shapes right and found the wheat in the logo.
  - Its drafts are short and descriptive, with no openers.
- **Gemma 4 E2B** is close behind on photos and text.
  - It summarised the chart instead of giving the values, which is fine for
    alt text.
  - It adds small guesses ("Antarctic penguin", "flag design").
- **LFM2.5-VL-450M** gets the subject right almost every time and writes in
  alt-text style.
  - Weaknesses: spatial relations ("red oval on top of a blue rectangle"),
    fine detail (violin "two dark wooden bodies"), and an occasional invented
    brand ("Apple Music").
  - Good enough for a first draft that a person edits.
- **SmolVLM-256M:** not usable.
  - It hallucinates content: "there were no visitors in April"; a turntable
    became a story about a Flickr video artist.
  - It echoes the filename into the draft ("The demo-redwood-01.png tree").
- **Florence-2-base:** a captioner, not an alt text writer.
  - It doesn't take our prompt, writes 2–4 sentences (25 of 30 drafts were over
    125 characters), and starts with "The image is…".
  - It reads text well, but would need its own shortening pass.

## What this changes in the design

1. **Default Transformers.js model:** `onnx-community/LFM2.5-VL-450M-ONNX`, with
   - `{ embed_tokens: 'fp16', vision_encoder: 'fp16', decoder_model_merged: 'q4f16' }`;
   - `do_image_splitting = false`;
   - 548 MB;
   - well under a second per image on this GPU.

   Gemma 4 E2B is the opt-in "higher quality" choice: 3.4 GB, 4–5× slower.
   SmolVLM and Florence-2 are dropped.
2. **Gemma downloads its audio encoder** (171 MB) even when only images are
   used, because `Gemma4ForConditionalGeneration` loads every session. A
   vision-only load would save it. That is worth a follow-up if Gemma stays in.
3. **User activation, settled:**
   - While `downloadable`, `create()` without a gesture fails with
     *"NotAllowedError: Requires a user gesture when availability is
     'downloading' or 'downloadable'."*
   - Once `available`, `create()` works with no gesture (tested 7 s after the
     last click).
   - So only the consent click needs the gesture. After that, `select` and
     `visible` jobs can create the session themselves.
4. **Language support confirmed in Chrome 157:** `en es de fr ja` are
   `downloadable` or `available`; `nl it pt` are `unavailable`.
5. **Cancellation differs by backend:**
   - The Prompt API rejects with `AbortError` within 1 ms.
   - Transformers.js's `InterruptableStoppingCriteria` only fires between
     tokens, so an abort lands after image encoding and the work before the
     first token: 0.4 s (LFM) up to 3.6 s (Gemma). Effectively the job finishes
     that work anyway.
   - The queue must count an aborted job as still holding the device until it
     settles, and should not start a `visible` job until the row has stayed in
     view for the delay. Otherwise fast scrolling queues GPU work nobody sees.
6. **Prompt:** the design's v1 prompt is replaced by v2.
   - v1's rule `write "Text:" followed by the words` made small models
     append a second caption ("… Text: Forest landscape illustration.").
   - v2 asks for important words "in quotes" inside the one sentence. With LFM,
     drafts over 125 characters dropped from 3 to 1 and the stray tails went.
7. **Keep the filename as context**, minus camera-style names. Without it, LFM's
   drafts got longer (15 of 30 over 125 characters versus 3) and added
   "Text: …" tails.
8. **Set `repetition_penalty`** (1.15 here). Without it, SmolVLM looped ("a
   wordmark, a wordmark, …"). A small model never runs without it.
9. **Weight precision is a correctness risk, not only a size choice:**
   - SmolVLM's `q4f16` decoder produced gibberish on WebGPU; `q4` worked.
   - Florence-2's `q4f16` merged decoder doesn't load at all in the
     onnxruntime-web that ships with Transformers.js 4.3.2 ("Subgraph output
     (logits) is an outer scope value").
   - Each supported model and precision needs a golden-output check in CI or in
     the release checklist.
10. **Privacy: Transformers.js fetches ONNX Runtime's wasm from
    `cdn.jsdelivr.net` by default** (`env.backends.onnx.wasm.wasmPaths`).
    Eureka must point it at files it serves itself, and the privacy table must
    say so. Weights still come from huggingface.co unless the host serves them.
11. **Storage quota:**
    - Cached weights count against the *host page's origin*: the CMS that
      embeds Eureka, not Eureka.
    - The pane's quota was 4.1 GB; Chrome's was 10.7 GB. Gemma's 3.4 GB is most
      of the smaller one.
    - The consent text should show the size, and teardown should offer to clear
      the cache.
    - `navigator.storage.estimate()` didn't track Cache Storage reliably here,
      so the download size comes from the model file list, not from storage
      deltas.
12. **Prompt API cold start is 205 s** on this machine (the Gemini Nano
    download and install), then 0.5 s per page load. That is long enough that
    the consent dialog must keep its progress visible, survive being closed,
    and pick up again when `downloading` is reported later.

## Not covered

- Windows, Linux, Intel or discrete GPUs, and low-end hardware.
- A second run of every backend: the numbers are from one run each.
- Images larger than 768 px, or real CMS media (scans, screenshots of
  documents, people). Photos of people were left out on purpose; that check
  should happen before release.
- Non-English output quality.
- Running inside a cross-origin iframe (`allow="language-model"`).
- Memory use while running.
