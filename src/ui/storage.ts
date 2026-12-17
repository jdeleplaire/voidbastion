/** Meilleurs scores locaux par seed (le stockage du navigateur peut être indisponible : tout est protégé). */
const KEY = 'void-bastion:best';

function load(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

export function bestScore(seed: string): number | null {
  return load()[seed] ?? null;
}

/** Enregistre un score et renvoie le meilleur score de la seed. */
export function recordScore(seed: string, score: number): number {
  const all = load();
  const best = Math.max(all[seed] ?? 0, score);
  all[seed] = best;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* stockage indisponible : on garde le score pour cette session seulement */
  }
  return best;
}
