# A callable representation independent of inlining

**Status:** proposed, for review by Sasha and ChatGPT (2026-12-15). Nothing here is decided or built.

Question (Sasha, via the compiler-through-WASM work of #4604 and #4613):
should every supported function have one well-defined callable
representation, whether or not the optimizer inlines it, so that inlining
is a semantics-preserving optimization and never the only way to call a
function?

Facts below are read at `integration/ir` with #4613 (87b01a50) unless a
line says otherwise. The witnesses are runnable: each names the program
that shows it.

## 1. What the program lowering does today

[`fjs/ir/from_fast/module.f.js`](../../../fjs/ir/from_fast/module.f.js),
in a program (a module lowered over L1):

| Function | Called | Read as a value |
| --- | --- | --- |
| Local, not recursive | inlined at each call; inlining is the only call path | `make_function` of its lifted code where it is defined, one value per definition |
| Local, recursive (#4613) | `Functions.call` of its value with an `#args` array; recursion reads `#self` | the same value |
| Module, not exported, not recursive | inlined at each call (slice 5) | shared constant `#vN`, made in `init` |
| Module, not exported, recursive | direct call of IR function `#hN` (#4059) | shared constant `#vN` (#4613) |
| Exported | its typed IR function | refused |
| Member of a group (mutual recursion), module or local | refused, even when only called | refused |

Every FAST function in a program already has lifted code
`#fN(#self, #args) -> any` ([`closuresOf`](../../../fjs/ir/from_fast/module.f.js),
[functions.md](./functions.md) choice 2 A), so a uniform entry exists.
What is not uniform is the call policy: for most functions the lowering
inlines because it has no other way to call, not because inlining pays.
A separate IR pass ([`fjs/ir/inline`](../../../fjs/ir/inline/module.f.js))
inlines calls of hinted IR functions; it is the optimizer the principle
asks for.

The Rust backend ([`fjs/rust/serializer`](../../../fjs/rust/serializer/module.f.js),
NaNVM's [`vm/function`](../../../nanvm/lib/src/vm/function/mod.rs)) already
has one representation: every function is `fn(_self: &Function, _args: Values)`;
a module function is a static descriptor; a closure is `Dynamic { group, index }`,
one shared frame per group with one entry per member; a member reaches a peer
by `Function::group_member(_self, i)`; identity is the address of the group's
entry, so no member holds another and there is no cycle.

## 2. Witnesses

| Witness | Shows | Where |
| --- | --- | --- |
| `even`/`odd` at module level, only called: `export const f = n => even(n)` | a group is refused even without a value read: `f: #c0: a function group as a value is not in this slice` | `compiler-wasm.mjs` on a one-file module |
| the same two as locals | `f: a function group as a value is not in this slice` | same |
| stable compiler FAST (87b01a50): 5,612 functions, 2,001 at module level; 200 call themselves (109 module, 91 local); 97 in 6 groups (87 module, 10 local); 142 rest parameters; at most 59 captures | groups are on the compiler's path, so this is the likely next function blocker once the helpers bind | `/tmp` scan of `toFast(resolve('fjs/stable.f.js'))`, method in #4604's report |
| `s = n => n === 0 ? 0 : 1 + s(n - 1)` as a local vs a module helper | through `Functions.call`, Node 26's default stack overflows between 2,000 and 5,000 levels; the direct `#hN` call still passes 5,000 | `closuresRun` with one added export, not committed |
| `export const g = a => a; export const f = a => g` | an export as a value is refused | #4604 report |
| #4613's two refusals `#c429`, `#c1677` | each needed its own special case (shared value for a recursive helper; closure call for a recursive local) | #4613 |

Not yet measured: how much code inlining every local call adds to the
compiler's module, and how much of the lowering's time it costs. Both are
needed before choosing.

## 3. Options

### A. Keep extending the policy with narrow fixes

- **Removes:** each limit as it is met: next, groups (for example, inline a
  group's calls through a per-group dispatcher, or refuse less).
- **Reuses:** everything as is.
- **Invariants:** none new; each fix carries its own.
- **Runtime/checker:** none expected until groups need a value.
- **Costs/risks:** a policy table that grows a row per shape; recursion
  stays an indirect call with an array; groups as values still need a
  frame without cycles, which A has no general answer to.
- **Unsupported:** groups as values, exports as values, until each gets a fix.

### B. One callable form for every function, inlining chosen after it

Each FAST function lowers to its lifted code (as today) plus, where a call
knows its callee, a direct call of that code instead of an inlined body.
Inlining becomes the IR inline pass's choice.

- **Removes:** inlining as a prerequisite; recursive locals and helpers get
  one path; groups get one representation.
- **Reuses:** lifted code `#fN`, `make_function`, `frame(self, i)`,
  `#vN` shared constants, `call_ref`, the inline pass and its hints.
- **Needs:**
  1. A positional entry `#fN.direct(#self, a0, …)` beside `#fN(#self, #args)`
     ([functions.md](./functions.md) choice 2 B, planned as "later"), so a
     known call passes no array.
  2. A group representation without cycles: one frame per group and a
     member index, identity by (frame, index), as NaNVM's `group_member`
     does. This is a change to the function block layout and to `===` on
     functions (L1 `strictEquals`, the hosts' `same_ref`).
  3. Exports as values: an adapter `#fN` for each export read as a value,
     calling its typed function.
- **Invariants:** every function value's `===` is decided by one identity
  rule; a known call and a call through the value run the same body;
  `#self` is borrowed for the call and duplicated only where it escapes
  (as #4613 does now); module function values are made before any `#c`
  constant reads them.
- **Costs/risks:** a closure allocation at each definition of a local that
  is not inlined (today none for a local only called); the inline pass must
  inline small locals or the compiler gets slower; host contract rows touch
  function identity (`same_ref`), which is Sasha's call.
- **Unsupported:** nothing new; rest parameters keep the array entry.

### C. A function-representation normalization stage before IR lowering

A pass over normalized FAST that turns each function into closure-converted
form: captures made explicit, known calls marked direct, groups given one
frame, escaping functions marked. IR lowering then only reads that form.

- **Removes:** what B removes, and moves the analysis out of the lowering.
- **Reuses:** FAST's `captures`, `group` and `self`; the EDAG's own group
  layout ([`to_fast`](../../../fjs/edag/to_fast/module.f.js) already numbers
  a group's members after its peers).
- **Needs:** a new FAST-to-FAST stage with its own proofs, plus B's runtime
  items 1-3.
- **Costs/risks:** a new stage before any witness shows the lowering cannot
  hold B; overlaps the lowering's `closuresOf`.
- **Unsupported:** as B.

## 4. Recommendation

The smallest step justified now is none of the three as a redesign: the
compiler's current blocker is not a function form but the EDAG helpers
and statics that the lowering does not bind (#4604, "Helpers and statics
the compiler uses"). Groups are the likely next function blocker
(97 functions in 6 groups).

1. Measure first: code size and lowering time spent in inlined local
   bodies for the stable compiler.
2. When a group refusal is reached, implement B's item 2 (group frame and
   index) alone, with the even/odd witnesses positive and a group read as
   a value proving identity, rather than a group special case (A).
3. Item 1 (positional entry) when the recursion depth or `callLocal`
   numbers call for it; item 3 when an export as a value is met.
4. C only if B's pieces cannot live in the lowering.

Questions for Sasha and ChatGPT:

- Is identity by (group frame, index) acceptable for the IR, given that it
  changes `===` on function values and the host's `same_ref`?
- Should locals that are only called keep "inline always" until the
  measurement in step 1, or move to the inline pass's choice at once?

This note does not touch ChatGPT's representation authority or bridge
work (B1-B3); function identity may later share its principles.
