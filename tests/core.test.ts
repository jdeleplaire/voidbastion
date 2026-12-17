import { describe, expect, it } from 'vitest';
import { Rng, hashSeed } from '../src/core/rng';
import { MAP_H, MAP_W, PATH_MAX, PATH_MIN, countTurns, generateMap } from '../src/core/mapgen';
import { Simulation, START_CREDITS, TOWERS } from '../src/core/simulation';
import { playBot } from './bot';

describe('rng', () => {
  it('donne la même suite pour la même seed', () => {
    const a = new Rng(hashSeed('orion'));
    const b = new Rng(hashSeed('orion'));
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('reste dans [0, 1)', () => {
    const r = new Rng(42);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('mapgen', () => {
  it('est déterministe', () => {
    expect(generateMap('nebula42')).toEqual(generateMap('nebula42'));
  });

  it('produit des cartes valides sur 300 seeds', () => {
    for (let i = 0; i < 300; i++) {
      const map = generateMap(`test-${i}`);
      const { path } = map;
      expect(path.length).toBeGreaterThanOrEqual(PATH_MIN);
      expect(path.length).toBeLessThanOrEqual(PATH_MAX);
      expect(countTurns(path)).toBeGreaterThanOrEqual(4);
      expect(path[0].x).toBe(0);
      expect(path[path.length - 1].x).toBe(MAP_W - 1);
      expect(map.tiles[path[0].y][0]).toBe('rift');
      expect(map.tiles[path[path.length - 1].y][MAP_W - 1]).toBe('core');
      // Chaque case suit la précédente (pas de saut), sans doublon.
      const seen = new Set<string>();
      for (let j = 0; j < path.length; j++) {
        const c = path[j];
        expect(c.y).toBeGreaterThanOrEqual(0);
        expect(c.y).toBeLessThan(MAP_H);
        seen.add(`${c.x},${c.y}`);
        if (j > 0) expect(Math.abs(c.x - path[j - 1].x) + Math.abs(c.y - path[j - 1].y)).toBe(1);
      }
      expect(seen.size).toBe(path.length);
    }
  });
});

describe('simulation', () => {
  it('construit, améliore et revend', () => {
    const sim = new Simulation('orion');
    let spot: { x: number; y: number } | null = null;
    for (let y = 0; y < MAP_H && !spot; y++)
      for (let x = 0; x < MAP_W && !spot; x++) if (sim.checkBuild('blaster', x, y) === 'ok') spot = { x, y };
    expect(spot).not.toBeNull();
    const t = sim.build('blaster', spot!.x, spot!.y)!;
    expect(sim.credits).toBe(START_CREDITS - TOWERS.blaster.cost);
    expect(sim.checkBuild('plasma', spot!.x, spot!.y)).toBe('occupied');
    expect(sim.upgrade(t.id)).toBe(true);
    expect(t.level).toBe(2);
    const value = sim.sellValue(t);
    const before = sim.credits;
    sim.sell(t.id);
    expect(sim.credits).toBe(before + value);
  });

  it('interdit de construire sur le chemin', () => {
    const sim = new Simulation('orion');
    const c = sim.map.path[5];
    expect(sim.checkBuild('blaster', c.x, c.y)).toBe('not-buildable');
  });

  it('perd la partie si personne ne défend', () => {
    const sim = new Simulation('orion');
    let n = 0;
    while (sim.phase !== 'lost' && n < 60 * 60 * 20) {
      if (sim.phase === 'prep') sim.startWave();
      sim.step();
      n++;
    }
    expect(sim.phase).toBe('lost');
  });

  it('rejoue une partie à l’identique (déterminisme)', () => {
    const a = playBot('replay-test');
    const b = playBot('replay-test');
    expect(a.score()).toBe(b.score());
    expect(a.stats).toEqual(b.stats);
  });
});

describe('équilibrage (bot)', () => {
  it('un bon joueur gagne, un joueur inefficace perd avant la fin', () => {
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f'];
    const strong = seeds.map((s) => playBot(s, 1));
    const weak = seeds.map((s) => playBot(s, 0.4));
    const strongWins = strong.filter((s) => s.phase === 'won').length;
    const weakWins = weak.filter((s) => s.phase === 'won').length;
    expect(strongWins).toBeGreaterThanOrEqual(4);
    expect(weakWins).toBeLessThanOrEqual(1);
  });
});
