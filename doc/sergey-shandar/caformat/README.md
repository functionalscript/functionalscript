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

## U32

ULEB128+

- `0XXX_XXXX` = `XXX_XXXX`
- `1XXX_XXXX 0YYY_YYYY` = `XX_XXXX_XYYY_YYYY +1000_0000`
- `1XXX_XXXX 1YYY_YYYY 0ZZZ_ZZZZ` = `X_XXXX_XXYY_YYYY_YZZZ_ZZZZ +100_0000_1000_0000`
- `1XXX_XXXX 1YYY_YYYY 1ZZZ_ZZZZ 0WWW_WWWW` = `XXXX_XXXY_YYYY_YYZZ_ZZZZ_ZWWW_WWWW +10_0000_0100_0000_1000_0000`
- `1XXX_XXXX 1YYY_YYYY 1ZZZ_ZZZZ 1WWW_WWWW 0VVV_VVVV` = `XXX_XXXX_YYYY_YYYZ_ZZZZ_ZZWW_WWWW_WVVV_VVVV +10_0000_0100_0000_1000_0000`
...

## EDAG
