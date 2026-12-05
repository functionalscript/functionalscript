/**
 * A memo-interpreted capture graph for the native Rust harness. The input
 * computes its captures before the existing Rust emitter sees the result;
 * source-normalized frames cannot express its primitive, repeated and unused
 * capture slots. A factory also constructs nested captures at invocation time.
 * `npm run gen` writes the module through `../update`.
 *
 * @module
 * @import { Exp, Function as EdagFunction } from '../../edag/types.ts'
 * @import { EdagValue } from '../../edag/value/types.ts'
 * @import { Value } from '../../edag/host/types.ts'
 */

import { identityAnalysis } from '../../edag/analysis/module.f.js'
import { toEdag } from '../../edag/host/module.f.js'
import { memo } from '../../edag/host/memo/module.f.js'
import { generate as generateRust } from '../../compiler/rust/module.f.js'
import { unwrap } from '../../types/result/module.f.js'

/**
 * The Rust module consumed by the native capture proof, among the native
 * harness's interpreted-value fixtures.
 *
 * @type {string}
 */
export const path = 'nanvm/harness/gen.values/captures.rs'

/**
 * Compute a fresh export graph, retaining captures and repeated references.
 * The sibling callables share evaluated slots; their fourth slot is unused.
 * The factory captures the shared array and makes a fresh local array for
 * each returned function, which either returns or throws that local capture.
 * The graph as the interpreter answers it, a host value.
 * @type {() => Value}
 */
export const computed = () => {
    /** @type {Exp} */
    const shared = ['[]', [['+', 1, 2]]]
    /** @type {Exp} */
    const unused = ['{}', [[':', 'unused', ['+', 4, 5]]]]
    /** @type {readonly Exp[]} */
    const slots = [['+', 1, 1], shared, shared, unused]
    /** @type {() => EdagFunction} */
    const make = () => ['=>', 1, slots, ['[]', [
        ['+', ['frame', 0], ['arg', 0]], ['frame', 1], ['frame', 2],
    ]]]
    const call = make()
    /** @type {EdagFunction} */
    const factory = ['=>', 1, [shared], ['=>', 1, [
        ['frame', 0], ['[]', [['arg', 0]]],
    ], ['?:', ['arg', 0],
        ['[]', [['frame', 0], ['frame', 1], ['frame', 1]]],
        ['throw', ['frame', 1]],
    ]]]
    /** @type {Exp} */
    const expression = ['{}', [
        [':', 'shared', shared], [':', 'alias', shared],
        [':', 'call', call], [':', 'again', call], [':', 'other', make()],
        [':', 'make', factory],
    ]]
    return unwrap(memo(unwrap(identityAnalysis(expression)))({ args: [] }))
}

/** {@link computed} written out as evaluated EDAG, sharing kept: what the emitter reads. @type {() => EdagValue} */
export const value = () => toEdag(computed())

/** Emit the interpreted value through the existing Rust backend. @type {() => string} */
export const generate = () => [
    '// Fixture source: `fjs/nanvm/values/module.f.js`; regenerate with `npm run gen`.',
    generateRust(value(), true),
].join('\n')
