## Borrows of many owned locals that are read no more

**Priority:** P3
**Status:** open

### Problem

A local that borrows keeps the owned locals that it leans on while it
is read later. For a borrow of up to four owned locals (`fewOwners` in
[`module.f.js`](../module.f.js)) each read of the borrow counts as a
read of each owner, so a read of an owner asks nothing of its
borrowers. A borrow of more owners would cost that many at each read of
it, so it is found from the locals that it reads instead, and `isLive`
asks at each read of an owner whether one of them is read later. It
walks the borrowers where they are no more than the names read later,
and those names otherwise (`isLentLater`), so a read costs the fewer of
the two. Where both are many the read costs that many, and many such
reads make the pass quadratic.

The shape: five owned locals, N locals that each borrow all five and
are read no more, N unrelated locals that are read after, and between
them N arms that each consume one of the five:

```
let t = String.from_unit(c)          // and t2 … t5
let x0 = pick5(t, t2, t3, t4, t5)    // N of these: `pick5` lends, and no x is read again
let y0 = k + k                       // N of these, each read after the arms
let d = if b then Any.drop(t) else if b then Any.drop(t) else …   // N arms
let z0 = y0 + k                      // …
```

Measured 2026-12-23 (Node 26, this pass alone): N = 250 takes 1.1 s,
500 takes 4.0 s, 1000 takes 18 s. The same program with borrows of one
owner, `pick(t, k)`, which was quadratic before reads were counted,
takes 0.5 s at 500, 0.9 s at 1000 and 2.1 s at 2000.

No program of the compiler or the runtime has the shape at a size that
shows: it needs many borrows, each of more than four owned locals, that
nothing reads.

### Direction

Raising `fewOwners` moves the bound and makes each read of a borrow
cost that much more. To remove the case, a borrower found read no more
at one read has to stay found for the rest of the region: what is read
later only shrinks along one path of the walk, and in the arms of a
`match` it is within what is read after the `match` together with what
the arms read. The output must not change: the proofs and the benchmark
programs' WASM are the check.
