# ADA Studios intro (reusable)

The studio intro used by ADA Studios games: green pixel text types
"> ADA STUDIOS / PRESENTS", the player taps, and the Alien Dimension Arcade
badge appears with lightning and thunder. No dependencies, any screen size,
portrait or landscape.

## Use it in a game

From this site (no copy needed):

```js
import { playAdaIntro } from 'https://achallakiran.github.io/F1/modules/ada-intro/ada-intro.js';

await playAdaIntro({
  onTap: () => mySound.unlock(),   // runs inside the tap, so game audio can start on phones
});
showTitleScreen();
```

Or copy this folder into the game and import `./modules/ada-intro/ada-intro.js`.
Without modules: `<script type="module" src=".../ada-intro.js"></script>` then
`window.AdaIntro.play({ onComplete })`.

## Options

| option | default | what it does |
| --- | --- | --- |
| `host` | `document.body` | element the full-screen overlay is added to |
| `sound` | `true` | zap and thunder sounds |
| `line1`, `line2` | `'> ADA STUDIOS'`, `'  PRESENTS'` | the typed lines |
| `prompt` | `'[ TAP TO CONTINUE ]'` | the pulsing hint |
| `waitForTap` | `true` | `false` plays the badge without a tap (silent on phones) |
| `onTap` | – | called inside the tap gesture (unlock your audio here) |
| `onComplete` | – | called when the intro ends (the promise also resolves) |
| `skippable` | `true` | a tap during the badge ends it early |

Files: `ada-intro.js`, `ada-badge.jpg`, `ada-pixel.ttf` (keep them together).
Demo: `demo.html`.
