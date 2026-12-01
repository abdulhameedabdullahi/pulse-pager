# Tech

## Stack
- Vite + React + TypeScript in strict mode.
- Vitest for tests, with jsdom and Testing Library for UI tests.
- fast-check for property tests, at least 100 runs per property (set globally in `src/test-utils/setup.ts`).
- idb for IndexedDB storage; fake-indexeddb in tests.
- vite-plugin-pwa with `registerType: 'prompt'` (the user chooses when to update).
- No backend. No AI calls. No API keys or secrets anywhere in the repo.

## Layout
- `src/domain`: pure message rules.
- `src/storage`: IndexedDB persistence.
- `src/transport`: simulated transport between browser tabs.
- `src/ui`: React components.
- `src/test-utils`: test setup and fast-check arbitraries.

## Domain rules
- The domain layer is pure: no clock, no randomness, no DOM, no storage, no timers.
- Ids and timestamps are passed in as arguments. Never call `Date.now`, `new Date()` or `Math.random` in `src/domain`.
- Domain functions return `Result<T>` with an error code. They never throw.
- Domain functions never mutate their inputs.
- Side effects (time, ids, storage, network) live in storage, transport and ui, and call into the domain.

## Scripts
- `npm run dev`, `npm run build`, `npm run typecheck`, `npm test`.
- A hook runs the `src/domain` tests after file edits (`scripts/domain-tests-hook.mjs`).
