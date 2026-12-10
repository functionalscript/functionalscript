# Extend the Code IR reader's guide

**Priority:** P3
**Status:** wip

The [guide](../guide/README.md) serves technically literate programmers,
including visitors without compiler or runtime expertise. Explain the
problem before the mechanism and define unfamiliar terms on first use.

Treat Code IR as a general-purpose low-level typed IR, with FunctionalScript
as its first major application. Distinguish the IR itself, its WASM target,
and the FJS lowering and runtime. Do not imply that other frontends or
resource policies are already supported.

## Tasks

- [x] G1: correct brands, refinement, literal emission and layout.
- [x] G2: explain the general IR's types, carriers and resource contracts
  with examples independent of FJS.
- [x] G3: explain runtime composition through String, without cataloging
  the evolving runtime decomposition.
- [x] G4: explain proof layers and their limits, including the difference
  between observed calls and declared imports.
- [x] G5: explain host crossing and recovery, coordinated with the no-Rust
  boundary inventory. Distinguish implemented behavior from proposals.

- [ ] G6: final editorial pass for terminology, reading order and links.

Use current implementation and existing proofs as evidence. Link design
notes for rationale; keep future work in TODOs. Each chapter should have a
concrete reading path and avoid repeating the other chapters. Do not
change the IR or runtime to fit the guide.
