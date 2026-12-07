# Write a reader's guide to Code IR

**Priority:** P3
**Status:** wip

## Problem

The [README](../README.md) follows implementation slices. A reader tracing a
single function has to reconstruct the contract of each pass across slices.

## Proposal

Start at [the IR README](../README.md) and link to a guide under
`fjs/ir/guide/`. Keep the slice history available. Use the implementation
and its proofs for current behavior. Link to [design notes](../../../doc/sasha-gil/ir/README.md)
for rationale and label proposals explicitly.

## Tasks

Each numbered item gets its own PR and review link. Stack each change on
the previous branch until it lands. Check off the corresponding item there.

1. [x] **Mental model.** Map normalized FAST, Code IR and WASM. Explain
   who constructs, checks and consumes a module, distinguish L0 from L1,
   and point readers to the right entry point for each question.
2. [x] **Representation.** Walk a small module from declarations to a
   function body. Index the type and term variants in [types.ts](../types.ts)
   by purpose. Show how names resolve and what checking adds to the data.
3. [ ] **Semantics.** Trace a branch, a loop and a call. Show which facts
   survive a join, how ownership changes at last use, and where an invalid
   program is refused. Pair each rule with a checker or lifetime proof.
4. [ ] **Compilation.** Follow the actual driver through lowering, checking,
   inlining, lifetime handling and emission. Record inputs, outputs and
   optional paths. Explain how values cross the WASM boundary and where
   target restrictions enter.
5. [ ] **Worked examples.** Trace a scalar function and a function using
   a managed value from existing proofs. Show intermediate forms and
   observable results, then change one input to explain a diagnostic.
   Verify the reading path from the README and retire this plan.

## Review criteria

For each chapter, verify links and examples against the branch under
review. Identify the pass that enforces each invariant and distinguish
what hand-written IR can express from what lowering produces. Recheck
claims affected by concurrent IR work before landing.

When the walkthrough exposes a possible simplification or defect, check
existing issues and PRs, bring the evidence to the owner and propose a
separate change. Keep the guide accurate for the code that has landed.
