# Licensing policy

Viewport is Apache-2.0 and free. Nothing goes in that would later need a subscription, a
commercial licence or permission to redistribute.

## Code

Allowed: MIT, ISC, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD.
Excluded by default: paid-only, non-commercial, unverified, restricted redistribution, GPL and AGPL.

`pnpm licences` checks every shipped dependency and runs in CI. The web build writes their copyright
and licence notices to `/licences.txt`, so they travel with the site.

Exceptions, each for a named package:

| Package | Licence | Why |
| --- | --- | --- |
| `@fontsource-variable/…` | OFL-1.1 | The typefaces Antonio, Caveat, DM Sans, Inter, JetBrains Mono, Lora, Manrope, Outfit, Playfair Display and Space Grotesk. OFL is free to bundle and ship, also inside a published page; a font may not be sold on its own. Each page names its fonts and their licence in an HTML comment. |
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

The photographs in the example bakery (`apps/web/public/example`) are all CC0 1.0, so they need no credit. They
were cropped and made smaller. Each also carries its source inside the design file.

| Photograph | By | From |
| --- | --- | --- |
| hero | Not named | [rawpixel](https://www.rawpixel.com/image/5919792/photo-image-background-public-domain-food) |
| sourdough | Not named | [rawpixel](https://www.rawpixel.com/image/5926861/photo-image-public-domain-food-free) |
| croissant | Herry Wibisono (herryway) | [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=45733817) |
| tart | Not named | [rawpixel](https://www.rawpixel.com/image/5904397/free-fruit-tart-image-public-domain-cc0-photo) |
| buns | Not named | [rawpixel](https://www.rawpixel.com/image/6021059/photo-image-public-domain-food-free) |
| cake | Not named | [rawpixel](https://www.rawpixel.com/image/5905356/photo-image-background-public-domain-food) |
| chocolate | Not named | [rawpixel](https://www.rawpixel.com/image/5906755/photo-image-public-domain-food-chocolate) |
| baguette | Not named | [rawpixel](https://www.rawpixel.com/image/5917689/image-public-domain-food-free) |
| scroll | Snufkin | [StockSnap](https://stocksnap.io/photo/cinnamon-roll-Z60VG68WD0) |
| seeded | Not named | [rawpixel](https://www.rawpixel.com/image/5907289/photo-image-public-domain-food-free) |
| dough | Matt Bango | [StockSnap](https://stocksnap.io/photo/homemade-bread-F2ICILB1GL) |
| crumb | Not named | [rawpixel](https://www.rawpixel.com/image/5970855/baguette-bread) |
| slice | Not named | [rawpixel](https://www.rawpixel.com/image/5924587/photo-image-background-public-domain-table) |
