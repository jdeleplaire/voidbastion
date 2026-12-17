import { Simulation } from './core/simulation';
import type { Cell, TowerType } from './core/types';

export type GameMode = 'daily' | 'free';

export type Selection =
  | { kind: 'none' }
  /** Tourelle choisie dans la barre ; `tile` = case en attente de confirmation (tactile). */
  | { kind: 'build'; tower: TowerType; tile: Cell | null }
  | { kind: 'tower'; id: number };

/** État partagé entre la scène Phaser (affichage, entrées) et l'interface HTML. */
export class Session {
  readonly sim: Simulation;
  selection: Selection = { kind: 'none' };
  speed: 1 | 2 = 1;
  paused = false;
  /** Case survolée à la souris (null au tactile). */
  hover: Cell | null = null;

  constructor(
    readonly seed: string,
    readonly mode: GameMode,
  ) {
    this.sim = new Simulation(seed);
  }

  get running(): boolean {
    return this.sim.phase === 'prep' || this.sim.phase === 'wave';
  }
}
