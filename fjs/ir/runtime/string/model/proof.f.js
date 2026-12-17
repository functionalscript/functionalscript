/**
 * Proofs of the model of String's IR module where the IR heap holds long
 * strings: what the IR makes is short at 2 units at most, `concat` answers
 * an operand where the other is empty, `substring` fails outside its
 * string and answers the string itself for every unit, and every
 * operation fails on a string of the host's (no-Rust 7e5).
 *
 * @import { Form, Str } from './types.ts'
 */

import { assertEq } from '../../../../asserts/module.f.js'
import { concat, made, substring, unit } from './module.f.js'

/** A string of `form` and the units of `text`. @type {(form: Form, text: string) => Str} */
const str = (form, text) => ({ form, units: [...text].map(c => c.charCodeAt(0)) })

/** A string as its form and its text, or `null`. @type {(s: Str | null) => string} */
const shown = s => s === null ? 'null' : `${s.form} ${String.fromCharCode(...s.units)}`

export const proof = {
    // What the IR makes is a short box at 2 units at most, as NaNVM's policy B boxes them, and a block otherwise.
    made: () => {
        assertEq(['', 'x', 'xy', 'xyz'].map(t => shown(made(str('ir', t).units))).join(), 'short ,short x,short xy,ir xyz')
    },
    // An empty operand answers the other as it is, and two strings of the IR join in the IR.
    concat: () => {
        const [empty, x, xy, long] = [str('short', ''), str('short', 'x'), str('short', 'xy'), str('ir', 'long')]
        assertEq(concat(empty, long), long)
        assertEq(concat(long, empty), long)
        assertEq(concat(empty, empty), empty)
        assertEq(shown(concat(x, x)), 'short xx')
        assertEq(shown(concat(x, xy)), 'ir xxy')
        assertEq(shown(concat(long, x)), 'ir longx')
    },
    // A host's operand is misuse: the module fails (no-Rust 7e5).
    concatHosted: () => {
        const [host, x, empty] = [str('host', 'h'), str('short', 'x'), str('short', '')]
        assertEq([concat(host, x), concat(x, host), concat(empty, host)].map(shown).join(), 'null,null,null')
    },
    // A substring outside its string fails; every unit is the string itself, and any other part what the IR makes.
    substring: () => {
        const s = str('ir', 'hello')
        assertEq([[0, 6], [3, 2], [-1, 2], [6, 6]].map(([i, j]) => shown(substring(s, i, j))).join(), 'null,null,null,null')
        assertEq(substring(s, 0, 5), s)
        assertEq([[2, 2], [1, 2], [1, 3], [1, 4]].map(([i, j]) => shown(substring(s, i, j))).join(), 'short ,short e,short el,ir ell')
        const t = str('short', 'ab')
        assertEq(substring(t, 0, 2), t)
        assertEq(shown(substring(t, 1, 2)), 'short b')
    },
    // A host's string is misuse: every part, and every unit, fails (no-Rust 7e5).
    substringHosted: () => {
        const h = str('host', 'hello')
        assertEq([[0, 5], [1, 3], [5, 5]].map(([i, j]) => shown(substring(h, i, j))).join(), 'null,null,null')
        assertEq(`${unit(h, 0)}`, 'null')
    },
    // A unit past either end fails.
    unit: () => {
        const s = str('short', 'ab')
        assertEq([-1, 0, 1, 2].map(i => `${unit(s, i)}`).join(), 'null,97,98,null')
    },
}
