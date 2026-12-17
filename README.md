# Void Bastion

Tower defense spatial en pixel art, jouable dans le navigateur (PC et mobile).
Chaque partie se joue sur un secteur généré à partir d'une seed ; le défi du jour est le même pour tout le monde.

**Version actuelle : prototype v0.1.** 10 vagues, 7 tourelles, 3 ennemis, carte procédurale.

## Démarrer en local

Il faut Node.js 20 ou plus récent.

```bash
npm install
npm run dev      # serveur de développement sur http://localhost:5173
npm test         # tests de la logique (src/core)
npm run build    # build de production dans dist/
```

En mode développement, la console du navigateur donne accès à `vb.session` (état de la partie) pour déboguer.

## Publier sur GitHub Pages

1. Crée un dépôt sur GitHub et pousse ce dossier sur la branche `main`.
2. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Chaque push sur `main` lance `.github/workflows/deploy.yml` : tests, build, puis publication.
4. Le jeu est en ligne sur `https://<ton-compte>.github.io/<nom-du-depot>/`.

Le build utilise des chemins relatifs (`base: './'` dans `vite.config.ts`), donc le nom du dépôt n'a pas d'importance.

## Lien vers une seed

`https://<ton-compte>.github.io/<nom-du-depot>/?seed=nebula42` pré-remplit la seed dans le menu.

## Organisation du code

```
src/
├─ core/          logique pure, sans Phaser (testée avec Vitest)
│  ├─ rng.ts          générateur déterministe (mulberry32) et seeds
│  ├─ mapgen.ts       génération de la carte
│  ├─ simulation.ts   règles du jeu, pas fixe de 1/60 s
│  └─ types.ts
├─ data/          équilibrage en JSON (tourelles, ennemis, vagues)
├─ art/sprites.ts sprites pixel art dessinés en code
├─ scenes/        scènes Phaser : chargement des textures, affichage de la partie
├─ ui/            interface HTML : HUD, barre des tourelles, panneaux, scores locaux
├─ session.ts     état partagé entre la scène et l'interface
└─ main.ts        démarrage, mise à l'échelle, menu
tests/            tests Vitest + bot qui joue seul pour vérifier l'équilibrage
```

**Règle d'or :** aucune règle du jeu dans `scenes/` ou `ui/`. Tout passe par `Simulation`, qui ne dépend ni du temps réel ni de `Math.random()`. C'est ce qui permettra plus tard les replays et la vérification des scores du classement.

## Modifier l'équilibrage

Les valeurs sont dans `src/data/*.json`. Après une modification, `npm test` lance un bot qui joue 6 seeds :
le test échoue si un bon joueur ne gagne plus, ou si un joueur inefficace gagne trop souvent.

## Commandes

| Action | PC | Mobile |
| --- | --- | --- |
| Choisir une tourelle | Clic ou touches 1 à 7 | Tap sur la barre |
| Construire | Clic sur une case libre | Tap sur la case, puis « Construire » (ou second tap) |
| Améliorer, vendre, cibler | Clic sur la tourelle (U pour améliorer) | Tap sur la tourelle |
| Annuler | Échap ou clic droit | Tap hors de la grille |
| Lancer la vague | Espace | Bouton « Lancer la vague » |
| Vitesse ×1 / ×2 | F | Bouton ×1 |
| Pause | P | Bouton pause |
