## Box words in the host proofs, read from the modules that define them

**Priority:** P4
**Status:** open

### Problem

A host proof hands the runtime a value as the bits of its box and reads
the answer the same way. The bits are defined by
[`runtime/box`](../runtime/box/module.f.js) and
[`runtime/string/short.f.js`](../runtime/string/short.f.js); the proofs
restate them.

- **The short box of a text.** `pack` takes units, and a proof has a
  string, so the proofs of `runtime/number`, `runtime/functions`,
  `runtime/containers` and `runtime/string/narrow` each define

  ```js
  /** The short box of a text of a few units. */
  const short = text => BigInt.asIntN(64, assertOk(pack(Array.from({ length: text.length }, (_, k) => text.charCodeAt(k)))))
  ```

  and `runtime/string`'s heap proof and
  [`c/host`](../c/host/proof.mjs)'s write the same inline.
- **The units of a text.** `unitsOf` is the inner half of the line above,
  defined again in the two string proofs and in
  [`host/js`](../host/js/module.mjs), the host itself.
  [`text/utf16`](../../text/utf16/module.f.js) exports it as `codeUnits`.
- **The box of a number.** `num`, a float's bits through a `DataView`, is
  in `runtime/containers` and `runtime/string/narrow`; `host/js` has it as
  `floatBits` under `numberBox`, unexported.
- **A string whose units are in this memory.** Both of those proofs
  define

  ```js
  const isOwnString = b => isIrStringBits(b) || (b & 0xFFFF_FFFF_0000_0007n) === STATIC_STRING
  ```

  The mask is `box`'s: `isStaticStringTerm` is the same test as a term of
  the IR, and `host/js`'s `isIrValueBits` writes it a fourth time over
  bits. `box` exports a bits predicate for a number, a reference, an IR
  string and a short bigint, and none for a static string.
- **The handle of a cell.** `handleOf`, the index packed in a dyn-ref box,

  ```js
  const handleOf = b => (BigInt.asUintN(64, b) >> 2n) & 0x3fff_ffff_ffffn
  ```

  is private to `host/js` and copied into its own proof and into
  [`from_fast/link`](../from_fast/link/owners.proof.mjs)'s. A proof that
  checks the host with a copy of the host's arithmetic proves that the
  two copies agree, and says nothing of the layout that `box` defines.

The shift and the masks are the layout of a value. A change to it — a
wider handle, another tag for a static string — is made in `box` and is
then silently wrong in every copy that a proof compares against.

### Proposal

The bits live with the layout, and a proof imports them:

- `box` exports `isStaticStringBits` beside `isStaticStringTerm`, both
  over one named mask, and `handleOf` beside `isRefBits`; `host/js` and
  the proofs read those.
- `short.f.js` exports the short box of a text — `pack` over
  `codeUnits` — for the proofs and for `c/host`'s list of shorts.
- `host/js` and the proofs import `codeUnits` in place of `unitsOf`.
- `num` is one export of `box` (or of `host/js`, which owns `numberBox`),
  read by both proofs.

Each is an export of something that exists, not a new helper module: the
[`fjs/ir` testlib](../testlib.f.js) holds modules of the IR, not words.

### Tasks

- [ ] `isStaticStringBits`, `handleOf` and the mask in `box`, with their
      cases in its proof; `host/js` reads them.
- [ ] The short box of a text in `short.f.js`; the six proofs read it.
- [ ] `codeUnits` in place of each `unitsOf`.
- [ ] One `num`.

### Related

- [A value's words, stated once](./value-words-once.md) — the same aim
  for the two emitters: what a value is on a machine, stated in one place.
- [The checked chains and a compiled module](../wasm/todo/compiled-module-once.md) —
  the same proofs' shared preamble.
- [Short strings](./short-strings.md) — the design that `pack` implements.
