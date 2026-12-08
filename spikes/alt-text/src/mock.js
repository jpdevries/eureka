// A backend that answers on a timer and honours the abort signal: for checking the harness itself.
export async function describe(bitmap, fixture, signal) {
  bitmap.close?.();
  const t0 = performance.now();
  await new Promise((resolve, reject) => {
    const t = setTimeout(resolve, 40);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
  });
  return { raw: `"Image of ${fixture.truth.subject}"`, ms: performance.now() - t0, firstTokenMs: 40 };
}
