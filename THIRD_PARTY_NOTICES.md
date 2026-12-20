# Third-party notices — 星列 SEIRETSU

This project bundles the following third-party works. All are used under
licenses that permit commercial distribution. Nothing here is a placeholder:
each file listed is shipped in `public/`.

## Audio

**Ancient Rite** — Kevin MacLeod
- File: `public/audio/procession.mp3` (ambient music bed, looped under the
  generative score)
- Source: FreePD, https://freepd.com
- License: CC0 1.0 Universal (public domain dedication)
- See `public/audio/LICENSE.txt`.

All other sound is synthesized at runtime by `src/audio/engine.js`,
`src/audio/sfx.js` and `src/audio/music.js` using the Web Audio API
(oscillators, filtered noise, convolution reverb). No sample packs are used.

## Typography

All fonts are subset to the glyphs used by the game and served as WOFF2 from
`public/fonts/`. The full SIL Open Font License 1.1 text is bundled at
`public/fonts/OFL.txt`.

- **Shippori Mincho** — FONTDASU / Shippori Mincho Project Authors (OFL 1.1)
- **Zen Kaku Gothic New** — Yoshimichi Ohira (OFL 1.1)
- **Sora** — Jonathan Pinhorn (OFL 1.1)
- **Cormorant Garamond** — Christian Thalmann, Catharsis Fonts (OFL 1.1)

## Rendering

**three.js** — Copyright © 2010-2026 three.js authors
- License: MIT — https://github.com/mrdoob/three.js/blob/dev/LICENSE
- Used for WebGL2 rendering, post-processing and addon geometry utilities.

## Code & art

Game code, shaders, procedural textures, gate/shrine geometry, UI and icon are
original work created for this project. The PNG app icons are rasterized from
`public/icons/icon.svg`.

© 2026 SEIRETSU STUDIO
