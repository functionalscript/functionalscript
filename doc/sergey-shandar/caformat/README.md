# CAFormat

Mapping from a value to a u256.

The first bit:

- `0` is a payload,
- `1` is a hash.

## Types (3 bits)

### Fixed-size Types

- 0: `undefined`, `null`, `true`, `false`: 2 bits.
- 1: `number`: 64 bits.

### Variable-size Types

- 2: `string`. `u16[]`.
- 3: `bigint`. `u1[]`.
- 4: `array`. `any[]`.
- 5: `object`. `[string, any][]`.
- 6: `function`: `[length: u32, frame: any[], edag: any]`.
- 7: `group-function`: `[index: u32, frame: any[], group: [length: u32, edag: any][]`.

## Length for variable size

- 32 bit

## EDAG
