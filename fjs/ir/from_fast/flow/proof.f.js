/**
 * Proofs of [the flow helpers](./module.f.js) that need no lowering of a
 * value: the count in a message, what completes, a value past its blocks,
 * the loosening of a loop parameter's type, and what a binding stands for.
 * The helpers that take a lowering run in the proofs of the
 * [lowering](../proof.f.js) and its programs, in
 * [`program.proof.f.js`](../program.proof.f.js) and
 * [`lowered.proof.f.js`](../lowered.proof.f.js), and its bound on inlining, in
 * [`outlines.proof.f.js`](../outlines.proof.f.js), which run here too, so
 * that this module's coverage counts them.
 *
 * @import { Block, Value } from '../../../js/ast/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _LowerValue, _Scope } from '../types.ts'
 */

import { assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { any, l0, string } from '../../l0/module.f.js'
import { native } from '../../native/module.f.js'
import { bool, call, f64, f64c, false_, get, let_, lit, loop, make, match, not, only, product, signature, true_, u } from '../../module.f.js'
import { aligned, calledOf, choiceOf, count, completes, framedRecord, holding, loose, meaning, nameOf, recordsIn, stringIs, unwrapped } from './module.f.js'
import { proof as lowering } from '../proof.f.js'
import { proof as programs } from '../program.proof.f.js'
import { proof as lowered } from '../lowered.proof.f.js'
import { proof as outlines } from '../outlines.proof.f.js'

/** A block that yields its values. @type {(...vs: readonly Value[]) => Block} */
const yields = (...vs) => ({ statements: [], exit: ['yield', vs] })

/** A block that throws. @type {Block} */
const throws = { statements: [], exit: ['throw', 0] }

/** A scope where binding 1 is local `#1` and any other binding is from outside. @type {_Scope} */
const scope = {
    ir: { name: 'f', locals: [], functions: [], imports: l0 },
    bindings: [[1, ['local', '#1']]],
    outer: b => b === 2 ? ['local', '#outer'] : null,
    imported: () => null,
    depth: 0,
    loops: [],
    inlining: [],
    building: [],
    module: () => error('no module'),
    closureOf: () => null,
}

/** A program's scope that links L1's `strictEquals` and the native rows, with locals of `any`, a number of it, a float and a record. @type {_Scope} */
const linked = {
    ...scope,
    ir: {
        name: 'f',
        locals: [['#1', any], ['#2', only(any, 'number')], ['#3', f64], ['#4', product([])]],
        functions: [['l1.strictEquals', signature([['a', any], ['b', any]], bool)]],
        imports: [...l0, ['Native', native]],
    },
}

/** A string literal as itself, and `['ref', k]` as local `#k`. @type {_LowerValue} */
const literalOrLocal = (_, v) => typeof v === 'string' ? ok(lit(string, v)) : ok(get(`#${/** @type {readonly unknown[]} */ (v)[1]}`))

/** `===` of a value of `any` and `'a'`: matched once, a string by the row. */
const isA = match(get('#1'), [[['string'], '#string', call('Native', 'stringEqual', [get('#string'), lit(string, 'a')])], [null, null, false_]])

/** A condition that lowers to `t`, whatever the value. @type {(t: Term) => _LowerValue} */
const lowersTo = t => () => ok(t)

/** An arm that must not be lowered. @type {() => Result<Term, string>} */
const unlowered = () => error('lowered')

export const proof = {
    lowering,
    programs,
    lowered,
    outlines,
    // A condition that lowers to a constant picks its arm, and the other arm is not lowered.
    // `===` and `!==` of a string literal: a value of `any` is matched once; a string is the row's; another kind is never it.
    stringIs: () => {
        assertEq(stringIs(literalOrLocal, linked, ['ref', 1], ['ref', 2], false), null)
        assertEq(stringIs(literalOrLocal, scope, ['ref', 1], 'a', false), null)
        assertEq(stringIs(literalOrLocal, { ...linked, ir: { ...linked.ir, imports: l0 } }, ['ref', 1], 'a', false), null)
        assertStructurallySame(stringIs(literalOrLocal, linked, ['ref', 1], 'a', false), ok(isA))
        assertStructurallySame(stringIs(literalOrLocal, linked, 'a', ['ref', 1], true), ok(not(isA)))
        assertStructurallySame(stringIs(literalOrLocal, linked, ['ref', 2], 'a', false), ok(false_))
        assertStructurallySame(stringIs(literalOrLocal, linked, 'b', 'a', false), ok(call('Native', 'stringEqual', [lit(string, 'b'), lit(string, 'a')])))
        const three = stringIs(literalOrLocal, linked, ['ref', 3], 'a', false)
        assertEq(three?.[0], 'ok')
        assertEq(stringIs(literalOrLocal, linked, ['ref', 4], 'a', false)?.[0], 'error')
        assertEq(stringIs(literalOrLocal, linked, ['ref', 9], 'a', false)?.[0], 'error')
    },
    constantChoice: () => {
        const one = () => ok(lit(f64c, 1))
        assertStructurallySame(choiceOf(lowersTo(true_), scope, 0, one, unlowered), ok(lit(f64c, 1)))
        assertStructurallySame(choiceOf(lowersTo(false_), scope, 0, unlowered, one), ok(lit(f64c, 1)))
    },
    // Arms whose types the checker does not find are left as they are, for the checker to refuse.
    aligned: () => {
        const arms = aligned(scope, get('nope'), lit(f64c, 1))
        assertStructurallySame(arms, [get('nope'), lit(f64c, 1)])
    },
    // A record literal that a `continue` gives, under a `let` whose value the checker does not find (as one that reads
    // a binder of an arm), stays as it is, for the checker to refuse.
    continuedRecord: () => {
        const term = let_('#2', get('nope'), make([['a', get('#2')]]))
        assertStructurallySame(framedRecord({ ...scope, continued: b => b === 3 }, 3, ok(term)), ok(term))
    },
    // The name of an entry: a name, the string of a number, and none for a computed key or a spread.
    nameOf: () => {
        assertEq(nameOf([':', 'a', 1]), 'a')
        assertEq(nameOf([':', 1e3, 1]), '1000')
        assertEq(nameOf([':', ['ref', 1], 1]), null)
        assertEq(nameOf(['...', ['ref', 1]]), null)
    },
    count: () => {
        assertEq(count(1, 'value'), 'one value')
        assertEq(count(2, 'value'), '2 values')
        assertEq(count(0, 'parameter'), '0 parameters')
    },
    completes: () => {
        assertEq(completes(yields(1)), true)
        assertEq(completes(throws), false)
        // a block statement completes as its block does
        assertEq(completes({ statements: [['block', [], throws]], exit: ['yield', []] }), false)
        assertEq(completes({ statements: [['block', [], yields()]], exit: ['yield', []] }), true)
        // an `if` completes where either arm does
        assertEq(completes({ statements: [['if', [], true, throws, yields()]], exit: ['yield', []] }), true)
        assertEq(completes({ statements: [['if', [], true, throws, throws]], exit: ['yield', []] }), false)
        // a definition always completes
        assertEq(completes({ statements: [['define', 3, 1, 'required']], exit: ['yield', [3]] }), true)
    },
    unwrapped: () => {
        // a value of no block is as it is
        assertStructurallySame(unwrapped(1), [[], 1])
        // blocks that yield one value give their statements and the value past them, at any depth
        const inner = /** @type {Value} */ (['block', { statements: [['define', 4, 2, 'required']], exit: ['yield', [['ref', 4]]] }])
        const outer = /** @type {Value} */ (['block', { statements: [['define', 3, 1, 'required']], exit: ['yield', [inner]] }])
        assertStructurallySame(unwrapped(outer), [[['define', 3, 1, 'required'], ['define', 4, 2, 'required']], ['ref', 4]])
        // a block that ends otherwise, or yields more than one value, stays one
        const thrown = /** @type {Value} */ (['block', throws])
        assertStructurallySame(unwrapped(thrown), [[], thrown])
        const two = /** @type {Value} */ (['block', yields(1, 2)])
        assertStructurallySame(unwrapped(two), [[], two])
    },
    loose: () => {
        assertStructurallySame(loose(f64c), f64)
        assertStructurallySame(loose(f64), f64)
        assertStructurallySame(loose(any), any)
        // no bound holds what a later round gives an integer range
        assertEq(loose(u(8)), null)
        assertStructurallySame(loose(product([['a', f64c], ['b', any]])), product([['a', f64], ['b', any]]))
        assertEq(loose(product([['a', f64c], ['b', u(8)]])), null)
    },
    holding: () => {
        const o = make([['n', lit(f64, NaN)]])
        assertEq(holding(o)(o), 1)
        assertEq(holding(o)(make([['a', o], ['b', make([['n', lit(f64, NaN)]])]])), 2)
        // a loop's body may run more than once; its initial values run once
        assertEq(holding(o)(loop('L', [['x', any, o]], get('x'))), 1)
        assertEq(holding(o)(loop('L', [['x', any, lit(f64, 0)]], o)), 2)
        assertEq(holding(o)(get('x')), 0)
    },
    recordsIn: () => {
        const inner = make([['n', lit(f64, 1)]])
        const outer = make([['a', inner], ['b', lit(f64, 2)]])
        assertEq(recordsIn(outer).length, 2)
        assertEq(recordsIn(lit(f64, 1)).length, 0)
    },
    // Outside a program, a function of fixed code is called as its value: `slow`'s call.
    calledOf: () => {
        assertStructurallySame(calledOf(scope, ['code', '#f0', '#v0'], [], () => ok(true_)), ok(true_))
        assertStructurallySame(calledOf(scope, ['function', 'g', null], [true_], () => ok(true_)), ok(call('self', 'g', [true_])))
    },
    meaning: () => {
        assertStructurallySame(meaning(scope, 1), ['local', '#1'])
        assertStructurallySame(meaning(scope, 2), ['local', '#outer'])
        assertEq(meaning(scope, 3), null)
    },
}
