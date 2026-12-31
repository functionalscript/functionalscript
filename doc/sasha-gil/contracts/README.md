# Contracts for FJS programs

Working notes on checking what an FJS function takes and answers, written
in its JSDoc as FJS functions (`@requires`, `@ensures`). This is option
P-A of [formal-verification.md](../ir/formal-verification.md#verifying-annotated-fjs-programs):
contracts that are run, as the step before any prover.

**State, 2026-12-28.** A prototype exists and was tried twice. Nothing of
it is on `main` except one fix it led to
([#5062](https://github.com/functionalscript/functionalscript/pull/5062),
`factorial` and `combination` in `fjs/types/bigint`). The code is on a
local branch and is kept whole in [sources-tool.md](./sources-tool.md) and
[sources-btree.md](./sources-btree.md), so these notes do not depend on
that branch. Nothing here is decided: the format and the next step wait
for a discussion with Sergey ([open questions](#open-questions)). No
translation to Lean has been started.

## Notes

| Note | Holds |
| --- | --- |
| [format.md](./format.md) | The tags, what a spec may say, how a module with specs is loaded and checked, how `tsc` checks the specs, and what the prototype does not do |
| [trial-small-modules.md](./trial-small-modules.md) | 2026-12-27: contracts on 18 functions of `bigint`, `sorted_list` and `range_map`; three findings, one of them the bug fixed by #5062 |
| [btree.md](./btree.md) | 2026-12-28: contracts on every function of the B-tree, 24 functions and 61 specs, checked on all trees of up to three levels; what that establishes and what it does not |
| [nan-keys.md](./nan-keys.md) | 2026-12-30: `NaN` as a key of an ordered map: what it breaks, why the code stays as it is, and the two ways to state a contract |
| [lean-input.md](./lean-input.md) | Which form of a program a translation to Lean should read: EDAG, FAST or IR. A recommendation, not a decision |
| [sources-tool.md](./sources-tool.md) | The prototype's code: the reader of the tags, the load hook, the runner and the demo page |
| [sources-btree.md](./sources-btree.md) | The B-tree's specs, its enumerated inputs, and the tags added to each function |

## Results in short

| | Small modules | B-tree |
| --- | --- | --- |
| Functions with contracts | 18 | 24, internal ones included |
| Specs | not counted | 61 |
| Checked calls on enumerated inputs | up to 16,562 per function | 819,379 |
| Broken contracts | `bigint` at 0 (fixed), one missing precondition of `range_map.merge` | none |
| Mutations caught by contracts / by the existing proofs | 22 / 22 of 24 (the other 2 change no behaviour) | 48 / 47 of 48 |
| Cost on the existing proofs | `fjs/types` 3.6 s to 4.7 s | `btree` 0.9 s to 6.6 s, `ebnf` 1.6 s to 205 s |

## Open questions

1. **The format.** `@ensures {parameters => answer => condition}` and
   `@spec { names } from './spec.f.js'` were chosen while building and
   nobody approved them ([format.md](./format.md#choices-made-while-building)).
   This is decision P1 of formal-verification.md.
2. **Refusals.** A module that promises to throw on a wrong input has no
   tag to say so; a proof of that throw reads as a broken `@requires`
   ([btree.md](./btree.md#what-came-up)).
3. **What a callback answered.** An `@ensures` cannot name the value a
   callback returned during the call, so some promises of higher-order
   functions cannot be written.
4. **Where to run.** Enumerated inputs are cheap enough for CI. Contracts
   switched on under every proof are not.
5. **The next step.** A Lean pilot on the B-tree, where these contracts
   are the lemmas, or contracts on `ordered_map` and `map`, where the
   order of keys can be stated.
