/**
 * Shorter code of the same meaning, for the emitter: instructions folded as
 * they are added, a choice between two short values made with no branch, and
 * locals that only pass a value on taken out.
 *
 * Every rule looks at the end of the code it adds to, a fixed number of
 * instructions, so it costs the same for a long function as for a short one.
 * A constant that the code ends with is always the whole of its last
 * operand, which is what makes such a rule sound.
 *
 * @module
 *
 * @import { BlockType, Expr, Instruction } from '../../../media/wasm/types.ts'
 * @import { Code } from '../reuse/module.f.js'
 */

import { bitsOf } from '../../../types/number/module.f.js'
import { contains, fromValues } from '../../../types/string_set/module.f.js'

/** Whether an instruction is a constant of a number. @type {(x: Instruction) => boolean} */
const isConst = x => x[0] === 'i32.const' || x[0] === 'i64.const' || x[0] === 'f64.const'

/** The one constant that `code` is, or `null`. @type {(code: Expr) => Instruction | null} */
export const constantOf = code => code.length === 1 && isConst(code[0]) ? code[0] : null

/** Whether `code` is the `i32` constant `v`. @type {(v: number, code: Expr) => boolean} */
const isWord = (v, code) => code.length === 1 && code[0][0] === 'i32.const' && code[0][1] === v

/** @type {(b: boolean) => Instruction} */
const truth = b => ['i32.const', b ? 1 : 0]

/** Whether the bits of a float are of no NaN. @type {(bits: bigint) => boolean} */
const plain = bits => (bits & 0x7FFF_FFFF_FFFF_FFFFn) <= 0x7FF0_0000_0000_0000n

/**
 * `code` with `x` after it, and with a rule used where one holds: a
 * comparison of two constants and a float of a constant are constants, a
 * comparison with zero is `eqz`, and the `eqz` of an equality is its
 * opposite. A word that the emitter wrapped keeps its value, so its `i64` is
 * zero where it is. Two constant floats are equal where their bits are,
 * which holds of all but NaN and the zeros, which stay as they are.
 *
 * @type {(code: Expr, x: Instruction) => Expr}
 */
export const appended = (code, x) => {
    const last = code.at(-1)
    if (last === undefined) { return [x] }
    const before = code.at(-2)
    /** The code without its last `n` instructions, then `y`. @type {(n: number, y: Instruction) => Expr} */
    const instead = (n, y) => [...code.slice(0, code.length - n), y]
    switch (x[0]) {
        case 'i32.eq': {
            return last[0] !== 'i32.const' ? [...code, x]
                : before !== undefined && before[0] === 'i32.const' ? instead(2, truth(before[1] === last[1]))
                : last[1] !== 0 ? [...code, x]
                : before !== undefined && before[0] === 'i32.wrap_i64' ? instead(2, ['i64.eqz'])
                : appended(code.slice(0, -1), ['i32.eqz'])
        }
        case 'i64.eq': {
            return last[0] !== 'i64.const' ? [...code, x]
                : before !== undefined && before[0] === 'i64.const' ? instead(2, truth(before[1] === last[1]))
                : last[1] === 0n ? instead(1, ['i64.eqz'])
                : [...code, x]
        }
        case 'f64.eq': {
            return last[0] === 'f64.const' && before !== undefined && before[0] === 'f64.const' && last[1] === before[1] && plain(last[1])
                ? instead(2, truth(true)) : [...code, x]
        }
        case 'i32.eqz': {
            switch (last[0]) {
                case 'i32.const': { return instead(1, truth(last[1] === 0)) }
                case 'i32.eq': { return instead(1, ['i32.ne']) }
                case 'i32.ne': { return instead(1, ['i32.eq']) }
                case 'i64.eq': { return instead(1, ['i64.ne']) }
                case 'i64.ne': { return instead(1, ['i64.eq']) }
                case 'f64.eq': { return instead(1, ['f64.ne']) }
                case 'f64.ne': { return instead(1, ['f64.eq']) }
                // the opposite of a truth's opposite is the truth, so no code ends with more than two
                case 'i32.eqz': { return before !== undefined && (before[0] === 'i32.eqz' || before[0] === 'i64.eqz') ? code.slice(0, -1) : [...code, x] }
                default: { return [...code, x] }
            }
        }
        case 'f64.convert_i32_u': {
            return last[0] === 'i32.const' ? instead(1, ['f64.const', bitsOf(last[1] < 0 ? last[1] + 2 ** 32 : last[1])]) : [...code, x]
        }
        case 'f64.convert_i32_s': {
            return last[0] === 'i32.const' ? instead(1, ['f64.const', bitsOf(last[1])]) : [...code, x]
        }
        default: { return [...code, x] }
    }
}

/** The most instructions that run for a choice whose other side alone was asked for. */
const most = /** @type {number} */ (5)

/**
 * Whether an instruction may run where its value is not asked for: it is
 * cheap, reads locals and the stack alone, and cannot trap.
 *
 * @type {(x: Instruction) => boolean}
 */
const free = x => {
    switch (x[0]) {
        case 'local.get':
        case 'i32.const': case 'i64.const': case 'f64.const':
        case 'i32.eqz': case 'i32.eq': case 'i32.ne': case 'i32.lt_u': case 'i32.lt_s': case 'i32.le_u': case 'i32.le_s':
        case 'i64.eqz': case 'i64.eq': case 'i64.ne': case 'i64.lt_u': case 'i64.lt_s': case 'i64.le_u': case 'i64.le_s':
        case 'f64.eq': case 'f64.ne': case 'f64.lt': case 'f64.le':
        case 'i32.and': case 'i32.or': case 'i32.xor': case 'i32.shr_u': case 'i32.shl':
        case 'i64.and': case 'i64.or': case 'i64.xor': case 'i64.shr_u': case 'i64.shl':
        case 'i32.wrap_i64': case 'i64.extend_i32_u': case 'i64.extend_i32_s': { return true }
        default: { return false }
    }
}

/** Whether a side of a choice may run where the other is asked for. @type {(code: Expr) => boolean} */
const short = code => code.length <= most && code.every(free)

/** Whether a side of a choice is a constant or a local. @type {(code: Expr) => boolean} */
const leaf = code => code.length === 1 && (isConst(code[0]) || code[0][0] === 'local.get')

/** A `select` of two leaves, or an `if`, with no `else` where that is empty. A test that ends with `eqz` goes without it where there are two sides to exchange. @type {(type: BlockType, test: Expr, yes: Expr, no: Expr) => Expr} */
const branch = (type, test, yes, no) => {
    const last = test.at(-1)
    return last !== undefined && last[0] === 'i32.eqz' && no.length > 0 ? branch(type, test.slice(0, -1), no, yes)
        : type !== null && leaf(yes) && leaf(no) ? [...yes, ...no, ...test, ['select']]
        : [...test, ['if', type], ...yes, ...(no.length === 0 ? [] : [/** @type {Instruction} */ (['else']), ...no]), ['end']]
}

/**
 * The choice of `yes` where the boolean `test` is `1` and of `no` where it
 * is `0`, of type `type`, `truths` where each side is a boolean too: the
 * test itself or its opposite, an `and` or an `or` where the side that the
 * test leaves is short, a `select` of two leaves, else an `if`.
 *
 * @type {(truths: boolean, type: BlockType, test: Expr, yes: Expr, no: Expr) => Expr}
 */
export const choice = (truths, type, test, yes, no) => {
    if (truths) {
        const opposite = () => appended(test, ['i32.eqz'])
        if (isWord(0, no)) { return isWord(1, yes) ? test : short(yes) ? [...test, ...yes, ['i32.and']] : branch(type, test, yes, no) }
        if (isWord(1, yes)) { return short(no) ? [...test, ...no, ['i32.or']] : branch(type, test, yes, no) }
        if (isWord(0, yes)) { return isWord(1, no) ? opposite() : short(no) ? [...opposite(), ...no, ['i32.and']] : branch(type, test, yes, no) }
        if (isWord(1, no) && short(yes)) { return [...opposite(), ...yes, ['i32.or']] }
    }
    return branch(type, test, yes, no)
}

/**
 * `c`, a function's code after its `params` parameters, with no local that
 * only passes a value on: a `local.set` and the `local.get` right after it
 * are a `local.tee`, a `local.tee` of a local that nothing reads then is
 * nothing, and a `local.set` of one is a `drop`.
 *
 * @type {(params: number, c: Code) => Code}
 */
export const passed = (params, { code, locals }) => {
    /** @type {Expr} */
    const joined = code.flatMap((x, k) => {
        const before = code[Number(k - 1)]
        const after = code[Number(k + 1)]
        return x[0] === 'local.get' && before !== undefined && before[0] === 'local.set' && before[1] === x[1] ? []
            : x[0] === 'local.set' && after !== undefined && after[0] === 'local.get' && after[1] === x[1] ? [['local.tee', x[1]]]
            : [x]
    })
    const reads = fromValues(joined.flatMap(x => x[0] === 'local.get' ? [`${x[1]}`] : []))
    return {
        code: joined.flatMap(x =>
            (x[0] !== 'local.set' && x[0] !== 'local.tee') || x[1] < params || contains(`${x[1]}`)(reads) ? [x]
            : x[0] === 'local.set' ? [/** @type {Instruction} */ (['drop'])] : []),
        locals,
    }
}
