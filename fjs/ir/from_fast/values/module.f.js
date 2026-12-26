/**
 * The exports of a program that a host reads as values, which
 * [the lowering](../module.f.js) makes before it lowers anything: an
 * export `k` that is no function becomes a constant of the module, which
 * `init` makes as it makes the module's others, after them and in the
 * order of the exports, as JavaScript evaluates them, and a function
 * `value.k` of no parameters, which answers it. `k` itself is then no
 * export, so a host that calls it finds no function, as in JavaScript,
 * and one that finds `value.k` knows that it holds a value, which may be
 * a function value that the program computed. So is a function with a rest
 * parameter: an export of the module takes a fixed count of arguments, and
 * a function value takes any, in an array.
 *
 * @module
 *
 * @import { BindingId, Block, Entry, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 */

import { after } from '../../../js/ast/unique/module.f.js'
import { fromEntries, mapHas } from '../../../types/map/module.f.js'
import { flat, unwrapped } from '../flow/module.f.js'

/** The export that answers the value of the export `k`, which no name of JavaScript's grammar is. @type {(k: string) => string} */
export const valueExport = k => `value.${k}`

/** Whether a value is a function that a host calls by its export's name, one of a fixed count of parameters. @type {(v: Value) => boolean} */
const called = v => v instanceof Array && v[0] === 'function' && v[1].rest === null

/** The bindings that statements define as functions. @type {(statements: readonly Statement[]) => readonly BindingId[]} */
const functionsOf = statements => statements.flatMap(flat).flatMap(s => s[0] === 'define' && called(s[2]) ? [s[1]] : [])

/**
 * The function of no parameters that answers the module's binding `b`,
 * which its body reads as `own`. Its target is the `k`th before the
 * module's own, `-1`, and so no other function's.
 *
 * @type {(b: BindingId, own: BindingId, k: number) => FastFunction}
 */
const reader = (b, own, k) => {
    /** @type {FastFunction['target']} */
    const target = { kind: 'function', index: -2 - k }
    return {
        target,
        parameters: [],
        rest: null,
        self: null,
        captures: [{ binding: own, value: ['ref', b] }],
        body: { statements: [], exit: ['return', target, ['ref', own]] },
    }
}

/**
 * The module `block` with each export that is no function, but those that
 * `typed` names, as its constant and its reader. A module that yields no
 * object of exports, and an export of a computed name, stay as they are,
 * which the lowering refuses.
 *
 * @type {(typed: (k: string) => boolean) => (block: Block) => Block}
 */
export const valueExports = typed => block => {
    const { statements, exit } = block
    const exports = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : null
    if (!(exports instanceof Array) || exports[0] !== 'object') { return block }
    const functions = fromEntries(functionsOf(statements).map(b => /** @type {const} */ ([b, true])))
    /** @type {(e: Entry<Value>) => boolean} */
    const isValue = e => {
        if (e[0] === '...' || typeof e[1] !== 'string' || typed(e[1])) { return false }
        // the functions that this export alone reads stand in the blocks around its value
        const [around, v] = unwrapped(e[2])
        return !called(v) && !(v instanceof Array && v[0] === 'ref' && (mapHas(functions, v[1]) || functionsOf(around).includes(v[1])))
    }
    const kinds = exports[1].map(isValue)
    if (!kinds.includes(true)) { return block }
    const first = after(block)
    /** The binding of the constant of the export at `i`, and after it the one that its reader reads. @type {(i: number) => BindingId} */
    const bindingOf = i => first + 2 * i
    /** @type {readonly Statement[]} */
    const constants = exports[1].flatMap((e, i) => e[0] === ':' && kinds[Number(i)] ? [/** @type {const} */ (['define', bindingOf(i), e[2], 'required'])] : [])
    /** @type {readonly Entry<Value>[]} */
    const entries = exports[1].map((e, i) => e[0] === ':' && typeof e[1] === 'string' && kinds[Number(i)]
        ? [':', valueExport(e[1]), ['function', reader(bindingOf(i), bindingOf(i) + 1, i)]]
        : e)
    return { statements: [...statements, ...constants], exit: ['yield', [['object', entries]]] }
}
