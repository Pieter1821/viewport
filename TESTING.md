# How Viewport is tested

Run everything before a release:

```sh
pnpm check          # licences, types, unit tests, browser tests, production build
```

On a computer where port 5199 is already in use: `E2E_PORT=5211 pnpm check`.

## Levels

| Level | What it proves | Where |
| --- | --- | --- |
| Unit | The engine: model, layout, undo, export, publishing, quality checks | `packages/engine/test` |
| Contract | The command line and the MCP server, as Claude Code or Codex would use them | `packages/cli/test` |
| Browser | The editor and the published pages in a real browser, with mouse and keyboard | `apps/web/e2e` |

## Release journeys (`apps/web/e2e/journeys.spec.ts`)

Each journey must finish with no error in the browser console.

### Every starting point

For **website, social post, presentation, client document, 3D scroll story and blank page**:

1. Pick it on the start screen.
2. Change something in it.
3. Preview at desktop (1440), tablet (834) and phone (390) widths: no sideways scrolling, and the
   words of the design are there.
4. Publish, and get the right thing for what was made (below).
5. Make a client review page.
6. Export PNG and SVG.
7. Reload: the work is still there.

| Starting point | Publish gives | Extra check |
| --- | --- | --- |
| Website, blank page | A website with phone and tablet layouts; several pages come as a zip | `website.spec.ts`: a second page, menu links, and a form whose message arrives |
| Social post | A PNG picture | |
| Presentation | A slideshow | Arrow keys and buttons move; prints as three pages |
| Client document | A sheet ready to print | Prints as one A4 page |
| 3D scroll story | A 3D page | |

### Not lost by accident

- Keys pressed behind a dialog change nothing.
- Dev mode cannot move or delete layers.
- Ctrl+S saves, also while typing.
- Opening a file asks before replacing unsaved work.

### Every tool

On a blank page, using only the mouse and keyboard:

- Tools: Move, Frame, Rectangle, Ellipse, Text, Hand.
- Editing: move, resize, nudge, duplicate, copy and paste, group and ungroup, align, order, opacity,
  hide, lock, delete, undo and redo.
- Panels: layers (rename), pages (add), position, fill, auto layout.
- Components: insert, make reusable, place a copy.
- Modes: Dev shows CSS; Prototype links two screens and plays them.
- Menu: save a copy, shortcuts, appearance, licences.

## Covered by focused tests

Snapping (`snap`), shortcuts (`shortcuts`), animation (`animate`), 3D tilt (`tilt`), states and
working components (`states`), dark mode (`dark`), phone and tablet layouts (`responsive`), icons
(`icons`), logos and pictures (`components`), reusable components (`own`), saving to a file (`topbar`).

## Checked by hand before a release

These cannot be judged by a test:

- The published site looks right: compare it with the canvas at all three widths.
- Safari and Firefox (the automated run uses Edge or Chromium).
- A real phone: menus, taps and form fields.
- A screen reader pass over one published site.
- Claude Code and Codex each build a site from the same brief.
- A form sent through your real form service, and from a real email app.
