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

- 2: `string`. Item: 16 bits.
- 3: `bigint`. Item: 1 bit.
- 4: `array`. Item: `any`.
- 5: `object`. Item: `(string, any)`.
- 6: `function`: EDAG.
- 7: `group-function`: index, function-group
