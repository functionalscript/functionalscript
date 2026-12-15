## Development notes

**Status:** implemented

### Demo

The example is [`sample.f.js`](./sample.f.js), with the function written
out, since a demo is one module; [`demo.f.js`](./demo.f.js) shows its
outputs and calls it with `0`, `1` and `2`: the object, the array, and an
object the map never held.

### Links

- A program's own container, such as a [B-tree](../../../fjs/types/btree/README.md), holds the data under a key the map gives.
- `empty` is written once in [`fjs/types/ref_map`](../../../fjs/types/ref_map/module.f.js), and a map the EDAG interpreters hold is the host's map ([`ref_map`](../../../fjs/types/ref_map/module.f.js)).
- The parser refuses `new`: [parser](../../../fjs/compiler/parser/README.md).
- The map's EDAG node `['refMap']` is described in [`fjs/edag`](../../../fjs/edag/README.md).
- NaNVM's own map is a trie over each key's address: [`ref_map`](../../../nanvm/lib/src/vm/unstable/README.md). The EDAG interpreters' map is the host's, with the write that made it beside it: [`FilledRefMap`](../../../fjs/edag/host/types.ts).
- The design, the alternatives and the measurements are in [object identity](../../design/object-identity.md).
