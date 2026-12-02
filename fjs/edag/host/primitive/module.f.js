/**
 * Operators on host primitives: unary `+`, `-`, `~`, `Number` and `BigInt`,
 * binary arithmetic and bitwise operators, and the relations. Each is the
 * operator of [`../../value/numeric`](../../value/numeric/module.f.js) or
 * [`../../value/relational`](../../value/relational/module.f.js), which
 * hold the rules; the two representations differ in `undefined` alone, the
 * host's here and tagged there, as an operand and as the payload of an
 * operator's own failure.
 *
 * Callers evaluate operands, propagate failures and convert containers and
 * functions to primitives in language order.
 *
 * @module
 * @import { Primitive, Value } from '../types.ts'
 * @import { Primitive as EdagPrimitive, EdagValue } from '../../value/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { RequiredMap } from '../../../types/object/types.ts'
 */

import { error } from '../../../types/result/module.f.js'
import { unary as numericUnary, binary as numericBinary } from '../../value/numeric/module.f.js'
import { binary as relationalBinary } from '../../value/relational/module.f.js'
import { tagUndefined } from '../../value/semantics/module.f.js'

/** An operator's own failure carries `undefined`. @type {<T>(result: Result<T, EdagValue>) => Result<T, Value>} */
const host = result => result[0] === 'error' ? error(undefined) : result

/** @type {<T>(operator: (value: EdagPrimitive) => Result<T, EdagValue>) => (value: Primitive) => Result<T, Value>} */
const unaryOver = operator => value => host(operator(tagUndefined(value)))

/** @type {<T>(operator: (a: EdagPrimitive, b: EdagPrimitive) => Result<T, EdagValue>) => (a: Primitive, b: Primitive) => Result<T, Value>} */
const binaryOver = operator => (a, b) => host(operator(tagUndefined(a), tagUndefined(b)))

/** @type {RequiredMap<'+' | '-' | '~' | 'Number' | 'BigInt', (value: Primitive) => Result<number | bigint, Value>>} */
export const unary = {
    '+': unaryOver(numericUnary['+']),
    '-': unaryOver(numericUnary['-']),
    '~': unaryOver(numericUnary['~']),
    Number: unaryOver(numericUnary.Number),
    BigInt: unaryOver(numericUnary.BigInt),
}

/** @type {RequiredMap<'+' | '-' | '*' | '/' | '%' | '**' | '&' | '|' | '^' | '<<' | '>>' | '>>>', (a: Primitive, b: Primitive) => Result<string | number | bigint, Value>>} */
export const binary = {
    '+': binaryOver(numericBinary['+']),
    '-': binaryOver(numericBinary['-']),
    '*': binaryOver(numericBinary['*']),
    '/': binaryOver(numericBinary['/']),
    '%': binaryOver(numericBinary['%']),
    '**': binaryOver(numericBinary['**']),
    '&': binaryOver(numericBinary['&']),
    '|': binaryOver(numericBinary['|']),
    '^': binaryOver(numericBinary['^']),
    '<<': binaryOver(numericBinary['<<']),
    '>>': binaryOver(numericBinary['>>']),
    '>>>': binaryOver(numericBinary['>>>']),
}

/** @type {RequiredMap<'<' | '<=' | '>' | '>=', (a: Primitive, b: Primitive) => Result<boolean, Value>>} */
export const relational = {
    '<': binaryOver(relationalBinary['<']),
    '<=': binaryOver(relationalBinary['<=']),
    '>': binaryOver(relationalBinary['>']),
    '>=': binaryOver(relationalBinary['>=']),
}
