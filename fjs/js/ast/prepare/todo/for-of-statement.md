## A `for…of` statement in prepared FAST

**Priority:** P2
**Status:** wip — the recovery of the loop is merged and nothing calls it; the statement, its spelling and the proofs at the compiler are open

### Problem

The source writer writes a `for…of` loop as the helper graph conversion
makes of it: a function of one state array, a `while` over an immediately
invoked test, and the result unpacked after it.

```js
// source
export default xs => { let total = 0; for (const x of xs) { total = total + x } return total }
// written
export default ($0)=>{const $1=$0 instanceof Array?$0:[...$0];const $2=($3)=>{let $4=$3;while((()=>{const $5=$4;const $6=$5[1];const $7=$5[0];return $7<$1.length;})()){const $8=$4;const $6=$8[1];const $7=$8[0];const $9=$6+$1[Number($7)];const $10=[$7+1,$9];$4=$10;}const $11=(()=>{const $12=$4;const $6=$12[1];return [$6];})();return $11;};return $2([0,0])[0];};
// wanted
export default ($0)=>{let $1=0;for(const $2 of $0){$1=$1+$2;}return $1;};
```

That text is also not a fixed point: read back and written again it is
another text, where the wanted one reads back to the graph of its source.

### What is there

Two of the three parts, neither reached by any writer yet:

- [`loop/for_of`](../../loop/for_of/module.f.js), `forOfLoopOf`: the guard
  and the loop source normalization makes, read back from two adjacent
  statements, with every part of the shape checked.
- [`edag/to_fast/source/for_of`](../../../../edag/to_fast/source/for_of/module.f.js),
  `_sourceForOf`: the helper dissolved into those two statements, core FAST
  to core FAST, where `forOfLoopOf` holds of the result. Its output goes
  through today's `prepare` with its meaning kept, as a `while` over a
  packed state: no nearer the wanted text and not a fixed point either,
  which is why the pass is not composed into the writer on its own.

### What is open

1. **Preparation**, under `sourceLoops` only: where `forOfLoopOf` holds of
   a block's statements at an index, both become a `['slot', s, initial,
   true]` for each variable and one statement,

   ```ts
   export type ForOf = { readonly target: LoopTarget; readonly item: BindingId; readonly source: Value; readonly body: Block }
   // Statement |= readonly ['for-of', ForOf]
   ```

   whose body writes the slots. `source` is the guard's operand: the reader
   makes the guard again at the loop's entry, which keeps one evaluation, a
   string by its code points and the failure at entry for what cannot be
   iterated. Three rules of the body were decided with the design:

   - a variable reads as its slot unless a function of the round captures
     it or something reads it after the slot is written; then it stays
     `const v = s` at the top of the round;
   - a definition read once, as a variable's next value, is the write, in
     its place;
   - a result a later function captures is `const r = s` after the loop,
     since the parser refuses a captured variable that is reassigned.

   A variable no round changes never reaches preparation: the recovery
   reads it as its value at entry (the language designer's decision — the
   reader drops a `let` that is never written from the state, so an
   unwritten `let` would not be a fixed point).
2. **Spelling**: `scan` and `statementText` in
   [`serializer`](../../serializer/module.f.js); the Rust serializer never
   runs source preparation and only has to refuse the statement.
3. **Composition** after `_sourceLoops` in
   [`compiler/serializer`](../../../../compiler/serializer/module.f.js), and
   the proofs there and at the command: zero, one and many variables, an
   unused and a destructured item, closures over the item, nested loops, a
   loop under `while`, at module level and in an `if` arm, a source that is
   a call, a string and a non-iterable source, two loops over one source,
   and each fallback keeping today's text. Compiler-level cases go in a
   proof file of their own: `fjs/compiler/proof.f.js` is at the size limit
   of a published file.

### What the recovery found

- A loop in an `if` arm reaches the writer in a value region, the arm of a
  conditional; the statement is prepared there like any other.
- A loop under `while` is called from the outer helper's `continue`, so
  the call is searched in a block's exit as well as its statements; the
  outer helper stays a helper.
- Once a module's constants are precomputed, the state at entry is a
  module-level array a function captures. The recovery reads through the
  capture, and drops the capture and the array where nothing else reads
  them.
- A variable only read in the loop does not reach the state at all: graph
  conversion makes it a capture of the helper.

### Related

- [for-of-exits](./for-of-exits.md) — the second step
- [general source profiles](../../../../edag/to_fast/source/loops/todo/general-source-profiles.md)
