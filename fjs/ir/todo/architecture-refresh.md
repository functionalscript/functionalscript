## Refresh IR architecture documentation

**Priority:** P1
**Status:** wip

The owner approved a documentation refresh on 2026-12-14. Current descriptions, approved direction, unfinished tasks and historical evidence must be distinguishable after NoRust.

The 2026-12-28 refresh slice covers the current architecture checkpoint
and evidence for declared-shapes steps 3–4; no production code changes.

### Tasks

- [ ] Audit current documentation against an integrated baseline of the relevant open PRs; distinguish merged behavior from pending changes.
- [ ] Refresh the IR README, design-note index, direction and coordination roadmap. Record near-term goal B (runtime-independent generic IR and checked static composition) and long-term goal C (general resource ownership and typed storage).
- [ ] Refresh the host and runtime composition documentation and affected TODOs after the rename; coordinate with the active task owners.
- [ ] Check guide, lowering and module documentation for stale claims and links. Preserve dated research, measurements and decisions as historical evidence.

No production code changes. Do not duplicate V3 or PR stabilization work. Integrate relevant open PRs before substantive edits; preserve individual branch ownership and reviewable diffs.
