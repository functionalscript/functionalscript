/**
 * Boxed number literals made once, lever P2 of the perf demos: the lowering boxes a number literal as `any` with `Any.from_f64` where
 * it stands, so a loop that compares with `1` or passes `1` to L1 boxes
 * and drops it each round. This pass makes each such value a constant of
 * the module, `#n0` first, in the order that the functions box them, typed
 * `any.only(number)` as `Any.from_f64` answers so that it meets a narrowed
 * result or parameter as the literal did, which
 * `init` boxes once, and reads that constant where the value was boxed.
 * A constant is borrowed, so a read that only reads the value copies
 * nothing, and the lifetime pass copies it where the context takes it over.
 * The constants of the module box their own literals once already, so the
 * pass leaves them as they are. Two literals are one constant where they
 * are the same value, as `Object.is` says, so `0` and `-0` are two.
 *
 * @module
 *
 * @import { Stack } from '../../../types/stack_walk/types.ts'
 * @import { StringSet } from '../../../types/string_set/types.ts'
 * @import { Split } from '../../split/types.ts'
 * @import { ConstantOf, Module, Term } from '../../types.ts'
 */

import { fromBottom } from '../../../types/stack_walk/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { stateScan } from '../../../types/list/module.f.js'
import { contains, empty, set } from '../../../types/string_set/module.f.js'
import { any, string } from '../../l0/module.f.js'
import { call, constant, f64c, lit, only, terms, withTerms } from '../../module.f.js'
import { done, settleSplit, splitMap } from '../../split/module.f.js'
import { isFloat } from '../numbers/module.f.js'

/**
 * The most digits of a bigint that is a constant. The value of a longer text
 * may pass the runtime's limit of a bigint, and the row then throws: where the
 * literal is evaluated, not when the module starts.
 */
const mostDigits = 1024

/** Whether a text is a bigint's as the lowering writes it, digits, after `-` where it is negative, and no longer than {@link mostDigits}. @type {(s: string) => boolean} */
const isDecimal = s => {
    const digits = s.startsWith('-') ? s.slice(1) : s
    return digits !== '' && digits.length <= mostDigits && digits.split('').every(c => c >= '0' && c <= '9')
}

/**
 * The number or the bigint that a term boxes, `Any.from_f64` of a float
 * literal or `Native.stringToBigInt` of a bigint's decimal text, or `null`.
 *
 * @type {(t: Term) => number | bigint | null}
 */
export const boxed = t => {
    if (t[0] !== 'call' || t[3].length !== 1) { return null }
    const [x] = t[3]
    if (x[0] !== 'lit') { return null }
    if (t[1] === 'Native' && t[2] === 'stringToBigInt') { return typeof x[2] === 'string' && isDecimal(x[2]) ? BigInt(x[2]) : null }
    return t[1] === 'Any' && t[2] === 'from_f64' && isFloat(x[1]) && typeof x[2] === 'number' ? x[2] : null
}

/** The constant that boxes a number or a bigint. @type {(v: number | bigint) => ConstantOf<Term>} */
const constantOf = v => typeof v === 'bigint'
    ? { type: only(any, 'bigint'), value: call('Native', 'stringToBigInt', [lit(string, String(v))]) }
    : { type: only(any, 'number'), value: call('Any', 'from_f64', [lit(f64c, v)]) }

/** The name of the constant of the `k`th number, of names that start with `prefix`. @type {(prefix: string) => (k: number) => string} */
export const namedBy = prefix => k => `${prefix}${k}`

/** The name of the constant of the `k`th number, where the module has no constant of its own that starts with `#n`. */
export const nameOf = namedBy('#n')

/**
 * The first of `#n`, `#nn`, `#nnn` and so on that no name of `names`
 * starts with, so that no constant that the pass makes is named as one of
 * the module's own.
 *
 * @type {(names: readonly string[]) => string}
 */
export const prefixOf = names => {
    /** @type {(p: string) => string} */
    const free = p => names.some(x => x.startsWith(p)) ? free(`${p}n`) : p
    return free('#n')
}

/**
 * A term with each boxed literal read from the constant of its number, and
 * the numbers so far, in their order, with those it boxes added, where the
 * constants are named by `name`.
 *
 * @type {(name: (k: number) => string) => (numbers: readonly (number | bigint)[], t: Term) => readonly [Term, readonly (number | bigint)[]]}
 */
export const replaceBy = name => {
    /** @type {(numbers: readonly (number | bigint)[], t: Term) => readonly [Term, readonly (number | bigint)[]]} */
    const replace = (numbers, t) => {
        const v = boxed(t)
        if (v !== null) {
            const k = numbers.findIndex(x => Object.is(x, v))
            return k === -1 ? [constant('self', name(numbers.length)), [...numbers, v]] : [constant('self', name(k)), numbers]
        }
        const xs = terms(t)
        /** @type {Stack<Term>} */
        let made = null
        let found = numbers
        for (const x of xs) {
            const [y, ns] = replace(found, x)
            made = { top: y, rest: made }
            found = ns
        }
        const ys = fromBottom(made)
        return [ys.every((y, j) => y === xs[Number(j)]) ? t : withTerms(t, ys), found]
    }
    return replace
}

/** {@link replaceBy} with the names of {@link nameOf}. */
export const replace = replaceBy(nameOf)

/** Whether a number or a bigint is met for the first time, as `Object.is` tells them apart, and those met with it. @type {(v: number | bigint, seen: StringSet) => readonly [boolean, StringSet]} */
const isFirst = (v, seen) => {
    const key = typeof v === 'bigint' ? `${v}n` : Object.is(v, -0) ? '-0' : `${v}`
    return [!contains(key)(seen), set(key)(seen)]
}

/** No number. @type {readonly (number | bigint)[]} */
const none = []

/**
 * The module with each number that its functions box made once, as a
 * constant before its own, which may read none of them. The constants are
 * named by {@link prefixOf} the module's own, so none is named as one of them.
 *
 * Its work is in parts: the numbers that each function boxes, then each
 * function that boxes one written over the numbers of all.
 *
 * @type {(m: Module) => Split<Module>}
 */
export const literalsSplit = m => {
    const name = namedBy(prefixOf((m.constants ?? []).map(([n]) => n)))
    const walk = replaceBy(name)
    /** The numbers that a function boxes, in their order. @type {(entry: Module['functions'][number]) => readonly (number | bigint)[]} */
    const numbersOf = ([, f]) => {
        const [, numbers] = walk(none, f.body)
        return numbers
    }
    /** The module, of the numbers that each of its functions boxes. @type {(each: readonly (readonly (number | bigint)[])[]) => Split<Module>} */
    const boxing = each => {
        const all = each.flatMap(numbers => numbers)
        const firsts = toArray(stateScan(isFirst)(empty)(all))
        const numbers = all.filter((_, k) => firsts[Number(k)])
        if (numbers.length === 0) { return done(m) }
        /** @type {NonNullable<Module['constants']>} */
        const made = numbers.map((v, k) => [name(k), constantOf(v)])
        /** The function `j` with its numbers read from their constants. @type {(entry: Module['functions'][number], j: number) => Module['functions'][number]} */
        const reading = (entry, j) => {
            if (each[Number(j)].length === 0) { return entry }
            const [k, f] = entry
            const [body] = walk(numbers, f.body)
            return [k, { ...f, body }]
        }
        return splitMap(reading, m.functions, functions => done({ ...m, constants: [...made, ...(m.constants ?? [])], functions }))
    }
    return splitMap(numbersOf, m.functions, boxing)
}

/** {@link literalsSplit}, one part after another. @type {(m: Module) => Module} */
export const literals = m => settleSplit(literalsSplit(m))
