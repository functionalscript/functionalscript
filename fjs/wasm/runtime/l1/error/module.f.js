/**
 * The values L1 throws, each copied from the NaNVM constructor of the same
 * name in [`error.rs`](../../../../../nanvm/lib/src/vm/error.rs): a body
 * and the native it substitutes for throw the same value. A thrown value is
 * a string for now, the name of the error, a colon and the message, as in
 * NaNVM. The link is by name: an entry is named after its constructor in
 * camel case, so a change to either side names the other. Nothing checks
 * the texts across the two languages, since a pattern over Rust source is
 * not analysis of it.
 *
 * Only the cases L1 throws so far are here. A case joins with its first
 * throw.
 *
 * A static that NaNVM never threw for, as `Object.fromEntries`, throws what
 * the common [runtime](../../../../js/runtime/module.f.js) throws, whose body
 * its L1 body substitutes for: its entries, which the proof names, copy
 * that text instead.
 *
 * @module
 */

/** The thrown values by NaNVM constructor name, in camel case. */
export const error = /** @type {const} */ ({
    unexpectedType: 'TypeError: unexpected type',
    invalidComparisonFunction: 'TypeError: The comparison function must be either a function or undefined',
    nullishToObject: 'TypeError: Cannot convert undefined or null to object',
    bigintToNumber: 'TypeError: Cannot convert a BigInt value to a number',
    cannotConvertToPrimitive: 'TypeError: Cannot convert to primitive value',
    functionText: 'TypeError: Cannot convert a function to its text',
    bigintUnsignedRightShift: 'TypeError: BigInts have no unsigned right shift, use >> instead',
    mixedNumericOperands: 'TypeError: Cannot mix BigInt and other types, use explicit conversions',
    notIterable: 'TypeError: value is not iterable',
    divisionByZero: 'RangeError: Division by zero',
    bigintTooLarge: 'RangeError: Maximum BigInt size exceeded',
    negativeExponent: 'RangeError: Exponent must be non-negative',
    inexactPower: 'RangeError: a power of numbers that is not exact is not in this slice',
    invalidIndex: 'RangeError: Invalid index',
    invalidCount: 'RangeError: Invalid count value',
    stringTooLong: 'RangeError: Invalid string length',
    toFixedDigits: 'RangeError: toFixed() digits argument must be between 0 and 100',
    toExponentialDigits: 'RangeError: toExponential() argument must be between 0 and 100',
    toPrecisionDigits: 'RangeError: toPrecision() argument must be between 1 and 100',
    invalidRadix: 'RangeError: toString() radix must be between 2 and 36',
    numberToBigint: 'RangeError: The number cannot be converted to a BigInt because it is not an integer',
    stringToBigint: 'SyntaxError: Cannot convert string to a BigInt',
    inNotAnObject: 'in: not an object',
    referenceMapKey: 'TypeError: a reference map key is an object or a function',
    fromEntriesNotAnArray: 'Object.fromEntries: not an array',
    fromEntriesEntry: 'Object.fromEntries: an entry is not an object',
    unpairedSurrogate: 'encodeURIComponent: unpaired surrogate',
})
