/**
 * Générateur pseudo-aléatoire déterministe.
 * Toute la part de hasard du jeu doit passer par ici (jamais Math.random()),
 * pour qu'une même seed donne toujours la même partie.
 */

/** Transforme un texte en entier 32 bits (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 : rapide, 32 bits d'état, suffisant pour un jeu. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Nombre dans [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Entier dans [min, max], bornes incluses. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Choix pondéré : renvoie l'index tiré. */
  weighted(weights: readonly number[]): number {
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }
}

/** Seed du défi du jour : la date UTC, ex. « 2026-12-18 ». */
export function dailySeed(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Seed aléatoire lisible pour une partie libre. */
export function randomSeed(): string {
  const words = ['nebula', 'orion', 'vega', 'quasar', 'pulsar', 'nova', 'rigel', 'void', 'comet', 'helix'];
  const w = words[Math.floor(Math.random() * words.length)];
  return `${w}${Math.floor(Math.random() * 1000)}`;
}
