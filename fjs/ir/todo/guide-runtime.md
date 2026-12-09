# Extend the Code IR reader's guide

**Priority:** P3
**Status:** wip

The [guide](../guide/README.md) explains the compiler pipeline. Bring its
existing chapters up to date and explain the runtime without turning the
guide into a second roadmap.

## Tasks

- [ ] G1: correct brands, refinement, literal emission and layout.
- [ ] G2: explain value representations, carriers and ownership.
- [ ] G3: explain runtime composition, memory and heap.
- [ ] G4: explain proof layers and their limits.
- [ ] G5: explain host crossing and recovery, coordinated with the no-Rust
  boundary inventory. Distinguish implemented behavior from proposals.

Use current implementation and existing proofs as evidence. Link design
notes for rationale; keep future work in TODOs. Each chapter should have a
concrete reading path and avoid repeating the other chapters.
