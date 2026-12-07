// The default prompt and the cleanup of what a model returns (design §7; the spike's "v2", spikes/alt-text/FINDINGS.md).
import { basename, parentPath } from '../paths.js';
import { languageName } from '../tracks.js';
import type { FileEntry } from '../types.js';

/**
 * The built-in instructions. v1 asked for `"Text:" followed by the words`, which small models read as an output field
 * and answered with a second caption; v2 asks for important words in quotes inside the one sentence.
 */
export const ALT_SYSTEM_PROMPT = 'You write alt text for images in a website\'s media library. Reply with one plain sentence of at most {maxLength} characters in {language}, and nothing else. Say what matters for understanding the image, not every detail. Do not begin with "image of", "picture of" or "photo of". If words in the image matter, quote them exactly, and only words you can read clearly. Do not guess names of people, places or brands unless they are written in the image. For a chart or diagram, name its type and topic and do not invent numbers.';

export function fillSystemPrompt(template: string, { maxLength, language }: { maxLength: number; language: string }): string {
  return template.replace(/\{maxLength\}/g, String(maxLength)).replace(/\{language\}/g, languageName(language.split('-')[0], 'en') ?? language); // "German" for de-AT
}

/** Camera and screenshot names say nothing about the picture, and models echo them back; they are left out. */
const NOISE = /^(?:img|image|dsc[fn]?|pxl|mvimg|photo|pic|screenshot|screen ?shot|scan|untitled|whatsapp image)[-_ ]?[\d-_ .]*(?:at [\d.]+(?: ?[ap]m)?)?(?: ?\(\d+\))?(?:\.[a-z0-9]+)?$/i; // "Screenshot 2026-12-07 at 10.12.44.png"
export const isNoiseFilename = (name: string): boolean => NOISE.test(name.trim()) || /^[\d\W_]+(\.[a-z0-9]+)?$/i.test(name.trim());

/** The per-image prompt: what the host knows, marked as possibly wrong (the spike: the filename keeps drafts short). */
export function altUserPrompt(entry: FileEntry, extra?: string): string {
  const name = basename(entry.path);
  const folder = parentPath(entry.path);
  const lines: string[] = [];
  if (!isNoiseFilename(name)) lines.push(`Context (may be wrong): the file is named "${name}"${folder && folder !== '/' ? ` in the folder "${folder}"` : ''}.`);
  if (extra?.trim()) lines.push(`More context (may be wrong): ${extra.trim()}`);
  lines.push('Write the alt text for this image.');
  return lines.join('\n');
}

const OPENER = /^(?:(?:this|the) )?(?:an? )?(?:close-?up )?(?:image|picture|photo(?:graph)?|illustration|graphic|drawing) (?:of|showing|shows|depicting|depicts)\s+/i;
const LABEL = /^(?:alt(?:ernative)?[ -]text|description|caption)\s*:\s*/i;
const REFUSAL = /^(?:i(?:'m| am) (?:sorry|unable|not able)|i can(?:no|')t|as an ai)/i;

/**
 * Cleanup (design §7): markup, whitespace, wrapping quotes, "Alt text:" labels and "image of" openers. A draft longer
 * than twice `maxLength` is cut at its last sentence end. An empty result or a refusal is null.
 */
export function cleanupDraft(raw: string, maxLength: number): string | null {
  let s = String(raw ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^["'“‘`]+|["'”’`]+$/g, '').trim().replace(LABEL, '');
  const opened = s.replace(OPENER, '');
  if (opened !== s && opened) s = opened[0]!.toUpperCase() + opened.slice(1);
  if (s.length > 2 * maxLength) {
    const cut = s.slice(0, 2 * maxLength);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    s = end > maxLength / 3 ? cut.slice(0, end + 1) : cut.trimEnd();
  }
  if (!s || REFUSAL.test(s)) return null;
  return s;
}
