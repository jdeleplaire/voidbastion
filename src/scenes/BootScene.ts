import Phaser from 'phaser';
import { SPRITES } from '../art/sprites';

const hex = (c: string) => parseInt(c.slice(1), 16);

/** Crée toutes les textures à partir des sprites dessinés en code. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    for (const [key, def] of Object.entries(SPRITES)) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      def.draw((x, y, w, h, color) => {
        g.fillStyle(hex(color), 1);
        g.fillRect(x, y, w, h);
      });
      g.generateTexture(key, def.w, def.h);
      g.destroy();
    }
    this.game.events.emit('textures-ready');
  }
}
