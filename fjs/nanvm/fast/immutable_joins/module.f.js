/**
 * Execute direct FAST and full graph-route joins in the native Rust harness.
 * Both routes share the same control-flow inputs. A genuine self-tail loop
 * checks that graph wrapper recovery retains ordinary iteration.
 *
 * @module
 * @import { Function as FastFunction, Value } from '../../../js/ast/types.ts'
 * @import { Scope } from '../../../rust/serializer/types.ts'
 */

import { _controlFlowFunctions } from '../../../edag/from_fast/control_flow/module.f.js'
import { fromFast } from '../../../edag/from_fast/module.f.js'
import { identityAnalysis } from '../../../edag/analysis/module.f.js'
import { fromAnalysis } from '../../../edag/to_fast/module.f.js'
import { prepare } from '../../../js/ast/prepare/module.f.js'
import { functionStringify } from '../../../js/ast/serializer/module.f.js'
import { scope, useLines } from '../../../rust/serializer/module.f.js'
import { indent } from '../../../media/rust/item/module.f.js'
import { unwrap } from '../../../types/result/module.f.js'

export const path = /** @type {const} */ ('nanvm/harness/gen.fast/immutable_joins.rs')

/** One normal continuation allocates once, shares it, and captures it.
 * @type {() => FastFunction}
 */
const operation = () => {
    const target = /** @type {const} */ ({ kind: 'function', index: 0 })
    const nested = /** @type {const} */ ({ kind: 'function', index: 0 })
    const input = 0
    const allocation = 1
    const held = 2
    return { target, parameters: [input], rest: null, self: null, captures: [], body: {
        statements: [['define', allocation, ['array', [['ref', input]]], 'required']],
        exit: ['return', target, ['array', [
            ['ref', allocation], ['ref', allocation], ['function', {
                target: nested, parameters: [], rest: null, self: null,
                captures: [{ binding: held, value: ['ref', allocation] }],
                body: { statements: [], exit: ['return', nested, ['ref', held]] },
            }],
        ]]],
    } }
}

/** @type {(early: boolean) => FastFunction} */
const factory = early => {
    const target = /** @type {const} */ ({ kind: 'function', index: 0 })
    return { target, parameters: [], rest: null, self: null, captures: [], body: {
        statements: [], exit: ['return', target, ['object', [[':', 'a', 3], [':', 'b', early], [':', 'c', 77]]]],
    } }
}

/** A selected failure checks that an earlier owning return skips its caller.
 * @type {() => FastFunction}
 */
const failing = () => ({ target: { kind: 'function', index: 0 }, parameters: [], rest: null, self: null, captures: [],
    body: { statements: [], exit: ['throw', 'selected callback'] } })

/**
 * The functions through the graph route, as one object. Graph construction
 * and placement leave callable bodies unevaluated. They are converted
 * together: a binding is its number, and each conversion numbers from the
 * start, so two converted apart would declare one binding twice.
 * @type {(functions: readonly (readonly [string, FastFunction])[]) => Value}
 */
const graphFunctions = functions => ['block', fromAnalysis(unwrap(identityAnalysis(fromFast({
    statements: [], exit: ['yield', [['object', functions.map(([name, fn]) => /** @type {const} */ ([':', name, ['function', fn]]))]]],
}))))]

/** A genuine backedge must remain bounded rather than become a one-pass join.
 * @type {() => FastFunction}
 */
const tailSum = () => {
    const target = /** @type {const} */ ({ kind: 'function', index: 0 })
    const self = 0
    const n = 1
    const total = 2
    return { target, parameters: [n, total], rest: null, self, captures: [], body: {
        statements: [], exit: ['return', target, ['if', ['>', ['ref', n], 0],
            { statements: [], exit: ['yield', [['()', ['ref', self], [['-', ['ref', n], 1], ['+', ['ref', total], 1]]]]] },
            { statements: [], exit: ['yield', [['ref', total]]] },
        ]],
    } }
}

/** @type {(iterations: boolean) => Value} */
const exports = iterations => ['object', [
    [':', 'parameterizedJoin', ['function', _controlFlowFunctions.parameterizedJoin]],
    [':', 'nested', ['function', _controlFlowFunctions.nested]],
    [':', 'graph', graphFunctions([
        ['parameterizedJoin', _controlFlowFunctions.parameterizedJoin],
        ['nested', _controlFlowFunctions.nested],
        ...iterations ? [/** @type {const} */ (['tailSum', tailSum()])] : [],
    ])],
    [':', 'operation', ['function', operation()]],
    [':', 'factoryNormal', ['function', factory(false)]],
    [':', 'factoryEarly', ['function', factory(true)]],
    [':', 'failing', ['function', failing()]],
]]

/** @type {(iterations: boolean) => Scope} */
const rendered = iterations => unwrap(scope(prepare({ statements: [], exit: ['yield', [exports(iterations)]] }),
    { runtime: null, text: functionStringify }, [], true))

/** Inspect only noniterative witnesses when asserting immutable storage.
 * @type {() => string}
 */
export const _joinBody = () => rendered(false).lines.join('\n')

/** Emit the prepared instructions through the existing Rust serializer.
 * @type {() => string}
 */
export const generate = () => {
    const { statics, lines, uses } = rendered(true)
    return [
        '// Fixture source: `fjs/nanvm/fast/immutable_joins/module.f.js`; regenerate with `npm run gen`.',
        '',
        ...useLines(uses, null),
        '',
        '#[rustfmt::skip]',
        '#[allow(clippy::if_same_then_else)]',
        'pub fn module() -> Result<Any<A>, Any<A>> {',
        ...[...statics, ...lines].map(line => `${indent}${line}`.trimEnd()),
        '}',
        '',
    ].join('\n')
}
