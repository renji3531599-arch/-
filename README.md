# 星列 — SEIRETSU: ASTRAL PROCESSION

A single-page, touch-first gate-runner about leading a procession of star spirits
through shrine gates and multiplying them from a handful into a sky-filling
swarm. Built with WebGL2 (three.js), procedural shaders, procedural audio and a
hand-tuned CSS interface. Installs as a PWA and plays offline.

```
星霊を導き、桁を超えて天頂へ。
Guide the star spirits, break past the orders of magnitude, reach the zenith.
```

## Play

- **Steer**: drag anywhere on the lower screen (or `←` `→` / `A` `D`). The swarm
  follows your hand with a spring; there is no lane snapping.
- **Gates**: each row holds two shrine gates. Passing through one multiplies the
  crowd (`×2`, `+50%`), grants stardust, builds 星脈 resonance, or grants a shield.
  Curses (深淵) shrink the crowd but pay stardust.
- ** Resonance → 星狂 (fever)**: five resonance marks ignite fever; every gate's
  effect is doubled for 7.5 s.
- **64 rows → 天頂門**: survive the full causeway and the zenith gate multiplies
  the crowd by 120–180× before the run is scored.
- **Progression**: 星屑 buys permanent upgrades (星の器), 星冠 from prestige
  (輪廻) unlocks constellations and deeper domains, and 星域 (5 biomes) unlock
  from best-crowd records. Everything autosaves locally; offline time earns a
  星の余滴 gift.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # → dist/
npm run preview    # serve the production build
```

The build is a static site: deploy `dist/` anywhere (it uses relative asset
paths and a hash-free service worker scoped to `/`).

## What is inside

| Area | Detail |
| --- | --- |
| Renderer | WebGL2, HDR half-float target, custom bloom (threshold/knee), ACES + split-tone grade, radial speed smear, grain, chromatic aberration, vignette |
| World | Procedural causeway shader (stone grain, inlaid stars, edge light, depth fog), torii gate geometry merged into shared buffers, instanced monolith ridges, additive nebula planes, 2 600-star sky, shrine arches, zenith gate |
| Crowd | 5 200 GPU points in one draw call, custom vertex shader (orbits, comet tail, pulse, fever heat, lantern motes) plus floor light pool and crown shards |
| Audio | Web Audio graph with generated 92 BPM score (pads, arpeggio, taiko, shimmer), convolution reverb, synthesized SFX layers, CC0 ambient bed, duck/fade state machine |
| UI | No framework. CSS grid/flex design system, canvas-free icons, elastic motion, sheet system, HUD damping, virtualized number formatting (万/億/兆 … 無量大数) |
| Persistence | `localStorage` save, schema versioning, offline grant, achievements, daily gift, autosave on visibility change |
| PWA | Manifest, maskable icons, offline service worker (network-first shell, stale-while-revalidate assets) |

## Assets & licenses

- Music: **Ancient Rite** — Kevin MacLeod (FreePD, CC0 1.0) —
  `public/audio/procession.mp3`
- Fonts: Shippori Mincho, Zen Kaku Gothic New, Sora, Cormorant Garamond
  (SIL OFL 1.1), subset to WOFF2; full license in `public/fonts/OFL.txt`
- three.js — MIT
- All shaders, geometry, textures, SFX and the app icon are original.

See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for the full text.

## Source map

```
src/
  core/       log-space numbers (bignum), number formatting, rng/damping
  data/       tuning constants, save schema, derived stats & progression
  game/       world renderer + post FX, backdrop, causeway, swarm, gates,
              particles, zenith sequence, input, run simulation
  audio/      Web Audio core, generated score, SFX, facade
  ui/         DOM UI controller, haptics, design system CSS
  main.js     app state machine, RAF loop, economy wiring, quality scaler
tools/        font subsetting script
public/       fonts, music, icons, manifest, service worker
```

## Performance notes

- The renderer targets 60 fps and adapts pixel ratio between 0.7× and 1.75× of
  device DPR using a rolling frame-time budget; quality can also be forced in
  settings.
- Gates are pooled; all shrine frames share merged geometry and one stone
  material. The crowd, sky, dust and nebula are single draw calls.
- Shaders avoid loops over textures; the nebula fbm is 3 octaves, the portal
  curtain 3 octaves, and the bloom is a two-pass separable blur.

## Controls & accessibility

- Pointer/touch, keyboard arrows, mouse drag. `Esc` pauses.
- `prefers-reduced-motion` disables shake/flash-heavy flourishes; haptics and
  screen shake can also be turned off in settings.
- Portrait, landscape and desktop layouts are first-class; the page never
  scrolls, zooms or selects text.
