/**
 * Sprites pixel art dessinés en code (aucun fichier image à charger).
 * Chaque sprite est une fonction qui pose des rectangles de pixels ;
 * la même fonction sert à créer les textures Phaser et les icônes HTML.
 * Palette inspirée d'Endesga 32.
 */

export const PAL = {
  void: '#0b0e1a',
  space: '#11152b',
  space2: '#181d3a',
  steelD: '#262b44',
  steel: '#3a4466',
  steelL: '#5a6988',
  light: '#c0cbdc',
  white: '#ffffff',
  cyan: '#2ce8f5',
  blue: '#0099db',
  blueD: '#124e89',
  ice: '#8be9ff',
  red: '#e43b44',
  redD: '#a22633',
  orange: '#f77622',
  yellow: '#fee761',
  gold: '#feae34',
  green: '#63c74d',
  greenD: '#3e8948',
  purple: '#68386c',
  purpleD: '#3b2a5a',
  pink: '#b55088',
  rose: '#f6757a',
  rockD: '#3e2731',
  rock: '#733e39',
  rockL: '#b86f50',
} as const;

export type Painter = (x: number, y: number, w: number, h: number, color: string) => void;

export interface SpriteDef {
  w: number;
  h: number;
  draw: (p: Painter) => void;
}

/** Petit générateur local pour les étoiles (indépendant de la seed de partie). */
function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function spaceBg(p: Painter, variant: number) {
  p(0, 0, 16, 16, PAL.space);
  const r = lcg(variant * 7919 + 17);
  const stars = 2 + Math.floor(r() * 3);
  for (let i = 0; i < stars; i++) {
    const x = Math.floor(r() * 16);
    const y = Math.floor(r() * 16);
    p(x, y, 1, 1, r() > 0.7 ? PAL.light : PAL.steelL);
  }
  if (variant === 3) {
    // une étoile en croix
    p(7, 6, 1, 3, PAL.light);
    p(6, 7, 3, 1, PAL.light);
    p(7, 7, 1, 1, PAL.white);
  }
}

function towerBase(p: Painter) {
  p(4, 2, 8, 12, PAL.void);
  p(2, 4, 12, 8, PAL.void);
  p(3, 3, 10, 10, PAL.void);
  p(4, 3, 8, 10, PAL.steel);
  p(3, 4, 10, 8, PAL.steel);
  p(4, 3, 8, 1, PAL.steelL);
  p(3, 4, 1, 7, PAL.steelL);
  p(4, 12, 8, 1, PAL.steelD);
  p(12, 5, 1, 7, PAL.steelD);
  // rivets
  p(4, 4, 1, 1, PAL.light);
  p(11, 4, 1, 1, PAL.light);
  p(4, 11, 1, 1, PAL.steelD);
  p(11, 11, 1, 1, PAL.steelD);
}

export const SPRITES: Record<string, SpriteDef> = {
  // ----- Cases -----
  space0: { w: 16, h: 16, draw: (p) => spaceBg(p, 0) },
  space1: { w: 16, h: 16, draw: (p) => spaceBg(p, 1) },
  space2: { w: 16, h: 16, draw: (p) => spaceBg(p, 2) },
  space3: { w: 16, h: 16, draw: (p) => spaceBg(p, 3) },
  path: {
    w: 16,
    h: 16,
    draw: (p) => {
      p(0, 0, 16, 16, PAL.steelD);
      p(1, 1, 14, 14, '#2e3456');
      p(0, 0, 16, 1, PAL.steel);
      p(0, 0, 1, 16, PAL.steel);
      p(4, 4, 1, 1, PAL.steel);
      p(11, 4, 1, 1, PAL.steel);
      p(4, 11, 1, 1, PAL.steel);
      p(11, 11, 1, 1, PAL.steel);
      p(7, 7, 2, 2, '#353c63');
    },
  },
  asteroid: {
    w: 16,
    h: 16,
    draw: (p) => {
      spaceBg(p, 1);
      p(4, 2, 7, 12, PAL.rockD);
      p(2, 4, 12, 8, PAL.rockD);
      p(3, 3, 10, 10, PAL.rockD);
      p(4, 3, 7, 9, PAL.rock);
      p(3, 4, 9, 7, PAL.rock);
      p(4, 4, 4, 2, PAL.rockL);
      p(5, 3, 3, 1, PAL.rockL);
      p(8, 8, 2, 2, PAL.rockD);
      p(5, 9, 1, 1, PAL.rockD);
      p(10, 5, 1, 1, PAL.rockD);
    },
  },
  deposit: {
    w: 16,
    h: 16,
    draw: (p) => {
      spaceBg(p, 2);
      p(3, 9, 10, 4, PAL.rockD);
      p(4, 10, 8, 2, PAL.rock);
      p(5, 4, 2, 6, PAL.gold);
      p(5, 4, 1, 5, PAL.yellow);
      p(8, 2, 3, 8, PAL.gold);
      p(8, 2, 1, 7, PAL.yellow);
      p(9, 1, 1, 1, PAL.white);
      p(11, 6, 2, 4, PAL.gold);
    },
  },
  nebula: {
    w: 16,
    h: 16,
    draw: (p) => {
      p(0, 0, 16, 16, '#1a1433');
      p(2, 3, 6, 3, PAL.purpleD);
      p(8, 9, 7, 4, PAL.purpleD);
      p(1, 11, 4, 2, PAL.purpleD);
      p(3, 4, 3, 1, '#4c3470');
      p(10, 10, 3, 1, '#4c3470');
      p(12, 2, 1, 1, PAL.rose);
      p(5, 13, 1, 1, PAL.pink);
    },
  },
  rift: {
    w: 16,
    h: 16,
    draw: (p) => {
      p(0, 0, 16, 16, PAL.space);
      p(3, 1, 10, 14, PAL.purple);
      p(1, 3, 14, 10, PAL.purple);
      p(4, 3, 8, 10, PAL.pink);
      p(3, 4, 10, 8, PAL.pink);
      p(5, 5, 6, 6, PAL.rose);
      p(6, 6, 4, 4, '#ffd0d6');
      p(7, 7, 2, 2, PAL.white);
    },
  },
  core: {
    w: 16,
    h: 16,
    draw: (p) => {
      p(0, 0, 16, 16, PAL.steelD);
      p(1, 1, 14, 14, PAL.void);
      p(2, 2, 12, 12, PAL.steel);
      p(2, 2, 12, 1, PAL.steelL);
      p(4, 4, 8, 8, PAL.void);
      p(5, 5, 6, 6, PAL.blue);
      p(6, 6, 4, 4, PAL.cyan);
      p(7, 7, 2, 2, PAL.white);
      p(7, 0, 2, 2, PAL.cyan);
      p(7, 14, 2, 2, PAL.cyan);
      p(0, 7, 2, 2, PAL.cyan);
    },
  },

  // ----- Tourelles -----
  blaster: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      p(4, 0, 3, 8, PAL.void);
      p(9, 0, 3, 8, PAL.void);
      p(5, 1, 1, 6, PAL.light);
      p(10, 1, 1, 6, PAL.light);
      p(5, 6, 6, 5, PAL.void);
      p(6, 7, 4, 3, PAL.blue);
      p(6, 7, 3, 2, PAL.cyan);
    },
  },
  plasma: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      p(6, 0, 4, 6, PAL.void);
      p(7, 1, 2, 4, PAL.orange);
      p(4, 5, 8, 7, PAL.void);
      p(5, 6, 6, 5, PAL.redD);
      p(5, 6, 5, 4, PAL.orange);
      p(6, 7, 2, 2, PAL.yellow);
      p(6, 7, 1, 1, PAL.white);
    },
  },
  cryo: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      p(6, 1, 4, 13, PAL.void);
      p(4, 4, 8, 7, PAL.void);
      p(7, 2, 2, 11, PAL.blue);
      p(5, 5, 6, 5, PAL.blue);
      p(7, 2, 1, 10, PAL.ice);
      p(5, 6, 5, 3, PAL.ice);
      p(6, 6, 2, 1, PAL.white);
    },
  },
  laser: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      p(7, 0, 2, 7, PAL.void);
      p(7, 1, 1, 5, PAL.red);
      p(5, 5, 6, 6, PAL.void);
      p(6, 6, 4, 4, PAL.redD);
      p(6, 6, 3, 3, PAL.red);
      p(7, 7, 2, 2, PAL.yellow);
    },
  },

  tesla: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      // bobine
      p(5, 2, 6, 10, PAL.void);
      p(6, 3, 4, 8, PAL.gold);
      p(6, 4, 4, 1, PAL.rockL);
      p(6, 6, 4, 1, PAL.rockL);
      p(6, 8, 4, 1, PAL.rockL);
      // sphère
      p(5, 0, 6, 4, PAL.void);
      p(6, 1, 4, 2, PAL.yellow);
      p(7, 1, 1, 1, PAL.white);
      // étincelles
      p(3, 1, 1, 1, PAL.yellow);
      p(12, 2, 1, 1, PAL.yellow);
    },
  },
  railgun: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      // deux rails longs
      p(5, 0, 6, 10, PAL.void);
      p(6, 0, 1, 9, PAL.light);
      p(9, 0, 1, 9, PAL.light);
      p(7, 1, 2, 7, PAL.blueD);
      p(7, 2, 2, 1, PAL.cyan);
      p(7, 5, 2, 1, PAL.cyan);
      // culasse
      p(4, 8, 8, 5, PAL.void);
      p(5, 9, 6, 3, PAL.steelL);
      p(6, 10, 4, 1, PAL.white);
    },
  },
  relay: {
    w: 16,
    h: 16,
    draw: (p) => {
      towerBase(p);
      // antenne
      p(7, 0, 2, 6, PAL.void);
      p(7, 1, 1, 4, PAL.light);
      p(6, 0, 4, 1, PAL.green);
      // coupole
      p(4, 5, 8, 7, PAL.void);
      p(5, 6, 6, 5, PAL.greenD);
      p(5, 6, 5, 4, PAL.green);
      p(6, 7, 2, 1, PAL.white);
      // ondes
      p(2, 6, 1, 3, PAL.green);
      p(13, 6, 1, 3, PAL.green);
    },
  },

  // ----- Ennemis (orientés vers la droite) -----
  drone: {
    w: 12,
    h: 12,
    draw: (p) => {
      p(1, 1, 4, 2, PAL.redD);
      p(1, 9, 4, 2, PAL.redD);
      p(2, 3, 7, 6, PAL.void);
      p(8, 4, 3, 4, PAL.void);
      p(3, 4, 6, 4, PAL.red);
      p(8, 5, 2, 2, PAL.red);
      p(6, 5, 2, 2, PAL.yellow);
      p(0, 5, 2, 2, PAL.orange);
    },
  },
  swarm: {
    w: 8,
    h: 8,
    draw: (p) => {
      p(1, 2, 6, 4, PAL.void);
      p(2, 1, 4, 6, PAL.void);
      p(2, 2, 4, 4, PAL.greenD);
      p(3, 2, 3, 3, PAL.green);
      p(5, 3, 1, 1, PAL.yellow);
      p(0, 1, 2, 1, PAL.greenD);
      p(0, 6, 2, 1, PAL.greenD);
    },
  },
  cruiser: {
    w: 16,
    h: 16,
    draw: (p) => {
      p(1, 3, 13, 10, PAL.void);
      p(13, 5, 3, 6, PAL.void);
      p(2, 4, 11, 8, PAL.purple);
      p(13, 6, 2, 4, PAL.steel);
      p(3, 4, 3, 8, PAL.steelL);
      p(8, 4, 3, 8, PAL.steelL);
      p(3, 4, 3, 1, PAL.light);
      p(8, 4, 3, 1, PAL.light);
      p(6, 7, 2, 2, PAL.pink);
      p(0, 5, 2, 2, PAL.orange);
      p(0, 9, 2, 2, PAL.orange);
    },
  },
};

/** Dessine un sprite dans un canvas HTML (icônes de l'interface). */
export function spriteToCanvas(key: string, scale = 3): HTMLCanvasElement {
  const def = SPRITES[key];
  const canvas = document.createElement('canvas');
  canvas.width = def.w * scale;
  canvas.height = def.h * scale;
  const ctx = canvas.getContext('2d')!;
  def.draw((x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
  });
  return canvas;
}
