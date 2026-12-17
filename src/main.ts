import Phaser from 'phaser';
import './style.css';
import { dailySeed, randomSeed } from './core/rng';
import { MAP_H, MAP_W } from './core/mapgen';
import { BootScene } from './scenes/BootScene';
import { GameScene, TILE } from './scenes/GameScene';
import { Session } from './session';
import type { GameMode } from './session';
import { GameUI } from './ui/ui';
import { bestScore } from './ui/storage';

const WIDTH = MAP_W * TILE; // 320
const HEIGHT = MAP_H * TILE; // 192

const gameEl = document.getElementById('game')!;
const menuEl = document.getElementById('menu')!;

let session: Session | null = null;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: gameEl,
  width: WIDTH,
  height: HEIGHT,
  pixelArt: true,
  roundPixels: true,
  backgroundColor: '#0b0e1a',
  scale: { mode: Phaser.Scale.NONE },
  scene: [BootScene, GameScene],
});

/**
 * Mise à l'échelle : entière (×2, ×3…) dès que la place le permet pour un pixel art net,
 * fractionnaire en dessous de ×2 pour rester jouable sur petit écran.
 */
function fit(): void {
  const k = Math.min(gameEl.clientWidth / WIDTH, gameEl.clientHeight / HEIGHT);
  const zoom = k >= 2 ? Math.floor(k) : Math.max(k, 0.5);
  game.scale.setZoom(zoom);
}
new ResizeObserver(fit).observe(gameEl);

const ui = new GameUI({
  buildAt: (tile) => (game.scene.getScene('game') as GameScene).buildAt(tile),
  restart: () => session && startGame(session.seed, session.mode),
  backToMenu: () => showMenu(),
});

function startGame(seed: string, mode: GameMode): void {
  session = new Session(seed, mode);
  ui.setSession(session);
  menuEl.hidden = true;
  game.scene.start('game', { session, hooks: ui });
  fit();
}

function showMenu(): void {
  if (game.scene.isActive('game')) game.scene.stop('game');
  session = null;
  document.getElementById('gameover')!.hidden = true;
  const daily = dailySeed();
  const best = bestScore(daily);
  document.getElementById('daily-label')!.textContent = `Défi du jour · ${daily}`;
  document.getElementById('daily-best')!.textContent = best !== null ? `Ton meilleur score : ${best.toLocaleString('fr-FR')}` : '';
  menuEl.hidden = false;
}

// ----- Menu -----
const seedInput = document.getElementById('seed-input') as HTMLInputElement;
const urlSeed = new URLSearchParams(window.location.search).get('seed');
if (urlSeed) seedInput.value = urlSeed.slice(0, 40);

document.getElementById('btn-daily')!.addEventListener('click', () => startGame(dailySeed(), 'daily'));
document.getElementById('btn-free')!.addEventListener('click', () => startGame(randomSeed(), 'free'));
document.getElementById('seed-form')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const seed = seedInput.value.trim();
  if (seed) startGame(seed.slice(0, 40), 'free');
});

game.events.once('textures-ready', () => {
  document.body.classList.add('ready');
  showMenu();
});

// Outil de débogage, uniquement avec `npm run dev` : window.vb.session dans la console.
if (import.meta.env.DEV) {
  (window as unknown as { vb: object }).vb = {
    game,
    get session() {
      return session;
    },
  };
}
