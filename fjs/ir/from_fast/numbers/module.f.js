/**
 * The number paths of [the lowering](../module.f.js): a numeric operator
 * of L1 whose operands may hold numbers tests them once and answers with
 * the operator of the IR where they are numbers
 * ([benchmark.md](../../../../doc/sasha-gil/ir/benchmark.md#levers)), and
 * the parts of numbers and primitives that the lowering builds them from:
 * which operands an operator of the IR takes, the boxing of a value as
 * `any`, a primitive as a term, and L1's native rows of numbers.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Primitive } from '../../../media/datajs/types.ts'
 * @import { Int, Module, Param, Scope, Term, Type } from '../../types.ts'
 * @import { _LoweredTerm } from '../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { error, ok, okList, unwrap } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLocals } from '../../check/scope/module.f.js'
import { any, kinds, string } from '../../l0/module.f.js'
import { and, bool, call, constant, div, eq, equal, f64, f64c, false_, field, fits, float, get, if_, int, let_, lit, make, match, mul, n, only, or, shr, sub, terms, true_, trunc_sat, u, xor } from '../../module.f.js'
import { show } from '../../print/module.f.js'
import { okTyped, withoutType } from '../scope/module.f.js'

/** What the number paths read of the lowering's scope: the IR's scope and the depth that names the next local `#k`. @typedef {{ readonly ir: Scope, readonly depth: number }} Depth */

/** Whether a type is a float. @type {(t: Type) => boolean} */
export const isFloat = t => t[0] === 'f64' || t[0] === 'f64c'

/** Whether a type is `any`, of every kind or of some. @type {(t: Type) => boolean} */
export const isAny = t => t[0] === 'sealed' && t[1] === any[1] && t[2] === any[2]

/**
 * The depth after every local `#k` that a term binds: a term lowered at
 * a depth binds `#k` from it on, so a local bound around the term takes a
 * depth after them, or it would be one of them.
 *
 * @type {(t: Term) => number}
 */
export const depthAfter = t => {
    const own = t[0] === 'let' ? [t[1]]
        : t[0] === 'loop' ? t[2].map(([k]) => k)
        : t[0] === 'match' ? t[2].flatMap(([, binder]) => binder === null ? [] : [binder])
        : []
    const here = own.flatMap(k => k.startsWith('#') && k.length > 1 && [...k.slice(1)].every(c => c >= '0' && c <= '9') ? [Number(k.slice(1)) + 1] : [])
    return [...here, ...terms(t).map(depthAfter)].reduce((a, b) => a < b ? b : a, 0)
}

/**
 * L1's operators that the IR answers where every operand is a number: the
 * numeric ones, and `remainder` and the bit operators (`shiftRight`,
 * `shiftLeft`, `unsignedShiftRight`, `bitwiseAnd`, `bitwiseOr`,
 * `bitwiseXor`, `bitwiseNot`), which L1's native rows of numbers answer.
 *
 * @type {readonly string[]}
 */
export const numberOps = ['add', 'subtract', 'multiply', 'divide', 'negate', 'lessThan', 'lessThanOrEqual', 'greaterThan', 'greaterThanOrEqual', 'remainder', 'shiftRight', 'shiftLeft', 'unsignedShiftRight', 'bitwiseAnd', 'bitwiseOr', 'bitwiseXor', 'bitwiseNot']

/**
 * Whether L1's operator `name` of operands of these types takes a number
 * path ({@link numberPath}) before its call: an operator of
 * {@link numberOps}, or `strictEquals` where an operand is a float, as in
 * `x === 1`, which `eq` answers where `x` is a number too, `===` of two
 * numbers being `==` of floats. `===` of two values of `any` calls L1
 * alone, as either may hold anything, and L1 reads both kinds anyway.
 *
 * @type {(name: string, ts: readonly Type[]) => boolean}
 */
export const numbered = (name, ts) => numberOps.includes(name) || (name === 'strictEquals' && ts.some(isFloat))

/** What the `let`s of the operands `xs` stand around: it binds locals after all of theirs, and it is small. @type {(xs: readonly Term[], t: Term) => Term} */
const within = (xs, t) => t[0] === 'let' && xs.includes(t[2]) ? within(xs, t[3]) : t

/**
 * A numeric operator of L1 with a path for numbers before its call
 * ([benchmark.md, lever "test only the side that is not known"](../../../../doc/sasha-gil/ir/benchmark.md#levers)):
 * where each operand is a float or a value of `any` that may hold a number,
 * and one is such an `any`, each `any` is matched once against `number`,
 * read once with `to_f64`, and the operator of the IR, `native`, answers
 * where all are numbers, boxed where it is a float. An `any` that holds a
 * number alone is read with no match, and where no operand is matched a
 * float answer stays a float. Else `slow`, L1's call
 * of the operands, each float boxed only there. A number is its own
 * primitive and its own numeric value, so L1 would answer the same. Each
 * operand is bound first, in its order, as it is read twice. `null` where
 * an operand may hold no number, for L1's call alone.
 *
 * `pure` binds a term that does something to a local, in the lowering's scope.
 */
export const numberPath =
    /**
     * @template {Depth} S
     * @param {(scope: S, x: Term, rest: (scope: S, y: Term) => _LoweredTerm, known?: Type) => _LoweredTerm} pure
     * @param {S} scope
     * @param {readonly Term[]} xs
     * @param {readonly Type[]} ts
     * @param {readonly number[]} ends the {@link depthAfter} of each operand
     * @param {(xs: readonly Term[], ts: readonly Type[]) => _LoweredTerm | null} native
     * @param {(ys: readonly Term[]) => Term} slow
     * @param {Type} answer the type of `slow`'s call, which the path answers too, but for a float where no operand is matched: a `bool`, or an `any` that holds numbers
     * @returns {readonly [_LoweredTerm, number] | null} the term, and the depth after every local that it binds
     */
    (pure, scope, xs, ts, ends, native, slow, answer) => {
        /** Whether an operand is matched against `number`: `false` for a float, `'only'` for an `any` that holds a number alone, which is read with no test, `null` where it holds no number. @type {(t: Type) => boolean | 'only' | null} */
        const tested = t => {
            if (isFloat(t)) { return false }
            const held = t[0] === 'sealed' ? t[3] ?? kinds : []
            return isAny(t) && held.length === 1 && held[0] === 'number' ? 'only' : isAny(t) && held.includes('number') ? true : null
        }
        const tests = ts.map(tested)
        if (tests.includes(null) || !(tests.includes(true) || tests.includes('only'))) { return null }
        // Every operator but those that answer a `bool` answers a float here. It is boxed beside a call of L1 alone: with
        // no operand tested there is none, and a float answer stays a float.
        const answers = equal(answer, bool)
        const boxing = !answers && tests.includes(true)
        const type = answers || boxing ? answer : f64
        /** A scope with one more local of a type, and the local's name. @type {(s: S, t: Type) => readonly [S, string]} */
        const local = (s, t) => {
            const name = `#${s.depth}`
            return [{ ...s, ir: withLocals(s.ir, [/** @type {Param} */ ([name, t])]), depth: s.depth + 1 }, name]
        }
        /** The match of each `any` from the `j`th on, its number bound, and the operator of the IR of them all. @type {(s: S, ys: readonly Term[], j: number, numbers: readonly Term[]) => Term} */
        const matched = (s, ys, j, numbers) => {
            if (j === ys.length) {
                // the operands are numbers, which the operator of the IR takes
                const r = unwrap(withoutType(assertNotNullish(native(numbers, numbers.map(() => f64)))))
                return boxing ? call('Any', 'from_f64', [r]) : r
            }
            const y = ys[Number(j)]
            if (!tests[Number(j)]) { return matched(s, ys, j + 1, [...numbers, y]) }
            if (tests[Number(j)] === 'only') {
                const [s0, n0] = local(s, f64c)
                return let_(n0, call('Any', 'to_f64', [y]), matched(s0, ys, j + 1, [...numbers, get(n0)]))
            }
            const [s1, binder] = local(s, only(any, 'number'))
            const [s2, n] = local(s1, f64c)
            return match(y, [[['number'], binder, let_(n, call('Any', 'to_f64', [get(binder)]), matched(s2, ys, j + 1, [...numbers, get(n)]))], [null, null, slow(ys)]])
        }
        /** The operands from the `j`th on bound, in their order, then matched. @type {(s: S, j: number, ys: readonly Term[]) => _LoweredTerm} */
        const bound = (s, j, ys) => j === xs.length ? okTyped(matched(s, ys, 0, []), type)
            : pure(s, xs[Number(j)], (inner, y) => bound(inner, j + 1, [...ys, y]), ts[Number(j)])
        // the operands were lowered at this depth, so what they bind is after it
        const depth = [scope.depth, ...ends].reduce((a, b) => a < b ? b : a)
        const r = bound({ ...scope, depth }, 0, [])
        return [r, r[0] === 'error' ? depth : depthAfter(within(xs, r[1]))]
    }

/**
 * A term of an integer type of the one value `v` as a bigint of `any`: a
 * literal is made by L1's native row `stringToBigInt` of its decimal text,
 * and a `let` or a `match` whose every arm answers such a term, as two
 * equal arms of `a ? 1n : 1n` merge, has each boxed where it answers, so
 * what is done before is kept. A read of a local, which does nothing, is
 * boxed as the literal that its type says it holds. A read of a constant
 * stays, as the test of an `if` whose arms are both the literal, so the
 * constant, and with it the `init` that may throw, is kept. Anything else
 * is `null`.
 *
 * @type {(v: bigint, x: Term) => Term | null}
 */
const bigintOf = (v, x) => {
    const boxed = call('Native', 'stringToBigInt', [lit(string, String(v))])
    if (x[0] === 'lit' || x[0] === 'get') { return boxed }
    if (x[0] === 'constant') { return if_(eq(x, n(v)), boxed, boxed) }
    if (x[0] === 'let') {
        const body = bigintOf(v, x[3])
        return body === null ? null : let_(x[1], x[2], body)
    }
    if (x[0] !== 'match') { return null }
    const arms = x[2].map(([ks, binder, body]) => /** @type {const} */ ([ks, binder, bigintOf(v, body)]))
    return arms.some(([, , b]) => b === null) ? null : match(x[1], arms.map(([ks, binder, b]) => [ks, binder, assertNotNullish(b)]))
}

/**
 * A value of `any`, or a float or boolean boxed as one by `from_f64` or
 * `from_bool` ([definition.md's rule 6](../../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)),
 * or a bigint literal, a term of an integer type of one value, as
 * {@link bigintOf} boxes it, or `null` where no conversion of this slice
 * fits. A constant of such a type is read, so its `init`, which may throw,
 * is kept.
 *
 * @type {(t: Type, x: Term) => Term | null}
 */
export const asAny = (t, x) => isAny(t) ? x
    : isFloat(t) ? call('Any', 'from_f64', [x])
    : equal(t, bool) ? call('Any', 'from_bool', [x])
    : t[0] === 'int' && t[1] === t[2] ? bigintOf(t[1], x)
    : null

/**
 * A primitive as a term: a number is a float literal, a bigint the range
 * that holds it alone, a boolean a `bool`, a string a literal of `any` that
 * String makes, and `undefined` and `null` are Any's constants. A module
 * lowered without the runtime imports neither. A bigint that no word holds
 * is a value of `any` that L1's native row `stringToBigInt` makes of its
 * decimal text, where the module imports the rows.
 *
 * @type {(imports: Module['imports'], v: Primitive) => _LoweredTerm}
 */
export const primitive = (imports, v) => {
    if (typeof v === 'number') { return okTyped(lit(f64c, v), f64c) }
    if (typeof v === 'bigint') {
        return fits(64)(int(v, v)) || !imports.some(([k]) => k === 'Native') ? ok(n(v))
            : ok(call('Native', 'stringToBigInt', [lit(string, String(v))]))
    }
    if (typeof v === 'boolean') { return okTyped(v ? true_ : false_, bool) }
    if (typeof v === 'string') {
        return imports.some(([k]) => k === 'String') ? okTyped(lit(string, v), string)
            : error('a string is a literal that String makes, which a module lowered without the runtime does not import')
    }
    const name = v === null ? 'null' : 'undefined'
    return imports.some(([k]) => k === 'Any') ? ok(constant('Any', name))
        : error(`${name} is a constant of Any, which a module lowered without the runtime does not import`)
}

/** Whether the operator of the IR takes operands of these types: floats, or integers. @type {(ts: readonly Type[]) => boolean} */
export const numeric = ts => ts.every(isFloat) || ts.every(t => t[0] === 'int')

/** Whether `!` of the IR takes an operand of these types: a boolean. @type {(ts: readonly Type[]) => boolean} */
export const boolean = ts => ts.every(t => equal(t, bool))

/** Whether operands are floats, which a native row of numbers takes. @type {(ts: readonly Type[]) => boolean} */
export const floats = ts => ts.every(isFloat)

/**
 * Whether an operator of arithmetic of a program is the IR's, not L1's:
 * floats, or integers of which one is of a range that the module's
 * signatures give it, which no value of `any` boxes. Bigint literals alone
 * are L1's: a range that the IR's answer has may be one that nothing boxes.
 *
 * @type {(ts: readonly Type[]) => boolean}
 */
export const arithmetic = ts => floats(ts) || (numeric(ts) && ts.some(t => t[0] === 'int' && t[1] !== t[2]))

/** @type {(x: Term) => Term} */
const positiveWord = x => eq(float(trunc_sat(int(1n, 0xffff_ffffn), x)), x)

/**
 * Positive u32 operands have an exact product q*b <= a. Their rounded f64
 * quotient cannot cross an integer boundary: its rounding error is smaller
 * than 1/b since a fits in 32 bits. Preserve signed zero and all other
 * Number cases through the native row.
 *
 * @type {(xs: readonly Term[]) => _LoweredTerm}
 */
export const remainderRow = xs => okTyped(let_('#remainder.args', make([['a', xs[0]], ['b', xs[1]]]), args => {
    const a = field(args, 'a')
    const b = field(args, 'b')
    const slow = call('Native', 'numberRemainder', [a, b])
    const rest = sub(a, mul(float(trunc_sat(u(32), div(a, b))), b))
    return if_(if_(positiveWord(a), positiveWord(b), false_), rest, slow)
}), f64)

/** The non-negative 32-bit integers, which JavaScript's `ToInt32` keeps as they are. */
const word = int(0n, 0x7FFF_FFFFn)

/** Whether a float holds an integer of `range` exactly. @type {(range: Int, x: Term) => Term} */
const exactIn = (range, x) => eq(float(trunc_sat(range, x)), x)

/**
 * A bit operator of two floats, `>>` or `&`, as a native row `row` with a
 * path of the IR's own: where the left operand is an integer in
 * `[0, 2^31 - 1]` and the right one an integer of `count`, `ToInt32` keeps
 * both as they are, and `op` of the IR, which takes unsigned integers,
 * answers what JavaScript does. `>>` takes a count in `[0, 31]`, so its
 * right shift needs no sign and no mask; `&` takes a second word. A `-0`
 * passes the test as `0`, whose answer `+0` is JavaScript's too. NaN, a
 * fraction, a negative operand and a larger one take the row.
 *
 * @type {(row: string, op: (a: Term, b: Term) => Term, count: Int) => (xs: readonly Term[]) => _LoweredTerm}
 */
const bitRow = (row, op, count) => xs => okTyped(let_(`#${row}.args`, make([['a', xs[0]], ['b', xs[1]]]), args => {
    const a = field(args, 'a')
    const b = field(args, 'b')
    return if_(if_(exactIn(word, a), exactIn(count, b), false_),
        float(op(trunc_sat(word, a), trunc_sat(count, b))),
        call('Native', row, [a, b]))
}), f64)

/** `>>` of two floats: the IR's `shr` of a word by a count in `[0, 31]`, the row `numberShiftRight` else. */
export const shiftRightRow = bitRow('numberShiftRight', shr, int(0n, 31n))

/** `&` of two floats: the IR's `and` of two words, the row `numberAnd` else. */
export const andRow = bitRow('numberAnd', and, word)

/** `|` of two floats: the IR's `or` of two words, the row `numberOr` else. */
export const orRow = bitRow('numberOr', or, word)

/** `^` of two floats: the IR's `xor` of two words, the row `numberXor` else. */
export const xorRow = bitRow('numberXor', xor, word)

/**
 * `<<`, `>>>` or `~` of floats: the row `row` of L1's natives alone, whose
 * result may leave the words that the IR's own operators keep; `~a` is
 * the row `numberXor` of `a` and `-1`.
 *
 * @type {(row: string) => (xs: readonly Term[]) => _LoweredTerm}
 */
export const nativeRow = row => xs => okTyped(call('Native', row, xs.length === 1 ? [xs[0], lit(f64, -1)] : [xs[0], xs[1]]), f64)

/** `a << b` of floats, bound once. */
export const shiftLeftRow = nativeRow('numberShiftLeft')

/** `a >>> b` of floats, bound once. */
export const unsignedShiftRightRow = nativeRow('numberUnsignedShiftRight')

/** `~a` of a float, bound once. */
export const bitwiseNotRow = nativeRow('numberXor')

/** The operator of the IR of two operands, lowered in their order. @type {(f: (a: Term, b: Term) => Term) => (xs: readonly Term[]) => _LoweredTerm} */
export const inOrder = f => xs => ok(f(xs[0], xs[1]))

/**
 * `a % b`, `a >> b` or `a & b` of two floats, `op`: L1's native row of
 * numbers `row`, `numberRemainder`, `numberShiftRight` or `numberAnd`,
 * since WASM has no instruction for `%`, nor for the conversion to a
 * 32-bit integer that the other two read, which a module lowered over the
 * runtime imports.
 *
 * @type {(op: string, row: string) => (scope: { readonly ir: Scope }, xs: readonly Term[]) => Result<Term, string>}
 */
export const numberRow = (op, row) => (scope, xs) => {
    const ts = okList(xs.map(x => typeOf(scope.ir)(x)))
    if (ts[0] === 'error') { return ts }
    const name = assertNotNullish(entry(scope.ir, 'name'))
    return !ts[1].every(isFloat) ? error(`${name}: ${op} of ${ts[1].map(show).join(' and ')} is not in this slice`)
        : !scope.ir.imports.some(([k]) => k === 'Native') ? error(`${name}: ${op} of two floats calls L1's native rows, which a module lowered without the runtime does not import`)
        : ok(call('Native', row, xs))
}

/** `~a` of a float without L1: the row `numberXor` of `a` and `-1`, bound once. */
export const complementRow = numberRow('~', 'numberXor')
