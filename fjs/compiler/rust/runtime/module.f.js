/**
 * The runtime as a value: `fjs/js/runtime` printed as Rust
 * ([`fjs/js/runtime/README.md`](../../../js/runtime/README.md), "How NaNVM
 * finds it").
 *
 * The module's `runtime` export is printed by the ordinary backend as any
 * module is ([`../module.f.js`](../module.f.js)'s `itemTagged`), a scope
 * that evaluates, into `pub fn runtime<A: IStaticFunction>() ->
 * Result<Any<A>, Any<A>>`: the object of `static`, `dot`, `in`, `Boolean`,
 * `structEq` and `tryFold`, which whoever runs compiled modules builds once and hands
 * each as its parameter. Every static body —
 * the function the module's `statics` export holds at an id, `Object.is`
 * — carries the NativeFunction text of its id in place of its body's,
 * since a static function is the built-in, not its body, and `String(f)`
 * of one is observable; the ordinary backend takes it as the text a caller
 * gives a node. Member factories and the bound methods `runtime.dot`
 * returns retain their ordinary function text. The scope is printed
 * with no runtime in it: a member call or a read of a static function the
 * runtime defines is refused by the backend, naming it, since the core may
 * not use what it defines — a body reaches a native through an intrinsic,
 * `slice`, and another body by reading it as a value — where the native
 * static `Object.entries`, which `statics` lists as itself, is the
 * closure the value holds.
 *
 * The two stock Rust artifacts also bind the three typed helper values
 * named by the source's `arrayBodies` export to native Rust functions.
 * Their consumers keep the common receiver dispatch, arities and function
 * texts. Ordinary runtime printing, including custom runtimes, uses source
 * bodies unless the stock substitutions are explicitly requested.
 *
 * Refused too, before the backend sees the module: a module without a
 * `runtime` export or a `statics` export that is an object literal, an
 * entry that is no function, a body
 * under a path `nanvm-lib` binds natively, and one function two ids name,
 * which JavaScript keeps apart and which could carry only one of the two
 * texts
 * ([DESIGN.md §10](../../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)).
 * A built-in is found through an import's read of its export object,
 * `{ f }.f`, which the lowering spells an import as and which folds to
 * `f`. The `statics` and `runtime` values initialize in export order, including
 * overwritten entries. Metadata uses the last export of each name, but
 * execution retains each whole value so unused tables keep their required
 * work. Exports besides those tables and the stock `arrayBodies` registration
 * are the module's own, for its types and its proof.
 *
 * @module
 *
 * @import { Exp, ExpOp } from '../../../edag/types.ts'
 * @import { Uses } from '../../../edag/rust/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { SuppliedValue } from '../types.ts'
 * @import { _BuiltIn, _Resolved, _Sequenced, _Table } from './private.ts'
 */

import { error, mapOk, ok, okList, okThen } from '../../../types/result/module.f.js'
import { useLinesTagged } from '../../../rust/serializer/module.f.js'
import { generatedHeader } from '../../../media/rust/item/module.f.js'
import { tagged, untagged } from '../../../text/marked/module.f.js'
import { isNative } from '../../../js/static/module.f.js'
import { isStatic, nativeFunctionText, staticPath } from '../../../edag/module.f.js'
import { itemTagged } from '../module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { assertNotNullish } from '../../../asserts/module.f.js'

/** Inspect a sequence's value without forgetting the required work before it. @type {(root: Exp) => _Sequenced} */
const sequenced = root => {
    let value = root
    /** @type {readonly Exp[]} */
    let prefix = []
    while (value instanceof Array && value[0] === ',') {
        prefix = [...prefix, ...value[1].slice(0, -1)]
        const next = value[1].at(-1)
        value = next === undefined ? ['undefined'] : next
    }
    return { prefix, value }
}

/**
 * The properties of an object literal written out, each `[':', key, value]`
 * with a literal key, in evaluation order; or `null` for any other node,
 * a spread or a computed key
 * among them. A member of an object literal is a property or a spread,
 * each an array, so its tag is read as one.
 *
 * @type {(root: Exp) => readonly (readonly any[])[] | null}
 */
const literalEntries = root => {
    const node = sequenced(root).value
    if (!(node instanceof Array) || node[0] !== '{}') { return null }
    const properties = /** @type {readonly (readonly any[])[]} */ (node[1])
    return properties.every(p => p[0] === ':' && typeof p[1] === 'string') ? properties : null
}

/** Metadata observes the last writing of a key; execution retains all entries. @type {(root: Exp) => readonly (readonly any[])[] | null} */
const literalProperties = root => {
    const properties = literalEntries(root)
    return properties === null ? null
        : properties.filter((p, i) => properties.findLastIndex(q => q[1] === p[1]) === i)
}

/**
 * A module-level node the `statics` table holds, resolved: a function,
 * which is a built-in; a native static the table lists as itself,
 * `Object.entries`, which is no built-in of the module's; or anything
 * else, which is no built-in. An import is read off its export object by a literal key,
 * `{ f }.f`, and folds to the property's value, resolved in turn.
 *
 * @type {(node: Exp) => _Resolved}
 */
const resolve = root => {
    const node = sequenced(root).value
    if (!(node instanceof Array)) { return ['other', node] }
    const [id, a, key] = /** @type {readonly any[]} */ (node)
    if (id === '=>' || id === 'fn') { return ['function', node] }
    if (isStatic(node) && isNative(staticPath(node[0]))) { return ['native', node] }
    if (id === '.' && node.length === 3 && typeof key === 'string') {
        const property = literalProperties(a)?.find(p => p[1] === key)
        return property === undefined ? ['other', node] : resolve(/** @type {Exp} */ (property[2]))
    }
    return ['other', node]
}

/**
 * The built-ins the `statics` export holds: each key an id a static path
 * admits, `Object.is` — which `fjs/js/runtime/types.ts` pins, so the
 * printer takes the keys as given — and each entry resolving to a function
 * node, the body carrying the NativeFunction text of the id — or, at a
 * path `nanvm-lib` binds natively, the native static as itself, passed
 * over, since `nanvm-lib` writes it. Or the refusal: a value that is no
 * object literal, an entry that is no function, a body at a native path.
 *
 * @type {(table: Exp) => Result<readonly _BuiltIn[], readonly unknown[]>}
 */
const builtIns = table => {
    const entries = literalProperties(table)
    if (entries === null) { return error(['no `statics` export of an object literal', table]) }
    /** @type {(property: readonly any[]) => Result<readonly _BuiltIn[], readonly unknown[]>} */
    const builtIn = ([, id, node]) => {
        const [kind, resolved] = resolve(node)
        return isNative(staticPath(id))
            ? kind === 'native' ? ok([]) : error(['a body for a static every executor binds natively', id])
            : kind === 'function' ? ok([{ name: id, node: resolved }])
            : error(['a built-in that is no function', id])
    }
    return mapOk((/** @type {readonly (readonly _BuiltIn[])[]} */ lists) => lists.flat())(okList(entries.map(builtIn)))
}

/** Distinct projections of the same member denote one callable.
 * @type {(a: readonly unknown[], b: readonly unknown[]) => boolean} */
const sameFunction = (a, b) => a === b || a[0] === 'fn' && b[0] === 'fn' && a[1] === b[1] && a[2] === b[2]

/**
 * Only the stock runtime generator opts in. Its source names the exact three
 * values eligible for substitution, including the two calls that construct
 * reduction bodies. Every consumer of the same node gets the same local.
 * @type {(table: Exp) => Result<readonly SuppliedValue[], readonly unknown[]>}
 */
const arrayBindings = table => {
    const properties = literalProperties(table)
    const names = /** @type {const} */ ([['map', 'array_map_body'], ['reduce', 'array_reduce_body'], ['reduceRight', 'array_reduce_right_body']])
    return okList(names.map(/** @returns {Result<SuppliedValue, readonly unknown[]>} */ ([key, name]) => {
        const property = properties?.find(p => p[1] === key)
        if (property === undefined) { return error(['missing typed array body', key]) }
        const node = sequenced(property[2]).value
        if (!(node instanceof Array) || !['=>', 'fn', '()'].includes(node[0])) {
            return error(['expected a typed array function or factory call', key])
        }
        return ok([node, name, `nanvm_lib::vm::unstable::${name}::<A>()`])
    }))
}

/**
 * The module's `runtime` export, the value, and every built-in its
 * `statics` export names, {@link builtIns}. Or the refusal: a module that
 * is no object of exports, one without the `runtime` export or the
 * `statics` export, what {@link builtIns} refuses, and one function two
 * ids name, which JavaScript keeps apart, `isNaN` and `Number.isNaN`,
 * and which could carry only one text.
 *
 * @type {(root: Exp, stockArrays: boolean) => Result<_Table, readonly unknown[]>}
 */
const table = (root, stockArrays) => {
    const sequence = sequenced(root)
    const exports = literalEntries(sequence.value)
    if (exports === null) { return error(['the runtime module is no object of exports', root]) }
    const runtime = exports.findLast(p => p[1] === 'runtime')
    if (runtime === undefined) { return error(['no `runtime` export', root]) }
    const statics = exports.findLast(p => p[1] === 'statics')
    if (statics === undefined) { return error(['no `statics` export of an object literal', root]) }
    return okThen((/** @type {readonly _BuiltIn[]} */ all) => {
        const twice = all.find((b, i) => all.findIndex(c => sameFunction(c.node, b.node)) !== i)
        /** @type {readonly Exp[]} */
        const initializers = exports.filter(p => p[1] === 'statics' || p[1] === 'runtime').map(p => p[2])
        /** @type {Exp} */
        const value = [',', [...sequence.prefix, ...initializers, runtime[2]]]
        if (twice !== undefined) { return error(['a function two built-ins name; JavaScript keeps them apart', entry(twice, 'name')]) }
        const bodies = exports.findLast(p => p[1] === 'arrayBodies')
        return mapOk((/** @type {readonly SuppliedValue[]} */ supplied) => ({ builtIns: all, value, supplied }))(
            stockArrays && bodies !== undefined ? arrayBindings(bodies[2]) : ok([]))
    })(builtIns(statics[2]))
}

/**
 * The runtime as a value, tagged, with the names it spells: the `runtime`
 * export object printed by the ordinary backend with no runtime in its
 * scope, every static body carrying the NativeFunction text of its id.
 *
 * @type {(sections: _Table, native: boolean) => Result<{ readonly lines: readonly string[], readonly uses: Uses, readonly bound: string }, readonly unknown[]>}
 */
const valueLines = ({ builtIns, value, supplied }, native) => {
    /** @type {(node: ExpOp) => string | undefined} */
    const text = node => {
        const named = builtIns.find(b => sameFunction(b.node, node))
        return named === undefined ? undefined : nativeFunctionText(`${assertNotNullish(entry(named, 'name')).split('.').at(-1)}`)
    }
    return mapOk((/** @type {{ readonly lines: readonly string[], readonly uses: Uses, readonly bound: string }} */ { lines, uses, bound }) => ({
        lines: [
            tagged('comment')('/// The runtime as a value: the `runtime` export of `fjs/js/runtime`, its `static`, `dot`, `in` and `Boolean`'),
            tagged('comment')('/// functions, the first two over the tables they close over, as the ordinary backend prints any module — every'),
            tagged('comment')('/// static body a closure carrying the NativeFunction text of its id, `Object.entries` the built-in'),
            tagged('comment')('/// itself. Built once by whoever runs compiled modules and handed to each as its parameter'),
            tagged('comment')('/// (`fjs/js/runtime/README.md`).'),
            ...(supplied.length === 0 ? [] : [tagged('comment')('/// The common map, reduce and reduceRight wrappers capture native Rust array helpers.')]),
            ...lines,
        ],
        uses,
        bound,
    }))(itemTagged('runtime', text, null, native, supplied)(value))
}

/**
 * The runtime of the module `root` as Rust, tagged, or the refusal: the
 * generated header, the `use` lines for every name the value spells, and
 * the value, {@link valueLines}.
 *
 * @type {(root: Exp, native?: boolean, stockArrays?: boolean) => Result<string, readonly unknown[]>}
 */
export const generateRuntimeTagged = (root, native = false, stockArrays = false) => okThen((/** @type {_Table} */ sections) =>
    mapOk((/** @type {{ readonly lines: readonly string[], readonly uses: Uses, readonly bound: string }} */ { lines, uses, bound }) => [
        tagged('comment')(generatedHeader('`npm run gen` from `fjs/js/runtime/module.f.js`', 'change the runtime and regenerate')),
        '',
        ...useLinesTagged(uses, native ? null : bound),
        '',
        ...lines,
        '',
    ].join('\n'))(valueLines(sections, native)))(table(root, stockArrays))

/**
 * {@link generateRuntimeTagged} as plain text, with a refusal as text:
 * `[reason, detail]` pairs joined as `../module.f.js` joins its own.
 *
 * @type {(root: Exp, native?: boolean, stockArrays?: boolean) => Result<string, string>}
 */
export const generateRuntime = (root, native = false, stockArrays = false) => {
    const result = generateRuntimeTagged(root, native, stockArrays)
    return result[0] === 'ok' ? ok(untagged(result[1])) : error(result[1].map(value => String(value)).join(': '))
}
