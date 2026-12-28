# Runtime linking and heap roots

Follow a string constant through the [linker](../from_fast/link/module.f.js).
The compiler has to include the code that constructs it, preserve its
storage across calls and present a value the host can read. These are
three distinct obligations. Each has a different proof.

## Include everything an initializer can call

Start with the smaller artificial module in the `link` case of the
[linker proofs](../from_fast/link/proof.f.js). The program's function
`f` calls `l1.all`. The L1 body uses `add` and a constant named `#c0`.
The initializer of that constant calls `other`.

The linked program gains `l1.all`, `l1.add`, `l1.#c0` and `l1.other`.
An unrelated constant `#c1` stays out. The names inside the copied
definitions change too. In particular, the initializer now calls
`self.l1.other`. Following only calls in function bodies would miss
this dependency. Following only the program's exported names would
miss the runtime definitions altogether.

Look for `inlineHinted` near the end of the [driver](../from_fast/module.f.js)
to see the order. After linking L1 and rewriting records and literals,
the driver roots constants, links Any, String and Heap, brackets the
entries and finally [inlines](./inlining.md). Rooting introduces
a call to Any, so that call must be visible when linking Any.

## Preserve an initializer's result

In the `rootConstants` proof, compare `#c0` and `#c2`. Both call
`Any.from_f64`. The first declares the full Any type and gets a root
operation. The second declares only the number variant and needs none.
The rewrite uses the declared possibilities, with special cases such
as the imported undefined constant. A long string or bigint can occupy
a heap block even though a short value of the same kind may fit inline.
A constant that only other constants read gets no root: once `init` has
run, the constants that hold it keep it.

The heap's root table has 4,029 entries, which the host shares. A
program of more than 2,048 such constants therefore roots none of them
by itself. `init` ends by making arrays of the IR heap that hold the
constants, each array the one before it too, and roots the last array.
The recount reaches every constant from that one root.

For a selected initializer, the rewrite has this shape in pseudocode.

```text
let root.NAME = original expression
let rooted.NAME = Any.root_constant(root.NAME)
root.NAME
```

The expression runs once. The hook sees the same value the constant
will keep. An ordinary local owner would last only until its scope
ends. A root tells the heap that a value can remain reachable even
when no active call mentions it.

## Choose the arena

The driver tests `runtime.paged === false` to select a bump arena.
Otherwise it selects a paged heap. Debug or checked-kind settings
select the checked variant in either family. For the active selection,
read the driver's `heap` binding alongside the implementations in
[Heap](../runtime/heap/module.f.js).

The release bump arena advances a pointer and does not reclaim individual
blocks. Its counted counterpart tracks owners in block headers and can
trap on misuse. The paged implementation groups blocks by size so a
freed block can serve another allocation. The [paged host proofs](../runtime/heap/paged.proof.mjs)
exercise the allocator. The [heap model](../runtime/heap/model/module.f.js)
provides a separate way to reason about addresses and counts.

## Test the root across recovery

The [root host proof](../from_fast/link/roots.proof.mjs) goes further
than inspecting the rewritten tree. In `constantSurvivesRecount` it
instantiates a program with a debug paged heap and runs this sequence.

1. Run `init` and read the constant back as `abcdef`. Release the
   returned host handle so it cannot keep the test result alive.
2. Invoke a throwing export, observe the throw and drop the thrown value.
3. Call the host's `recover`. The recount can reclaim unreachable blocks.
4. Read the constant again. It still yields `abcdef`.

The first read checks construction. The second checks survival after
recovery. Without the second read a missing root could go unnoticed.

## Transfer the value across the boundary

A long IR string contains a reference into the IR heap. The host reads
it in place, through readers that the program exports, and gives it
back when it is done: no wrapper copies it into another representation
(S2 of the post-step-7 plan removed the copies into NaNVM's form). The
[function proofs](../from_fast/link/functions.proof.mjs) read results
that hold strings and functions this way. A read that keeps no count
can still leak its source; the counting host and debug arena make that
error observable independently of the returned text.
