// 'on-device' (design §6): ask every candidate, take the first that is ready, else the first that can be downloaded.
import { ALT_AVAILABILITIES, type AltAvailability, type AltTextBackend } from './types.js';

export const asAvailability = (v: unknown): AltAvailability => (ALT_AVAILABILITIES.includes(v as AltAvailability) ? (v as AltAvailability) : 'unavailable');

/**
 * Pick from candidates in order. An 'available' backend beats a downloadable one; a backend whose availability()
 * throws counts as unavailable. Candidates are on-device built-ins only: a remote backend is used only when the host
 * names it, never reached by falling through (design §6).
 */
export async function chooseAltBackend(candidates: readonly AltTextBackend[], o: { language: string; systemPrompt: string }): Promise<{ backend: AltTextBackend; availability: AltAvailability } | null> {
  const results = await Promise.all(candidates.map(async (backend) => {
    try { return { backend, availability: asAvailability(await backend.availability(o)) }; } catch { return { backend, availability: 'unavailable' as const }; }
  }));
  return results.find((r) => r.availability === 'available')
    ?? results.find((r) => r.availability === 'downloading' || r.availability === 'downloadable')
    ?? null;
}
