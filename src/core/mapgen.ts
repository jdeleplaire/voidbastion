import { Rng, hashSeed } from './rng';
import type { Cell, GameMap, TileKind } from './types';

export const MAP_W = 20;
export const MAP_H = 12;

export const PATH_MIN = 35;
export const PATH_MAX = 60;
export const MIN_TURNS = 4;

const key = (x: number, y: number) => `${x},${y}`;

/**
 * Génère la carte d'une seed. Si un tracé échoue à la validation,
 * on retente avec une seed dérivée (`seed#1`, `seed#2`…), donc le résultat reste déterministe.
 */
export function generateMap(seed: string): GameMap {
  for (let attempt = 0; attempt < 500; attempt++) {
    const rng = new Rng(hashSeed(`${seed}#${attempt}`));
    const path = walkPath(rng);
    if (path && isValidPath(path)) return decorate(seed, path, rng);
  }
  throw new Error(`Impossible de générer une carte pour la seed « ${seed} »`);
}

/**
 * Marche aléatoire de gauche à droite (droite, haut, bas ; jamais à gauche).
 * Une case n'est acceptée que si elle ne touche aucune case déjà visitée, à part la case actuelle :
 * le chemin ne se colle jamais à lui-même.
 */
function walkPath(rng: Rng): Cell[] | null {
  const visited = new Set<string>();
  let x = 0;
  let y = rng.int(2, MAP_H - 3);
  const path: Cell[] = [{ x, y }];
  visited.add(key(x, y));

  let lastDir: 'r' | 'u' | 'd' = 'r';
  let run = 0;

  const isFree = (nx: number, ny: number) => {
    if (nx < 0 || nx >= MAP_W || ny < 1 || ny > MAP_H - 2) return false;
    if (visited.has(key(nx, ny))) return false;
    let touching = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (visited.has(key(nx + dx, ny + dy))) touching++;
    }
    return touching === 1;
  };

  let guard = 0;
  while (x < MAP_W - 1) {
    if (++guard > 400) return null;

    const options: { dir: 'r' | 'u' | 'd'; w: number }[] = [];
    // La faille (colonne 0) et la colonne avant le noyau partent tout droit.
    const canTurn = x > 0 && x < MAP_W - 2;
    if (isFree(x + 1, y)) options.push({ dir: 'r', w: lastDir === 'r' && run >= 2 ? 0.6 : 1 });
    if (canTurn && isFree(x, y - 1) && !(lastDir === 'u' && run >= 6)) {
      options.push({ dir: 'u', w: lastDir === 'u' ? 2.2 : 1.3 });
    }
    if (canTurn && isFree(x, y + 1) && !(lastDir === 'd' && run >= 6)) {
      options.push({ dir: 'd', w: lastDir === 'd' ? 2.2 : 1.3 });
    }
    if (options.length === 0) return null;

    const choice = options[rng.weighted(options.map((o) => o.w))].dir;
    if (choice === 'r') x++;
    else if (choice === 'u') y--;
    else y++;

    run = choice === lastDir ? run + 1 : 1;
    lastDir = choice;
    path.push({ x, y });
    visited.add(key(x, y));
  }
  return path;
}

export function countTurns(path: Cell[]): number {
  let turns = 0;
  for (let i = 2; i < path.length; i++) {
    const d1 = `${path[i - 1].x - path[i - 2].x},${path[i - 1].y - path[i - 2].y}`;
    const d2 = `${path[i].x - path[i - 1].x},${path[i].y - path[i - 1].y}`;
    if (d1 !== d2) turns++;
  }
  return turns;
}

export function isValidPath(path: Cell[]): boolean {
  if (path.length < PATH_MIN || path.length > PATH_MAX) return false;
  if (countTurns(path) < MIN_TURNS) return false;
  if (path[0].x !== 0 || path[path.length - 1].x !== MAP_W - 1) return false;
  return true;
}

function decorate(seed: string, path: Cell[], rng: Rng): GameMap {
  const tiles: TileKind[][] = Array.from({ length: MAP_H }, () => Array<TileKind>(MAP_W).fill('empty'));
  const onPath = new Set(path.map((c) => key(c.x, c.y)));
  for (const c of path) tiles[c.y][c.x] = 'path';
  tiles[path[0].y][path[0].x] = 'rift';
  tiles[path[path.length - 1].y][path[path.length - 1].x] = 'core';

  const nearPath = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (onPath.has(key(x + dx, y + dy))) return true;
    return false;
  };

  const empties: Cell[] = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (tiles[y][x] === 'empty') empties.push({ x, y });

  // Nébuleuses : 2 nuages de 3 à 6 cases (constructibles, portée réduite).
  for (let n = 0; n < 2; n++) {
    const c = rng.pick(empties);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
        if (tiles[y][x] === 'empty' && (dx === 0 && dy === 0 ? true : rng.chance(0.55))) tiles[y][x] = 'nebula';
      }
  }

  // Astéroïdes : environ 10 % des cases libres, non constructibles.
  for (const c of empties) {
    if (tiles[c.y][c.x] === 'empty' && rng.chance(0.1)) tiles[c.y][c.x] = 'asteroid';
  }

  // Gisements : 4 cases libres au contact du chemin.
  const depositCandidates = empties.filter((c) => tiles[c.y][c.x] === 'empty' && nearPath(c.x, c.y));
  for (let n = 0; n < 4 && depositCandidates.length > 0; n++) {
    const i = rng.int(0, depositCandidates.length - 1);
    const c = depositCandidates.splice(i, 1)[0];
    tiles[c.y][c.x] = 'deposit';
  }

  return { seed, width: MAP_W, height: MAP_H, tiles, path };
}

export function isBuildable(kind: TileKind): boolean {
  return kind === 'empty' || kind === 'deposit' || kind === 'nebula';
}
