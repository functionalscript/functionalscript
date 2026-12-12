## The heap's geometry and its `Memory` calls, spelled once

**Priority:** P4
**Status:** open

### Problem

Three modules describe one memory, and each states its numbers for itself.

**The geometry.** [`model`](../model/module.f.js), the arenas' model, and
[`model/paged`](../model/paged/module.f.js), the paged heap's, open with
the same four definitions, doc comments included:

```js
/** The bytes of a page. */
const page = /** @type {const} */ (0x1_0000)
/** The page at which the … last region must end: no byte of it is past `0xFFFF_0000`. */
const lastPage = /** @type {const} */ (0xFFFF)
/** The pages that … at least: 1 MiB. */
const chunk = /** @type {const} */ (16)
const grow = (pages, most, k) => pages + k <= most ? pages : null
```

`paged` already imports `round` from `model`, so the copy is not a layering
choice. The emitter, [`module.f.js`](../module.f.js), has `lastPage` and
`chunk` a third time as the `bigint`s its terms take, `0xFFFFn` and `16n`,
and writes the page size as shifts by `n(16n)`. The page size has a fourth
home that owns it:
[`fjs/ir/l0`](../../../l0/module.f.js)'s `pages` type and `Memory.grow`'s
result are both bounded by `0x1_0000n`.

The models are what the emitted heap is proved against. A proof that both
grow by a chunk of sixteen pages compares two sixteens that nothing ties
to each other or to the comment that explains them.

**The call.** A term that calls L0's `Memory` is built by a private
`memoryOf`, the same line under the same comment, in the emitter, in
[`string/heap.f.js`](../../string/heap.f.js) and in
[`fjs/ir/testlib.f.js`](../../../testlib.f.js);
`fjs/ir/from_fast/link` writes `call('Memory', 'load32', …)` inline:

```js
/** L0's `Memory`'s function `name` of `args`, which the emitter writes as an instruction. */
const memoryOf = (name, args) => call('Memory', name, args)
```

The name `'Memory'` is the first member of `l0`'s `memory` interface; the
three helpers repeat it as a string.

### Proposal

- **`fjs/ir/l0` exports `memoryOf`** beside `memory`, built from the
  interface's own name, and the bytes of a page as a number. A call of
  `Memory` is then written one way, by the module that defines `Memory`.
- **`model` exports `page`, `lastPage`, `chunk` and `grow`**; `model/paged`
  imports them with `round`.
- **The emitter takes `lastPage` and `chunk` from `model`** as
  `BigInt(lastPage)` and `BigInt(chunk)`, so the numbers the emitted code
  holds are the numbers its model was run with.

### Drawbacks

- The emitter importing its model's constants means a wrong `chunk` is
  wrong in both and the comparison still passes. That is true of any
  shared constant, and the alternative today is a comparison that passes
  because two people typed the same number. If the independence matters,
  the constants go to a third module that both import and neither owns.
- If the arenas are removed once the paged heap is the only one
  ([heap](../../../todo/heap.md)), the `model`/`model/paged` copy goes with
  them. The emitter's copy and `memoryOf` do not.

### Tasks

- [ ] `memoryOf` and the page size exported from `fjs/ir/l0`; the three
      private copies and the inline call go.
- [ ] `model`'s geometry exported; `model/paged` and the emitter import it.

### Related

- [A heap in the IR](../../../todo/heap.md) — the design these modules
  implement.
- [The facts the IR's stages share](../../../todo/shared-stage-facts.md) —
  the stages' copies of facts about the IR.
