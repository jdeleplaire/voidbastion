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

describe('nouvelles tourelles', () => {
  /** Simulation de test : vague lancée, file d'apparition vidée, ennemis posés à la main. */
  function setup() {
    const sim = new Simulation('orion');
    sim.credits = 10000;
    sim.startWave();
    (sim as unknown as { spawnQueue: unknown[] }).spawnQueue = [];
    return sim;
  }
  function addEnemy(sim: Simulation, dist: number, type: 'drone' | 'cruiser' = 'drone') {
    const p = sim.positionAt(dist);
    const e = { id: 1000 + sim.enemies.length, type, hp: 500, maxHp: 500, dist, x: p.x, y: p.y, slowUntil: 0, slowFactor: 0, alive: true };
    sim.enemies.push(e);
    return e;
  }
  function spotNear(sim: Simulation, dist: number, maxD: number) {
    const p = sim.positionAt(dist);
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++)
        if (sim.checkBuild('blaster', x, y) === 'ok' && Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= maxD) return { x, y };
    throw new Error('pas de case libre');
  }
  /** Fige les ennemis : on teste les tirs, pas le déplacement. */
  function freeze(sim: Simulation) {
    (sim as unknown as { moveEnemies: () => void }).moveEnemies = () => {};
  }

  it('la bobine Tesla rebondit sur plusieurs ennemis', () => {
    const sim = setup();
    freeze(sim);
    const es = [addEnemy(sim, 10), addEnemy(sim, 10.6), addEnemy(sim, 11.2)];
    const spot = spotNear(sim, 10, 2);
    sim.build('tesla', spot.x, spot.y);
    sim.step();
    expect(es.every((e) => e.hp < 500)).toBe(true);
    expect(sim.events.some((ev) => ev.type === 'chain')).toBe(true);
  });

  it('le railgun transperce et ignore le blindage', () => {
    const sim = setup();
    freeze(sim);
    const a = addEnemy(sim, 10, 'cruiser');
    const b = addEnemy(sim, 10, 'cruiser');
    const spot = spotNear(sim, 10, 4);
    sim.build('railgun', spot.x, spot.y);
    sim.step();
    expect(a.hp).toBe(500 - TOWERS.railgun.damage);
    expect(b.hp).toBe(500 - TOWERS.railgun.damage);
  });

  it('le relais amplifie les tourelles voisines sans se cumuler', () => {
    const sim = new Simulation('orion');
    sim.credits = 10000;
    let pair: { a: { x: number; y: number }; b: { x: number; y: number }; c: { x: number; y: number } } | null = null;
    for (let y = 1; y < MAP_H - 1 && !pair; y++)
      for (let x = 1; x < MAP_W - 1 && !pair; x++) {
        if ([[x, y], [x + 1, y], [x - 1, y]].every(([cx, cy]) => sim.checkBuild('blaster', cx, cy) === 'ok'))
          pair = { a: { x, y }, b: { x: x + 1, y }, c: { x: x - 1, y } };
      }
    expect(pair).not.toBeNull();
    const t = sim.build('blaster', pair!.a.x, pair!.a.y)!;
    const base = sim.towerStats(t).damage;
    const r1 = sim.build('relay', pair!.b.x, pair!.b.y)!;
    expect(sim.towerStats(t).damage).toBeCloseTo(base * 1.2);
    sim.build('relay', pair!.c.x, pair!.c.y);
    expect(sim.towerStats(t).damage).toBeCloseTo(base * 1.2);
    sim.upgrade(r1.id);
    expect(sim.towerStats(t).damage).toBeCloseTo(base * 1.3);
    expect(sim.boostedBy(r1)).toEqual([t]);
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
