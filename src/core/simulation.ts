import towersData from '../data/towers.json';
import enemiesData from '../data/enemies.json';
import wavesData from '../data/waves.json';
import { generateMap, isBuildable } from './mapgen';
import type {
  Enemy,
  EnemyDef,
  EnemyType,
  GameMap,
  Phase,
  Projectile,
  SimEvent,
  TargetPriority,
  Tower,
  TowerDef,
  TowerType,
  WaveDef,
} from './types';

export const TOWERS = towersData as Record<TowerType, TowerDef>;
export const ENEMIES = enemiesData as Record<EnemyType, EnemyDef>;
export const WAVES = wavesData as WaveDef[];
export const TOWER_ORDER: TowerType[] = ['blaster', 'plasma', 'cryo', 'laser', 'tesla', 'railgun', 'relay'];

/** Pas de simulation fixe : la logique ne dépend jamais du temps réel. */
export const DT = 1 / 60;
export const START_CREDITS = 150;
export const START_CORE_HP = 20;
export const PREP_TIME = 30;
export const SELL_RATIO = 0.7;
export const NEBULA_RANGE = 0.75;
export const MAX_LEVEL = 3;
/** Croissance des PV ennemis par vague. */
export const HP_GROWTH = 0.28;
/** Demi-largeur du tir de railgun, en cases. */
export const RAIL_WIDTH = 0.4;
export const PRIORITIES: TargetPriority[] = ['first', 'last', 'strong', 'close'];

export interface TowerStats {
  range: number;
  damage: number;
  cooldown: number;
  /** Bonus de dégâts reçu d'un relais voisin (0 si aucun). */
  boost: number;
}

export type BuildCheck = 'ok' | 'not-buildable' | 'occupied' | 'credits' | 'phase';

export class Simulation {
  readonly map: GameMap;
  readonly pathLength: number;

  time = 0;
  credits = START_CREDITS;
  coreHp = START_CORE_HP;
  /** Vague en cours ou à venir (1 à WAVES.length). */
  wave = 1;
  phase: Phase = 'prep';
  /** Compte à rebours avant la vague suivante (null = pas de limite, vague 1). */
  prepTimer: number | null = null;

  towers: Tower[] = [];
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  /** Événements du dernier pas, lus puis vidés par l'affichage. */
  events: SimEvent[] = [];
  stats = { kills: 0, built: 0, leaked: 0 };

  private nextId = 1;
  private spawnQueue: { at: number; type: EnemyType }[] = [];
  private waveTime = 0;

  constructor(seed: string) {
    this.map = generateMap(seed);
    this.pathLength = this.map.path.length - 1;
  }

  get totalWaves(): number {
    return WAVES.length;
  }

  /** Vagues entièrement tenues. */
  get wavesHeld(): number {
    if (this.phase === 'won') return this.totalWaves;
    return this.wave - 1;
  }

  score(): number {
    return this.wavesHeld * 1000 + this.coreHp * 50 + this.credits;
  }

  // ---------- Construction ----------

  towerAt(x: number, y: number): Tower | undefined {
    return this.towers.find((t) => t.x === x && t.y === y);
  }

  checkBuild(type: TowerType, x: number, y: number): BuildCheck {
    if (this.phase === 'won' || this.phase === 'lost') return 'phase';
    const kind = this.map.tiles[y]?.[x];
    if (!kind || !isBuildable(kind)) return 'not-buildable';
    if (this.towerAt(x, y)) return 'occupied';
    if (this.credits < TOWERS[type].cost) return 'credits';
    return 'ok';
  }

  build(type: TowerType, x: number, y: number): Tower | null {
    if (this.checkBuild(type, x, y) !== 'ok') return null;
    const cost = TOWERS[type].cost;
    this.credits -= cost;
    const tower: Tower = {
      id: this.nextId++,
      type,
      x,
      y,
      level: 1,
      cooldown: 0,
      priority: 'first',
      invested: cost,
      beamTarget: null,
      beamTime: 0,
      kills: 0,
    };
    this.towers.push(tower);
    this.stats.built++;
    return tower;
  }

  upgradeCost(tower: Tower): number | null {
    if (tower.level >= MAX_LEVEL) return null;
    return TOWERS[tower.type].upgradeCosts[tower.level - 1] ?? null;
  }

  upgrade(id: number): boolean {
    const tower = this.towers.find((t) => t.id === id);
    if (!tower) return false;
    const cost = this.upgradeCost(tower);
    if (cost === null || this.credits < cost) return false;
    this.credits -= cost;
    tower.invested += cost;
    tower.level++;
    return true;
  }

  sellValue(tower: Tower): number {
    return Math.floor(tower.invested * SELL_RATIO);
  }

  sell(id: number): boolean {
    const i = this.towers.findIndex((t) => t.id === id);
    if (i < 0) return false;
    this.credits += this.sellValue(this.towers[i]);
    this.towers.splice(i, 1);
    return true;
  }

  cyclePriority(id: number): void {
    const tower = this.towers.find((t) => t.id === id);
    if (!tower) return;
    tower.priority = PRIORITIES[(PRIORITIES.indexOf(tower.priority) + 1) % PRIORITIES.length];
  }

  towerStats(tower: Pick<Tower, 'type' | 'level' | 'x' | 'y'>): TowerStats {
    const def = TOWERS[tower.type];
    const lvl = tower.level - 1;
    const { range } = this.towerStatsRaw(tower);
    const boost = def.attack === 'aura' ? 0 : this.boostAt(tower.x, tower.y);
    return {
      range,
      damage: def.damage * (1 + def.damagePerLevel * lvl) * (1 + boost),
      cooldown: def.cooldown,
      boost,
    };
  }

  /** Bonus d'un relais selon son niveau (0.2, 0.3, 0.4 par défaut). */
  relayBuff(relay: Pick<Tower, 'type' | 'level'>): number {
    const def = TOWERS[relay.type];
    return (def.buff ?? 0) * (1 + def.damagePerLevel * (relay.level - 1));
  }

  /** Bonus de dégâts sur une case : le meilleur relais à portée (les relais ne se cumulent pas). */
  boostAt(x: number, y: number): number {
    let best = 0;
    for (const r of this.towers) {
      if (TOWERS[r.type].attack !== 'aura' || (r.x === x && r.y === y)) continue;
      const range = this.towerStatsRaw(r).range;
      if (Math.hypot(r.x - x, r.y - y) <= range) best = Math.max(best, this.relayBuff(r));
    }
    return best;
  }

  /** Tourelles qui profitent d'un relais donné. */
  boostedBy(relay: Tower): Tower[] {
    const range = this.towerStatsRaw(relay).range;
    return this.towers.filter(
      (t) => t !== relay && TOWERS[t.type].attack !== 'aura' && Math.hypot(t.x - relay.x, t.y - relay.y) <= range,
    );
  }

  private towerStatsRaw(tower: Pick<Tower, 'type' | 'level' | 'x' | 'y'>): { range: number } {
    const def = TOWERS[tower.type];
    let range = def.range + def.rangePerLevel * (tower.level - 1);
    if (this.map.tiles[tower.y]?.[tower.x] === 'nebula') range *= NEBULA_RANGE;
    return { range };
  }

  // ---------- Vagues ----------

  /** Lance la vague. Pendant le compte à rebours, chaque seconde gagnée rapporte 1 crédit. */
  startWave(): boolean {
    if (this.phase !== 'prep') return false;
    if (this.prepTimer !== null && this.prepTimer > 0) this.credits += Math.floor(this.prepTimer);
    this.prepTimer = null;

    const def = WAVES[this.wave - 1];
    this.spawnQueue = [];
    for (const g of def.groups) {
      for (let i = 0; i < g.count; i++) {
        this.spawnQueue.push({ at: (g.delay ?? 0) + i * g.interval, type: g.enemy });
      }
    }
    this.spawnQueue.sort((a, b) => a.at - b.at);
    this.waveTime = 0;
    this.phase = 'wave';
    this.events.push({ type: 'waveStart', wave: this.wave });
    return true;
  }

  /** Points de vie à la vague n : base × (1 + HP_GROWTH × n). */
  enemyHp(type: EnemyType, wave = this.wave): number {
    return Math.round(ENEMIES[type].hp * (1 + HP_GROWTH * wave));
  }

  // ---------- Boucle ----------

  step(): void {
    if (this.phase === 'prep') {
      if (this.prepTimer !== null) {
        this.prepTimer -= DT;
        if (this.prepTimer <= 0) this.startWave();
      }
      return;
    }
    if (this.phase !== 'wave') return;

    this.time += DT;
    this.waveTime += DT;

    this.spawnEnemies();
    this.moveEnemies();
    if (this.phase !== 'wave') return; // noyau détruit
    this.updateTowers();
    this.updateProjectiles();

    this.enemies = this.enemies.filter((e) => e.alive);

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) this.endWave();
  }

  private spawnEnemies(): void {
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveTime) {
      const { type } = this.spawnQueue.shift()!;
      const hp = this.enemyHp(type);
      const start = this.positionAt(0);
      this.enemies.push({
        id: this.nextId++,
        type,
        hp,
        maxHp: hp,
        dist: 0,
        x: start.x,
        y: start.y,
        slowUntil: 0,
        slowFactor: 0,
        alive: true,
      });
    }
  }

  private moveEnemies(): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const slowed = e.slowUntil > this.time ? 1 - e.slowFactor : 1;
      e.dist += ENEMIES[e.type].speed * slowed * DT;
      if (e.dist >= this.pathLength) {
        e.alive = false;
        const dmg = ENEMIES[e.type].coreDamage;
        this.coreHp = Math.max(0, this.coreHp - dmg);
        this.stats.leaked++;
        this.events.push({ type: 'coreHit', damage: dmg });
        if (this.coreHp <= 0) {
          this.phase = 'lost';
          this.events.push({ type: 'gameOver', won: false });
          return;
        }
        continue;
      }
      const p = this.positionAt(e.dist);
      e.x = p.x;
      e.y = p.y;
    }
  }

  private endWave(): void {
    const bonus = 25 + 5 * this.wave;
    this.credits += bonus;
    this.events.push({ type: 'waveEnd', wave: this.wave, bonus });
    this.projectiles = [];
    if (this.wave >= this.totalWaves) {
      this.phase = 'won';
      this.events.push({ type: 'gameOver', won: true });
      return;
    }
    this.wave++;
    this.phase = 'prep';
    this.prepTimer = PREP_TIME;
    for (const t of this.towers) {
      t.beamTarget = null;
      t.beamTime = 0;
    }
  }

  /** Position (en cases, centre des cases) à une distance donnée le long du chemin. */
  positionAt(dist: number): { x: number; y: number } {
    const path = this.map.path;
    const d = Math.max(0, Math.min(dist, this.pathLength));
    const i = Math.min(Math.floor(d), path.length - 2);
    const f = d - i;
    const a = path[i];
    const b = path[i + 1];
    return { x: a.x + 0.5 + (b.x - a.x) * f, y: a.y + 0.5 + (b.y - a.y) * f };
  }

  private findTarget(tower: Tower, range: number): Enemy | null {
    const cx = tower.x + 0.5;
    const cy = tower.y + 0.5;
    let best: Enemy | null = null;
    let bestScore = -Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d > range) continue;
      let s: number;
      switch (tower.priority) {
        case 'first': s = e.dist; break;
        case 'last': s = -e.dist; break;
        case 'strong': s = e.hp; break;
        case 'close': s = -d; break;
      }
      if (s > bestScore) {
        bestScore = s;
        best = e;
      }
    }
    return best;
  }

  private inRange(tower: Tower, e: Enemy, range: number): boolean {
    return Math.hypot(e.x - tower.x - 0.5, e.y - tower.y - 0.5) <= range;
  }

  private updateTowers(): void {
    for (const tower of this.towers) {
      const def = TOWERS[tower.type];
      const st = this.towerStats(tower);
      tower.cooldown = Math.max(0, tower.cooldown - DT);

      if (def.attack === 'beam') {
        let target = this.enemies.find((e) => e.id === tower.beamTarget && e.alive);
        if (!target || !this.inRange(tower, target, st.range)) {
          target = this.findTarget(tower, st.range) ?? undefined;
          tower.beamTime = 0;
        }
        tower.beamTarget = target ? target.id : null;
        if (target) {
          tower.beamTime += DT;
          const ramp = Math.min(tower.beamTime / (def.rampTime ?? 2), 1);
          const mult = 1 + ((def.rampMax ?? 3) - 1) * ramp;
          // Le rayon ignore le blindage.
          this.damage(target, st.damage * mult * DT, tower);
        }
        continue;
      }

      if (def.attack === 'aura') continue;
      if (tower.cooldown > 0) continue;

      if (def.attack === 'chain') {
        const first = this.findTarget(tower, st.range);
        if (!first) continue;
        this.fireChain(tower, first, st.damage, def);
        tower.cooldown = st.cooldown;
        this.events.push({ type: 'shot', towerId: tower.id });
        continue;
      }

      if (def.attack === 'rail') {
        const target = this.findTarget(tower, st.range);
        if (!target) continue;
        this.fireRail(tower, target, st.range, st.damage, def.color);
        tower.cooldown = st.cooldown;
        this.events.push({ type: 'shot', towerId: tower.id });
        continue;
      }

      if (def.attack === 'pulse') {
        const hit = this.enemies.filter((e) => e.alive && this.inRange(tower, e, st.range));
        if (hit.length === 0) continue;
        for (const e of hit) {
          e.slowUntil = this.time + (def.slowDuration ?? 1.5);
          e.slowFactor = def.slow ?? 0.4;
          this.damage(e, Math.max(1, st.damage - ENEMIES[e.type].armor), tower);
        }
        tower.cooldown = st.cooldown;
        this.events.push({ type: 'pulse', x: tower.x + 0.5, y: tower.y + 0.5, radius: st.range, color: def.color });
        continue;
      }

      const target = this.findTarget(tower, st.range);
      if (!target) continue;
      this.projectiles.push({
        id: this.nextId++,
        x: tower.x + 0.5,
        y: tower.y + 0.5,
        tx: target.x,
        ty: target.y,
        targetId: target.id,
        towerId: tower.id,
        speed: def.projectileSpeed ?? 10,
        damage: st.damage,
        splash: def.attack === 'splash' ? (def.splash ?? 1) : 0,
        color: def.color,
      });
      tower.cooldown = st.cooldown;
      this.events.push({ type: 'shot', towerId: tower.id });
    }
  }

  /** Arc électrique : touche la cible puis rebondit vers l'ennemi le plus proche pas encore touché. */
  private fireChain(tower: Tower, first: Enemy, damage: number, def: TowerDef): void {
    const hit = new Set<number>();
    const points = [{ x: tower.x + 0.5, y: tower.y + 0.5 }];
    let current: Enemy | null = first;
    let dmg = damage;
    for (let i = 0; i <= (def.chains ?? 3) && current; i++) {
      hit.add(current.id);
      points.push({ x: current.x, y: current.y });
      const from: Enemy = current;
      this.damage(from, Math.max(1, dmg - ENEMIES[from.type].armor), tower);
      dmg *= def.chainFalloff ?? 0.8;
      current = null;
      let bestD = def.chainRange ?? 1.5;
      for (const e of this.enemies) {
        if (!e.alive || hit.has(e.id)) continue;
        const d = Math.hypot(e.x - from.x, e.y - from.y);
        if (d <= bestD) {
          bestD = d;
          current = e;
        }
      }
    }
    this.events.push({ type: 'chain', points, color: def.color });
  }

  /** Railgun : tir instantané en ligne droite jusqu'au bout de la portée, qui traverse tout et ignore le blindage. */
  private fireRail(tower: Tower, target: Enemy, range: number, damage: number, color: string): void {
    const x1 = tower.x + 0.5;
    const y1 = tower.y + 0.5;
    const len = Math.hypot(target.x - x1, target.y - y1) || 1;
    const dx = (target.x - x1) / len;
    const dy = (target.y - y1) / len;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const along = (e.x - x1) * dx + (e.y - y1) * dy;
      if (along < 0 || along > range) continue;
      const across = Math.abs((e.x - x1) * dy - (e.y - y1) * dx);
      if (across <= RAIL_WIDTH) this.damage(e, damage, tower);
    }
    this.events.push({ type: 'rail', x1, y1, x2: x1 + dx * range, y2: y1 + dy * range, color });
  }

  private updateProjectiles(): void {
    const keep: Projectile[] = [];
    for (const p of this.projectiles) {
      const target = this.enemies.find((e) => e.id === p.targetId && e.alive);
      if (target) {
        p.tx = target.x;
        p.ty = target.y;
      }
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const d = Math.hypot(dx, dy);
      const stepLen = p.speed * DT;
      if (d > stepLen) {
        p.x += (dx / d) * stepLen;
        p.y += (dy / d) * stepLen;
        keep.push(p);
        continue;
      }
      // Impact.
      const tower = this.towers.find((t) => t.id === p.towerId) ?? null;
      if (p.splash > 0) {
        for (const e of this.enemies) {
          if (e.alive && Math.hypot(e.x - p.tx, e.y - p.ty) <= p.splash) {
            this.damage(e, Math.max(1, p.damage - ENEMIES[e.type].armor), tower);
          }
        }
        this.events.push({ type: 'explosion', x: p.tx, y: p.ty, radius: p.splash, color: p.color });
      } else if (target) {
        this.damage(target, Math.max(1, p.damage - ENEMIES[target.type].armor), tower);
        this.events.push({ type: 'hit', x: p.tx, y: p.ty, color: p.color });
      }
    }
    this.projectiles = keep;
  }

  private damage(e: Enemy, amount: number, tower: Tower | null): void {
    if (!e.alive) return;
    e.hp -= amount;
    if (e.hp > 0) return;
    e.alive = false;
    let reward = ENEMIES[e.type].reward;
    // Gisement : +1 crédit par ennemi détruit par la tourelle posée dessus.
    if (tower && this.map.tiles[tower.y][tower.x] === 'deposit') reward += 1;
    if (tower) tower.kills++;
    this.credits += reward;
    this.stats.kills++;
    this.events.push({ type: 'kill', x: e.x, y: e.y, enemy: e.type, reward });
  }
}
