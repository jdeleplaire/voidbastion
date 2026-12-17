import Phaser from 'phaser';
import { hashSeed } from '../core/rng';
import { DT, ENEMIES, TOWERS } from '../core/simulation';
import type { BuildCheck } from '../core/simulation';
import type { Cell, SimEvent } from '../core/types';
import type { Session } from '../session';

export const TILE = 16;
const hex = (c: string) => parseInt(c.slice(1), 16);

export interface GameHooks {
  /** Appelé à chaque image, après la simulation. */
  update(): void;
  onEvent(e: SimEvent): void;
  buildFailed(reason: BuildCheck): void;
}

interface Effect {
  kind: 'ring' | 'flash' | 'spark' | 'line';
  x: number;
  y: number;
  /** Lignes (arc électrique, railgun) : points en pixels. */
  points?: { x: number; y: number }[];
  width?: number;
  vx?: number;
  vy?: number;
  radius: number;
  color: number;
  ttl: number;
  life: number;
}

/** Affichage de la partie et saisie des entrées. Aucune règle du jeu ici : tout passe par la simulation. */
export class GameScene extends Phaser.Scene {
  private session!: Session;
  private hooks!: GameHooks;
  private acc = 0;

  private towerSprites = new Map<number, Phaser.GameObjects.Image>();
  private enemySprites = new Map<number, Phaser.GameObjects.Image>();
  private fx!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private ghost!: Phaser.GameObjects.Image;
  private coreSprite!: Phaser.GameObjects.Image;
  private effects: Effect[] = [];

  constructor() {
    super('game');
  }

  init(data: { session: Session; hooks: GameHooks }): void {
    this.session = data.session;
    this.hooks = data.hooks;
    this.acc = 0;
    this.towerSprites.clear();
    this.enemySprites.clear();
    this.effects = [];
  }

  create(): void {
    const { map } = this.session.sim;
    const salt = hashSeed(map.seed);

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = map.tiles[y][x];
        const variant = ((salt ^ Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0) % 4;
        const bg = kind === 'path' || kind === 'nebula' ? kind : `space${variant}`;
        this.add.image(x * TILE, y * TILE, bg).setOrigin(0);
        if (kind === 'asteroid' || kind === 'deposit') this.add.image(x * TILE, y * TILE, kind).setOrigin(0);
        if (kind === 'rift') {
          this.add.image(x * TILE, y * TILE, 'path').setOrigin(0);
          const rift = this.add.image(x * TILE + 8, y * TILE + 8, 'rift');
          this.tweens.add({ targets: rift, angle: 360, duration: 6000, repeat: -1 });
        }
        if (kind === 'core') {
          this.add.image(x * TILE, y * TILE, 'path').setOrigin(0);
          this.coreSprite = this.add.image(x * TILE + 8, y * TILE + 8, 'core');
        }
      }
    }

    this.overlay = this.add.graphics().setDepth(5);
    this.ghost = this.add.image(0, 0, 'blaster').setOrigin(0).setAlpha(0.55).setDepth(6).setVisible(false);
    this.fx = this.add.graphics().setDepth(20);

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.session.hover = p.wasTouch ? null : this.tileAt(p);
    });
    this.input.on('gameout', () => {
      this.session.hover = null;
    });
  }

  private tileAt(p: Phaser.Input.Pointer): Cell | null {
    const x = Math.floor(p.worldX / TILE);
    const y = Math.floor(p.worldY / TILE);
    const { map } = this.session.sim;
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
    return { x, y };
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    const s = this.session;
    if (!s.running) return;
    if (p.rightButtonDown()) {
      s.selection = { kind: 'none' };
      return;
    }
    const tile = this.tileAt(p);
    if (!tile) {
      s.selection = { kind: 'none' };
      return;
    }
    const tower = s.sim.towerAt(tile.x, tile.y);
    const sel = s.selection;

    if (sel.kind === 'build' && !tower) {
      const check = s.sim.checkBuild(sel.tower, tile.x, tile.y);
      const confirmed = !p.wasTouch || (sel.tile && sel.tile.x === tile.x && sel.tile.y === tile.y);
      if (check !== 'ok') {
        this.hooks.buildFailed(check);
        if (p.wasTouch) sel.tile = null;
        return;
      }
      if (!confirmed) {
        // Tactile : premier tap = aperçu, second tap (ou bouton « Construire ») = construction.
        sel.tile = tile;
        return;
      }
      this.buildAt(tile);
      return;
    }

    s.selection = tower ? { kind: 'tower', id: tower.id } : { kind: 'none' };
  }

  /** Construit la tourelle sélectionnée sur une case (aussi appelé par le bouton « Construire »). */
  buildAt(tile: Cell): void {
    const s = this.session;
    if (s.selection.kind !== 'build') return;
    const type = s.selection.tower;
    const built = s.sim.build(type, tile.x, tile.y);
    if (!built) {
      this.hooks.buildFailed(s.sim.checkBuild(type, tile.x, tile.y));
      return;
    }
    s.selection = s.sim.credits >= TOWERS[type].cost ? { kind: 'build', tower: type, tile: null } : { kind: 'none' };
  }

  update(_time: number, delta: number): void {
    const s = this.session;
    if (!s.paused && s.running) {
      this.acc += (Math.min(delta, 100) / 1000) * s.speed;
      let steps = 0;
      while (this.acc >= DT && steps < 12) {
        s.sim.step();
        this.acc -= DT;
        steps++;
      }
    }
    for (const e of s.sim.events) this.handleEvent(e);
    s.sim.events.length = 0;

    this.syncTowers();
    this.syncEnemies();
    this.drawOverlay();
    this.drawFx(delta / 1000);
    this.hooks.update();
  }

  private handleEvent(e: SimEvent): void {
    switch (e.type) {
      case 'hit':
        this.effects.push({ kind: 'flash', x: e.x * TILE, y: e.y * TILE, radius: 2, color: hex(e.color), ttl: 0.12, life: 0.12 });
        break;
      case 'explosion':
        this.effects.push({ kind: 'ring', x: e.x * TILE, y: e.y * TILE, radius: e.radius * TILE, color: hex(e.color), ttl: 0.3, life: 0.3 });
        this.effects.push({ kind: 'flash', x: e.x * TILE, y: e.y * TILE, radius: 4, color: 0xfee761, ttl: 0.15, life: 0.15 });
        break;
      case 'pulse':
        this.effects.push({ kind: 'ring', x: e.x * TILE, y: e.y * TILE, radius: e.radius * TILE, color: hex(e.color), ttl: 0.4, life: 0.4 });
        break;
      case 'chain': {
        // Arc en zigzag entre chaque point.
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < e.points.length - 1; i++) {
          const a = e.points[i];
          const b = e.points[i + 1];
          for (let k = 0; k < 4; k++) {
            const f = k / 4;
            const j = k === 0 ? 0 : (Math.random() - 0.5) * 4;
            pts.push({ x: (a.x + (b.x - a.x) * f) * TILE + j, y: (a.y + (b.y - a.y) * f) * TILE + j });
          }
        }
        const last = e.points[e.points.length - 1];
        pts.push({ x: last.x * TILE, y: last.y * TILE });
        this.effects.push({ kind: 'line', x: 0, y: 0, points: pts, width: 1, radius: 0, color: hex(e.color), ttl: 0.15, life: 0.15 });
        for (const pt of e.points.slice(1)) {
          this.effects.push({ kind: 'flash', x: pt.x * TILE, y: pt.y * TILE, radius: 2, color: 0xffffff, ttl: 0.1, life: 0.1 });
        }
        break;
      }
      case 'rail': {
        const pts = [
          { x: e.x1 * TILE, y: e.y1 * TILE },
          { x: e.x2 * TILE, y: e.y2 * TILE },
        ];
        this.effects.push({ kind: 'line', x: 0, y: 0, points: pts, width: 3, radius: 0, color: 0x2ce8f5, ttl: 0.3, life: 0.3 });
        this.effects.push({ kind: 'line', x: 0, y: 0, points: pts, width: 1, radius: 0, color: 0xffffff, ttl: 0.2, life: 0.2 });
        break;
      }
      case 'kill': {
        const color = e.enemy === 'swarm' ? 0x63c74d : e.enemy === 'cruiser' ? 0xb55088 : 0xe43b44;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.random();
          const v = 20 + Math.random() * 25;
          this.effects.push({ kind: 'spark', x: e.x * TILE, y: e.y * TILE, vx: Math.cos(a) * v, vy: Math.sin(a) * v, radius: 1, color, ttl: 0.4, life: 0.4 });
        }
        break;
      }
      case 'coreHit':
        this.cameras.main.shake(120, 0.006);
        this.coreSprite?.setTint(0xe43b44);
        this.time.delayedCall(150, () => this.coreSprite?.clearTint());
        break;
    }
    this.hooks.onEvent(e);
  }

  private syncTowers(): void {
    const alive = new Set<number>();
    for (const t of this.session.sim.towers) {
      alive.add(t.id);
      let img = this.towerSprites.get(t.id);
      if (!img) {
        img = this.add.image(t.x * TILE, t.y * TILE, t.type).setOrigin(0).setDepth(10);
        this.towerSprites.set(t.id, img);
        this.tweens.add({ targets: img, scale: { from: 1.3, to: 1 }, duration: 150 });
      }
    }
    for (const [id, img] of this.towerSprites) {
      if (!alive.has(id)) {
        img.destroy();
        this.towerSprites.delete(id);
      }
    }
  }

  private syncEnemies(): void {
    const sim = this.session.sim;
    const alive = new Set<number>();
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      alive.add(e.id);
      let img = this.enemySprites.get(e.id);
      if (!img) {
        img = this.add.image(e.x * TILE, e.y * TILE, e.type).setDepth(12);
        this.enemySprites.set(e.id, img);
      }
      const px = e.x * TILE;
      const py = e.y * TILE;
      if (px !== img.x || py !== img.y) img.setRotation(Math.atan2(py - img.y, px - img.x));
      img.setPosition(px, py);
      if (e.slowUntil > sim.time) img.setTint(0x8be9ff);
      else img.clearTint();
    }
    for (const [id, img] of this.enemySprites) {
      if (!alive.has(id)) {
        img.destroy();
        this.enemySprites.delete(id);
      }
    }
  }

  private drawOverlay(): void {
    const s = this.session;
    const g = this.overlay;
    g.clear();
    this.ghost.setVisible(false);

    const sel = s.selection;
    if (sel.kind === 'tower') {
      const t = s.sim.towers.find((tw) => tw.id === sel.id);
      if (!t) {
        s.selection = { kind: 'none' };
        return;
      }
      const st = s.sim.towerStats(t);
      g.fillStyle(0xffffff, 0.08).fillCircle(t.x * TILE + 8, t.y * TILE + 8, st.range * TILE);
      g.lineStyle(1, 0xffffff, 0.5).strokeCircle(t.x * TILE + 8, t.y * TILE + 8, st.range * TILE);
      g.lineStyle(1, 0xfee761, 1).strokeRect(t.x * TILE + 0.5, t.y * TILE + 0.5, TILE - 1, TILE - 1);
      if (TOWERS[t.type].attack === 'aura') {
        // Relais : encadre les tourelles qu'il amplifie.
        for (const b of s.sim.boostedBy(t)) {
          g.lineStyle(1, 0x63c74d, 1).strokeRect(b.x * TILE + 1.5, b.y * TILE + 1.5, TILE - 3, TILE - 3);
        }
      }
      return;
    }
    if (sel.kind === 'build') {
      const tile = sel.tile ?? s.hover;
      if (!tile) return;
      const ok = s.sim.checkBuild(sel.tower, tile.x, tile.y) === 'ok';
      const st = s.sim.towerStats({ type: sel.tower, level: 1, x: tile.x, y: tile.y });
      const color = ok ? 0x2ce8f5 : 0xe43b44;
      g.fillStyle(color, 0.1).fillCircle(tile.x * TILE + 8, tile.y * TILE + 8, st.range * TILE);
      g.lineStyle(1, color, 0.6).strokeCircle(tile.x * TILE + 8, tile.y * TILE + 8, st.range * TILE);
      g.lineStyle(1, color, 1).strokeRect(tile.x * TILE + 0.5, tile.y * TILE + 0.5, TILE - 1, TILE - 1);
      this.ghost.setTexture(sel.tower).setPosition(tile.x * TILE, tile.y * TILE).setVisible(true);
      if (ok) this.ghost.clearTint();
      else this.ghost.setTint(0xe43b44);
    }
  }

  private drawFx(dt: number): void {
    const sim = this.session.sim;
    const g = this.fx;
    g.clear();

    // Rayons laser.
    for (const t of sim.towers) {
      if (t.beamTarget === null) continue;
      const target = sim.enemies.find((e) => e.id === t.beamTarget && e.alive);
      if (!target) continue;
      const x1 = t.x * TILE + 8;
      const y1 = t.y * TILE + 8;
      const x2 = target.x * TILE;
      const y2 = target.y * TILE;
      const width = 1 + Math.min(t.beamTime / 2, 1) * 1.5;
      g.lineStyle(width + 1, 0xa22633, 0.6).lineBetween(x1, y1, x2, y2);
      g.lineStyle(width * 0.6, 0xf6757a, 1).lineBetween(x1, y1, x2, y2);
    }

    // Projectiles.
    for (const p of sim.projectiles) {
      const size = p.splash > 0 ? 3 : 2;
      g.fillStyle(hex(p.color), 1).fillRect(Math.round(p.x * TILE - size / 2), Math.round(p.y * TILE - size / 2), size, size);
    }

    // Barres de vie.
    for (const e of sim.enemies) {
      if (!e.alive || e.hp >= e.maxHp) continue;
      const w = e.type === 'cruiser' ? 12 : e.type === 'swarm' ? 6 : 10;
      const x = Math.round(e.x * TILE - w / 2);
      const y = Math.round(e.y * TILE - (e.type === 'cruiser' ? 10 : 8));
      g.fillStyle(0x0b0e1a, 1).fillRect(x - 1, y - 1, w + 2, 3);
      g.fillStyle(ENEMIES[e.type].armor > 0 ? 0xc0cbdc : 0x63c74d, 1).fillRect(x, y, Math.max(1, Math.round((w * e.hp) / e.maxHp)), 1);
    }

    // Effets passagers.
    this.effects = this.effects.filter((fx) => (fx.ttl -= dt) > 0);
    for (const fx of this.effects) {
      const k = fx.ttl / fx.life;
      if (fx.kind === 'ring') {
        g.lineStyle(1, fx.color, k).strokeCircle(fx.x, fx.y, fx.radius * (1 - k * 0.6));
      } else if (fx.kind === 'line' && fx.points) {
        g.lineStyle(fx.width ?? 1, fx.color, k);
        for (let i = 0; i < fx.points.length - 1; i++) {
          const a = fx.points[i];
          const b = fx.points[i + 1];
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
      } else if (fx.kind === 'flash') {
        g.fillStyle(fx.color, k).fillCircle(fx.x, fx.y, fx.radius);
      } else {
        fx.x += (fx.vx ?? 0) * dt;
        fx.y += (fx.vy ?? 0) * dt;
        g.fillStyle(fx.color, k).fillRect(Math.round(fx.x), Math.round(fx.y), 1, 1);
      }
    }
  }
}
