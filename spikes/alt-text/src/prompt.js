// The prompt and output cleanup under test: the defaults proposed in docs/alt-text-suggestions.md §7.
export const MAX_LENGTH = 125;

const PROMPTS = {
  // v1: the prompt in the design doc (§7). Small models read its "Text:" rule as an output field and append a second caption.
  v1: `You write alt text for images in a website's media library. Write one plain sentence of at most ${MAX_LENGTH} characters in English. Describe what matters for understanding the image, not every detail. Do not begin with "image of", "picture of" or "photo of". Do not guess names of people, places or brands unless they are written in the image. If the image is mainly text, write "Text:" followed by the words only if you can read all of them clearly; otherwise say that it contains text. For a chart or diagram, name its type and topic and do not invent numbers. Reply with the alt text only.`,
  // v2: no literal field names; words in the image go in quotes inside the one sentence.
  v2: `You write alt text for images in a website's media library. Reply with one plain sentence of at most ${MAX_LENGTH} characters in English, and nothing else. Say what matters for understanding the image, not every detail. Do not begin with "image of", "picture of" or "photo of". If words in the image matter, quote them exactly, and only words you can read clearly. Do not guess names of people, places or brands unless they are written in the image. For a chart or diagram, name its type and topic and do not invent numbers.`
};
export const PROMPT_VERSION = new URLSearchParams(globalThis.location?.search ?? '').get('prompt') ?? 'v2'; // v2 is the design's prompt; ?prompt=v1 reruns the original
export const SYSTEM = PROMPTS[PROMPT_VERSION] ?? PROMPTS.v1;

const NOISE = /^(img|image|dsc|dscn|pxl|photo|screenshot|screen shot)[-_ ]?\d+/i;

/** The per-image prompt: context the host would know. Camera-style filenames are noise and left out. */
export function userPrompt(fixture, { filename = true } = {}) {
  const name = fixture.file.split('/').pop();
  const parts = [];
  if (filename && !NOISE.test(name)) parts.push(`Context (may be wrong): the file is named "${name}".`);
  parts.push('Write the alt text for this image.');
  return parts.join('\n');
}

/** Small models follow one user turn better than a system turn: system text first, then the per-image prompt. */
export const combinedPrompt = (fixture, opts) => `${SYSTEM}\n\n${userPrompt(fixture, opts)}`;

const OPENERS = /^(?:alt(?:ernative)? text\s*:\s*)?(?:(?:this|the) )?(?:an? )?(?:close-?up )?(?:image|picture|photo(?:graph)?|illustration|graphic|drawing) (?:of|showing|shows|depicting|depicts)\s+/i;

/** Output cleanup from §7: whitespace, wrapping quotes, "Alt text:" and "image of" openers; an empty result is null. */
export function cleanup(raw) {
  let s = String(raw ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^["'“‘]+|["'”’]+$/g, '').trim();
  s = s.replace(/^alt(?:ernative)? text\s*:\s*/i, '');
  const before = s;
  s = s.replace(OPENERS, '');
  if (s !== before && s) s = s[0].toUpperCase() + s.slice(1);
  if (s.length > 2 * MAX_LENGTH) { const cut = s.slice(0, 2 * MAX_LENGTH); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); s = end > 40 ? cut.slice(0, end + 1) : cut; }
  return s || null;
}

/** Automatic scores against the fixture's ground truth. Quality beyond this is judged by a person. */
export function score(fixture, raw, clean) {
  const t = fixture.truth;
  const lc = (clean ?? '').toLowerCase();
  const mention = t.mention.length ? t.mention.filter((group) => group.some((w) => lc.includes(w))).length / t.mention.length : null;
  const text = t.text.length ? t.text.filter((w) => lc.includes(w)).length / t.text.length : null;
  const numbers = (lc.match(/\d+(?:[.,]\d+)?/g) ?? []).map(Number);
  const fromFilename = (fixture.file.match(/\d+/g) ?? []).map(Number); // echoing "redwood-01" is not inventing
  const invented = numbers.filter((n) => !t.numbers.includes(n) && !fromFilename.includes(n));
  return {
    length: clean?.length ?? 0,
    overLength: (clean?.length ?? 0) > MAX_LENGTH,
    openerStripped: !!raw && OPENERS.test(String(raw).replace(/^["'“‘\s]+/, '').replace(/^alt(?:ernative)? text\s*:\s*/i, '')),
    mention,
    text,
    inventedNumbers: invented
  };
}
