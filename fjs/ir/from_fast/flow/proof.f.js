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
 * @import { _LoweredTerm, _LowerValue, _Scope } from '../types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { any, l0, string } from '../../l0/module.f.js'
import { native } from '../../native/module.f.js'
import { block, bool, br, call, constant, f64, f64c, false_, field, get, if_, let_, lit, loop, make, match, next, not, only, product, signature, true_, u } from '../../module.f.js'
import { aligned, alignedTyped, boxedCall, calledOf, choiceOf, condition, conditional, conditionTyped, count, completes, depthAt, exitTerm, framedRecord, holding, joinHints, left, leftOf, loopTerm, loose, mayThrow, meaning, nameOf, nullishIs, outOf, recordsIn, stringIs, typeIn, unwrapped } from './module.f.js'
import { okDeep, okTyped, typeHint } from '../scope/module.f.js'
import { proof as lowering } from '../proof.f.js'
import { over, proof as programs } from '../program.proof.f.js'
import { print } from '../../print/module.f.js'
import { programRuntime } from '../stand_in.f.js'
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

/** That scope as a build has it: the type that came with a term is taken as it is. @type {_Scope} */
const trusted = { ...linked, trusted: true }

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
        assertStructurallySame(stringIs(literalOrLocal, linked, ['ref', 1], 'a', false), okTyped(isA, bool))
        assertStructurallySame(stringIs(literalOrLocal, linked, 'a', ['ref', 1], true), okTyped(not(isA), bool))
        assertStructurallySame(stringIs(literalOrLocal, linked, ['ref', 2], 'a', false), okTyped(false_, bool))
        assertStructurallySame(stringIs(literalOrLocal, linked, 'b', 'a', false), okTyped(call('Native', 'stringEqual', [lit(string, 'b'), lit(string, 'a')]), bool))
        const three = stringIs(literalOrLocal, linked, ['ref', 3], 'a', false)
        assertEq(three?.[0], 'ok')
        assertEq(stringIs(literalOrLocal, linked, ['ref', 4], 'a', false)?.[0], 'error')
        assertEq(stringIs(literalOrLocal, linked, ['ref', 9], 'a', false)?.[0], 'error')
    },
    // What a module constant evaluates and cannot throw is made of primitives, readings, functions and operations of no operand.
    mayThrow: () => {
        /** @type {readonly Value[]} */
        const calm = ['a', null, undefined, ['ref', 1], ['structEq'], ['array', [1, ['ref', 1]]], ['object', [[':', 'a', ['array', []]]]]]
        /** @type {readonly Value[]} */
        const other = [
            ['+', 'a'], ['.', ['ref', 1], 'a'], ['()', ['ref', 1], []],
            ['array', [['...', ['ref', 1]]]], ['array', [1, ['+', 1]]],
            ['object', [['...', ['ref', 1]]]], ['object', [[':', ['ref', 1], 1]]], ['object', [[':', 'a', ['+', 1]]]],
        ]
        assertEq(calm.some(mayThrow), false)
        assertEq(other.every(mayThrow), true)
    },
    // `===` and `!==` of `null` or `undefined`: a value of `any` is matched once; a kind that is not the literal's is never it, and the literal's alone always is.
    nullishIs: () => {
        /** The literal as Any's constant, and `['ref', k]` as local `#k`. @type {_LowerValue} */
        const nullishOrLocal = (_, v) => v === null ? ok(constant('Any', 'null')) : v === undefined ? ok(constant('Any', 'undefined')) : ok(get(`#${/** @type {readonly unknown[]} */ (v)[1]}`))
        /** `===` of a value of `any` and the literal of `kind`. @type {(kind: string) => Term} */
        const is = kind => match(get('#1'), [[[kind], null, true_], [null, null, false_]])
        assertEq(nullishIs(nullishOrLocal, linked, ['ref', 1], ['ref', 2], false), null)
        assertEq(nullishIs(nullishOrLocal, scope, ['ref', 1], null, false), null)
        assertStructurallySame(nullishIs(nullishOrLocal, linked, ['ref', 1], null, false), okTyped(is('null'), bool))
        assertStructurallySame(nullishIs(nullishOrLocal, linked, undefined, ['ref', 1], true), okTyped(not(is('undefined')), bool))
        assertStructurallySame(nullishIs(nullishOrLocal, linked, ['ref', 2], null, false), okTyped(false_, bool))
        assertStructurallySame(nullishIs(nullishOrLocal, linked, null, null, false), okTyped(true_, bool))
        assertStructurallySame(nullishIs(nullishOrLocal, linked, undefined, null, true), okTyped(not(false_), bool))
        assertStructurallySame(nullishIs(nullishOrLocal, linked, ['ref', 3], undefined, false), okTyped(false_, bool))
        assertEq(nullishIs(nullishOrLocal, linked, ['ref', 4], null, false)?.[0], 'error')
        assertEq(nullishIs(nullishOrLocal, linked, ['ref', 9], null, false)?.[0], 'error')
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
    // In a program, the records of an `if`'s results that no one type holds meet field by field: a field of two types is boxed in both.
    alignedResults: () => {
        /** @type {(a: Term, b: Term) => Term} */
        const pair = (a, b) => make([['0', a], ['1', b]])
        const [x, y] = [pair(get('#3'), get('#1')), pair(get('#1'), get('#1'))]
        /** @type {(r: Term, first: Term) => Term} */
        const met = (r, first) => let_('#0', r, pair(first, field(get('#0'), '1')))
        /** @type {(scope: _Scope, a: Term, b: Term) => readonly Term[]} */
        const arms = (scope, a, b) => {
            const [left, right] = alignedTyped(scope, a, b, undefined, undefined, true)
            return [left, right]
        }
        assertStructurallySame(arms(linked, x, y), [met(x, call('Any', 'from_f64', [field(get('#0'), '0')])), met(y, field(get('#0'), '0'))])
        // Records that one type holds, of a field that nothing boxes, and outside a program stay, and so do any other arms.
        assertStructurallySame(arms(linked, x, x), [x, x])
        const nested = pair(get('#4'), get('#1'))
        assertStructurallySame(arms(linked, nested, y), [nested, y])
        assertStructurallySame(arms({ ...linked, ir: { ...linked.ir, functions: [] } }, x, y), [x, y])
        assertStructurallySame(aligned(linked, x, y), [x, y])
    },
    // Arms boxed in a scope that does not import what boxes them have no type, and the `if` of them has none.
    unboxed: () => {
        /** @type {_Scope} */
        const bare = { ...trusted, ir: { ...trusted.ir, imports: [] } }
        assertStructurallySame(conditional(bare, true_, get('#3'), true_, f64, bool), ok(if_(true_, call('Any', 'from_f64', [get('#3')]), call('Any', 'from_bool', [true_]))))
    },
    // The type of a lowered term is the one that came with it, or the checker's; a refusal stays one.
    // Outside a build the checker is asked too, and a type that is not its own is a defect of the lowering.
    throw: {
        typeIn: () => typeIn(linked, okTyped(get('#3'), bool)),
        depthAt: () => depthAt(linked, okDeep(ok(get('#3')), 4), get('#3')),
    },
    // The depth after a term's locals is the one that came with it, which a build takes as it is, or the term's own.
    depthAt: () => {
        const x = let_('#4', get('#3'), get('#4'))
        assertEq(depthAt(linked, ok(x), x), 5)
        assertEq(depthAt(linked, okDeep(ok(x), 5), x), 5)
        assertEq(depthAt(trusted, okDeep(ok(x), 7), x), 7)
    },
    typeIn: () => {
        assertStructurallySame(typeIn(linked, ok(get('#3'))), ok(f64))
        // a build takes the type that came with the term: `nope` is no local
        assertStructurallySame(typeIn(trusted, okTyped(get('nope'), bool)), ok(bool))
        assertStructurallySame(typeIn(linked, okTyped(get('#3'), f64)), ok(f64))
        assertEq(typeIn(linked, ok(get('nope')))[0], 'error')
        assertStructurallySame(typeIn(linked, error('no')), error('no'))
    },
    // An `if` whose arms' types are known is of the type that the checker's rule tells, with no arm read again.
    conditional: () => {
        const flag = call('self', 'l1.strictEquals', [get('#1'), get('#1')])
        // arms of one type: as they are, and the `if` is of it
        assertStructurallySame(conditional(linked, flag, get('#3'), get('#3')), okTyped(if_(flag, get('#3'), get('#3')), f64))
        // a float that meets `any` is boxed, and the box's type is read with none of the arm: `nope` is no local
        const boxed = conditional(trusted, flag, get('nope'), get('#1'), f64, any)
        assertStructurallySame(boxed, okTyped(if_(flag, call('Any', 'from_f64', [get('nope')]), get('#1')), any))
        assertStructurallySame(conditional(trusted, flag, get('#1'), get('nope'), any, f64), okTyped(if_(flag, get('#1'), call('Any', 'from_f64', [get('nope')])), any))
        // a record that meets `any` is its object, whose type the checker reads
        const object = conditional(linked, flag, make([]), get('#1'))
        assertEq(object[0], 'ok')
        assertStructurallySame(typeHint(object), any)
        // an arm whose every end leaves makes no value, no object either: the `if` is of the other arm's type
        const leaves = if_(flag, br('out', true_), br('out', false_))
        const labelled = { ...linked, ir: { ...linked.ir, labels: [/** @type {const} */ (['out', ['block', bool]])] } }
        assertStructurallySame(conditional(labelled, flag, leaves, get('#2')), okTyped(if_(flag, leaves, get('#2')), only(any, 'number')))
        // an arm that the checker does not find, and a condition that is no bool: the `if` with no type
        assertStructurallySame(conditional(linked, flag, get('nope'), get('#1')), ok(if_(flag, get('nope'), get('#1'))))
        assertStructurallySame(conditional(linked, get('#3'), get('#1'), get('#1')), ok(if_(get('#3'), get('#1'), get('#1'))))
        // arms that no conversion aligns stay, with no type that holds both
        assertStructurallySame(conditional(scope, true_, lit(f64c, 1), true_), ok(if_(true_, lit(f64c, 1), true_)))
        // the condition's known type is not asked for again
        /** @type {_Scope} */
        const truthy = { ...trusted, ir: { ...linked.ir, functions: [...linked.ir.functions, ['l1.toBoolean', signature([['a', any]], bool)]] } }
        assertStructurallySame(condition(truthy, get('nope'), bool), get('nope'))
        assertStructurallySame(condition(truthy, get('nope'), f64), call('self', 'l1.toBoolean', [call('Any', 'from_f64', [get('nope')])]))
        // a condition goes with its type, and with none where the checker finds none
        assertStructurallySame(conditionTyped(truthy, get('#3')), okTyped(call('self', 'l1.toBoolean', [call('Any', 'from_f64', [get('#3')])]), bool))
        assertStructurallySame(conditionTyped(linked, get('#3')), okTyped(get('#3'), f64))
        assertStructurallySame(conditionTyped(linked, get('nope')), ok(get('nope')))
        // the arms of a choice bring their types
        const chosen = choiceOf(lowersTo(flag), trusted, 0, () => okTyped(get('nope'), f64), () => okTyped(get('#1'), any))
        assertStructurallySame(chosen, boxed)
    },
    // Arms of known types join as the checker joins them; one of no known type leaves the `match` with none.
    joinHints: () => {
        assertStructurallySame(joinHints(linked, [only(any, 'number'), only(any, 'string')]), only(any, 'number', 'string'))
        assertEq(joinHints(linked, [any, undefined]), null)
        assertEq(joinHints(linked, [any, f64]), null)
    },
    // A call is of the type that the signature says where each argument is of its parameter's: else it has none, and the checker refuses it.
    boxedCall: () => {
        const box = call('Any', 'from_f64', [get('#3')])
        assertStructurallySame(boxedCall(linked, 'l1.strictEquals', [get('#1'), get('#3')]), okTyped(call('self', 'l1.strictEquals', [get('#1'), box]), bool))
        assertStructurallySame(boxedCall(trusted, 'l1.strictEquals', [get('#1'), get('nope')], [undefined, ok(any)]), okTyped(call('self', 'l1.strictEquals', [get('#1'), get('nope')]), bool))
        assertStructurallySame(boxedCall(linked, 'l1.strictEquals', [get('#1')]), ok(call('self', 'l1.strictEquals', [get('#1')])))
        assertStructurallySame(boxedCall(linked, 'l1.strictEquals', [get('#1'), get('nope')]), ok(call('self', 'l1.strictEquals', [get('#1'), get('nope')])))
        assertStructurallySame(boxedCall(linked, 'l1.strictEquals', [get('#1'), get('#4')]), ok(call('self', 'l1.strictEquals', [get('#1'), get('#4')])))
    },
    // A term that no `br` leaves keeps the type that came with it; one that a `br` leaves is in the block of the label.
    leftOf: () => {
        const typed = okTyped(get('nope'), f64)
        assertEq(leftOf(scope, 'out', 'returns')(typed), typed)
        assertStructurallySame(leftOf(scope, 'out', 'returns')(error('no')), error('no'))
        assertStructurallySame(leftOf(scope, 'out', 'returns')(ok(if_(true_, br('out', lit(f64c, 1)), lit(f64c, 2)))),
            okTyped(block('out', f64c, if_(true_, br('out', lit(f64c, 1)), lit(f64c, 2))), f64c))
    },
    // A term that no `br` leaves to the label stays as it is.
    left: () => {
        assertStructurallySame(left(scope, 'out', 'returns')(get('#1')), ok(get('#1')))
        // In a program, exits that no type but `any` holds are boxed, each by its own type, and one that never is as it is.
        assertStructurallySame(left(linked, 'out', 'returns')(if_(true_, br('out', true_), if_(false_, br('out', get('#3')), get('#1')))),
            okTyped(block('out', any, if_(true_, br('out', call('Any', 'from_bool', [true_])), if_(false_, br('out', call('Any', 'from_f64', [get('#3')])), get('#1')))), any))
        const both = if_(true_, br('out', true_), br('out', get('#3')))
        assertStructurallySame(left(linked, 'out', 'returns')(both),
            okTyped(block('out', any, if_(true_, br('out', call('Any', 'from_bool', [true_])), br('out', call('Any', 'from_f64', [get('#3')])))), any))
        // A record boxes in no way here, and a module that links no L1 boxes nothing.
        assertStructurallySame(left(linked, 'out', 'returns')(if_(true_, br('out', get('#4')), get('#1'))), error('f: returns give unit, any, which no one type holds'))
        assertStructurallySame(left(scope, 'out', 'returns')(if_(true_, br('out', true_), lit(f64c, 1))), error('f: returns give bool, f64c, which no one type holds'))
    },
    // Exits and arms whose values the checker does not find are left as they are, with no type, for the checker to refuse.
    untyped: () => {
        /** @type {import('../../../js/ast/types.ts').LoopTarget} */
        const target = { kind: 'loop', index: 0 }
        /** @type {_Scope} */
        const inLoop = { ...linked, loops: [[target, 'L0', ['#1']]] }
        const nope = lowersTo(get('nope'))
        const unboxed = () => null
        // a continue of a loop whose label the scope does not hold
        assertStructurallySame(exitTerm(nope, unboxed, inLoop, ['continue', target, [0]], ['loop', target]), ok(next('L0', [['#1', get('nope')]])))
        // a parameter of any takes a record as the box that is made of it, whose type the checker does not find
        assertStructurallySame(exitTerm(lowersTo(get('#4')), () => get('nope'), inLoop, ['continue', target, [0]], ['loop', target]), ok(next('L0', [['#1', get('nope')]])))
        // a break before the end of its loop's body
        assertStructurallySame(exitTerm(nope, unboxed, inLoop, ['break', target, [0]], ['return']), ok(br(outOf('L0'), get('nope'))))
        assertStructurallySame(exitTerm(() => error('no'), unboxed, inLoop, ['break', target, [0]], ['return']), error('no'))
        // an arm that transfers beside one of no type
        assertStructurallySame(choiceOf(lowersTo(get('#5')), { ...linked, ir: { ...linked.ir, locals: [...linked.ir.locals, ['#5', bool]] } }, 0, () => ok(br('out', true_)), () => ok(get('nope'))),
            ok(if_(get('#5'), br('out', true_), get('nope'))))
        // a loop whose body the checker refuses
        const looped = loopTerm(nope, () => ok(get('nope')), linked, { target, parameters: [], initial: [], results: [], body: yields(0) }, unboxed)
        assertStructurallySame(looped, ok(loop('L0', [], get('nope'))))
        // a float parameter of such a loop is tried as it is and boxed, and the loop that the checker takes neither way is left boxed
        const floated = loopTerm(lowersTo(get('#3')), () => ok(get('nope')), linked, { target, parameters: [7], initial: [0], results: [], body: yields(0) }, unboxed)
        assertEq(floated[0], 'ok')
        assertEq(typeHint(floated), undefined)
        assertStructurallySame(floated[0] === 'ok' && floated[1][0] === 'loop' ? floated[1][2].map(([k, t]) => [k, t]) : null, [['#0', any]])
        // one whose `continue` names a parameter that is boxed already is refused as it was
        /** @type {_LoweredTerm} */
        const named = ['error', 'no', { wanted: [target, [true]] }]
        assertStructurallySame(loopTerm(lowersTo(get('#3')), () => named, linked, { target, parameters: [7], initial: [0], results: [], body: yields(0) }, unboxed), named)
        // an argument of a fixed code that is no value
        assertStructurallySame(calledOf({ ...linked, ir: { ...linked.ir, functions: [...linked.ir.functions, ['#f0', signature([['#self', any], ['#a0', any]], any)]] } },
            ['code', '#f0', '#v0'], [get('nope')], [ok(get('nope'))], () => ok(true_)), ok(true_))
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
        assertStructurallySame(calledOf(scope, ['code', '#f0', '#v0'], [], [], () => ok(true_)), ok(true_))
        assertStructurallySame(calledOf(scope, ['function', 'g', null], [true_], [ok(true_)], () => ok(true_)), ok(call('self', 'g', [true_])))
    },
    meaning: () => {
        assertStructurallySame(meaning(scope, 1), ['local', '#1'])
        assertStructurallySame(meaning(scope, 2), ['local', '#outer'])
        assertEq(meaning(scope, 3), null)
    },
    // An operand that binds locals goes with their depth into the call of L1 that no number answers, and an operator of the
    // IR that the checker's rule refuses is refused in its words.
    operands: () => {
        const p = print(assertOk(over({}, "export const f = a => [(a.b - a) + 'q', 'q' + (a.b - a)]", programRuntime)))
        assert(p.includes('l1.add(') && p.includes('l1.subtract(#0, p0)'))
        assert(assertError(over({}, 'export const f = a => 0xffffffffffffffffn < -1n', programRuntime)).includes('needs more than one word'))
    },
}
