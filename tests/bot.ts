import { Simulation, TOWERS } from '../src/core/simulation';
import { isBuildable } from '../src/core/mapgen';
import type { TowerType } from '../src/core/types';

/**
 * Joueur automatique simple, pour tester l'équilibrage sans navigateur.
 * Il place les tourelles sur les cases qui couvrent le plus de chemin.
 */
export function coverage(sim: Simulation, x: number, y: number, range: number): number {
  let n = 0;
  for (const c of sim.map.path) if (Math.hypot(c.x - x, c.y - y) <= range) n++;
  return n;
}

function bestTile(sim: Simulation, type: TowerType): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestScore = 0;
  const range = TOWERS[type].range;
  for (let y = 0; y < sim.map.height; y++) {
    for (let x = 0; x < sim.map.width; x++) {
      if (!isBuildable(sim.map.tiles[y][x]) || sim.towerAt(x, y)) continue;
      const s = coverage(sim, x, y, range);
      if (s > bestScore) {
        bestScore = s;
        best = { x, y };
      }
    }
  }
  return best;
}

function spend(sim: Simulation, skill: number): void {
  // skill < 1 : le bot laisse une partie de ses crédits de côté (joueur moins efficace).
  const reserve = Math.round((1 - skill) * sim.credits);
  for (let guard = 0; guard < 30; guard++) {
    const budget = sim.credits - reserve;
    const plan: TowerType[] =
      sim.wave >= 6
        ? ['railgun', 'laser', 'tesla', 'plasma', 'cryo', 'blaster']
        : sim.wave >= 4
          ? ['laser', 'tesla', 'plasma', 'cryo', 'blaster']
          : ['blaster', 'plasma'];
    const count = (t: TowerType) => sim.towers.filter((tw) => tw.type === t).length;
    const wanted = plan.find((t) => TOWERS[t].cost <= budget && count(t) <= sim.towers.length / plan.length + 1);
    if (wanted) {
      const tile = bestTile(sim, wanted);
      if (tile) {
        sim.build(wanted, tile.x, tile.y);
        continue;
      }
    }
    const upgradable = sim.towers
      .map((t) => ({ t, cost: sim.upgradeCost(t) }))
      .filter((u): u is { t: (typeof sim.towers)[number]; cost: number } => u.cost !== null && u.cost <= budget)
      .sort((a, b) => a.cost - b.cost)[0];
    if (upgradable) {
      sim.upgrade(upgradable.t.id);
      continue;
    }
    break;
  }
}

export function playBot(seed: string, skill = 1): Simulation {
  const sim = new Simulation(seed);
  let steps = 0;
  while (sim.phase !== 'won' && sim.phase !== 'lost' && steps < 60 * 60 * 60) {
    if (sim.phase === 'prep') {
      spend(sim, skill);
      sim.startWave();
    }
    sim.step();
    sim.events.length = 0;
    steps++;
  }
  return sim;
}
