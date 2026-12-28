## Long strings of 8-bit units, as an experiment

**Priority:** P3
**Status:** wip

### Problem

A long string in the IR heap is a 32-bit length and then its UTF-16 units,
two bytes each
([long-strings.md, choice 4](../../../doc/sasha-gil/ir/long-strings.md#4-a-long-strings-block)).
A string whose every unit is below 256, as ASCII and Latin-1 text are,
then spends half of its block on zero bytes, and `concat`, `substring` and
each copy move twice the bytes that it needs. V8 keeps such strings in one
byte per unit, as its one-byte strings.

### Current implementation and pending contract (2026-12-28)

This task is now step 8 of
[declared shapes](../../../doc/sasha-gil/ir/declared-shapes.md).
At `main` `2a49bd1e`, the first two parts are merged
([#5060](https://github.com/functionalscript/functionalscript/pull/5060),
[#5065](https://github.com/functionalscript/functionalscript/pull/5065)).
The direct-read host contract is in open
[#5084](https://github.com/functionalscript/functionalscript/pull/5084).
It replaces the earlier proposal below; do not build the widening-copy
or low-nibble experiment from that text.

The pending layout uses bit 31 of the length word to identify the
wide case, with an 8-byte narrow header and a 4-byte wide header.
Blocks are 8-aligned. `host_units` names the first unit (not the
block): the address modulo 8 is 0 for one-byte units, 4 for two-byte
units. Host admission remains wide. Each unit is a UTF-16 code unit,
including unpaired surrogates. There is no retained wide twin or
extra ownership edge. The new WASM layout indication must accompany
narrow-capable builds even without static narrow strings.

The part 3 configuration is opt-in. A default change to the build
command was agreed as a separate change, preserving `--strings stock`;
do not describe that default as already shipped. Preserve stock output
and the nine short layouts throughout.

### Original proposal (historical, superseded)

A String variant of its own in the IR, as the line heap is a Heap variant
of its own ([line-heap.md](./line-heap.md)), as an experiment (the owner,
2026-11-27): option C of long-strings.md's choice 4. It keeps two forms
behind the same String functions, named by the low nibble of the block's
type `t`: form 0, A's 16-bit units, and form 1, one byte per unit, which
it writes wherever every unit of a new string fits a byte. Each reader of
units then tests the form, and NaNVM's `make_string` takes 16-bit units,
so a string of form 1 crosses into NaNVM by a widening copy. The variant
is linked in place of A's for the experiment, as Any's `checkedKind` is
picked ([#4144](https://github.com/functionalscript/functionalscript/pull/4144)),
and measured against it. It starts after H3d, once A's long strings are
linked and measured ([heap.md](./heap.md)).

### Tasks

- [x] Parameterize the shared long-string operations and static literal
      layout (declared-shapes steps 6–7).
- [x] Land the step 8 header/provider and composition-root slices
      (#5060, #5065).
- [ ] Finish review of the direct-read ABI, with alignment, admission,
      loader compatibility, lifetime, recovery, memory growth and
      UTF-16 boundary witnesses (#5084).
- [ ] Complete the remaining step 8 work and scoped proofs, coverage,
      CI and compiler-through-C/WASM self-build comparisons.
- [ ] Measure memory and runtime against stock, on the same inputs,
      including the host-read case. Record configuration and revision.
- [ ] Review the separately agreed default-selection PR; retain the
      stock switch and stock byte identity.

### Related

- [long-strings.md](../../../doc/sasha-gil/ir/long-strings.md): the block
  that this variant changes, and option C of its choice 4
- [heap.md](./heap.md): H3, whose String path this variant takes the place
  of for the experiment
- [short-strings.md](./short-strings.md): String's variants, which this one
  joins
- [line-heap.md](./line-heap.md): the Heap's experiment, whose form this
  one follows
