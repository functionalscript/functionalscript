# Containers in the IR heap

**Priority:** P2
**Status:** wip

The owner picked step 2 of [the no-Rust roadmap](../../../doc/sasha-gil/ir/no-rust.md#the-order).
Start with arrays on the existing arena. The release arena grows monotonically,
so measure repeated construction before enabling it by default.

### Tasks

- [ ] Build and prove a fixed-capacity array builder, sealed array, indexed
  read and length against the existing Containers contract. Use the IR array
  kind nibble 11 from the [box design](../../../doc/sasha-gil/ir/long-strings.md).
  Track initialized slots separately from capacity so cleanup visits exactly
  the elements the builder owns. Check allocation-size arithmetic before growth.
- [ ] Transfer the owned element on push. An indexed read returns an owner,
  and spreading a borrowed array retains each copied element. Exercise empty
  arrays, repeated references, long IR strings, bounds failures and abandoned
  builders on the counted arena. Final release must drop each owned slot once.
- [ ] Link the array operations together with Any kind, identity and lifetime
  hooks. Specify how a builder is distinguished from a host builder while
  object construction still uses the host. Exercise calls that pass arrays to
  host-backed functions before switching the default. A long IR string stored
  and read entirely within an IR array should keep its IR representation.
- [ ] Move objects, including find and key, then join. Cover host-supplied
  objects at entry: readFields receives its object as an argument.
- [ ] Run the existing import-budget proof after each integration step.
  Remove entries as their calls disappear. The final targets are an empty
  readFields call budget and no container calls in longArray.

The first implementation slice should construct an array, read an owned
element, and release both owners through the existing Heap and Any interfaces.
Compare the result and live references on the counted arena before enabling
the linked path for benchmark programs.
