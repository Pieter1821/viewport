# Licensing policy

Viewport is Apache-2.0 and free. Nothing goes in that would later need a subscription, a
commercial licence or permission to redistribute.

## Code

Allowed: MIT, ISC, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD.
Excluded by default: paid-only, non-commercial, unverified, restricted redistribution, GPL and AGPL.

`pnpm licences` checks every shipped dependency and runs in CI. The web build writes their copyright
and licence notices to `/licences.txt`, so they travel with the site.

Exceptions, each for one package:

| Package | Licence | Why |
| --- | --- | --- |
| `@fontsource-variable/inter` | OFL-1.1 | The Inter typeface. OFL is free to bundle and ship; the font may not be sold on its own. |
| `@resvg/resvg-wasm` | MPL-2.0 | Renders PNGs in the command line tool. Used unchanged; MPL only asks that changes to its own files be published. |

Not used, on purpose: GSAP (its licence bars no-code animation builders without permission) and
Preline (its terms restrict use in competing products).

## Icons

The whole Lucide set (ISC) is bundled with the app through lucide-static and works offline.
Icon search only offers collections licensed MIT, ISC, Apache-2.0, BSD or CC0, so nothing needs a
visible credit. Each icon keeps its collection, author, licence and licence address in the document,
and exported pages list them in an HTML comment. Searching sends the words typed to
api.iconify.design; nothing else about the design is sent.

## Images and other media

Allowed: your own uploads, CC0, CC BY 4.0, and approved stock licences. Keep the creator, source
page, licence and credit line with every image. No stock service is connected yet.

The pictures in `apps/web/public/guide` are screenshots of Viewport. The bread in them was drawn by code for
this project and has no other source.
