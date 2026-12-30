## The words of a block, written in `sha1` and in `sha2`

**Priority:** P4
**Status:** open

### Problem

[`module.f.js`](../module.f.js) exports `fromWords`, the number a list
of words spells most significant first, and
[`fjs/crypto/sha1`](../../sha1/module.f.js) imports it for the digest.
The inverse, a block as its sixteen words, has no shared owner: `sha1`
writes `words`, and `sha2`'s `framingInit` writes `at` and a sixteen-call
literal in `compress`:

```js
// sha1
const words = u => generate(16, i => Number(u >> BigInt(15 - i) * wordLength & m))
// sha2, inside framingInit
const at = i => word(u >> (i << logBitLen) & m)
let w = [at(15n), at(14n), at(13n), at(12n), at(11n), at(10n), at(9n), at(8n), at(7n), at(6n), at(5n), at(4n), at(3n), at(2n), at(1n), at(0n)]
```

Same contract, two spellings; a correction to the masking or the word
order is made twice.

### Proposal

`toWords = wordLength => count => u => readonly bigint[]` beside
`fromWords`, written once with `generate` from
[`fjs/types/array/generate`](../../../types/array/generate/module.f.js).
`sha1`'s `words` is `toWords(wordLength)(16)`, each made a `number`; the
first `w` of `framingInit`'s `compress` is `toWords(bitLength)(16)(u)`,
each made a word of its width by `word`, and `at` goes. One
proof entry pins the round trip with `fromWords`.

### Tasks

- [ ] `toWords` with its round-trip proof.
- [ ] `sha1` and `framingInit` over it.
- [ ] `tsc` and the suites under `fjs/crypto`.

### Related

- [framing-init-is-the-api](./framing-init-is-the-api.md) — the other
  seam between the two.
