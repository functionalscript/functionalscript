/**
 * The runtime as a value: `fjs/js/runtime` printed as Rust
 * ([`fjs/js/runtime/README.md`](../../../js/runtime/README.md), "How NaNVM
 * finds it").
 *
 * The module's `runtime` export is printed by the ordinary backend as any
 * module is ([`../module.f.js`](../module.f.js)'s `itemWith`), a scope
 * that evaluates, into `pub fn runtime() -> Any`: the object of `static`, `dot`, `in`, `Boolean`,
 * `structEq` and `tryFold`, which each compiled module that uses a built-in
 * carries, pruned to what it uses. Every static body —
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
 * The two stock Rust artifacts also bind the iteration helpers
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
 * @import { Literals, Printer, Uses, StaticLink } from '../../../rust/serializer/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Marked } from '../../../text/marked/types.ts'
 * @import { Bundle, FunctionItem, SuppliedValue } from '../types.ts'
 * @import { RuntimeUses } from '../../../edag/rust/types.ts'
 * @import { _BuiltIn, _Resolved, _Sequenced, _Table } from './private.ts'
 */

import { error, mapOk, ok, okList, okThen } from '../../../types/result/module.f.js'
import { plainPrinter, taggedPrinter } from '../../../rust/serializer/module.f.js'
import { builtInIdentifier } from '../../../media/rust/module.f.js'
import { generatedHeader } from '../../../media/rust/item/module.f.js'
import { isNative } from '../../../js/static/module.f.js'
import { arrow, isStatic, nativeFunctionText, staticPath } from '../../../edag/module.f.js'
import { bothUses, bundleWith, generateWith as generateModule, itemWith, marked, moduleText, report, toRust, toRustMarked } from '../module.f.js'
import { needsRuntime, runtimeUses } from '../../../edag/rust/module.f.js'
import { operandsOf, visit } from '../../../edag/sharing/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { empty as noLiterals } from '../../../types/map/module.f.js'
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
 * Only the stock runtime generator opts in. Its source names the exact four
 * values eligible for substitution, including the two calls that construct
 * reduction bodies. Every consumer of the same node gets the same local.
 * @type {(table: Exp) => Result<readonly SuppliedValue[], readonly unknown[]>}
 */
const arrayBindings = table => {
    const properties = literalProperties(table)
    const names = /** @type {const} */ ([['map', 'array_map_body'], ['reduce', 'array_reduce_body'], ['reduceRight', 'array_reduce_right_body'], ['tryFold', 'try_fold_body']])
    return okList(names.map(/** @returns {Result<SuppliedValue, readonly unknown[]>} */ ([key, name]) => {
        const property = properties?.find(p => p[1] === key)
        if (property === undefined) { return error(['missing typed array body', key]) }
        const node = sequenced(property[2]).value
        if (!(node instanceof Array) || !['=>', 'fn', '()'].includes(node[0])) {
            return error(['expected a typed array function or factory call', key])
        }
        return ok([node, name, `nanvm_lib::vm::unstable::${name}()`])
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
        const member = exports.findLast(p => p[1] === 'member')
        return mapOk((/** @type {readonly SuppliedValue[]} */ supplied) => ({
            builtIns: all, value, supplied, runtime: runtime[2], statics: statics[2], member: member?.[2],
        }))(
            stockArrays && bodies !== undefined ? arrayBindings(bodies[2]) : ok([]))
    })(builtIns(statics[2]))
}

/** The properties of the keys alone, as an object literal. @type {(properties: readonly (readonly any[])[], keys: readonly string[]) => Exp} */
const only = (properties, keys) => ['{}', /** @type {any} */ (properties.filter(p => keys.includes(p[1])))]

/** A function closing over `to` where it closed over `from`; any other node as it is. @type {(node: Exp, from: Exp | undefined, to: Exp | undefined) => Exp} */
const rebound = (node, from, to) => node instanceof Array && node[0] === '=>' && node[2].length > 0
    ? arrow(node[1], node[2].map(slot => slot === from && to !== undefined ? to : slot), node[3], node[4])
    : node

/** Native replacements read during initialization of the given graph root.
 * @type {(value: Exp, supplied: readonly SuppliedValue[]) => readonly SuppliedValue[]} */
const reachedSupplied = (value, supplied) => {
    // A supplied value is bound for the scope that builds the runtime, not
    // for a body: a node only a body reaches is that body's computation.
    // It stands in place of its node, so what only its operands reach is
    // not built; and evaluated for nothing, ahead of a sequence's value,
    // it is not read.
    /** @type {(node: unknown) => boolean} */
    const isSupplied = node => supplied.some(([s]) => s === node)
    /** @type {(node: readonly unknown[]) => readonly unknown[]} */
    const operands = node => isSupplied(node) ? []
        : operandsOf(node).filter((operand, index, all) => node[0] !== ',' || index === all.length - 1 || !isSupplied(operand))
    const reached = visit(operands)(value)
    return supplied.filter(([node]) => reached.some(([r]) => r === node))
}

/**
 * The runtime a program that uses `uses` needs, and no more: of the
 * `runtime` object, the operators the program spells, `static` if it reads
 * a static, over a table of the ids it reads, and `dot` if it calls a name
 * the `member` table holds, over a table of those names. A call of any
 * other name finds no body with or without `dot`, so its absence changes
 * no answer (`nanvm/lib/src/vm/lambda/member.rs`). A `member` table the
 * module does not export is not known, and `dot` stays whole for any name.
 *
 * A pruned runtime is definitions selected by key. What the whole runtime
 * evaluates besides them — the module's initialization, an entry no
 * program reads — is not evaluated, and neither is its throw: the whole
 * runtime, {@link valueLines} of the table as it is, keeps that work.
 * A runtime whose `runtime` export is no object literal is not pruned.
 *
 * @type {(uses: RuntimeUses) => (table: _Table) => _Table}
 */
const pruned = uses => table => {
    const properties = literalProperties(table.runtime)
    if (properties === null) { return table }
    const members = table.member === undefined ? null : literalProperties(table.member)
    const named = members === null ? uses.members : uses.members.filter(name => members.some(p => p[1] === name))
    /** @type {readonly string[]} */
    const keys = [...uses.operators, ...(uses.statics.length === 0 ? [] : ['static']), ...(named.length === 0 ? [] : ['dot'])]
    const statics = only(assertNotNullish(literalProperties(table.statics)), uses.statics)
    const member = members === null ? undefined : only(members, named)
    const value = only(properties.map(([tag, key, node]) => [tag, key, rebound(rebound(node, table.statics, statics), table.member, member)]), keys)
    return { ...table, value, supplied: reachedSupplied(value, table.supplied) }
}

/** The NativeFunction text of a built-in's id, for the node of one. @type {(builtIns: readonly _BuiltIn[]) => (node: ExpOp) => string | undefined} */
const textOf = builtIns => node => {
    const named = builtIns.find(b => sameFunction(b.node, node))
    return named === undefined ? undefined : nativeFunctionText(`${assertNotNullish(entry(named, 'name')).split('.').at(-1)}`)
}

/**
 * The runtime as a value, with the names it spells: the `runtime`
 * export object printed by the ordinary backend with no runtime in its
 * scope, every static body carrying the NativeFunction text of its id.
 *
 * @type {(printer: Printer, sections: _Table) => Result<FunctionItem, readonly unknown[]>}
 */
const valueLines = (printer, { builtIns, value, supplied }) => {
    const comment = printer.mark('comment')
    const text = textOf(builtIns)
    return mapOk((/** @type {FunctionItem} */ { lines, uses }) => ({
        lines: [
            comment('/// The runtime as a value: the `runtime` export of `fjs/js/runtime`, its `static`, `dot`, `in` and `Boolean`'),
            comment('/// functions, the first two over the tables they close over, as the ordinary backend prints any module — every'),
            comment('/// static body a closure carrying the NativeFunction text of its id, `Object.entries` the built-in'),
            comment('/// itself. A compiled module that uses a built-in carries it, pruned to what the module uses'),
            comment('/// (`fjs/js/runtime/README.md`).'),
            ...(supplied.length === 0 ? [] : [comment('/// The common map, reduce and reduceRight wrappers capture native Rust array helpers.')]),
            ...lines,
        ],
        uses,
    }))(itemWith(printer)('runtime', text, null, supplied)(value))
}

/**
 * The runtime of the module `root` as Rust, or the refusal: the
 * generated header, the `use` lines for every name the value spells, and
 * the value, {@link valueLines}; of a runtime {@link pruned} to `uses`, if
 * given.
 *
 * @type {(printer: Printer) => (root: Exp, stockArrays?: boolean, uses?: RuntimeUses) => Result<string, readonly unknown[]>}
 */
const generateWith = printer => {
    const header = generatedHeader('`npm run gen` from `fjs/js/runtime/module.f.js`', 'change the runtime and regenerate')
    return (root, stockArrays = false, uses = undefined) => okThen((/** @type {_Table} */ sections) =>
        mapOk(moduleText(printer, header))(valueLines(printer, uses === undefined ? sections : pruned(uses)(sections))))(table(root, stockArrays))
}

/**
 * The runtime of the module `runtime`, {@link pruned} to `uses` and printed
 * for the function that carries it: what a compiled module puts ahead of
 * its own scope ({@link bundledWith}), and a file of several scopes ahead
 * of them all (`fjs/nanvm/rust`).
 *
 * @type {(printer: Printer) => (runtime: Exp, stockArrays?: boolean) => (uses: RuntimeUses) => Result<Bundle, readonly unknown[]>}
 */
export const bundleOf = printer => {
    const bundle = bundleWith(printer)
    return (runtime, stockArrays = false) => {
        const whole = table(runtime, stockArrays)
        return uses => okThen((/** @type {_Table} */ sections) => {
            if (uses.statics.length === 0) {
                const { builtIns, value, supplied } = pruned(uses)(sections)
                return bundle(textOf(builtIns), supplied)(value)
            }
            const entries = assertNotNullish(literalProperties(sections.statics))
            const text = textOf(sections.builtIns)
            const selected = uses.statics.map(id => entries.find(p => p[1] === id))
            const missing = uses.statics.find((_, i) => selected[Number(i)] === undefined)
            if (missing !== undefined) { return error(['the runtime has no static function', missing]) }
            /** @type {readonly StaticLink[]} */
            const links = uses.statics.map((id, i) => {
                const node = assertNotNullish(selected[Number(i)])[2]
                return { id, local: `builtin_${builtInIdentifier(id)}`, direct: node[0] === '=>' && node[2].length === 0 }
            })
            /** @type {Literals} */
            let known = noLiterals
            /** @type {Uses} */
            let imports = { vm: [], unstable: [] }
            /** @type {readonly string[]} */
            let declarations = []
            const keyword = printer.mark('keyword')
            for (let i = 0; i < links.length; i += 1) {
                const link = links[Number(i)]
                if (!link.direct) { continue }
                const node = assertNotNullish(selected[Number(i)])[2]
                const built = bundle(text, [], known)(node)
                if (built[0] === 'error') { return built }
                const scope = built[1].scope
                known = scope.literals
                imports = bothUses(imports, scope.uses)
                declarations = [...declarations, ...scope.statics,
                    `    ${keyword('fn')} ${link.local}() -> Any {`, ...scope.lines.map(line => `    ${line}`), '    }']
            }
            const members = pruned({ ...uses, statics: [] })(sections)
            const bound = links.flatMap((link, i) => link.direct ? [] : [assertNotNullish(selected[Number(i)])[2]])
            /** @type {Exp} */
            const root = bound.length === 0 ? members.value : ['[]', [members.value, ...bound]]
            // Other built-ins can themselves capture one of the exported functions.
            // Share that callable with the program even when it appears in both scopes.
            const shared = links.flatMap((link, i) => link.direct
                ? [/** @type {const} */ ([assertNotNullish(selected[Number(i)])[2], `${link.local}()`])] : [])
            const directImports = imports
            const directDeclarations = declarations
            return mapOk((/** @type {Bundle} */ inner) => ({
                ...inner, links, directUses: bound.length === 0 && literalProperties(members.value)?.length === 0 ? directImports : undefined,
                scope: { ...inner.scope, statics: [...directDeclarations, ...inner.scope.statics], uses: bothUses(directImports, inner.scope.uses) },
            }))(bundle(text, reachedSupplied(root, sections.supplied), known, bound.length > 0, shared)(root))
        })(whole)
    }
}

/**
 * A compiled module that carries its runtime: the module `root` as Rust,
 * `pub fn module`, with the runtime of the module `runtime` built in the
 * same function, {@link pruned} to what `root` uses, and the two sharing
 * one set of literal statics (`../module.f.js`'s `itemWith`). A module
 * that needs no runtime is printed as it is without one. `stockArrays`
 * binds the iteration bodies of the stock runtime, as it does for the
 * runtime's own item.
 *
 * @type {(printer: Printer) => (runtime: Exp, stockArrays?: boolean) => (root: Exp) => Result<string, readonly unknown[]>}
 */
export const bundledWith = printer => {
    const generate = generateModule(printer)
    const bundle = bundleOf(printer)
    return (runtime, stockArrays = false) => {
        const carried = bundle(runtime, stockArrays)
        return root => needsRuntime(root)
            ? okThen((/** @type {Bundle} */ b) => generate(root, b))(carried(runtimeUses(root)))
            : generate(root)
    }
}

/** A module with its runtime, as plain Rust. @type {ReturnType<typeof bundledWith>} */
export const bundled = bundledWith(plainPrinter)

/**
 * The writer of `.rs` modules over a runtime: each module carries the
 * runtime `runtime`, {@link bundled}, with the iteration bodies the
 * runtime registers bound natively; or, with no runtime, the module alone,
 * `toRust`, which refuses a module that reads a built-in. A refusal is reported
 * as `toRust` reports its own.
 *
 * @type {(runtime: Exp | undefined) => (root: Exp) => Result<string, string>}
 */
export const toRustOver = runtime => runtime === undefined ? toRust : report(bundled(runtime, true))

/**
 * {@link toRustOver} as marked text, as `toRustMarked` is `toRust`'s.
 * @type {(runtime: Exp | undefined) => (root: Exp) => Result<Marked, string>}
 */
export const toRustMarkedOver = runtime => runtime === undefined ? toRustMarked : marked(report(bundledWith(taggedPrinter)(runtime, true)))

/** The runtime module with its token kinds. @type {ReturnType<typeof generateWith>} */
export const generateRuntimeTagged = generateWith(taggedPrinter)

const plainRuntime = generateWith(plainPrinter)

/**
 * The runtime as plain Rust, with a refusal as text: `[reason, detail]`
 * pairs joined as `../module.f.js` joins its own.
 *
 * @type {(root: Exp, stockArrays?: boolean, uses?: RuntimeUses) => Result<string, string>}
 */
export const generateRuntime = (root, stockArrays = false, uses = undefined) => {
    const result = plainRuntime(root, stockArrays, uses)
    return result[0] === 'ok' ? result : error(result[1].map(value => String(value)).join(': '))
}

/** Compile each registered receiver-first FJS body as its own Rust module.
 * @type {(root: Exp) => Result<readonly (readonly [string, string])[], string>}
 */
export const memberModules = root => {
    const members = literalProperties(root)?.find(p => p[1] === 'typedMembers')
    const properties = members === undefined ? [] : literalProperties(members[2])
    if (properties === null) { return error('typedMembers must be an object literal') }
    return okList(properties.map(p => mapOk((/** @type {string} */ rust) =>
        /** @type {const} */ ([p[1], rust]))(report(bundled(root))(p[2]))))
}
