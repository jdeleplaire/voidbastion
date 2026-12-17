import { spriteToCanvas } from '../art/sprites';
import { MAX_LEVEL, TOWERS, TOWER_ORDER } from '../core/simulation';
import type { BuildCheck } from '../core/simulation';
import type { Cell, SimEvent, TargetPriority, TowerType } from '../core/types';
import type { GameHooks } from '../scenes/GameScene';
import type { Session } from '../session';
import { recordScore } from './storage';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const PRIORITY_LABEL: Record<TargetPriority, string> = {
  first: 'Premier',
  last: 'Dernier',
  strong: 'Plus fort',
  close: 'Plus proche',
};

const BUILD_ERRORS: Record<BuildCheck, string> = {
  ok: '',
  'not-buildable': 'Impossible de construire ici.',
  occupied: 'Il y a déjà une tourelle ici.',
  credits: 'Pas assez de crédits.',
  phase: 'La partie est terminée.',
};

export interface UiActions {
  buildAt(tile: Cell): void;
  restart(): void;
  backToMenu(): void;
}

/** Interface HTML par-dessus le canvas : HUD, barre des tourelles, panneau, messages. */
export class GameUI implements GameHooks {
  private session: Session | null = null;
  private panelKey = '';
  private barKey = '';
  private hudKey = '';
  private toastTimer = 0;

  private hud = {
    core: $('hud-core'),
    credits: $('hud-credits'),
    wave: $('hud-wave'),
    seed: $('hud-seed'),
  };
  private speedBtn = $<HTMLButtonElement>('btn-speed');
  private pauseBtn = $<HTMLButtonElement>('btn-pause');
  private waveBtn = $<HTMLButtonElement>('btn-wave');
  private panel = $('panel');
  private toast = $('toast');
  private towerBar = $('tower-buttons');
  private towerButtons = new Map<TowerType, HTMLButtonElement>();

  constructor(private actions: UiActions) {
    TOWER_ORDER.forEach((type, i) => {
      const def = TOWERS[type];
      const btn = document.createElement('button');
      btn.className = 'tower-btn';
      btn.title = `${def.name} (${i + 1}) : ${def.description}`;
      btn.append(spriteToCanvas(type, 2));
      const cost = document.createElement('span');
      cost.className = 'cost';
      cost.textContent = `${def.cost}`;
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = `${i + 1}`;
      btn.append(cost, key);
      btn.addEventListener('click', () => this.selectTower(type));
      this.towerBar.append(btn);
      this.towerButtons.set(type, btn);
    });

    this.waveBtn.addEventListener('click', () => this.session?.sim.startWave());
    this.speedBtn.addEventListener('click', () => this.toggleSpeed());
    this.pauseBtn.addEventListener('click', () => this.togglePause());
    this.panel.addEventListener('click', (e) => this.onPanelClick(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  setSession(session: Session): void {
    this.session = session;
    this.panelKey = this.barKey = this.hudKey = '';
    this.hud.seed.textContent = session.mode === 'daily' ? `Défi du jour · ${session.seed}` : `Seed · ${session.seed}`;
    $('gameover').hidden = true;
  }

  // ---------- Actions ----------

  private selectTower(type: TowerType): void {
    const s = this.session;
    if (!s || !s.running) return;
    if (s.selection.kind === 'build' && s.selection.tower === type) {
      s.selection = { kind: 'none' };
      return;
    }
    if (s.sim.credits < TOWERS[type].cost) {
      this.showToast(BUILD_ERRORS.credits);
      return;
    }
    s.selection = { kind: 'build', tower: type, tile: null };
    this.showToast(`${TOWERS[type].name} : choisis une case libre`);
  }

  private toggleSpeed(): void {
    if (!this.session) return;
    this.session.speed = this.session.speed === 1 ? 2 : 1;
  }

  private togglePause(): void {
    if (!this.session) return;
    this.session.paused = !this.session.paused;
  }

  private onKey(e: KeyboardEvent): void {
    const s = this.session;
    if (!s || !s.running || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const n = Number(e.key);
    if (n >= 1 && n <= TOWER_ORDER.length) {
      this.selectTower(TOWER_ORDER[n - 1]);
    } else if (e.code === 'Space') {
      e.preventDefault();
      s.sim.startWave();
    } else if (e.key === 'f' || e.key === 'F') {
      this.toggleSpeed();
    } else if (e.key === 'p' || e.key === 'P') {
      this.togglePause();
    } else if (e.key === 'Escape') {
      s.selection = { kind: 'none' };
    } else if ((e.key === 'u' || e.key === 'U') && s.selection.kind === 'tower') {
      s.sim.upgrade(s.selection.id);
    }
  }

  private onPanelClick(e: MouseEvent): void {
    const s = this.session;
    const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
    if (!s || !action) return;
    const sel = s.selection;
    switch (action) {
      case 'confirm-build':
        if (sel.kind === 'build' && sel.tile) this.actions.buildAt(sel.tile);
        break;
      case 'close':
        s.selection = { kind: 'none' };
        break;
      case 'upgrade':
        if (sel.kind === 'tower' && !s.sim.upgrade(sel.id)) this.showToast(BUILD_ERRORS.credits);
        break;
      case 'priority':
        if (sel.kind === 'tower') s.sim.cyclePriority(sel.id);
        break;
      case 'sell':
        if (sel.kind === 'tower') {
          s.sim.sell(sel.id);
          s.selection = { kind: 'none' };
        }
        break;
    }
  }

  // ---------- Hooks de la scène ----------

  buildFailed(reason: BuildCheck): void {
    if (reason !== 'ok') this.showToast(BUILD_ERRORS[reason]);
  }

  onEvent(e: SimEvent): void {
    if (e.type === 'waveStart') this.showToast(`Vague ${e.wave}`);
    if (e.type === 'waveEnd') this.showToast(`Vague tenue : +${e.bonus} crédits`);
    if (e.type === 'gameOver') this.showGameOver(e.won);
  }

  update(): void {
    const s = this.session;
    if (!s) return;
    const sim = s.sim;

    const hudKey = `${sim.coreHp}|${sim.credits}|${sim.wave}|${sim.phase}|${s.speed}|${s.paused}|${Math.ceil(sim.prepTimer ?? -1)}`;
    if (hudKey !== this.hudKey) {
      this.hudKey = hudKey;
      this.hud.core.textContent = `♥ ${sim.coreHp}`;
      this.hud.credits.textContent = `◆ ${sim.credits}`;
      this.hud.wave.textContent = `Vague ${Math.min(sim.wave, sim.totalWaves)}/${sim.totalWaves}`;
      this.speedBtn.textContent = s.speed === 1 ? '×1' : '×2';
      this.speedBtn.classList.toggle('active', s.speed === 2);
      this.pauseBtn.textContent = s.paused ? '▶' : '❚❚';
      this.pauseBtn.classList.toggle('active', s.paused);
      $('game').classList.toggle('paused', s.paused);

      if (sim.phase === 'prep') {
        this.waveBtn.disabled = false;
        const timer = sim.prepTimer !== null ? ` · ${Math.ceil(sim.prepTimer)} s` : '';
        this.waveBtn.textContent = `Lancer la vague ${sim.wave}${timer}`;
      } else {
        this.waveBtn.disabled = true;
        this.waveBtn.textContent = sim.phase === 'wave' ? 'Vague en cours…' : 'Partie terminée';
      }
    }

    const sel = s.selection;
    const barKey = `${sim.credits}|${sel.kind === 'build' ? sel.tower : ''}`;
    if (barKey !== this.barKey) {
      this.barKey = barKey;
      for (const [type, btn] of this.towerButtons) {
        btn.classList.toggle('selected', sel.kind === 'build' && sel.tower === type);
        btn.classList.toggle('too-expensive', sim.credits < TOWERS[type].cost);
      }
    }

    this.renderPanel();
  }

  // ---------- Panneau contextuel ----------

  private renderPanel(): void {
    const s = this.session!;
    const sim = s.sim;
    const sel = s.selection;
    let key = 'none';
    let html = '';

    let tileX = -1;
    if (sel.kind === 'build' && sel.tile) {
      // Panneau seulement au tactile, quand une case attend confirmation.
      const def = TOWERS[sel.tower];
      tileX = sel.tile.x;
      key = `build|${sel.tower}|${sel.tile.x},${sel.tile.y}`;
      html = `
        <div class="panel-title">${def.name} <span class="muted">· ${def.cost} ◆</span></div>
        <p>${def.description}</p>
        <div class="panel-actions">
          <button data-action="confirm-build" class="primary">Construire</button>
          <button data-action="close">Annuler</button>
        </div>`;
    } else if (sel.kind === 'tower') {
      const t = sim.towers.find((tw) => tw.id === sel.id);
      if (t) {
        const def = TOWERS[t.type];
        const st = sim.towerStats(t);
        tileX = t.x;
        const upCost = sim.upgradeCost(t);
        const onDeposit = sim.map.tiles[t.y][t.x] === 'deposit';
        const onNebula = sim.map.tiles[t.y][t.x] === 'nebula';
        key = `tower|${t.id}|${t.level}|${t.priority}|${t.kills}|${sim.credits >= (upCost ?? Infinity)}|${st.boost}|${sim.towers.length}`;
        const isRelay = def.attack === 'aura';
        const dmg =
          def.attack === 'beam'
            ? `Dégâts ${st.damage.toFixed(0)}/s (jusqu'à ×${def.rampMax})`
            : def.attack === 'chain'
              ? `Dégâts ${st.damage.toFixed(0)} (${(def.chains ?? 3) + 1} cibles)`
              : isRelay
                ? `Bonus +${Math.round(sim.relayBuff(t) * 100)} % · ${sim.boostedBy(t).length} tourelle(s)`
                : `Dégâts ${st.damage.toFixed(0)}`;
        html = `
          <div class="panel-title">${def.name} <span class="muted">· niv. ${t.level}/${MAX_LEVEL}</span>
            <button class="icon" data-action="close" aria-label="Fermer">×</button></div>
          <div class="panel-stats">
            <span>${dmg}</span>${isRelay ? '' : `<span>Portée ${st.range.toFixed(1)}</span><span>Éliminations ${t.kills}</span>`}
          </div>
          ${onDeposit ? '<p class="muted">Sur gisement : +1 crédit par élimination.</p>' : ''}
          ${st.boost > 0 ? `<p class="muted">Amplifiée par un relais : dégâts +${Math.round(st.boost * 100)} %.</p>` : ''}
          ${onNebula ? '<p class="muted">Dans une nébuleuse : portée -25 %.</p>' : ''}
          <div class="panel-actions">
            ${
              upCost !== null
                ? `<button data-action="upgrade" class="primary" ${sim.credits < upCost ? 'disabled' : ''}>Améliorer · ${upCost} ◆</button>`
                : '<button disabled>Niveau max</button>'
            }
            ${isRelay ? '' : `<button data-action="priority">Cible : ${PRIORITY_LABEL[t.priority]}</button>`}
            <button data-action="sell">Vendre · +${sim.sellValue(t)} ◆</button>
          </div>`;
      }
    }

    if (key === this.panelKey) return;
    this.panelKey = key;
    this.panel.innerHTML = html;
    this.panel.hidden = html === '';
    // Le panneau se place du côté opposé à la case concernée, pour ne pas la cacher.
    this.panel.classList.toggle('left', tileX >= sim.map.width / 2);
  }

  // ---------- Messages ----------

  showToast(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('visible'), 1800);
  }

  private showGameOver(won: boolean): void {
    const s = this.session!;
    const sim = s.sim;
    const score = sim.score();
    const best = recordScore(s.seed, score);
    const el = $('gameover');
    el.innerHTML = `
      <div class="card">
        <h2>${won ? 'Secteur sécurisé !' : 'Le noyau est tombé'}</h2>
        <p class="muted">${s.mode === 'daily' ? `Défi du jour · ${s.seed}` : `Seed · ${s.seed}`}</p>
        <div class="score">${score.toLocaleString('fr-FR')}</div>
        <ul class="stats">
          <li>Vagues tenues <b>${sim.wavesHeld}/${sim.totalWaves}</b></li>
          <li>Noyau <b>${sim.coreHp} PV</b></li>
          <li>Ennemis détruits <b>${sim.stats.kills}</b></li>
          <li>Meilleur score sur cette seed <b>${best.toLocaleString('fr-FR')}</b></li>
        </ul>
        <p class="muted small">Le classement en ligne arrive en version 0.2.</p>
        <div class="panel-actions center">
          <button class="primary" id="go-restart">Rejouer cette seed</button>
          <button id="go-share">Copier le lien</button>
          <button id="go-menu">Menu</button>
        </div>
      </div>`;
    el.hidden = false;
    $('go-restart').addEventListener('click', () => this.actions.restart());
    $('go-menu').addEventListener('click', () => this.actions.backToMenu());
    $('go-share').addEventListener('click', async () => {
      const url = new URL(window.location.href);
      url.search = `?seed=${encodeURIComponent(s.seed)}`;
      try {
        await navigator.clipboard.writeText(url.toString());
        this.showToast('Lien copié');
      } catch {
        this.showToast(url.toString());
      }
    });
  }
}

