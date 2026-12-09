/**
 * EDAG admission adapters for the shared FAST-to-Rust serializer. Graphs are
 * converted and prepared once; target spelling lives in fjs/rust/serializer.
 * The corpus's named values enter conversion as already established bindings.
 * Fragment inputs retain their explicit invocation environment.
 * Inputs are shape-checked immutable EDAG data. Invocation metadata and
 * cross-scope sharing are admitted here before common conversion.
 *
 * @module
 * @import { Analysis } from '../analysis/types.ts'
 * @import { Exp, ExpOp, Index, StepOver } from '../types.ts'
 * @import { Block } from '../../js/ast/prepare/types.ts'
 * @import { External, Literals, Options, StaticLink, Printed, Printer, Scope } from '../../rust/serializer/types.ts'
 * @import { RuntimeUses } from './types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { identityAnalysis, checked } from '../analysis/module.f.js'
import { fromAnalysis } from '../to_fast/module.f.js'
import { prepare } from '../../js/ast/prepare/module.f.js'
import { functionStringify } from '../../js/ast/serializer/module.f.js'
import { isIntrinsic, isStatic } from '../module.f.js'
import { operandsOf, visit, withBodies } from '../sharing/module.f.js'
import { error, mapOk, ok, okThen } from '../../types/result/module.f.js'
import { plainPrinter, taggedPrinter } from '../../rust/serializer/module.f.js'
import { empty, mapGet, mapSet } from '../../types/map/module.f.js'
import { generate } from '../../types/array/generate/module.f.js'

/**
 * The fragment boundary owns synthetic invocation inputs; all ordinary nested
 * function bindings are checked by the graph owner before conversion.
 * @type {(a: Analysis) => string | null}
 */
const functionError = a => {
    for (let i = 0; i < a.nodes.length; i += 1) {
        const node = a.nodes[Number(i)]
        if (node[0] !== '=>' && node[0] !== 'group') { continue }
        const result = checked(a, i)
        if (result[0] === 'error') { return result[1] }
    }
    return null
}

/** @type {(step: StepOver<Exp, Index> | undefined, member: boolean) => boolean} */
const memberCall = (step, member) => step === undefined ? false : step[0] === '|.' ? memberCall(step[2], true) : member || memberCall(step[2], false)

/** Whether the graph's operation spelling uses the runtime argument. @type {(root: Exp, linked?: boolean) => boolean} */
export const needsRuntime = (root, linked = false) => visit(withBodies)(root).some(([node]) => {
    if (isStatic(node)) { return !linked }
    const operation = /** @type {ExpOp} */ (node)
    switch (operation[0]) {
        case 'memberPresent': { return true }
        // Entry checks and boolean conversion call their shared runtime bodies.
        case 'in': case 'tryFold': case 'structEq': case 'Boolean': { return true }
        case '.': case '?.': { return memberCall(operation[3], true) }
        case '?.()': { return memberCall(operation[3], false) }
        default: { return false }
    }
})

/**
 * The names a step chain calls as members: the key each call follows.
 * @type {(step: StepOver<Exp, Index> | undefined, key: Index | null) => readonly Index[]}
 */
const calledKeys = (step, key) => step === undefined ? []
    : step[0] === '|.' ? calledKeys(step[2], step[1])
    : [...(key === null ? [] : [key]), ...calledKeys(step[2], null)]

/** The first of each value, in order. @type {<T>(values: readonly T[]) => readonly T[]} */
const distinct = values => values.filter((value, index) => values.indexOf(value) === index)

/**
 * What the graph asks of the runtime value, {@link RuntimeUses}. A member
 * key that is a number names no body: the member table's keys are names.
 * A graph that calls a member under a number alone uses nothing here and
 * still {@link needsRuntime}, since the call is spelled with the value.
 *
 * Several graphs of one program, a file of scopes, ask it together.
 *
 * @type {(roots: readonly Exp[]) => RuntimeUses}
 */
export const runtimeUsesOf = roots => {
    /** @type {readonly string[]} */
    let statics = []
    /** @type {readonly Index[]} */
    let keys = []
    /** @type {RuntimeUses['operators']} */
    let operators = []
    for (const [node] of roots.flatMap(visit(withBodies))) {
        if (isStatic(node)) {
            statics = [...statics, node[0]]
            continue
        }
        const operation = /** @type {ExpOp} */ (node)
        switch (operation[0]) {
            case 'memberPresent': { keys = [...keys, operation[2]]; break }
            case 'in': case 'tryFold': case 'structEq': case 'Boolean': { operators = [...operators, operation[0]]; break }
            case '.': case '?.': { keys = [...keys, ...calledKeys(operation[3], operation[2])]; break }
            case '?.()': { keys = [...keys, ...calledKeys(operation[3], null)]; break }
            default: { break }
        }
    }
    return {
        statics: distinct(statics),
        members: distinct(keys.flatMap(key => typeof key === 'string' ? [key] : [])),
        operators: distinct(operators),
    }
}

/** What one graph asks of the runtime value, {@link runtimeUsesOf}. @type {(root: Exp) => RuntimeUses} */
export const runtimeUses = root => runtimeUsesOf([root])

/**
 * Bindings supplied to a fragment are not rediscovered by target serialization.
 * @type {(mark: Printer['mark'], root: Exp, shared: readonly (readonly [Exp, string])[], text: ((e: ExpOp) => string | undefined) | undefined, runtime: string | null, known: Literals | undefined, links?: readonly StaticLink[]) => Result<{readonly block: Block, readonly external: readonly External[], readonly options: Options}, readonly unknown[]>}
 */
const converted = (mark, root, shared, text, runtime, known, links) => {
    const analyzed = identityAnalysis(root)
    if (analyzed[0] === 'error') { return error([analyzed[1], root]) }
    const a = analyzed[1]
    const invalid = functionError(a)
    if (invalid !== null) { return error([invalid, root]) }
    const params = a.nodes.flatMap((n, i) => n[0] === 'arg' && a.scope[Number(i)] === -1 ? [n[1] + 1] : [])
    const frames = a.nodes.flatMap((n, i) => n[0] === 'frame' && a.scope[Number(i)] === -1 ? [n[1] + 1] : [])
    // The bindings supplied to the conversion are numbered downward from
    // `-0x100`, one after another. That is only where this module starts
    // counting: `fromAnalysis` keeps what it makes apart from whatever it
    // is supplied, above all of it and its root's own below all of it,
    // and `prepare` counts after them.
    const args = -0x100
    const rest = args - 1
    const self = args - 2
    const parameters = generate(Math.max(0, ...params), i => args - 3 - i)
    const captures = generate(Math.max(0, ...frames), i => args - 3 - parameters.length - i)
    const base = args - 3 - parameters.length - captures.length
    const supplied = shared.flatMap(([node, name], i) => {
        // A supplied binding is a value of the fragment's own scope: the
        // same node inside a function body is that body's computation.
        const index = a.exps.findIndex((exp, j) => exp === node && a.scope[Number(j)] === -1)
        return index === -1 ? [] : [{ index, binding: base - i, text: name }]
    })
    /** @type {readonly External[]} */
    const external = [
        ...supplied,
        ...parameters.map((binding, i) => ({ binding, text: `args.argument(${mark('number')(`${i}`)})` })),
        ...captures.map((binding, i) => ({ binding, text: `Function::frame(self_).item(${mark('number')(`${i}`)})`, uses: /** @type {const} */ ([['vm', 'Function']]) })),
        { binding: args, text: 'args.clone().to_any()', uses: [['vm', 'ToAny']] },
        { binding: rest, text: 'rest.clone().to_any()', uses: [['vm', 'ToAny']] },
        { binding: self, text: 'self_.clone().to_any()', uses: [['vm', 'ToAny']] },
    ]
    const block = prepare(fromAnalysis(a, supplied.map(e => [e.index, e.binding]), { parameters, captures, args, rest, self }))
    // A group shares one frame. Propagate each referenced linked closure to
    // every enclosing owner that must carry it to the reader.
    /** @type {import('../../types/map/types.ts').PersistentMap<number, readonly StaticLink[]>} */
    let held = empty
    if (links !== undefined) {
        for (let index = 0; index < a.nodes.length; index += 1) {
            const node = a.nodes[Number(index)]
            if (!isStatic(node)) { continue }
            const link = links.find(link => link.id === node[0])
            if (link === undefined || link.direct) { continue }
            let owner = a.scope[Number(index)]
            while (owner !== -1) {
                const items = /** @type {readonly StaticLink[]} */ (mapGet(held, owner) ?? [])
                if (items.includes(link)) { break }
                held = mapSet(held, owner, [...items, link])
                owner = a.scope[Number(owner)]
            }
        }
    }
    const capturesByOwner = held
    /** @type {Options} */
    const options = { links, capturedLinks: owner => mapGet(capturesByOwner, owner) ?? [], known, runtime: runtime !== null && needsRuntime(root, links !== undefined) ? runtime : null, text: text === undefined ? functionStringify : fn => {
        const owner = a.exps[Number(fn.target.index)]
        const member = fn.target.member
        const source = member === undefined ? owner : a.exps.find(n => n[0] === 'fn' && n[1] === owner && n[2] === member)
        return (source === undefined ? undefined : text(source)) ?? functionStringify(fn)
    } }
    return ok({ block, external, options })
}

/** The primitive/constructor cases expose values; operations expose Results. @type {(root: Exp) => boolean} */
const resultRoot = root => root instanceof Array && !isStatic(root) && !isIntrinsic(root)
    && !['undefined', 'args', 'arg', 'rest', 'frame', 'self', 'entry', 'hasEntry', 'structEq', 'refMap', '=>', 'fn', '{}'].includes(root[0])
    && (root[0] !== '[]' || root[1].some(v => v instanceof Array && v[0] === '...'))

/**
 * One corpus expression with the names it spells, named shared operands
 * preserved by identity. Eager nested operations use the corpus's
 * Result-returning scope wrapper. Its literals are built by calls, copies:
 * an expression is no scope and declares no static.
 * @type {(printer: Printer) => (shared: readonly (readonly [Exp, string])[], runtime?: string | null) => (root: Exp) => Result<Printed<string>, readonly unknown[]>}
 */
export const printedExpWith = ({ mark, value }) => (shared, runtime = null) => root => okThen(({ block, external, options }) =>
    value(['block', block], options, external, resultRoot(root)))(converted(mark, root, shared, undefined, runtime, undefined))

/**
 * {@link printedExpWith}'s text alone.
 * @type {(printer: Printer) => (shared: readonly (readonly [Exp, string])[], runtime?: string | null) => (root: Exp) => Result<string, readonly unknown[]>}
 */
const expressionWith = printer => (shared, runtime = null) => root => mapOk((/** @type {Printed<string>} */ [text]) => text)(printedExpWith(printer)(shared, runtime)(root))

/** A corpus expression with its token kinds. @type {ReturnType<typeof expressionWith>} */
export const expExprTagged = expressionWith(taggedPrinter)

/** A corpus expression as plain Rust. @type {ReturnType<typeof expressionWith>} */
export const expExpr = expressionWith(plainPrinter)

/** A graph scope through the common conversion and preparation passes, with any root-scope values the caller has already bound.
 * @type {(printer: Printer) => (root: Exp, text?: (e: ExpOp) => string | undefined, runtime?: string | null, shared?: readonly (readonly [Exp, string])[], known?: Literals, links?: readonly StaticLink[], tuple?: boolean) => Result<Scope, readonly unknown[]>}
 */
export const scopeWith = ({ mark, scope }) => (root, text = undefined, runtime = null, shared = [], known = undefined, links = undefined, tuple = false) => okThen(({ block, external, options }) =>
    scope(block, { ...options, tuple }, external))(converted(mark, root, shared, text, runtime, known, links))

/** A graph scope with its token kinds. @type {ReturnType<typeof scopeWith>} */
export const scopeTagged = scopeWith(taggedPrinter)

/** A corpus-supplied name uses the target's ordinary prepared binding spelling, with the names it spells. @type {(shared: readonly (readonly [Exp, string])[], name: string, runtime?: string | null, links?: readonly StaticLink[]) => (root: Exp) => Result<Printed<string>, readonly unknown[]>} */
export const bindingPrinted = (shared, name, runtime = null, links = undefined) => root => okThen(({ block, external, options }) =>
    plainPrinter.binding(name, ['block', block], options, external))(converted(plainPrinter.mark, root, shared, undefined, runtime, undefined, links))

/** {@link bindingPrinted}'s text alone. @type {(shared: readonly (readonly [Exp, string])[], name: string, runtime?: string | null) => (root: Exp) => Result<string, readonly unknown[]>} */
export const bindingLine = (shared, name, runtime = null) => root => mapOk((/** @type {Printed<string>} */ [text]) => text)(bindingPrinted(shared, name, runtime)(root))

/** A graph's own-scope read metadata. @type {(tag: string) => (root: Exp) => boolean} */
const reads = tag => root => visit(operandsOf)(root).some(([node]) => node instanceof Array && node[0] === tag)

/** Whether a fragment reads invocation inputs. @type {(root: Exp) => boolean} */
export const readsArgs = root => reads('args')(root) || reads('arg')(root) || reads('rest')(root)

