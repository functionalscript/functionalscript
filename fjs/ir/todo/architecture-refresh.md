## Refresh IR architecture documentation

**Priority:** P1
**Status:** wip

The owner approved a documentation refresh on 2026-12-14. Current descriptions, approved direction, unfinished tasks and historical evidence must be distinguishable after NoRust.

### Checkpoint (2026-12-28)

The first refresh slice uses `main` at `2a49bd1e`. It updates the design
index and direction, labels the older coordination snapshot, reconciles
runtime-composition and narrow-string tasks, and records the open
[declared-shapes gates](../../../doc/sasha-gil/ir/declared-shapes-gates.md).
The source audit is not an implementation approval for steps 3–4.
The C/WASM milestone and lowering changes in #5089 and #5088 have
landed since that audit; the index was refreshed at `0a1160cb`. The host
contract and emission changes in #5084, the narrow default in #5128 and
the arena note in #5092 have landed too, and the narrow-string text was
updated for them at `0c594236` on 2026-12-31. A full guide and TODO audit remains open.

### Tasks

- [ ] Audit current documentation against an integrated baseline of the relevant open PRs; distinguish merged behavior from pending changes. The 2026-12-28 checkpoint records main and pending PRs separately; repeat after they land.
- [ ] Refresh the IR README, design-note index, direction and coordination roadmap. Record near-term goal B (runtime-independent generic IR and checked static composition) and long-term goal C (general resource ownership and typed storage).
- [ ] Refresh the host and runtime composition documentation and affected TODOs after the rename; coordinate with the active task owners.
- [ ] Check guide, lowering and module documentation for stale claims and links. Preserve dated research, measurements and decisions as historical evidence.

No production code changes. Do not duplicate V3 or PR stabilization work. Integrate relevant open PRs before substantive edits; preserve individual branch ownership and reviewable diffs.
