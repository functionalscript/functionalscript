/**
 * Local reuse on hand-written code: what shares an index, and what may not.
 * That reused programs compute what they did is [`../proof.mjs`](../proof.mjs)'s,
 * which runs every emitted module, its locals reused.
 *
 * @import { Expr } from '../../../media/wasm/types.ts'
 * @import { _Code } from '../private.ts'
 */

import { assertEq } from '../../../asserts/module.f.js'
import { reuseLocals } from './module.f.js'

/** `code` with locals `a`, `b`, ... of the types `types`. @type {(code: Expr, ...types: readonly ('i32' | 'i64' | 'f64')[]) => _Code} */
const fn = (code, ...types) => ({ code, locals: types.map((t, k) => /** @type {const} */ ([String.fromCharCode(0x61 + k), t])) })

/** The code and the locals, as one text. @type {(c: _Code) => string} */
const text = c => `${c.code.map(x => x.filter(y => y !== null).join(' ')).join(', ')} | ${c.locals.map(([name, t]) => `${name}:${t}`).join(' ')}`

/** @type {(params: number, c: _Code, expected: string) => void} */
const reused = (params, c, expected) => assertEq(text(reuseLocals(params, c)), expected)

export const proof = {
    // Two values one after the other share one local.
    sequential: () => reused(0, fn([
        ['i64.const', 1n], ['local.set', 0], ['local.get', 0], ['drop'],
        ['i64.const', 2n], ['local.set', 1], ['local.get', 1], ['drop'],
    ], 'i64', 'i64'), 'i64.const 1, local.set 0, local.get 0, drop, i64.const 2, local.set 0, local.get 0, drop | a|b:i64'),
    // Only a local of the same type takes an index again.
    types: () => reused(0, fn([
        ['i64.const', 1n], ['local.set', 0], ['local.get', 0], ['drop'],
        ['f64.const', 2n], ['local.set', 1], ['local.get', 1], ['drop'],
    ], 'i64', 'f64'), 'i64.const 1, local.set 0, local.get 0, drop, f64.const 2, local.set 1, local.get 1, drop | a:i64 b:f64'),
    // Parameters keep their indices: the locals come after them.
    params: () => reused(2, fn([
        ['local.get', 1], ['local.set', 2], ['local.get', 2], ['drop'],
        ['local.get', 0], ['local.set', 3], ['local.get', 3], ['drop'],
    ], 'i32', 'i32'), 'local.get 1, local.set 2, local.get 2, drop, local.get 0, local.set 2, local.get 2, drop | a|b:i32'),
    // A local that the code never touches is dropped.
    unused: () => reused(0, fn([['i32.const', 1], ['local.set', 1], ['local.get', 1], ['drop']], 'i32', 'i32'),
        'i32.const 1, local.set 0, local.get 0, drop | b:i32'),
    // A read with no write before it reads the zero default: its index is its own from the start, so no
    // other local may have had it before.
    zero: () => reused(0, fn([
        ['i32.const', 1], ['local.set', 0], ['local.get', 0], ['drop'],
        ['local.get', 1], ['drop'],
    ], 'i32', 'i32'), 'i32.const 1, local.set 1, local.get 1, drop, local.get 0, drop | b:i32 a:i32'),
    // A write in an arm does not dominate a read after the `if`: the arm may not be taken.
    arm: () => reused(1, fn([
        ['i32.const', 1], ['local.set', 1], ['local.get', 1], ['drop'],
        ['local.get', 0], ['if', null], ['i32.const', 2], ['local.set', 2], ['end'],
        ['local.get', 2], ['drop'],
    ], 'i32', 'i32'), 'i32.const 1, local.set 2, local.get 2, drop, local.get 0, if, i32.const 2, local.set 1, end, local.get 1, drop | b:i32 a:i32'),
    // Nor does a write in one arm dominate a read in the other.
    arms: () => reused(1, fn([
        ['i32.const', 1], ['local.set', 1], ['local.get', 1], ['drop'],
        ['local.get', 0], ['if', null], ['i32.const', 2], ['local.set', 2], ['else'], ['local.get', 2], ['drop'], ['end'],
    ], 'i32', 'i32'), 'i32.const 1, local.set 2, local.get 2, drop, local.get 0, if, i32.const 2, local.set 1, else, local.get 1, drop, end | b:i32 a:i32'),
    // A write before a block dominates a read inside it.
    nested: () => reused(0, fn([
        ['i32.const', 1], ['local.set', 0], ['block', null], ['local.get', 0], ['drop'], ['end'],
        ['i32.const', 2], ['local.set', 1], ['local.get', 1], ['drop'],
    ], 'i32', 'i32'), 'i32.const 1, local.set 0, block, local.get 0, drop, end, i32.const 2, local.set 0, local.get 0, drop | a|b:i32'),
    // A value from before a loop and read in it lives through the whole loop: a later pass reads it too.
    acrossLoop: () => reused(1, fn([
        ['i32.const', 1], ['local.set', 1],
        ['loop', null], ['local.get', 1], ['drop'], ['i32.const', 2], ['local.set', 2], ['local.get', 2], ['drop'], ['local.get', 0], ['br_if', 0], ['end'],
    ], 'i32', 'i32'), 'i32.const 1, local.set 1, loop, local.get 1, drop, i32.const 2, local.set 2, local.get 2, drop, local.get 0, br_if 0, end | a:i32 b:i32'),
    // A value written and read in one pass of a loop is dead at its head: it shares with what comes after the loop.
    withinLoop: () => reused(1, fn([
        ['loop', null], ['i32.const', 2], ['local.set', 1], ['local.get', 1], ['drop'], ['local.get', 0], ['br_if', 0], ['end'],
        ['i32.const', 3], ['local.set', 2], ['local.get', 2], ['drop'],
    ], 'i32', 'i32'), 'loop, i32.const 2, local.set 1, local.get 1, drop, local.get 0, br_if 0, end, i32.const 3, local.set 1, local.get 1, drop | a|b:i32'),
    // A read in a loop before the write of that pass sees the zero, then the last pass's value: it lives
    // from the start through the loop, so no local inside the loop shares its index, and one after the loop may.
    carried: () => reused(1, fn([
        ['loop', null], ['i32.const', 2], ['local.set', 2], ['local.get', 2], ['drop'], ['local.get', 1], ['drop'], ['i32.const', 2], ['local.set', 1], ['local.get', 0], ['br_if', 0], ['end'],
        ['i32.const', 3], ['local.set', 3], ['local.get', 3], ['drop'],
    ], 'i32', 'i32', 'i32'), 'loop, i32.const 2, local.set 2, local.get 2, drop, local.get 1, drop, i32.const 2, local.set 1, local.get 0, br_if 0, end, i32.const 3, local.set 1, local.get 1, drop | a|c:i32 b:i32'),
    // A `local.tee` writes as a `local.set` does.
    tee: () => reused(0, fn([
        ['i32.const', 1], ['local.tee', 0], ['drop'], ['local.get', 0], ['drop'],
        ['i32.const', 2], ['local.tee', 1], ['local.get', 1], ['drop'], ['drop'],
    ], 'i32', 'i32'), 'i32.const 1, local.tee 0, drop, local.get 0, drop, i32.const 2, local.tee 0, local.get 0, drop, drop | a|b:i32'),
    // A local that several take is named for the first few of them, then `|...`.
    names: () => reused(0, fn([
        ['i32.const', 1], ['local.set', 0], ['i32.const', 2], ['local.set', 1], ['i32.const', 3], ['local.set', 2],
        ['i32.const', 4], ['local.set', 3], ['i32.const', 5], ['local.set', 4], ['i32.const', 6], ['local.set', 5],
    ], 'i32', 'i32', 'i32', 'i32', 'i32', 'i32'), 'i32.const 1, local.set 0, i32.const 2, local.set 0, i32.const 3, local.set 0, i32.const 4, local.set 0, i32.const 5, local.set 0, i32.const 6, local.set 0 | a|b|c|d|...:i32'),
    // A value from before a loop, read in it and after it, lives from its write to its last read.
    throughLoop: () => reused(1, fn([
        ['i32.const', 1], ['local.set', 1],
        ['loop', null], ['local.get', 1], ['drop'], ['local.get', 0], ['br_if', 0], ['end'],
        ['i32.const', 2], ['local.set', 2], ['local.get', 2], ['local.get', 1], ['drop'], ['drop'],
        ['i32.const', 3], ['local.set', 3], ['local.get', 3], ['drop'],
    ], 'i32', 'i32', 'i32'), 'i32.const 1, local.set 1, loop, local.get 1, drop, local.get 0, br_if 0, end, i32.const 2, local.set 2, local.get 2, local.get 1, drop, drop, i32.const 3, local.set 1, local.get 1, drop | a|c:i32 b:i32'),
    // A second write of a local keeps the first's region: the first dominates what follows both.
    rewritten: () => reused(0, fn([
        ['i32.const', 1], ['local.set', 0], ['block', null], ['i32.const', 2], ['local.set', 0], ['end'], ['local.get', 0], ['drop'],
    ], 'i32'), 'i32.const 1, local.set 0, block, i32.const 2, local.set 0, end, local.get 0, drop | a:i32'),
    // A parameter is written and read where it is.
    parameter: () => reused(1, fn([['i32.const', 1], ['local.set', 0], ['local.get', 0], ['drop']]),
        'i32.const 1, local.set 0, local.get 0, drop | '),
}
