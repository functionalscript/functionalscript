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
 * @import { BindingId } from '../../js/ast/types.ts'
 * @import { Block, Value } from '../../js/ast/prepare/types.ts'
 * @import { External, Options, Scope } from '../../rust/serializer/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { identityAnalysis, checked } from '../analysis/module.f.js'
import { fromAnalysis } from '../to_fast/module.f.js'
import { prepare } from '../../js/ast/prepare/module.f.js'
import { functionStringify } from '../../js/ast/serializer/module.f.js'
import { isFunctionNode, isIntrinsic, isStatic } from '../module.f.js'
import { operandsOf, visit, withBodies } from '../sharing/module.f.js'
import { error, mapOk, ok, okThen } from '../../types/result/module.f.js'
import { tagged, untagged } from '../../text/marked/module.f.js'
import { bindingTagged, scopeTagged as preparedScope, valueTagged } from '../../rust/serializer/module.f.js'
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

/** Whether the graph's operation spelling uses the runtime argument. @type {(root: Exp) => boolean} */
export const needsRuntime = root => visit(withBodies)(root).some(([node]) => {
    if (isStatic(node)) { return true }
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
 * Bindings supplied to a fragment are not rediscovered by target serialization.
 * @type {(root: Exp, shared: readonly (readonly [Exp, string])[], text: ((e: ExpOp) => string | undefined) | undefined, runtime: string | null) => Result<{readonly block: Block, readonly external: readonly External[], readonly options: Options}, readonly unknown[]>}
 */
const converted = (root, shared, text, runtime) => {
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
        ...parameters.map((binding, i) => ({ binding, text: `args.argument(${tagged('number')(`${i}`)})` })),
        ...captures.map((binding, i) => ({ binding, text: `A::frame(self_)[${tagged('number')(`${i}`)}].clone()` })),
        { binding: args, text: 'args.clone().to_any()', uses: [['vm', 'ToAny']] },
        { binding: rest, text: 'rest.clone().to_any()', uses: [['vm', 'ToAny']] },
        { binding: self, text: 'Function::new(self_.clone()).to_any()', uses: [['vm', 'Function'], ['vm', 'ToAny']] },
    ]
    const block = prepare(fromAnalysis(a, supplied.map(e => [e.index, e.binding]), { parameters, captures, args, rest, self }))
    /** @type {Options} */
    const options = { runtime: runtime !== null && needsRuntime(root) ? runtime : null, text: text === undefined ? functionStringify : fn => {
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
 * One corpus expression, with named shared operands preserved by identity.
 * Eager nested operations use the corpus's Result-returning scope wrapper.
 * @type {(shared: readonly (readonly [Exp, string])[], runtime?: string | null) => (root: Exp) => Result<string, readonly unknown[]>}
 */
export const expExprTagged = (shared, runtime = null) => root => okThen(({ block, external, options }) => mapOk(([text]) => text)(valueTagged(['block', block], options, external, resultRoot(root))))(converted(root, shared, undefined, runtime))

/** The same expression with presentation tags removed. @type {(shared: readonly (readonly [Exp, string])[], runtime?: string | null) => (root: Exp) => Result<string, readonly unknown[]>} */
export const expExpr = (shared, runtime = null) => root => mapOk(untagged)(expExprTagged(shared, runtime)(root))

/** A graph scope through the common conversion and preparation passes, with any root-scope values the caller has already bound. @type {(root: Exp, text?: (e: ExpOp) => string | undefined, runtime?: string | null, native?: boolean, shared?: readonly (readonly [Exp, string])[]) => Result<Scope, readonly unknown[]>} */
export const scopeTagged = (root, text = undefined, runtime = null, native = false, shared = []) => okThen(({ block, external, options }) => preparedScope(block, options, external, native))(converted(root, shared, text, runtime))

/** A corpus scope over its supplied names, through the same prepared serializer. @type {(shared: readonly (readonly [Exp, string])[], runtime?: string | null) => (root: Exp) => Result<readonly string[], readonly unknown[]>} */
export const statementsOf = (shared, runtime = null) => root => okThen(({ block, external, options }) => mapOk(({ lines }) => lines.map(untagged))(preparedScope(block, options, external)))(converted(root, shared, undefined, runtime))

/** A corpus-supplied name uses the target's ordinary prepared binding spelling. @type {(shared: readonly (readonly [Exp, string])[], name: string, runtime?: string | null) => (root: Exp) => Result<string, readonly unknown[]>} */
export const bindingLine = (shared, name, runtime = null) => root => okThen(({ block, external, options }) => mapOk(([text]) => untagged(text))(bindingTagged(name, ['block', block], options, external)))(converted(root, shared, undefined, runtime))

/** A graph's own-scope read metadata. @type {(tag: string) => (root: Exp) => boolean} */
const reads = tag => root => visit(operandsOf)(root).some(([node]) => node instanceof Array && node[0] === tag)

/** Whether a fragment reads invocation inputs. @type {(root: Exp) => boolean} */
export const readsArgs = root => reads('args')(root) || reads('arg')(root) || reads('rest')(root)

/** The public Rust VM capability required by a graph. @type {(root: Exp) => boolean} */
export const holdsFunction = root => visit(withBodies)(root).some(([node]) => isFunctionNode(node))
