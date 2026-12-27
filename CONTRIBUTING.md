# Contributing

Thank you for helping. Small, focused pull requests are easiest to review.

## Workflow

1. Fork and branch from `main`: `feat/…`, `fix/…`, `perf/…` or `docs/…`.
2. Run `pnpm install`, then `pnpm hooks` once to check commit messages locally.
3. Make the change and add a test for it.
4. Run `pnpm typecheck`, `pnpm test` and `pnpm e2e`.
5. Open a pull request. CI must pass and a maintainer must approve before merge.

Nobody commits directly to `main`.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org): `feat(canvas): snap to guides`. The subject after the colon is at most 72 characters. CI checks every commit.

## Design rules

- Write labels a first-time user understands.
- Everything drag-and-drop does must also work with a click or the keyboard.
- Every change to a document goes through engine operations, so undo works.
- Treat document content as untrusted when you turn it into HTML or SVG.

## Code from elsewhere

Only contribute work you may license under Apache-2.0. Do not copy code or assets from other design tools.
