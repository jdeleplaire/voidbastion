export type TileKind = 'empty' | 'path' | 'asteroid' | 'deposit' | 'nebula' | 'rift' | 'core';

export interface Cell {
  x: number;
  y: number;
}

export interface GameMap {
  seed: string;
  width: number;
  height: number;
  /** tiles[y][x] */
  tiles: TileKind[][];
  /** Cases du chemin, de la faille (index 0) au noyau (dernier index). */
  path: Cell[];
}

export type TowerType = 'blaster' | 'plasma' | 'cryo' | 'laser' | 'tesla' | 'railgun' | 'relay';
export type EnemyType = 'drone' | 'swarm' | 'cruiser';
export type AttackKind = 'bullet' | 'splash' | 'pulse' | 'beam' | 'chain' | 'rail' | 'aura';
export type TargetPriority = 'first' | 'last' | 'strong' | 'close';

export interface TowerDef {
  name: string;
  description: string;
  cost: number;
  /** Portée en cases. */
  range: number;
  /** Secondes entre deux tirs (0 pour un rayon continu). */
  cooldown: number;
  /** Dégâts par tir, ou par seconde pour un rayon. */
  damage: number;
  attack: AttackKind;
  color: string;
  projectileSpeed?: number;
  /** Rayon d'explosion en cases. */
  splash?: number;
  /** Ralentissement (0.4 = -40 %). */
  slow?: number;
  slowDuration?: number;
  /** Multiplicateur maximal atteint par le rayon après rampTime secondes. */
  rampMax?: number;
  rampTime?: number;
  /** Arc électrique : nombre de rebonds, distance max d'un rebond (cases), dégâts conservés à chaque rebond. */
  chains?: number;
  chainRange?: number;
  chainFalloff?: number;
  /** Relais : bonus de dégâts donné aux tourelles à portée (0.2 = +20 %), multiplié par damagePerLevel. */
  buff?: number;
  upgradeCosts: number[];
  damagePerLevel: number;
  rangePerLevel: number;
}

export interface EnemyDef {
  name: string;
  hp: number;
  /** Cases par seconde. */
  speed: number;
  /** Dégâts retirés à chaque impact (min. 1 dégât). */
  armor: number;
  reward: number;
  coreDamage: number;
}

export interface WaveGroup {
  enemy: EnemyType;
  count: number;
  /** Secondes entre deux apparitions. */
  interval: number;
  /** Secondes avant la première apparition du groupe. */
  delay?: number;
}

export interface WaveDef {
  groups: WaveGroup[];
}

export interface Tower {
  id: number;
  type: TowerType;
  x: number;
  y: number;
  level: number;
  cooldown: number;
  priority: TargetPriority;
  invested: number;
  /** Rayon laser : cible actuelle et durée de verrouillage. */
  beamTarget: number | null;
  beamTime: number;
  kills: number;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  hp: number;
  maxHp: number;
  /** Distance parcourue sur le chemin, en cases. */
  dist: number;
  x: number;
  y: number;
  slowUntil: number;
  slowFactor: number;
  alive: boolean;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: number;
  towerId: number;
  speed: number;
  damage: number;
  splash: number;
  color: string;
}

export type Phase = 'prep' | 'wave' | 'won' | 'lost';

export type SimEvent =
  | { type: 'shot'; towerId: number }
  | { type: 'hit'; x: number; y: number; color: string }
  | { type: 'explosion'; x: number; y: number; radius: number; color: string }
  | { type: 'pulse'; x: number; y: number; radius: number; color: string }
  | { type: 'chain'; points: { x: number; y: number }[]; color: string }
  | { type: 'rail'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'kill'; x: number; y: number; enemy: EnemyType; reward: number }
  | { type: 'coreHit'; damage: number }
  | { type: 'waveStart'; wave: number }
  | { type: 'waveEnd'; wave: number; bonus: number }
  | { type: 'gameOver'; won: boolean };
