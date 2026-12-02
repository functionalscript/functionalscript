# CAFormat

Mapping from a value to a u256.

The first bit:

- `0` is a payload,
- `1` is a hash.

## Types

### Fixed-size Types

- `undefined`, `null`, `true`, `false`: 2 bits.
- `number`: 64 bits.

### Variable-size Types

- `string`. Item: 16 bits.
- `bigint`. Item: 1 bit.
- `array`. Item: `any`.
- `object`. Item: `(string, any)`.
- `function`: EDAG.
