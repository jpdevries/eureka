# Alt text spike

Benchmarks on-device alt text drafting for [docs/alt-text-suggestions.md](../../docs/alt-text-suggestions.md):

- Chrome's Prompt API;
- Transformers.js + WebGPU with SmolVLM-256M, Florence-2-base, LFM2.5-VL-450M
  and Gemma 4 E2B;
- a mock backend for checking the harness.

Results: [FINDINGS.md](FINDINGS.md).

This folder is self-contained, with its own `package.json` and lockfile. It is
not a workspace and ships nothing.

## Run it

```bash
cd spikes/alt-text
npm install --workspaces=false
node make-fixtures.mjs   # 30 images + fixtures/manifest.json (fixtures/local/ is macOS-only and gitignored)
node build.mjs           # bundles the Transformers.js worker into dist/
node server.mjs          # http://localhost:3110, bound to 127.0.0.1
```

Or start the `alt-spike` configuration from `.claude/launch.json`.

**In the page:**

1. Pick a backend.
2. **Download / load model.** This click is the user gesture the Prompt API needs.
3. **Run fixtures.**
4. **Cancellation test.**
5. **Save results.**

Each run is also saved to `results/` when it finishes.

**Options:**

- `?prompt=v2` picks the prompt version (`src/prompt.js`).
- `?dtype=<json>` overrides a model's per-file weight precision.
- `?variant=<label>` tags a run.

**Report:** `node report.mjs` prints the latest run per backend and variant,
rescored against the current manifest.

## Notes

- Model weights download from huggingface.co into the page's Cache Storage,
  0.2–3.4 GB depending on the model. ONNX Runtime's wasm is served from
  `node_modules`, not a CDN.
- Images are fetched from this server and never leave the browser.
- The server sends COOP/COEP (`credentialless`), so the page is
  cross-origin-isolated and the wasm fallback can use threads.
