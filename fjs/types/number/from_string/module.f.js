/**
 * The number a string or a numeric literal spells, as `Number(text)`
 * answers it, and the same on every engine. Bun misrounds a hexadecimal,
 * octal or binary spelling above `2 ** 53`: its `Number('0x2fef107a27529ad0')`
 * is `3453997556048239600`, where the nearest number is
 * `3453997556048239000`. Such a spelling is read here as a bigint, which is
 * exact, and rounded once. The workaround goes when Bun is fixed:
 * `todo/blocked/bun-radix-number-rounding.md`.
 *
 * @module
 */

/** @type {readonly string[]} */
const radixPrefixes = ['0x', '0X', '0o', '0O', '0b', '0B']

/** Whether a trimmed text starts with the prefix of a radix. @type {(text: string) => boolean} */
const hasRadix = text => radixPrefixes.includes(text.slice(0, 2))

/** `Number(text)`, correctly rounded. @type {(text: string) => number} */
export const fromString = text => {
    const n = Number(text)
    return !Number.isNaN(n) && hasRadix(text.trimStart()) ? Number(BigInt(text)) : n
}
