## Borrowers that are read no more, beside many names read later

**Priority:** P3
**Status:** open

### Problem

At each read of an owned local, `isLive` in [`module.f.js`](../module.f.js)
asks whether a local that borrows it is read later. It walks the
borrowers of the local where they are no more than the names read later,
and those names otherwise (`isLentLater`), so a read costs the fewer of
the two. Where both are many the read costs that many, and many such
reads make the pass quadratic.

The shape: an owned local `t`, N locals that borrow it and are read no
more, N unrelated locals that are read after, and between them N arms
that each consume `t`:

```
let t = String.from_unit(c)
let x0 = pick(t, k)        // N of these: `pick` lends, and no x is read again
let y0 = k + k             // N of these, each read after the arms
let d = if b then Any.drop(t) else if b then Any.drop(t) else …   // N arms
let z0 = y0 + k            // …
```

Measured 2026-12-22 (Node 26, this pass alone): N = 500 takes 2.5 s,
1000 takes 11 s, 2000 takes 52 s. Without the borrowers the same
program takes 0.4 s at 1000 and 0.7 s at 2000. With the borrowers and
nothing read after the arms, 2000 takes 0.5 s. The code before the pass
kept its sets as trees had the same cost in this shape, since it
scanned the names read later at each read.

No program of the compiler or the runtime has the shape at a size that
shows.

### Direction

What is read later only shrinks along one path of the walk, and in the
arms of a `match` it is within what is read after the `match` together
with what the arms read. So a borrower found outside that bound at one
read is read no more for the rest of the region, and need not be asked
again there. Keeping the bound of each region that fans out in the
environment, and what was found dead in the pass's result beside
`owned`, makes each borrower cost one look for a region rather than one
for each read. The output must not change: the 146 proofs and the
benchmark programs' WASM are the check.
