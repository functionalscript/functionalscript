# Which form of a program should a translation to Lean read

A recommendation of 2026-12-27, asked by Sasha: EDAG, FAST or IR. Checked
against main `d026c8e0`. Not decided, and no translation has been started.

**Recommendation: the first normalized FAST**, the answer of `tryNormalize`
in `fjs/js/ast/sugar`, before the program goes to EDAG.

| Form | For | Against |
| --- | --- | --- |
| First normalized FAST | Binding ids still map to source names and places (`origins` of the resolved module), so a Lean definition and an error can be named as the source names them. `let` and loop parameters are explicit, which is what a loop invariant attaches to. It is what a contract is written against: the function as its author sees it | Sugar is already removed, so a proof reads the normalized shape, not the source text |
| FAST after EDAG (`edag/to_fast`) | Shared and dead code is already dealt with | Ids are new, so the tie to names and places is lost, and a proof would follow the optimizer's output, which changes as the optimizer does |
| EDAG | A graph with sharing, good for equivalence checking | No statement order and no names; a poor match for `def`s that a person has to read. Its interpreters are useful to test the translator: run both and compare |
| IR | Types, ownership and layouts are explicit | It is the lowered program: runtime calls, reference counts, boxes. Right for proving the runtime and the NaN box, wrong for proving what an FJS function computes |

Two things hold for every form:

- **None of them has source types.** The types a Lean translation needs
  come from JSDoc through `tsc`, and have to be carried beside the program.
- **The specs are FJS too.** A `@requires` or `@ensures` is translated by
  the same path as the function, so the translator needs no second reader.

What a first pilot would take from the contract trials: the B-tree's
contracts are already stated as an induction would need them
([btree.md](./btree.md#what-it-means-for-lean)).
