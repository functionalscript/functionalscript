/**
 * The lowering from normalized FAST to the IR: the FAST that
 * [`edag/to_fast`](../../edag/to_fast/README.md) makes, before
 * [preparation](../../js/ast/prepare/README.md) adds mutable slots, as
 * [definition.md](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)
 * reads it. It takes the part of the language that the
 * [README](./README.md) lists, for [the second slice](../todo/slices.md),
 * and refuses everything else
 * ([DESIGN.md §10](../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)).
 *
 * The rules that it follows, one per part of the language, are in the
 * [README](./README.md#the-rules-of-the-lowering).
 *
 * The answer is a module for the [checker](../check/module.f.js), which
 * refuses what the IR does not admit, such as a `match` of a float.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { AstImport } from '../../compiler/ast/types.ts'
 * @import { BindingId, Block, Entry, Function as FastFunction, Item, Statement, Value } from '../../js/ast/types.ts'
 * @import { ById } from '../../js/ast/by_id/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { PersistentSet } from '../../types/set/types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Providers } from './composition/types.ts'
 * @import { ConstantOf, Fn, Module, OpName, Param, Prepared, Signature, Term, Type } from '../types.ts'
 * @import { ArrayBuilder } from './spread/module.f.js'
 * @import { _Arguments, _Closure, _Context, _End, _LowerRuntime, _Made, _Errors, _Global, _Held, _Import, _Lowered, _LoweredOf, _LoweredTerm, _Opened, _Sourced, _LowerBlock, _LowerStatement, _LowerValue, _Meaning, _Part, _Place, _Reading, _Scope, _Tail, _Tasks } from './types.ts'
 */

import { assert, assertNotNullish, assertOk } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { isAllowedCall } from '../../js/prototype/module.f.js'
import { error, mapOk, ok, okList, okThen } from '../../types/result/module.f.js'
import { extend, prepare, typeOf } from '../check/module.f.js'
import { withLabels, withLocals } from '../check/scope/module.f.js'
import { any, array, func, kinds, l0, string } from '../l0/module.f.js'
import {
    add, bool, call, cast, codeOf, collect, constant, div, equal, exact, f64, f64c, false_, field, float, fn, get, if_, le, let_, lit, loop, lt,
    make, match, mul, n, neg, next, not, only, signature, sub, true_, u,
} from '../module.f.js'
import { native } from '../native/module.f.js'
import { andRow, arithmetic, asAny, bitwiseNotRow, boolean, complementRow, floats, inOrder, isAny, isFloat, numberRow, numeric, orRow, primitive, remainderRow, shiftLeftRow, shiftRightRow, unsignedShiftRightRow, xorRow } from './numbers/module.f.js'
import { concat, reverse } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { add as addName, empty as noNames, fromValues, has, values as setValues } from '../../types/set/module.f.js'
import { contains, fromValues as stringSet } from '../../types/string_set/module.f.js'
import { empty as noRefs } from '../../types/ref_map/module.f.js'
import { literals } from './literals/module.f.js'
import { valueExports } from './values/module.f.js'
import { leftLazy, withoutLazy } from './lazies/module.f.js'
import { forOfLoops } from '../../edag/to_fast/source/for_of/module.f.js'
import { apart } from './apart/module.f.js'
import { represent } from './d1/bodies/module.f.js'
import { lengthRead } from './reads/module.f.js'
import { everyLoop, filterLoops, locals as callbackLocals, names as callbackNames } from './callbacks/module.f.js'
import { directOf } from './l1/direct/module.f.js'
import { arrayBuilderOf, objectBuilderOf } from './spread/module.f.js'
import { bindTerm, bodyIn, castCall, getOf, givenOf, hasFunction, inTurn, isPure, isSpread, knowing, l1Of, letIn, linking, lowerThen, okTyped, passed, passes, passing, pastOf, pure, refuse, settled, signatureOf, standIn, standsFor, typeHint, values, withPast, withoutType } from './scope/module.f.js'
import { compose } from './composition/module.f.js'
import { iface as arraysIface } from '../runtime/containers/module.f.js'
import { linkedName, uses } from './link/module.f.js'
import { aloneSteps, linkedBy, linkedSplit, programSteps } from './link/chain/module.f.js'
import { show } from '../print/module.f.js'
import { done as settledAs, settleSplit, splitOk, splitThen } from '../split/module.f.js'
import { fromUnitTerm, localOf, paramsOf, tags, viewFunctions, viewTerm } from './view/module.f.js'
import { lengthOf, logicalChoice } from '../../js/ast/module.f.js'
import { freeBindings } from '../../js/ast/control/module.f.js'
import { idEntry, idFrom, idGet, idHas, idSet, idsWith } from '../../js/ast/by_id/module.f.js'
import { closuresOf, groupFrame, member } from './group/module.f.js'
import { answered, calledOnce } from './fresh/module.f.js'
import { guarded, guardedMethod, guardedSource, sourceRead, unstep } from './guard/module.f.js'
import { arrayOf, fieldOf, objectLiteral, spreadArray } from './containers/module.f.js'
import { anyOf, boxedParts, globals, binary, bind, bindAll, boxedFor, breaks, calleeOf, calling, choiceOf, builtOf, codeParams, fixedCall, fixedOf, fixing, madeOf, comparable, completes, condition, conditional, count, exceeds, exitTerm, firstCast, framedRecord, holding, indexed, leftOf, local, loopTerm, loose, mayThrow, meaning, narrow, nullishIs, objectOfRecord, outlinedCall, calledOf, memberOf, ofConstant, pickedOf, readsLocal, recordsIn, same, sameTerm, sequence, stringIs, typeIn, unary, unwrapped, viaL1, yieldsNone } from './flow/module.f.js'
import { boundHelpers, boundStatics, helperBodies } from './bind/module.f.js'
import { helperCode, helperCodeOf, helperValue, helperValueOf } from './bound/module.f.js'

/** The static functions that are operators of the IR. @type {(id: string) => OpName | null} */
const staticOp = id => id === 'Math.sqrt' ? 'sqrt' : id === 'Math.abs' ? 'abs' : null

/** The static that a value is, where it is one that {@link boundStatics} binds. @type {(v: Value) => string | null} */
const boundStaticOf = v => v instanceof Array && v.length === 1 && boundStatics.some(([id]) => id === v[0]) ? /** @type {string} */ (v[0]) : null

/** The operator of the IR that a value is, where it is a static function that is one. @type {(v: Value) => OpName | null} */
const staticOf = v => v instanceof Array && v.length === 1 ? staticOp(v[0]) : null

/** What a static that a module defines is: an operator of the IR, or one that L1 binds. @type {(v: Value) => _Global | null} */
const specialOf = v => {
    const op = staticOf(v)
    const bound = boundStaticOf(v)
    return op !== null ? ['op', op] : bound !== null ? ['static', bound] : null
}

/** @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, c: Value, a: Block, b: Block, tail: _Tail) => _LoweredTerm} */
const choice = (lowerValue, lowerBlock, scope, c, a, b, tail) =>
    choiceOf(lowerValue, scope, c, s => lowerBlock(lowerValue, s, a, tail), s => lowerBlock(lowerValue, s, b, tail))

// loops and inlined functions

/**
 * A group that a function defines, at its first member, in a program: the
 * array of its frame, in a local, then each member made of it, each in a
 * local that each read of the member reads, as a value or to call it.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, members: readonly FastFunction[], rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm}
 */
const defineGroup = (lowerValue, scope, f, members, rest) => {
    const cs = members.map(m => assertNotNullish(scope.closureOf(m)))
    const { ir, depth } = scope
    const names = [`#${depth}`, ...members.map((_, k) => `#${depth + 1 + k}`)]
    /** @type {_Scope} */
    const inner = { ...scope, ir: withLocals(ir, names.map((x, k) => /** @type {const} */ ([x, k === 0 ? array : func]))), depth: depth + names.length }
    const peers = assertNotNullish(f.group)
    /** The group's frame, then each member made of it, around what follows them. @type {(frame: Term) => _LoweredTerm} */
    const around = frame => lowerThen(/** @type {(body: Term) => _LoweredTerm} */ (body => ok(let_(names[0], frame, cs.reduceRight((x, c, k) => let_(names[Number(k + 1)], member(members, k, c.code, get(names[0])), x), body)))))(
        rest(peers.reduce((s, b, k) => standsFor(s, b, ['local', names[Number(k + 1)]]), inner)))
    return lowerThen(around)(lowerValue(scope, ['array', groupFrame(cs)]))
}

/**
 * A function that a function defines, `b`: inlined where it is called. In
 * a program, its value is made where it is defined, in a local that each
 * read of it as a value reads, so that each read is the same function, as
 * in JavaScript, and the `let` is left out where nothing reads it. A
 * recursive local uses the same value for calls. Its lifted code receives
 * that value as #self without adding a cycle to the captured frame.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, b: BindingId, f: readonly ['function', FastFunction], rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm}
 */
const defineFunction = (lowerValue, scope, b, f, rest) => {
    const inlined = f[1]
    const g = scope.closureOf(inlined)?.group
    if (g !== undefined) { return g.index === 0 ? defineGroup(lowerValue, scope, inlined, g.members, rest) : rest(scope) }
    const made = scope.closureOf(inlined) === null ? null : lowerValue(scope, f)
    // One that calls itself is never inlined: why its value is not made is why it is refused.
    if (made !== null && made[0] === 'error' && inlined.self !== null) { return made }
    if (made === null || made[0] === 'error') { return rest(standsFor(scope, b, ['inline', inlined])) }
    const { ir, depth } = scope
    const name = `#${depth}`
    /** @type {_Scope} */
    const inner = { ...scope, ir: withLocals(ir, [/** @type {const} */ ([name, func])]), depth: depth + 1 }
    const body = rest(standsFor(inner, b, inlined.self === null ? ['closure', inlined, name] : ['local', name]))
    if (body[0] === 'error') { return body }
    return readsLocal(name)(body[1]) ? letIn(scope, name, made[1], func, body) : body
}

/** What a parameter stands for where its argument does nothing: the local that the argument reads, or its term. @type {(x: Term) => _Meaning} */
const argument = x => x[0] === 'get' ? ['local', x[1]] : ['term', x]

/**
 * The body of a function that the lowering inlines, applied to terms that
 * do nothing, one for each of its parameters and one more for its rest
 * parameter, which the caller has checked: its parameters stand for them,
 * its captures for what `resolve`
 * makes of them, and the `return` that ends its body for its value.
 *
 * A parameter in `callbacks` stands for its function literal instead. Where
 * `end` is given, the body is its statements, and `end` lowers what its
 * value is used for in their scope.
 *
 * The lowerings of a statement and a block, which call it, are its first arguments.
 *
 * @type {(lowerStatement: _LowerStatement, lowerBlock: _LowerBlock) => (lowerValue: _LowerValue, scope: _Scope, f: FastFunction, xs: readonly Term[], resolve: (v: Value) => Result<_Meaning, string>, callbacks?: readonly (_Meaning | null)[], end?: _End | null) => _LoweredTerm}
 */
const inlineTermsBy = (lowerStatement, lowerBlock) => (lowerValue, scope, f, xs, resolve, callbacks = [], end = null) => {
    const no = refuse(scope)
    const captured = okList(f.captures.map(({ binding, value: v }) => {
        const m = resolve(v)
        return m[0] === 'error' ? no(m[1]) : ok(/** @type {const} */ ([binding, m[1]]))
    }))
    if (captured[0] === 'error') { return captured }
    // A `return` before the end of the body leaves the block around it.
    const returnTo = `#r${scope.depth}`
    /** @type {_Scope} */
    const inner = {
        ...scope,
        ir: withLabels(scope.ir, [[returnTo, ['open']]]),
        bindings: [
            ...scope.bindings,
            ...captured[1],
            ...f.parameters.map((b, j) => /** @type {const} */ ([b, callbacks[Number(j)] ?? argument(xs[Number(j)])])),
            ...(f.rest === null ? [] : [/** @type {const} */ ([f.rest, argument(xs[Number(f.parameters.length)])])]),
        ],
        inlining: [f, ...scope.inlining],
        returnTo,
    }
    const ended = leftOf(scope, returnTo, 'an inlined function whose returns before the end of its body')
    if (end === null) { return ended(lowerBlock(lowerValue, inner, f.body, ['return'])) }
    const [statements, rest] = end
    return ended(sequence(lowerStatement, lowerValue, lowerBlock, inner, statements, ['return'], rest))
}

/**
 * The arguments of an inlined call, where a program builds a record
 * literal among them as an object: each such object built once, in a
 * local, so that each use of its parameter is the same object, as in
 * JavaScript, and not a new one boxed at each use.
 *
 * @type {(s: _Scope, xs: readonly Term[], next: (s: _Scope, xs: readonly Term[]) => _LoweredTerm) => _LoweredTerm}
 */
const objectsOnce = (s, xs, next) => {
    // Only a program boxes a record as an object, and only a program's inlined calls come here.
    const j = xs.findIndex(x => x[0] === 'make' && objectOfRecord(s, x) !== null)
    if (j < 0) { return next(s, xs) }
    const o = /** @type {Term} */ (objectOfRecord(s, xs[Number(j)]))
    return pure(s, o, (t, r) => objectsOnce(t, [...xs.slice(0, j), r, ...xs.slice(j + 1)], next))
}

/** A scope at the place where a function literal is made, for its body. @type {(made: _Place) => (s: _Scope) => _Scope} */
const within = ({ bindings, inlining, returnTo }) => s => ({ ...s, bindings, inlining, returnTo })

/**
 * A call in a program of a function that is inlined and answers with a
 * function literal: the function, what its captures resolve by, its
 * arguments, its statements, and the literal. `null` where it is no such
 * call.
 *
 * @type {(scope: _Scope, v: Value) => readonly [f: FastFunction, resolve: (v: Value) => Result<_Meaning, string>, given: readonly Value[], statements: readonly Statement[], answer: FastFunction] | null}
 */
const answering = (scope, v) => {
    if (!linking(scope) || !(v instanceof Array) || v[0] !== '()') { return null }
    const [, callee, items] = v
    const m = calleeOf(scope, callee)
    if (m === null || (m[0] !== 'inline' && m[0] !== 'module' && (m[0] !== 'closure' || m[3] !== undefined)) || items.some(isSpread)) { return null }
    const [, f] = m
    const a = f.rest !== null || scope.inlining.includes(f) ? null : answered(f)
    if (a === null) { return null }
    const [statements, answer] = a
    return [f, m[0] === 'module' ? scope.module : local(scope), /** @type {readonly Value[]} */ (items), statements, answer]
}

/**
 * A binding of an `answering` call, as FAST binds the callee of `f(a)(b)`:
 * the statements of the function, then what follows, where the binding
 * stands for the literal, whose body each call inlines. The closure is
 * built only where something reads its value. `null` where the value is no
 * such call.
 *
 * @type {(lowerStatement: _LowerStatement, lowerBlock: _LowerBlock, lowerValue: _LowerValue, scope: _Scope, b: BindingId, v: Value, rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm | null}
 */
const defineAnswer = (lowerStatement, lowerBlock, lowerValue, scope, b, v, rest) => {
    const a = answering(scope, v)
    if (a === null) { return null }
    const [f, resolve, given, statements, g] = a
    /** @type {(s: _Scope) => _LoweredTerm} */
    const define = s => {
        const made = lowerValue(s, ['function', g])
        if (made[0] === 'error') { return made }
        const name = `#${s.depth}`
        const inner = standsFor(within(scope)({ ...s, ir: withLocals(s.ir, [/** @type {const} */ ([name, func])]), depth: s.depth + 1 }),
            b, ['closure', g, name, s])
        const body = rest(inner)
        return body[0] === 'error' || !readsLocal(name)(body[1]) ? body : letIn(s, name, made[1], func, body)
    }
    // What follows is lowered once, so an object among the arguments is built before it, for every use.
    return settled(lowerValue, scope, [...given, ...f.parameters.slice(given.length).map(() => undefined)], (s, xs) =>
        objectsOnce(s, xs, (t, ys) => inlineTermsBy(lowerStatement, lowerBlock)(lowerValue, t, f, ys, resolve, [], [statements, define])))
}

/** @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, s: Statement, tail: _Tail, rest: (scope: _Scope) => _LoweredTerm) => _LoweredTerm} */
const statement = (lowerValue, lowerBlock, scope, s, tail, rest) => {
    const no = refuse(scope)
    switch (s[0]) {
        case 'define': {
            const [, b, v, kind] = s
            if (kind === 'lazy') { return no(leftLazy) }
            // A function is inlined where it is called. The statements of the blocks around it stand where it is defined.
            const [around, f] = unwrapped(v)
            if (f instanceof Array && f[0] === 'function') {
                return sequence(statement, lowerValue, lowerBlock, scope, around, tail, next => defineFunction(lowerValue, next, b, f, rest))
            }
            const op = staticOf(v)
            if (op !== null) { return rest(standsFor(scope, b, ['op', op])) }
            const bound = boundStaticOf(v)
            if (bound !== null) { return rest(standsFor(scope, b, ['static', bound])) }
            const source = guardedSource(lowerValue, scope, b, v, rest)
            if (source !== null) { return source }
            const c = firstCast(scope, v)
            return c instanceof Array ? narrow(scope, c, next => statement(lowerValue, lowerBlock, next, s, tail, rest)) : defineAnswer(statement, lowerBlock, lowerValue, scope, b, v, rest) ?? bind(scope, b, framedRecord(scope, b, lowerValue(scope, v)), rest)
        }
        case 'block': {
            const [, results, b] = s
            // A block that never completes ends its block, and what follows it is never reached.
            if (!completes(b)) { return lowerBlock(lowerValue, scope, b, tail) }
            // A block of no results that completes, of results where it may break, or of more than one result: its
            // statements, then, where it yields, what follows it, so that a `break` in it stays at the end of its loop's
            // body, and each result is a local of its own.
            if ((results.length === 0 && yieldsNone(b)) || (results.length > 0 && breaks(b)) || results.length > 1) {
                return lowerBlock(lowerValue, scope, b, ['rest', results, rest, tail])
            }
            return results.length !== 1 ? no(`a statement with ${count(results.length, 'result')} is not in this slice`)
                : bind(scope, results[0], lowerBlock(lowerValue, scope, b, ['value']), rest)
        }
        case 'if': {
            const [, results, c, a, b] = s
            if (!completes(a) && !completes(b)) { return choice(lowerValue, lowerBlock, scope, c, a, b, tail) }
            if (completes(a) && completes(b)) {
                // An `if` whose arms both go on is one term, where any other exit of an arm leaves it (a `break` the
                // block around its loop, a `return` of an inlined function the block around its body), and what
                // follows it is lowered once, after it. Of no results the term is nothing, and of more than one each
                // arm makes a record of its values, which the results then read.
                if (results.length === 1) { return bind(scope, results[0], framedRecord(scope, results[0], choice(lowerValue, lowerBlock, scope, c, a, b, ['value'])), rest) }
                /** Where an arm yields, a record of the results' values, which it binds as the arms' tail does. @type {_Tail} */
                const made = ['rest', results, next => mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => make(xs.map((x, j) => /** @type {const} */ ([`${j}`, x])))))(withoutType(values(lowerValue, next, results.map(r => /** @type {Value} */ (['ref', r]))))), ['value']]
                const x = choiceOf(lowerValue, scope, c, s => lowerBlock(lowerValue, s, a, made), s => lowerBlock(lowerValue, s, b, made), true)
                return x[0] === 'error' ? x : bindTerm(knowing(scope, x), x[1], (next, name) => bindAll(next, results, results.map((_, j) => field(get(name), `${j}`)), rest), typeHint(x))
            }
            if (results.length !== 1 || breaks(a) || breaks(b)) {
                // One arm completes, of other than one result or where an arm may break: where it yields, it binds the
                // results and goes on with what follows the `if`, in its tail, and any other exit ends where `tail`
                // says. What follows is lowered once, in the arm that completes.
                /** @type {_Tail} */
                const then = ['rest', results, rest, tail]
                return choiceOf(lowerValue, scope, c, s => lowerBlock(lowerValue, s, a, then), s => lowerBlock(lowerValue, s, b, then))
            }
            return bind(scope, results[0], framedRecord(scope, results[0], choice(lowerValue, lowerBlock, scope, c, a, b, ['value'])), rest)
        }
        default: {
            const [, l] = s
            if (l.results.length === 1) { return bind(scope, l.results[0], loopTerm(lowerValue, lowerBlock, scope, l, anyOf), rest) }
            // A loop of any other count of results breaks with a record of their values, which the results then read.
            const x = loopTerm(lowerValue, lowerBlock, scope, l, anyOf)
            return x[0] === 'error' ? x : bindTerm(knowing(scope, x), x[1], (next, name) => bindAll(next, l.results, l.results.map((_, j) => field(get(name), `${j}`)), rest))
        }
    }
}


/**
 * A block: its statements as `let`s around its exit, which ends where
 * `tail` says.
 *
 * @type {_LowerBlock}
 */
const block = (lowerValue, scope, { statements, exit }, tail) => sequence(statement, lowerValue, block, scope, statements, tail, next => exitTerm(lowerValue, anyOf, next, exit, tail))

/** {@link inlineTermsBy} of the lowerings above. */
const inlineTerms = inlineTermsBy(statement, block)

/**
 * The arguments of a call of `f` that are lowered in the call's own scope
 * however the call is: each up to the first that does something, which is
 * bound to a local, in whose scope the next is lowered. A call whose body
 * inlined passes the program's bound is lowered again, as a call of a
 * function: an argument lowered for both, which holds such a call too,
 * would double the work with each call in the first argument of a call.
 * `null` is for a function literal that the body calls once, which is not
 * lowered. With them, the call's scope with what they found (`withPast`).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, vs: readonly Value[]) => readonly [_Arguments, _Scope]}
 */
const firstArguments = (lowerValue, scope, f, vs) => {
    const callbacks = calledOnce(f, vs)
    /** The arguments from the `j`th on, after the ones `done`, the last one first. @type {(s: _Scope, done: List<_Arguments[number]>, j: number) => readonly [_Arguments, _Scope]} */
    const from = (s, done, j) => {
        if (j === vs.length) { return [toArray(reverse(done)), s] }
        if ((callbacks[Number(j)] ?? null) !== null) { return from(s, { first: null, tail: done }, j + 1) }
        const x = lowerValue(s, vs[Number(j)])
        const next = knowing(s, x)
        const all = /** @type {const} */ ({ first: x, tail: done })
        return x[0] === 'ok' && isPure(x[1]) ? from(next, all, j + 1) : [toArray(reverse(all)), next]
    }
    return from(scope, null, 0)
}

/** No argument of a call lowered yet, and the call's scope as it is. @type {(scope: _Scope) => readonly [_Arguments, _Scope]} */
const none = scope => [[], scope]

/**
 * The lowering of the arguments of a call in `scope`, each with its place
 * `j` among them: those that `known` holds as they are. A value with no
 * place is none of them.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, known: _Arguments) => (s: _Scope, v: Value, j?: number) => _LoweredTerm}
 */
const reusing = (lowerValue, scope, known) => known.length === 0 ? lowerValue : (s, v, j) => {
    const x = j !== undefined && s.ir === scope.ir && s.bindings === scope.bindings ? known[Number(j)] ?? null : null
    return x === null ? lowerValue(s, v) : withPast(x, s.past)
}

/**
 * Whether the arguments of a call of `f` alone tell whether the body inlined
 * passes the program's bound: not where one is a function literal that the
 * body calls once, nor of a call that the lowering may refuse for where it
 * stands.
 *
 * @type {(scope: _Scope, f: FastFunction, vs: readonly Value[]) => boolean}
 */
const measurable = (scope, f, vs) =>
    f.rest === null && vs.length <= f.parameters.length && scope.building.length === 0 && !scope.inlining.includes(f) && calledOnce(f, vs).every(g => g === null)

/**
 * A call of a function that the lowering inlines, one that the function
 * defines or one that the module does not export: its body, inlined where
 * the call stands, which ends where its `return` is its value. Its
 * parameters stand for the arguments, each lowered where it stands: a term
 * that does nothing as itself, and anything else bound to a local first, in
 * their order; its captures stand for what `resolve` makes of them: what
 * they read where the call stands, or what the module's bindings are. A
 * function takes any number of arguments from its `length` on, as a call
 * of JavaScript's does: a parameter that the call gives no argument for
 * stands for `undefined`, before the `length` too, and an argument past the
 * parameters and the rest parameter stands for none.
 * A function that calls itself, by its own name or through others, is
 * refused, since its copies would never end; in a program, one of the
 * module is a function of the IR instead, and is called, not inlined.
 *
 * The body is lowered in the scope that `at` makes of the arguments' own.
 * In a program, a function literal among the arguments that the body calls
 * once is not built: its body is inlined at that call (`calledOnce`).
 * `known` is {@link firstArguments}, where the caller has it.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, vs: readonly Value[], resolve: (v: Value) => Result<_Meaning, string>, known?: _Arguments, at?: (s: _Scope) => _Scope) => _LoweredTerm}
 */
const inline = (lowerValue, scope, f, vs, resolve, known = [], at = s => s) => {
    const no = refuse(scope)
    if (f.self !== null || at(scope).inlining.includes(f)) { return no('a function that calls itself is not in this slice') }
    const p = f.parameters.length
    if (f.rest !== null && !scope.ir.imports.some(([k]) => k === 'Containers')) {
        return no('a rest parameter is an array that Containers builds, which a module lowered without the runtime does not import')
    }
    /** @type {readonly (_Meaning | null)[]} */
    const callbacks = linking(scope) ? calledOnce(f, vs).map(g => g === null ? null : ['callback', g, scope]) : []
    // A parameter that the call gives no argument for is `undefined`; an
    // argument past the parameters is lowered where it stands, and stands
    // for none of them.
    const given = [...vs.map((v, j) => (callbacks[Number(j)] ?? null) === null ? v : undefined), ...f.parameters.slice(vs.length).map(() => undefined)]
    /** The body applied to the arguments `xs`, lowered in `s`. @type {(s: _Scope, xs: readonly Term[]) => _LoweredTerm} */
    const applied = (s, xs) => {
        if (f.rest === null) { return inlineTerms(lowerValue, at(s), f, xs, resolve, callbacks) }
        // The rest parameter is an array of the arguments past the others, each a value of `any`, built once.
        const typed = okList(xs.slice(p).map(x => typeOf(s.ir)(x)))
        if (typed[0] === 'error') { return typed }
        const boxed = okList(typed[1].map((t, k) => {
            const y = anyOf(s, t, xs[Number(p + k)])
            return y === null ? no(`an item of a rest parameter is a value of any, and item ${k} is ${show(t)}`) : ok(y)
        }))
        if (boxed[0] === 'error') { return boxed }
        const how = arrayBuilderOf(s.ir.imports)
        const rest = how.seal(boxed[1].reduce((b, x) => how.put(b, x), how.begin(n(BigInt(boxed[1].length)))), 'array')
        return pure(s, rest, (t, r) => inlineTerms(lowerValue, at(t), f, [...xs.slice(0, p), r], resolve, callbacks))
    }
    return settled(reusing(lowerValue, scope, known), scope, given, (s, xs) => {
        const plain = applied(s, xs)
        if (plain[0] === 'error' || !linking(s)) { return plain }
        // A record literal, or one among its fields, boxed at more than one use or in a loop, or held whole at more
        // than one, where a later use may box each, is built as its object once instead.
        const twice = xs.some(x => recordsIn(x).some(r => {
            const o = objectOfRecord(s, r)
            return o !== null && (holding(o)(plain[1]) > 1 || holding(r)(plain[1]) > 1)
        }))
        return twice ? objectsOnce(knowing(s, plain), xs, applied) : plain
    })
}

/** Whether a term is past the program's bound on inlining, where it has one. @type {(scope: _Scope, t: Term) => boolean} */
const pastLimit = (scope, t) => scope.outline !== undefined && exceeds(scope.outline.limitOf(assertNotNullish(entry(scope.ir, 'name'))), t)

/** Whether a value is a function literal. @type {(v: Value) => v is readonly ['function', FastFunction]} */
const isFunction = v => v instanceof Array && v[0] === 'function'

/**
 * `buildObject(n, s, next, keyAt, valueAt)` of the L0 view
 * ([L0 design §22](../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
 * as `buildArray` is, of `begin_object`, `push_property` and `seal`. Each
 * round pushes `keyAt` and `valueAt` of the state; a key is a string, a
 * value a value of `any`. The callbacks are arrow literals of at most one
 * parameter, inlined, and they do not throw.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => _LoweredTerm}
 */
const buildObjectOf = (lowerValue, scope, vs) => {
    const no = refuse(scope)
    const callbacks = vs.slice(2).flatMap(v => isFunction(v) && v[1].rest === null && v[1].parameters.length <= 1 ? [v[1]] : [])
    if (callbacks.length !== 3) { return no('a callback of buildObject that is not an arrow literal of at most one parameter is not in this slice') }
    const [step, keyAt, valueAt] = callbacks
    return settled(lowerValue, scope, vs.slice(0, 2), (s, [size, first]) => {
        const types = okList([size, first].map(x => typeOf(s.ir)(x)))
        if (types[0] === 'error') { return types }
        const [countType, firstType] = types[1]
        if (!isFloat(countType)) { return no(`buildObject of ${show(countType)} items is not in this slice`) }
        const state = loose(firstType)
        if (state === null) { return no(`a state of buildObject of ${show(firstType)} is not in this slice`) }
        const label = `B${s.depth}`
        const [b, st, i, key, item, pushed, later, stepped] = ['b', 's', 'i', 'key', 'item', 'pushed', 'i.next', 's.next'].map(k => `${label}.${k}`)
        const how = objectBuilderOf(s.ir.imports)
        /** @type {_Scope} */
        const inner = {
            ...s,
            ir: withLocals(s.ir, [[b, how.type], [st, state], [i, f64]]),
            depth: s.depth + 1,
            building: [label, ...s.building],
        }
        const kTerm = inlineTerms(lowerValue, inner, keyAt, [get(st)].slice(0, keyAt.parameters.length), local(inner))
        if (kTerm[0] === 'error') { return kTerm }
        const kType = typeOf(inner.ir)(kTerm[1])
        if (kType[0] === 'error') { return kType }
        if (!equal(kType[1], string)) { return no(`a key of buildObject is a string, and this one is ${show(kType[1])}`) }
        const vTerm = inlineTerms(lowerValue, inner, valueAt, [get(st)].slice(0, valueAt.parameters.length), local(inner))
        if (vTerm[0] === 'error') { return vTerm }
        const vType = typeOf(inner.ir)(vTerm[1])
        if (vType[0] === 'error') { return vType }
        const boxed = asAny(vType[1], vTerm[1])
        if (boxed === null) { return no(`a value of buildObject is a value of any, and this one is ${show(vType[1])}`) }
        const y = inlineTerms(lowerValue, inner, step, [get(st)].slice(0, step.parameters.length), local(inner))
        return y[0] === 'error' ? y : ok(exact(u(31), size, `${label}.n`, n => loop(
            label,
            [[b, how.type, how.begin(n)], [st, state, first], [i, f64, lit(f64c, 0)]],
            if_(
                lt(get(i), float(n)),
                let_(key, kTerm[1], let_(item, boxed, let_(pushed, how.put(get(b), get(key), get(item)), let_(later, add(get(i), lit(f64c, 1)),
                    let_(stepped, if_(lt(get(later), float(n)), y[1], get(st)), next(label, [[b, get(pushed)], [st, get(stepped)], [i, get(later)]])))))),
                how.seal(get(b), `${label}.object`),
            ),
        )))
    })
}

/** D1's answer where the rules without D1 decide alone: no literal must be an object. @type {() => 'product'} */
const noObjects = () => 'product'

/**
 * `buildArray(n, s, next, at)` of the L0 view
 * ([L0 design §22](../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
 * `n` and `s` read where they stand, as arguments are, then `begin_array`
 * of `n`, which must hold an index exactly, and a loop, labelled by its
 * depth, `B0`, of the builder, the state and the count of items pushed.
 * Each round pushes `at` of the state and then, before the last item,
 * steps the state by `next`, the view's order; the round after the last
 * seals the builder. The callbacks are arrow literals of at most one
 * parameter, inlined where they stand, with no closure made. Their items are values
 * of `any`, and they do not throw: a throw would leave the builder, which
 * is linear, behind. A call inside them that fails abandons it, as a
 * trap does.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => _LoweredTerm}
 */
const buildArrayOf = (lowerValue, scope, vs) => {
    const no = refuse(scope)
    const callbacks = vs.slice(2).flatMap(v => isFunction(v) && v[1].rest === null && v[1].parameters.length <= 1 ? [v[1]] : [])
    if (callbacks.length !== 2) { return no('a callback of buildArray that is not an arrow literal of at most one parameter is not in this slice') }
    const [step, at] = callbacks
    return settled(lowerValue, scope, vs.slice(0, 2), (s, [size, first]) => {
        const types = okList([size, first].map(x => typeOf(s.ir)(x)))
        if (types[0] === 'error') { return types }
        const [countType, firstType] = types[1]
        if (!isFloat(countType)) { return no(`buildArray of ${show(countType)} items is not in this slice`) }
        const state = loose(firstType)
        if (state === null) { return no(`a state of buildArray of ${show(firstType)} is not in this slice`) }
        const label = `B${s.depth}`
        const [b, st, i, item, pushed, later, stepped] = ['b', 's', 'i', 'item', 'pushed', 'i.next', 's.next'].map(k => `${label}.${k}`)
        const how = arrayBuilderOf(s.ir.imports)
        /** @type {_Scope} */
        const inner = {
            ...s,
            ir: withLocals(s.ir, [[b, how.type], [st, state], [i, f64]]),
            depth: s.depth + 1,
            building: [label, ...s.building],
        }
        const x = inlineTerms(lowerValue, inner, at, [get(st)].slice(0, at.parameters.length), local(inner))
        if (x[0] === 'error') { return x }
        const t = typeOf(inner.ir)(x[1])
        if (t[0] === 'error') { return t }
        const boxed = asAny(t[1], x[1])
        if (boxed === null) { return no(`an item of buildArray is a value of any, and this one is ${show(t[1])}`) }
        const y = inlineTerms(lowerValue, inner, step, [get(st)].slice(0, step.parameters.length), local(inner))
        return y[0] === 'error' ? y : ok(exact(u(31), size, `${label}.n`, k => loop(
            label,
            [[b, how.type, how.begin(k)], [st, state, first], [i, f64, lit(f64c, 0)]],
            if_(
                lt(get(i), float(k)),
                let_(item, boxed, let_(pushed, how.put(get(b), get(item)), let_(later, add(get(i), lit(f64c, 1)),
                    let_(stepped, if_(lt(get(later), float(k)), y[1], get(st)), next(label, [[b, get(pushed)], [st, get(stepped)], [i, get(later)]]))))),
                how.seal(get(b), `${label}.array`),
            ),
        )))
    })
}

/**
 * A call of a function of the L0 view: `same`, `address` and `concat`, whose arguments
 * are cast to the kinds that they take, `unit`, `substring` and `item`, or
 * a function of one value. JavaScript reads every argument before the view
 * casts any, so each that does something is bound to a local first, in
 * their order, and the only term in an arm is then a local or a literal.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, name: string, vs: readonly Value[]) => _LoweredTerm}
 */
const viewCall = (lowerValue, scope, name, vs) => {
    const no = refuse(scope)
    const f = viewFunctions.find(([k]) => k === name)
    if (f === undefined) { return no(`${name} of L0 is not in this slice`) }
    const [, arity] = f
    if (vs.length !== arity) { return no(`${name} takes ${count(arity, 'argument')}, not ${vs.length}`) }
    if (name === 'same') { return castCall(lowerValue, scope, 'Any', 'same', paramsOf('Any', 'same'), vs) }
    if (name === 'address') { return castCall(lowerValue, scope, 'Any', 'address', paramsOf('Any', 'address'), vs) }
    if (name === 'concat') { return castCall(lowerValue, scope, 'String', 'concat', paramsOf('String', 'concat'), vs) }
    if (name === 'join') { return castCall(lowerValue, scope, 'Containers', 'join', paramsOf('Containers', 'join'), vs) }
    if (name === 'buildArray') { return buildArrayOf(lowerValue, scope, vs) }
    if (name === 'buildObject') { return buildObjectOf(lowerValue, scope, vs) }
    if (arity > 1) { return settled(lowerValue, scope, vs, (s, xs) => viewTerm(s, name, xs)) }
    const xs = values(lowerValue, scope, vs)
    return xs[0] === 'error' ? xs : name === 'fromUnit' ? fromUnitTerm(scope, xs[1][0]) : viewTerm(scope, name, xs[1])
}

// L1's native rows

/**
 * A call of one of L1's native rows, by its name in the module of the rows:
 * a `call` of the interface of the rows, its arguments cast to the kinds
 * that the row takes.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, name: string, vs: readonly Value[]) => _LoweredTerm}
 */
const nativeCall = (lowerValue, scope, name, vs) => {
    const row = native.functions.find(([k]) => k === name)
    return row === undefined ? refuse(scope)(`${name} of L1's native rows is not in this slice`)
        : vs.length !== row[1].params.length ? refuse(scope)(`${name} takes ${count(row[1].params.length, 'argument')}, not ${vs.length}`)
        : castCall(lowerValue, scope, 'Native', name, row[1].params, vs)
}

/**
 * A call of a function value whose callee `lowered` lowers where it stands,
 * before its arguments: `valueCall`'s, and in a program that links L1, a
 * call of a value of `any` that may be no function is L1's `call`, which
 * throws what JavaScript throws for one.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, lowered: () => _LoweredTerm, callee: Value, items: readonly Item<Value>[]) => _LoweredTerm}
 */
const callOf = (lowerValue, scope, lowered, callee, items) => {
    const no = refuse(scope)
    if (!scope.ir.imports.some(([k]) => k === 'Functions')) {
        return no('a call of a value uses Functions.call, which a module lowered without the runtime does not import')
    }
    const spreads = items.flatMap(item => isSpread(item) ? [item[1]] : [])
    const plain = items.flatMap(item => isSpread(item) ? [] : [item])
    if (spreads.length > 0 && linking(scope)) {
        // In a program, the arguments are an array that L1's `toIterable` spreads into, as JavaScript reads them.
        const r = lowered()
        if (r[0] === 'error') { return r }
        return pure(knowing(scope, r), r[1], (t, f) => {
            const ft = typeOf(t.ir)(f)
            if (ft[0] === 'error') { return ft }
            const c = calling(t, f, ft[1])
            if (c[0] === 'error') { return c }
            const args = spreadArray(lowerValue, t, items, 'an argument of a call')
            return args[0] === 'error' ? args : ok(c[1](args[1]))
        })
    }
    if (spreads.length > 1 || (spreads.length === 1 && plain.length > 0)) {
        return no('a spread among positional arguments is not in this slice')
    }
    if (spreads.length === 1) {
        return settled(lowerValue, scope, [callee, spreads[0]], (s, [f, args]) => {
            // Pure but ill-typed terms (a missing field of a record) still fail typeOf.
            const typed = okList([f, args].map(x => typeOf(s.ir)(x)))
            if (typed[0] === 'error') { return typed }
            const [ft, at] = typed[1]
            const fHeld = ft[0] === 'sealed' ? ft[3] ?? kinds : []
            const aHeld = at[0] === 'sealed' ? at[3] ?? kinds : []
            if (!fHeld.includes('function')) { return no(`a call of ${show(ft)} is not in this slice: only a function's is`) }
            if (!aHeld.includes('array')) { return no(`a spread of ${show(at)} is not in this slice: only an array's is`) }
            const fnName = `${localOf(f, 'call')}.function`
            const arrName = `${localOf(args, 'call')}.array`
            const fn = fHeld.every(k => k === 'function') ? f : cast(func, f, fnName, get(fnName))
            const arr = aHeld.every(k => k === 'array') ? args : cast(array, args, arrName, get(arrName))
            return ok(call('Functions', 'call', [fn, arr]))
        })
    }
    const r = lowered()
    if (r[0] === 'error') { return r }
    return pure(knowing(scope, r), r[1], (t, f) => settled(lowerValue, t, plain, (s, xs) => {
        // Pure but ill-typed terms (a missing field of a record) still fail typeOf.
        const typed = okList([f, ...xs].map(x => typeOf(s.ir)(x)))
        if (typed[0] === 'error') { return typed }
        const [ft, ...ats] = typed[1]
        const c = calling(s, f, ft)
        if (c[0] === 'error') { return c }
        const boxed = okList(ats.map((t, i) => {
            const y = anyOf(s, t, xs[Number(i)])
            return y === null ? no(`an argument of a call is a value of any, and argument ${i} is ${show(t)}`) : ok(y)
        }))
        if (boxed[0] === 'error') { return boxed }
        // A call's arguments are an array of the IR heap, as the module's other arrays are.
        const how = arrayBuilderOf(s.ir.imports)
        const slow = () => c[1](how.seal(boxed[1].reduce((b, x) => how.put(b, x), how.begin(n(BigInt(boxed[1].length)))), 'args'))
        return ok(fixedCall(s, f, ft, boxed[1], slow) ?? slow())
    }))
}

/**
 * A call of a function value: L0 `call(f, args)` with an args array
 * ([L0 design §12](../../../doc/sasha-gil/wasm/l0-design.md#12-functions-a-code-index-a-frame-a-length-and-a-text)).
 * A single spread of a known array passes that array; otherwise Containers
 * builds one from the positional arguments.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, callee: Value, items: readonly Item<Value>[]) => _LoweredTerm}
 */
const valueCall = (lowerValue, scope, callee, items) => callOf(lowerValue, scope, () => lowerValue(scope, callee), callee, items)

/**
 * `o.every(f)` or `o.filter(f)` of a value of `any` that may be an array,
 * whose callback `f` is an arrow literal of at most three parameters: a
 * `match` of `o` whose arm for an array is one loop with `f` inlined, as
 * [`from_fast/callbacks`](./callbacks/module.f.js) writes it (lever P6 of
 * the perf demos), and whose arm for the other kinds, if any, is `slow`,
 * L1's call. The callback's item, index and array stand for its
 * parameters, and what it answers is read as JavaScript reads a
 * condition. A callback whose answer is no `bool` once it is read as a
 * condition, a record say, is not inlined: the answer is `null`, and the
 * call is L1's. So is one of `filter` that lowers only with no builder
 * open, one that may throw: a `throw` inlined there would leave the
 * builder of its mask behind.
 *
 * @type {(lowerValue: _LowerValue, s: _Scope, name: string, f: FastFunction, o: Term, held: readonly string[], slow: (s: _Scope, y: Term) => _LoweredTerm) => _LoweredTerm | null}
 */
const inlinedCallback = (lowerValue, s, name, f, o, held, slow) => {
    const building = name === 'filter'
    const label = `${building ? 'F' : 'E'}${s.depth}`
    const [a, other] = /** @type {const} */ ([`${label}.array`, `${label}.other`])
    const v = callbackNames(label)
    const how = arrayBuilderOf(s.ir.imports)
    /** @type {_Scope} */
    const inner = {
        ...s,
        ir: withLocals(s.ir, [[a, only(any, 'array')], ...callbackLocals(label, building ? how.type : null)]),
        depth: s.depth + 1,
        building: building ? [label, ...s.building] : s.building,
    }
    const lowered = (/** @type {_Scope} */ u) => inlineTerms(lowerValue, u, f, [get(v.x), get(v.i), get(a)].slice(0, f.parameters.length), local(u))
    const body = lowered(inner)
    if (body[0] === 'error') { return lowered({ ...inner, building: [] })[0] === 'ok' ? null : body }
    const test = condition(inner, body[1])
    const tested = typeOf(inner.ir)(test)
    if (tested[0] === 'error' || !equal(tested[1], bool)) { return null }
    const arm = building ? filterLoops(how, label, get(a), test) : call('Any', 'from_bool', [everyLoop(label, get(a), test)])
    const rest = held.filter(k => k !== 'array')
    if (rest.length === 0) { return ok(match(o, [[['array'], a, arm]])) }
    const r = slow({ ...s, ir: withLocals(s.ir, [[other, only(any, ...rest)]]) }, get(other))
    return mapOk(/** @type {(y: Term) => Term} */ (y => match(o, [[['array'], a, arm], [null, other, y]])))(withoutType(r))
}

/** The methods that L1 has an operation for, each of the receiver and one argument: `o.name(x)` is `l1.name(o, x)`. @type {readonly string[]} */
const methods = ['charCodeAt', 'at', 'every', 'filter']

/**
 * A call `o.name(...)` of a method in {@link methods}, in a program that
 * links L1. The receiver is boxed, then typed, and a checker error of that
 * boxed term is the lowering's answer. A string or an array takes L1's
 * body of one argument, `undefined` where the call omitted it, extras
 * dropped. Any other receiver calls its own member with the arguments as
 * passed. JavaScript
 * reads `o.name` before the arguments, so a receiver that may be
 * `undefined` or `null` passes `requireObjectCoercible` first where an
 * argument can throw. A record reads and calls its member as any callee.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, name: string, items: readonly Item<Value>[]) => _LoweredTerm}
 */
export const methodCall = (lowerValue, scope, receiver, name, items) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(knowing(scope, r), r[1], (s, x) => {
        const t = typeOf(s.ir)(x)
        if (t[0] === 'error') { return t }
        const o = asAny(t[1], x)
        // A binding of no FAST binding stands for the receiver, read once.
        const id = standIn(s)
        if (o === null) { return valueCall(lowerValue, standsFor(s, id, ['term', x]), ['.', ['ref', id], name], items) }
        const boxed = typeOf(s.ir)(o)
        if (boxed[0] === 'error') { return boxed }
        const held = t[1][0] === 'sealed' ? t[1][3] ?? kinds : []
        const member = l1Of(s, `${name}Method`)
        if (!methods.includes(name)) {
            // Another member function of the specification: L1's body of it, of the receiver and the arguments.
            if (member === null) { return refuse(s)(`the member function ${name} is not in this slice`) }
            const direct = items.some(isSpread) ? null : directOf(name, items.length)
            const body = direct === null ? null : l1Of(s, direct)
            const what = 'an argument of a member function'
            const pureArgs = items.every(v => !(v instanceof Array) || v[0] === 'ref' || v[0] === 'function')
            /** The body that takes as many arguments one by one, where L1 has it, else the one that takes the array of them. @type {(u: _Scope, y: Term) => _LoweredTerm} */
            const apply = (u, y) => body === null
                ? mapOk(/** @type {(a: Term) => Term} */ (a => call('self', member, [y, a])))(withoutType(spreadArray(lowerValue, u, items, what)))
                : settled(lowerValue, u, /** @type {readonly Value[]} */ (items), (w, xs) =>
                    mapOk(/** @type {(parts: readonly _Part[]) => Term} */ (parts => call('self', body, [y, ...parts.map(([, x]) => x)])))(boxedParts(w, xs.map(x => [false, x]), what)))
            return pureArgs || !held.some(k => k === 'undefined' || k === 'null') ? apply(s, o) : pure(s, call('self', 'l1.requireObjectCoercible', [o]), apply)
        }
        const spreads = items.some(isSpread)
        const given = items.flatMap(item => isSpread(item) ? [] : [item])
        const [v, ...rest] = given
        const quiet = !spreads && given.every(item => !(item instanceof Array) || item[0] === 'ref' || item[0] === 'function') || !held.some(k => k === 'undefined' || k === 'null')
        const body = /** @type {readonly string[]} */ (name === 'at' ? ['array', 'string'] : name === 'charCodeAt' ? ['string'] : ['array'])
        /** The first item of `args`, or `undefined` where the call passed none. @type {(args: Term) => Term} */
        const firstOf = args => if_(lt(n(0n), call('Containers', 'length', [args])), call('Containers', 'item', [args, n(0n)]), constant('Any', 'undefined'))
        /** L1's body of a kind that has it, else the own member with `a` as passed. Kinds are those of the boxed receiver. @type {(y: Term, a: Term) => Term} */
        const applied = (y, a) => {
            const builtin = call('self', `l1.${name}`, [y, firstOf(a)])
            const own = call('self', 'l1.call', [call('self', 'l1.get', [y, lit(string, name)]), a])
            const kindsOf = boxed[1][0] !== 'sealed' || boxed[1][3] === null ? kinds : boxed[1][3]
            return kindsOf.every(k => body.includes(k)) ? builtin
                : kindsOf.some(k => body.includes(k)) ? match(y, [[body, null, builtin], [null, null, own]])
                : own
        }
        /** The argument, boxed, extras evaluated and dropped, where `y` stands for the receiver. @type {(s: _Scope, y: Term) => _LoweredTerm} */
        const then = (u, y) => {
            if (!spreads && rest.length === 0 && v !== undefined) {
                return settled(lowerValue, u, [v], (w, [a]) => {
                    const at = typeOf(w.ir)(a)
                    if (at[0] === 'error') { return at }
                    const b = asAny(at[1], a)
                    return b === null ? refuse(w)(`the argument of the method ${name} is ${show(at[1])}`) : ok(call('self', `l1.${name}`, [y, b]))
                })
            }
            return lowerThen(/** @type {(args: Term) => _LoweredTerm} */ (args =>
                pure(u, args, (_w, a) => ok(applied(y, a)))))(spreadArray(lowerValue, u, items, `an argument of the method ${name}`))
        }
        const f = !spreads && rest.length === 0 && v instanceof Array && v[0] === 'function' ? v[1] : null
        if (f !== null && (name === 'every' || name === 'filter') && f.rest === null && f.self === null && f.parameters.length <= 3 && isAny(t[1]) && held.includes('array')) {
            const inlined = inlinedCallback(lowerValue, s, name, f, o, held, then)
            if (inlined !== null) { return inlined }
        }
        return quiet ? then(s, o) : pure(s, call('self', 'l1.requireObjectCoercible', [o]), then)
    })
}

/**
 * The body of L1 that a call of a static calls directly, where the
 * callee is a static that {@link boundStatics} binds, whose body the
 * program has, and the call gives it its arguments one by one: as many
 * as the body takes, or any number for a variadic one. Else `null`, and
 * the call is one of the static's value.
 *
 * @type {(scope: _Scope, callee: Value, items: readonly Item<Value>[]) => readonly [name: string, variadic: boolean] | null}
 */
const staticBody = (scope, callee, items) => {
    const bound = callee instanceof Array && callee.length === 1 ? boundStatics.find(([id]) => id === callee[0]) : undefined
    if (bound === undefined) { return null }
    const [, body, , variadic] = bound
    const name = `l1.${body}`
    const f = signatureOf(scope, name)
    return f === undefined || items.some(isSpread) || (!variadic && f.params.length !== items.length) ? null : [name, variadic]
}

/**
 * A call of a static's body, {@link staticBody}: its arguments each boxed
 * as `any`, or for a variadic one an array of them, as L1's variadic
 * operations take them.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, bound: readonly [name: string, variadic: boolean], items: readonly Item<Value>[]) => _LoweredTerm}
 */
const staticCall = (lowerValue, scope, [name, variadic], items) => {
    if (variadic) {
        const args = arrayOf(lowerValue, scope, items)
        return args[0] === 'error' ? args : ok(call('self', name, [args[1]]))
    }
    // A static that is not variadic has a body only for a call without a spread, {@link staticBody}.
    const xs = values(lowerValue, scope, /** @type {readonly Value[]} */ (items))
    return xs[0] === 'error' ? xs : ok(call('self', name, boxedFor(scope, name, xs[1])))
}

/**
 * A call of a function of the module, of a static function that is an
 * operator, of a function of the L0 view or of L1's native rows, of a
 * function value, or of a function that the function defines or that the
 * module does not export, which are inlined: the callee is a binding that
 * stands for one.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, callee: Value, items: readonly Item<Value>[]) => _LoweredTerm}
 */
const callTerm = (lowerValue, scope, callee, items) => {
    const no = refuse(scope)
    const m = calleeOf(scope, callee)
    const read = callee instanceof Array && callee[0] === '.' && callee.length === 3 ? callee : null
    if (m === null && read !== null && typeof read[2] === 'string' && (methods.includes(read[2]) ? l1Of(scope, read[2]) !== null : isAllowedCall(read[2]) && linking(scope))) {
        return methodCall(lowerValue, scope, read[1], read[2], items)
    }
    const bound = m === null ? staticBody(scope, callee, items) : m[0] === 'static' ? staticBody(scope, /** @type {Value} */ ([m[1]]), items) : null
    if (bound !== null) { return staticCall(lowerValue, scope, bound, items) }
    if (m !== null && m[0] === 'static') {
        // A static that the program has no body for is refused as such, before the call of its value.
        const v = lowerValue(scope, /** @type {Value} */ ([m[1]]))
        return v[0] === 'error' ? v : valueCall(lowerValue, scope, callee, items)
    }
    if (m === null || m[0] === 'local' || m[0] === 'term') { return valueCall(lowerValue, scope, callee, items) }
    if (m[0] === 'refused') { return no(m[1]) }
    if (m[0] === 'errors') { return no("a call of L1's error table is not in this slice") }
    const vs = items.flatMap(item => isSpread(item) ? [] : [item])
    if (vs.length !== items.length) {
        // In a program, a function that a spread calls is called as its value, its arguments the array that L1 spreads into.
        return linking(scope) && m[0] !== 'l0' && m[0] !== 'native' ? valueCall(lowerValue, scope, callee, items) : no('a spread argument is not in this slice')
    }
    switch (m[0]) {
        case 'l0': { return viewCall(lowerValue, scope, m[1], vs) }
        case 'native': { return nativeCall(lowerValue, scope, m[1], vs) }
        case 'inline':
        case 'callback':
        case 'closure': {
            const [, f] = m
            const made = m[0] === 'callback' ? m[2] : m[3]
            if (made === undefined) { return inline(lowerValue, scope, f, vs, local(scope)) }
            const [known, called] = scope.outline === undefined || m[0] !== 'closure' ? none(scope) : firstArguments(lowerValue, scope, f, vs)
            const t = inline(lowerValue, called, f, vs, local(within(made)(scope)), known, within(made))
            // An answer kept as a value is called as one past the program's bound.
            return m[0] === 'closure' && t[0] === 'ok' && pastLimit(scope, t[1]) ? valueCall(reusing(lowerValue, scope, known), knowing(called, t), callee, items) : t
        }
        case 'module': {
            const [, f] = m
            const [first, called] = scope.outline === undefined ? none(scope) : firstArguments(lowerValue, scope, f, vs)
            // Past the program's bound, the call is of the function's own IR function, where it has one, not its body inlined.
            const name = scope.outline === undefined ? null : scope.outline.nameOf(f)
            if (name === null) { return inline(lowerValue, called, f, vs, scope.module, first) }
            const told = measurable(called, f, vs)
            // Where an earlier call of the function passed the bound, all of the arguments are lowered as the call of the IR function has them.
            const all = told && passes(called, name) ? inTurn(reusing(lowerValue, called, first), called, vs) : null
            const [known, s] = all ?? [first, called]
            const given = all === null ? null : givenOf(s, all[0])
            const answer = given === null ? null : passed(s, name, given)
            const again = all === null || answer === null || s.trusted !== true ? null
                : mapOk(/** @type {(xs: readonly Term[]) => Term | null} */ (xs => outlinedCall(s, name, xs, okTyped(true_, answer))))(okList(all[0].map(withoutType)))
            if (again !== null && again[0] === 'ok' && again[1] !== null) { return withPast(ok(again[1]), s.past) }
            const t = inline(lowerValue, s, f, vs, scope.module, known)
            const past = t[0] === 'ok' && pastLimit(scope, t[1])
            // A scope that is not `trusted` measures the body all the same, and throws where it is not as it was.
            assert(answer === null || t[0] === 'error' || (past && equal(answer, assertOk(typeIn(s, t)))), 'a call that passed the bound does not pass it')
            if (!past) { return t }
            const [rs, after] = inTurn(reusing(lowerValue, scope, known), knowing(s, t), vs)
            const xs = okList(rs.map(withoutType))
            const typed = typeIn(s, t)
            const o = xs[0] === 'error' || typed[0] === 'error' ? null : outlinedCall(s, name, xs[1], okTyped(t[1], typed[1]))
            if (o === null || xs[0] === 'error' || typed[0] === 'error') { return t }
            // An argument that the call binds is no part of the body.
            const body = answer === null && told ? bodyIn(t[1], scope.depth, xs[1].filter(x => !isPure(x)).length) : null
            const found = body !== null && pastLimit(scope, body) ? givenOf(s, rs) : null
            return withPast(ok(o), found === null ? after.past : passing(after, name, found, typed[1]))
        }
        default: {
            const xs = values(lowerValue, scope, vs)
            if (xs[0] === 'error') { return xs }
            if (m[0] === 'function' || m[0] === 'code') { return withPast(calledOf(scope, m, xs[1], () => valueCall(lowerValue, knowing(scope, xs), callee, items)), pastOf(xs)) }
            // An operator of the IR takes floats: a static's argument of another type calls the static's body, where L1 has one.
            // Each static that is an operator is bound to a body.
            const name = `l1.${assertNotNullish(boundStatics.find(([id]) => staticOp(id) === m[1]))[1]}`
            const floating = xs[1].every(x => {
                const t = typeOf(scope.ir)(x)
                return t[0] === 'ok' && isFloat(t[1])
            })
            return ok(floating || !hasFunction(scope, name) ? ['op', m[1], xs[1]] : call('self', name, boxedFor(scope, name, xs[1])))
        }
    }
}


/**
 * `a > b` as `lt(b, a)`, and `a >= b` as `le(b, a)`, with `a` still done
 * first: where it is no local or literal it is bound to a local before `b`,
 * since either may trap and a loop may never end.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: (a: Term, b: Term) => Term, a: Value, b: Value) => _LoweredTerm}
 */
const swapped = (lowerValue, scope, f, a, b) => {
    const x = lowerValue(scope, a)
    if (x[0] === 'error') { return x }
    /** `b`, where `s` is the scope, before `y`. @type {(s: _Scope, y: Term) => _LoweredTerm} */
    const before = (s, y) => {
        const r = lowerValue(s, b)
        return r[0] === 'error' ? r : withPast(ok(f(r[1], y)), pastOf(r))
    }
    return isPure(x[1]) ? before(knowing(scope, x), x[1]) : bindTerm(knowing(scope, x), x[1], (s, name) => before(s, get(name)))
}

/**
 * What a capture of a function of the module stands for: what `capture`
 * makes of the module's binding, or the term of a primitive, which the
 * normalization captures where a binding of the module holds one.
 *
 * @type {(imports: Module['imports'], capture: (b: BindingId) => Result<_Meaning, string>) => (v: Value) => Result<_Meaning, string>}
 */
const ofModule = (imports, capture) => v => {
    if (v instanceof Array) { return v[0] === 'ref' ? capture(v[1]) : error('a capture that is neither a binding of the module nor a primitive is not in this slice') }
    const x = primitive(imports, v)
    return x[0] === 'error' ? x : ok(['term', x[1]])
}

/**
 * A function of FAST as a value, in a program
 * ([slice 11b](../todo/slices.md#decisions-for-slice-11-2026-11-20)):
 * `function_begin` of its lifted code, then a `function_push` of each of
 * its captures that read values of the function around it, each lowered
 * where it stands and boxed, as the items of an array literal are (M2B),
 * its count of parameters as its length, which counts no rest parameter,
 * and no text. Outside a program
 * it is refused; a member of a group that a function defines is made with
 * its group (`defineGroup`), and one of the module is its own constant.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction) => _LoweredTerm}
 */
const lift = (lowerValue, scope, f) => {
    const no = refuse(scope)
    const c = scope.closureOf(f)
    if (c === null) { return no('a function as a value is not in this slice') }
    // The function's block is built in place in the IR heap: a slot per capture, with no frame array (M2B).
    return arrayOf(lowerValue, scope, c.frame.map(({ value: v }) => v), builtOf(fixedOf(scope.ir.imports, f, c.group), codeOf(c.code), n(BigInt(lengthOf(f)))))
}

/**
 * A function of the module that it does not export, as a value: in a
 * program, the module's constant that holds its one value, which `init`
 * makes, so that each read of it is the same function, as in JavaScript.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction) => _LoweredTerm}
 */
const shared = (lowerValue, scope, f) => {
    // A member of a group of the module never comes here: it is read as its constant (`groupMember`).
    const name = scope.closureOf(f)?.shared ?? null
    const made = lift(lowerValue, scope, f)
    return made[0] === 'error' || name === null ? made : ok(constant('self', name))
}

/**
 * The term of what a value names: a binding, or an import that a
 * constant's term reads. A tag of the L0 view is its float. A function
 * that the function defines, or one of the module that it does not export,
 * is a function value in a program.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, m: _Meaning | null) => _LoweredTerm}
 */
const named = (lowerValue, scope, m) => {
    // a function whose value a program could not make where it is defined: lifted where it is read
    if (m !== null && m[0] === 'inline') { return lift(lowerValue, scope, m[1]) }
    const no = refuse(scope)
    const tag = m !== null && m[0] === 'l0' ? tags.find(([k]) => k === m[1]) : undefined
    return m === null ? no('a binding from outside the function is not in this slice')
        : m[0] === 'local' ? ok(get(m[1]))
        : m[0] === 'term' ? ok(m[1])
        : m[0] === 'refused' ? no(m[1])
        : tag !== undefined ? ok(lit(f64c, tag[1]))
        : m[0] === 'errors' ? no("L1's error table as a value is not in this slice: a term reads one of its errors")
        : (m[0] === 'function' || m[0] === 'code') && m[2] !== null ? ok(constant('self', m[2]))
        : m[0] === 'closure' ? ok(get(m[2]))
        : m[0] === 'module' ? shared(lowerValue, scope, m[1])
        : m[0] === 'static' ? lowerValue(scope, /** @type {Value} */ ([m[1]]))
        // `Math.abs` or `Math.sqrt` under another name
        : m[0] === 'op' ? lowerValue(scope, m[1] === 'abs' ? ['Math.abs'] : ['Math.sqrt'])
        : no('a function as a value is not in this slice')
}

/**
 * A read of one of L1's errors, `error.k`: the string literal of its text
 * in the table that the runtime gives, which the module's start function
 * makes once.
 *
 * `key` is `null` for a read that goes on, as a call of the member does.
 *
 * @type {(scope: _Scope, table: _Errors, key: unknown) => _LoweredTerm}
 */
const errorOf = (scope, table, key) => {
    const no = refuse(scope)
    if (typeof key !== 'string') { return no("a read of L1's error table at a computed key, or with a further step, is not in this slice") }
    const e = table.find(([k]) => k === key)
    return e === undefined ? no(`L1's error table has no ${key}`) : ok(lit(string, e[1]))
}

/**
 * `a > b` as `lt(b, a)`, of its operands lowered in their order: where
 * either does nothing as itself, which one is done first does not show.
 * `null` where both do something, for `swapped`, which binds `a` first.
 *
 * @type {(f: (a: Term, b: Term) => Term) => (xs: readonly Term[]) => Result<Term, string> | null}
 */
const flipped = f => ([x, y]) => isPure(x) || isPure(y) ? ok(f(y, x)) : null

/** `a % b` or a bit operator of two floats, as L1's native row `row`, of the operands lowered in their order. @type {(lowerValue: _LowerValue, op: string, row: string, scope: _Scope, vs: readonly Value[]) => _LoweredTerm} */
const rowOf = (lowerValue, op, row, scope, vs) => {
    const xs = values(lowerValue, scope, vs)
    return xs[0] === 'error' ? xs : numberRow(op, row)(scope, xs[1])
}

/** `~` of one value over L1's native row `numberXor` of it and `-1`, in a module that links no L1. @type {(lowerValue: _LowerValue, scope: _Scope, v: Value) => _LoweredTerm} */
const notRow = (lowerValue, scope, v) => lowerThen(/** @type {(x: Term) => _LoweredTerm} */ (x => complementRow(scope, [x, lit(f64, -1)])))(lowerValue(scope, v))

/** A boolean operand as it is, which `Boolean` of it is. @type {(t: Type, x: Term) => Term | null} */
const booleanItself = (t, x) => equal(t, bool) ? x : null

/** A float operand as it is, which `+` of it is. @type {(t: Type, x: Term) => Term | null} */
const floatItself = (t, x) => isFloat(t) ? x : null

/** @type {_LowerValue} */
const value = (scope, v) => {
    const no = refuse(scope)
    if (!(v instanceof Array)) {
        const x = primitive(scope.ir.imports, v)
        return x[0] === 'error' ? no(x[1]) : x
    }
    switch (v[0]) {
        case 'ref': { return named(value, scope, meaning(scope, v[1])) }
        case 'function': { return lift(value, scope, v[1]) }
        case 'block': { return block(value, scope, v[1], ['value']) }
        case 'if': { return choice(value, block, scope, v[1], v[2], v[3], ['value']) }
        case '?:': {
            const [rs, { past }] = inTurn(value, scope, [v[1], v[2], v[3]])
            const [tag, parts] = okList(rs.map(withoutType))
            if (tag === 'error') { return error(parts) }
            const [c, a, b] = parts
            const [tc, ta, tb] = rs.map(typeHint)
            return withPast(conditional(scope, condition(scope, c, tc), a, b, ta, tb), past)
        }
        // `&&`, `||` and `??` as the conditional each selects with, the left
        // value named by a stand-in: the right operand is an arm, lowered
        // only where it is selected
        case '&&': case '||': case '??': { return value(scope, ['block', logicalChoice(v[0], v[1], v[2], standIn(scope))]) }
        case '()': { return callTerm(value, scope, v[1], v[2]) }
        case '-': {
            /** @type {(t: Type, x: Term) => Term | null} */
            const negative = (t, x) => t[0] === 'int' ? sub(n(0n), x) : isFloat(t) ? neg(x) : null
            return v.length === 3 ? viaL1(value, scope, 'subtract', arithmetic, [v[1], v[2]], inOrder(sub)) ?? binary(value, scope, sub, v[1], v[2])
                : viaL1(value, scope, 'negate', arithmetic, [v[1]], (xs, ts) => pickedOf(scope, '-', ts[0], xs[0], negative)) ?? unary(value, scope, '-', v[1], negative)
        }
        // `+x`: a float as it is, and L1's `toNumber` of the operand boxed, which throws for a bigint as `+` does.
        case '+': {
            return v.length === 3 ? viaL1(value, scope, 'add', arithmetic, [v[1], v[2]], inOrder(add)) ?? binary(value, scope, add, v[1], v[2])
                : viaL1(value, scope, 'toNumber', floats, [v[1]], (xs, ts) => pickedOf(scope, '+', ts[0], xs[0], floatItself)) ?? unary(value, scope, '+', v[1], floatItself)
        }
        case '!': {
            /** @type {(t: Type, x: Term) => Term | null} */
            const negation = (t, x) => equal(t, bool) ? not(x) : null
            return viaL1(value, scope, 'toBoolean', boolean, [v[1]], (xs, ts) => pickedOf(scope, '!', ts[0], xs[0], negation), not) ?? unary(value, scope, '!', v[1], negation)
        }
        // `x instanceof Array`, which an array pattern reads its source
        // by: the kinds `x` holds decide it here where they are an array
        // alone or none, and a value that may be an array or another kind
        // is matched by its kind. `x` is done first, whatever it answers.
        case 'instanceof': {
            return settled(value, scope, [v[1]], (s, [x]) => {
                const t = typeOf(s.ir)(x)
                if (t[0] === 'error') { return t }
                const [, type] = t
                const held = type[0] === 'sealed' ? type[3] ?? kinds : []
                return ok(!held.includes('array') ? false_
                    : held.length === 1 ? true_
                    : match(x, [[['array'], null, true_], [null, null, false_]]))
            })
        }
        case 'typeof': {
            const f = l1Of(scope, 'typeOf')
            return f === null ? no('typeof is not in this slice') : unary(value, scope, 'typeof', v[1], (t, x) => {
                const y = asAny(t, x)
                return y === null ? null : call('self', f, [y])
            })
        }
        case 'Number': {
            // `float` of an integer is exact within ±2^53 alone, so a wider one is L1's, which rounds it.
            /** @type {(t: Type) => boolean} */
            const exactly = t => t[0] === 'int' ? -(2n ** 53n) <= t[1] && t[2] <= 2n ** 53n : isFloat(t)
            /** @type {(t: Type, x: Term) => Term | null} */
            const number = (t, x) => !exactly(t) ? null : t[0] === 'int' ? float(x) : x
            return viaL1(value, scope, 'number', ts => exactly(ts[0]), [v[1]], (xs, ts) => pickedOf(scope, 'Number', ts[0], xs[0], number)) ?? unary(value, scope, 'Number', v[1], number)
        }
        // `Boolean(x)`: a boolean as it is, and L1's `toBoolean` of the operand boxed, as `!` reads it.
        case 'Boolean': {
            return viaL1(value, scope, 'toBoolean', boolean, [v[1]], (xs, ts) => pickedOf(scope, 'Boolean', ts[0], xs[0], booleanItself)) ?? unary(value, scope, 'Boolean', v[1], booleanItself)
        }
        // `BigInt(x)`: L1's conversion, of the operand boxed.
        case 'BigInt': { return viaL1(value, scope, 'bigInt', null, [v[1]], null) ?? no('BigInt is not in this slice') }
        // `String(x)`, which a template literal writes for each value that it holds.
        // A function that a program makes has no text yet, so its text is refused rather than thrown at run time.
        case 'String': {
            return viaL1(value, scope, 'toString', ts => equal(ts[0], string) || equal(ts[0], func), [v[1]],
                (xs, ts) => equal(ts[0], string) ? ok(xs[0]) : no('the text of a function that a program makes is not in this slice')) ?? no('String is not in this slice')
        }
        case '*': { return viaL1(value, scope, 'multiply', arithmetic, [v[1], v[2]], inOrder(mul)) ?? binary(value, scope, mul, v[1], v[2]) }
        case '/': { return viaL1(value, scope, 'divide', arithmetic, [v[1], v[2]], inOrder(div)) ?? binary(value, scope, div, v[1], v[2]) }
        case '%': { return viaL1(value, scope, 'remainder', floats, [v[1], v[2]], remainderRow) ?? rowOf(value, '%', 'numberRemainder', scope, [v[1], v[2]]) }
        case '>>': { return viaL1(value, scope, 'shiftRight', floats, [v[1], v[2]], shiftRightRow) ?? rowOf(value, '>>', 'numberShiftRight', scope, [v[1], v[2]]) }
        case '&': { return viaL1(value, scope, 'bitwiseAnd', floats, [v[1], v[2]], andRow) ?? rowOf(value, '&', 'numberAnd', scope, [v[1], v[2]]) }
        case '|': { return viaL1(value, scope, 'bitwiseOr', floats, [v[1], v[2]], orRow) ?? rowOf(value, '|', 'numberOr', scope, [v[1], v[2]]) }
        case '^': { return viaL1(value, scope, 'bitwiseXor', floats, [v[1], v[2]], xorRow) ?? rowOf(value, '^', 'numberXor', scope, [v[1], v[2]]) }
        case '<<': { return viaL1(value, scope, 'shiftLeft', floats, [v[1], v[2]], shiftLeftRow) ?? rowOf(value, '<<', 'numberShiftLeft', scope, [v[1], v[2]]) }
        case '>>>': { return viaL1(value, scope, 'unsignedShiftRight', floats, [v[1], v[2]], unsignedShiftRightRow) ?? rowOf(value, '>>>', 'numberUnsignedShiftRight', scope, [v[1], v[2]]) }
        case '~': { return viaL1(value, scope, 'bitwiseNot', floats, [v[1]], bitwiseNotRow) ?? notRow(value, scope, v[1]) }
        case '**': { return viaL1(value, scope, 'exponentiate', floats, [v[1], v[2]], xs => ok(call('Native', 'numberPower', xs))) ?? no('** is not in this slice') }
        case 'object': { return objectLiteral(value, scope, v[1]) }
        case 'array': { return arrayOf(value, scope, v[1]) }
        case '?.': {
            const key = v[2]
            return l1Of(scope, 'get') === null ? no('?. is not in this slice') : guarded(value, scope, v[1], id => ['.', ['ref', id], key], v.length === 4 ? v[3] : null, '?.')
        }
        case '?.()': {
            const [, callee, items] = v
            const step = v.length === 4 ? v[3] : null
            if (!linking(scope)) { return no('?.() is not in this slice') }
            // A method's guarded call, `o.at?.(0)`, is the method's where `o` has it: L1's `get` reads no prototype.
            if (callee instanceof Array && callee[0] === '.' && callee.length === 3 && typeof callee[2] === 'string' && methods.includes(callee[2]) && l1Of(scope, callee[2]) !== null) {
                return guardedMethod(value, scope, callee[1], callee[2], items, step)
            }
            // A prototype member outside those four: `l1.get` reads no prototype, so `o.map?.(f)` would skip. Any other name stays an own read.
            if (callee instanceof Array && callee[0] === '.' && callee.length === 3 && typeof callee[2] === 'string' && isAllowedCall(callee[2]) && !methods.includes(callee[2])) {
                return no(`the guarded call of ${callee[2]} is not in this slice`)
            }
            return guarded(value, scope, callee, id => ['()', ['ref', id], items], step, '?.()')
        }
        case '.': {
            const key = v[2]
            const m = scope.imported(v)
            // what the receiver names: a binding, or an import that a constant's term reads itself
            const from = !(v[1] instanceof Array) ? null : v[1][0] === 'ref' ? meaning(scope, v[1][1]) : scope.imported(v[1])
            const g = getOf(scope)
            const goes = v.length === 4 && l1Of(scope, 'get') !== null ? unstep(['.', v[1], key], v[3]) : v.length === 3 ? sourceRead(scope, v[1], key) : null
            return m !== null ? named(value, scope, m)
                : from !== null && from[0] === 'errors' ? errorOf(scope, from[1], v.length === 3 ? key : null)
                : goes !== null ? value(scope, goes)
                : v.length !== 3 ? no('a member read with a further step, such as a call of the member, is not in this slice')
                : typeof key === 'string' ? unary(value, scope, `.${key}`, v[1], (t, x) => {
                    if (t[0] === 'product') { return fieldOf(x, key) }
                    // In a program, a float or a boolean is boxed for L1's `get`, as JavaScript reads its members.
                    const y = g === null ? null : isAny(t) ? x : linking(scope) ? asAny(t, x) : null
                    if (y === null || g === null) { return null }
                    /** L1's `get` of the key. @type {(z: Term) => Term} */
                    const slow = z => call('self', g, [z, lit(string, key)])
                    // An array's or a string's length is read in place, where `get` is L1's own.
                    return (key === 'length' && g === 'l1.get' ? lengthRead(x, t, slow, localOf(x, 'length')) : null) ?? slow(y)
                })
                : indexed(value, scope, v[1], key)
        }
        case '<': { return viaL1(value, scope, 'lessThan', numeric, [v[1], v[2]], inOrder(lt)) ?? binary(value, scope, lt, v[1], v[2]) }
        case '<=': { return viaL1(value, scope, 'lessThanOrEqual', numeric, [v[1], v[2]], inOrder(le)) ?? binary(value, scope, le, v[1], v[2]) }
        case '>': { return viaL1(value, scope, 'greaterThan', numeric, [v[1], v[2]], flipped(lt)) ?? swapped(value, scope, lt, v[1], v[2]) }
        case '>=': { return viaL1(value, scope, 'greaterThanOrEqual', numeric, [v[1], v[2]], flipped(le)) ?? swapped(value, scope, le, v[1], v[2]) }
        case '===': { return stringIs(value, scope, v[1], v[2], false) ?? nullishIs(value, scope, v[1], v[2], false) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => ok(sameTerm(xs[0], xs[1], ts, false))) ?? same(value, scope, v[1], v[2], false) }
        case '!==': { return stringIs(value, scope, v[1], v[2], true) ?? nullishIs(value, scope, v[1], v[2], true) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => ok(sameTerm(xs[0], xs[1], ts, true)), not) ?? same(value, scope, v[1], v[2], true) }
        case 'in': {
            // The common runtime's `in` of a key the parser admits: a call of L1's body of the key and the operand.
            const f = l1Of(scope, 'inOperator')
            if (f === null) { return no('in is not in this slice') }
            return mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => call('self', f, boxedFor(scope, f, xs))))(withoutType(values(value, scope, [v[1], v[2]])))
        }
        case 'tryFold': {
            // The common runtime's fold: a call of L1's body of its four operands, in their order.
            if (!hasFunction(scope, 'l1.tryFold')) { return no('tryFold is not in this slice') }
            return mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => call('self', 'l1.tryFold', boxedFor(scope, 'l1.tryFold', xs))))(withoutType(values(value, scope, [v[1], v[2], v[3], v[4]])))
        }
        default: {
            // The language's helper or static as a value: the module's one function value of L1's body, which a module
            // has only where L1 has that body.
            const c = constant('self', helperValueOf(v[0]))
            return typeOf(scope.ir)(c)[0] === 'ok' ? ok(c) : no(`${v[0]} is not in this slice`)
        }
    }
}

// functions and modules

/** What a function reads that it does not bind, a binding or an import: nothing, since it reads the module's bindings and imports through its captures. @type {() => null} */
const outside = () => null

/**
 * A function of the module, typed by its signature: its parameters are
 * locals of the signature's names, and its `self` and its captures are what
 * `capture` makes of the module's bindings, as are those of each function
 * of the module that it inlines.
 *
 * @type {(context: _Context, capture: (b: BindingId) => Result<_Meaning, string>) => (entry: readonly [string, FastFunction, Signature]) => _LoweredOf<readonly [string, Fn]>}
 */
const lowerFn = ({ functions, imports, constants, prepared, closureOf, functionOf, framed, outline, represent, trusted, past }, capture) => ([name, f, { params, result }]) => {
    /** @type {(message: string) => Result<never, string>} */
    const no = message => error(`${name}: ${message}`)
    if (f.rest !== null) { return no('a rest parameter is not in this slice') }
    if (f.parameters.length !== params.length) {
        return no(`the signature has ${count(params.length, 'parameter')}, and the function ${f.parameters.length}`)
    }
    const module = ofModule(imports, capture)
    const captured = okList(f.captures.map(({ binding, value: v }) => {
        const m = module(v)
        return m[0] === 'error' ? no(m[1]) : ok(/** @type {const} */ ([binding, m[1]]))
    }))
    if (captured[0] === 'error') { return captured }
    /** @type {readonly (readonly [BindingId, _Meaning])[]} */
    const bindings = [
        ...f.parameters.map((b, k) => /** @type {const} */ ([b, ['local', params[Number(k)][0]]])),
        ...(f.self === null ? [] : [/** @type {const} */ ([f.self, functionOf(name, f)])]),
        ...captured[1],
    ]
    const body = block(value, { ir: { name, locals: params, result, functions, imports, constants, prepared }, bindings, outer: outside, imported: outside, depth: 0, loops: [], inlining: [], building: [], module, closureOf, framed, outline, represent, trusted, past }, f.body, ['return'])
    return body[0] === 'error' ? body : withPast(ok([name, fn(params, result, body[1])]), pastOf(body))
}

/**
 * The rest parameter of lifted code: an array of the items of `args` from
 * `p` on, none where it has no more than `p`, labelled `R`, as its loop
 * pushes each onto a builder of `how`, as the module's other arrays are.
 *
 * @type {(how: ArrayBuilder, args: Term, p: number) => Term}
 */
const restOf = (how, args, p) => {
    const length = float(call('Containers', 'length', [args]))
    const from = lit(f64c, p)
    const total = if_(lt(from, length), sub(length, from), lit(f64c, 0))
    return exact(u(31), total, 'R.n', k => loop(
        'R',
        [['R.b', how.type, how.begin(k)], ['R.i', f64, lit(f64c, 0)]],
        if_(
            lt(get('R.i'), float(k)),
            exact(u(31), add(get('R.i'), from), 'R.k', j => let_('R.pushed', how.put(get('R.b'), call('Containers', 'item', [args, j])), next('R', [['R.b', get('R.pushed')], ['R.i', add(get('R.i'), lit(f64c, 1))]]))),
            how.seal(get('R.b'), 'array'),
        ),
    ))
}

/**
 * The lifted code of a function of FAST that a program makes as a value
 * ([slice 11b](../todo/slices.md#decisions-for-slice-11-2026-11-20)),
 * named for its closure: `(self, args) -> any`, which borrows both, as the
 * code of L0's function values does. Each capture that reads a value of
 * the function around it is an item of the frame, `frame(self, k)`, each
 * parameter an item of `args`, or `undefined` past its length, each in a
 * local first, a rest parameter the array of the items of `args` past
 * them, in a local after them, and each other capture what it stands for
 * in the module.
 *
 * @type {(context: _Context, module: (v: Value) => Result<_Meaning, string>) => (entry: readonly [FastFunction, _Closure]) => _LoweredOf<readonly [string, Fn]>}
 */
const lowerClosure = ({ functions, imports, constants, prepared, closureOf, framed, outline, represent, trusted, past }, module) => ([f, c]) => {
    const self = get('#self')
    const args = get('#args')
    const g = c.group
    const p = fixedOf(imports, f, g)
    /** @type {readonly Term[]} */
    const items = [
        ...c.frame.map((_, k) => g === undefined ? call('Functions', 'frame', [self, n(BigInt(k))]) : call('Containers', 'item', [get('#group'), n(BigInt(g.offset + k))])),
        ...f.parameters.map((_, j) => p !== null ? get(`#a${j}`) : if_(
            lt(n(BigInt(j)), call('Containers', 'length', [args])),
            call('Containers', 'item', [args, n(BigInt(j))]),
            constant('Any', 'undefined'),
        )),
    ]
    const names = items.map((_, k) => `#${k}`)
    const restName = `#${items.length}`
    const params = codeParams(p)
    /** @type {readonly (readonly [BindingId, _Meaning])[]} */
    const bindings = [
        ...(f.self === null ? [] : [/** @type {const} */ ([f.self, ['local', '#self']])]),
        // a peer reads a new function of its member of the group, itself its own value
        ...(g === undefined ? [] : assertNotNullish(f.group).map((b, k) => /** @type {readonly [BindingId, _Meaning]} */ ([b, k === g.index ? ['local', '#self']
            : ['term', member(g.members, k, assertNotNullish(closureOf(g.members[Number(k)])).code, get('#group'))]]))),
        ...c.statics.map(([b, v]) => {
            const m = module(v)
            return /** @type {const} */ ([b, m[0] === 'error' ? /** @type {const} */ (['refused', m[1]]) : m[1]])
        }),
        ...c.frame.map(({ binding }, k) => /** @type {const} */ ([binding, ['local', names[Number(k)]]])),
        ...f.parameters.map((b, j) => /** @type {const} */ ([b, ['local', names[Number(c.frame.length + j)]]])),
        ...(f.rest === null ? [] : [/** @type {const} */ ([f.rest, ['local', restName]])]),
    ]
    /** @type {readonly Param[]} */
    const locals = [...params, ...(g === undefined ? [] : [/** @type {const} */ (['#group', array])]), ...names.map(k => /** @type {const} */ ([k, any])), ...(f.rest === null ? [] : [/** @type {const} */ ([restName, array])])]
    const ir = { name: c.code, locals, result: any, functions, imports, constants, prepared }
    const depth = locals.length - params.length - (g === undefined ? 0 : 1)
    const body = block(value, { ir, bindings, outer: outside, imported: outside, depth, loops: [], inlining: [], building: [], module, closureOf, framed, outline, represent, trusted, past }, f.body, ['return'])
    if (body[0] === 'error') { return body }
    const inner = f.rest === null ? body[1] : let_(restName, restOf(arrayBuilderOf(imports), args, f.parameters.length), body[1])
    const lets = items.reduceRight((x, t, k) => let_(names[Number(k)], t, x), inner)
    return withPast(ok([c.code, fn(params, any, g === undefined ? lets : cast(array, call('Functions', 'frame', [self, n(0n)]), '#group', lets))]), pastOf(body))
}

/**
 * A constant of the module, named `name`: the term of the value that a
 * module-level definition gives, which reads the module's bindings itself,
 * each what `capture` makes of it, and its imports, as `importOf` reads
 * them, and the term's type. A constant of a type that the checker refuses
 * where a term reads it, such as a record, is refused, so that every other
 * term's scope holds the constants that a term may read.
 *
 * @type {(context: _Context, capture: (b: BindingId) => Result<_Meaning, string>, importOf: (v: Value) => _Import | null) => (name: string, v: Value) => Result<readonly [string, ConstantOf<Term>], string>}
 */
const lowerConstant = ({ functions, imports, constants, prepared, closureOf, represent, trusted }, capture, importOf) => (name, v) => {
    /** @type {_Scope} */
    const scope = {
        ir: { name, locals: [], functions, imports, constants, prepared },
        bindings: [],
        outer: b => {
            const m = capture(b)
            return m[0] === 'error' ? ['refused', m[1]] : m[1]
        },
        imported: importOf,
        depth: 0,
        loops: [],
        inlining: [],
        building: [],
        module: ofModule(imports, capture),
        closureOf,
        represent,
        trusted,
    }
    const x = withoutType(value(scope, v))
    if (x[0] === 'error') { return x }
    const t = typeOf(scope.ir)(x[1])
    if (t[0] === 'error') { return t }
    const readOf = (/** @type {Type} */ type) => typeOf({ name, locals: [], functions, imports, constants: [[name, type]], prepared })(constant('self', name))
    const read = readOf(t[1])
    if (read[0] === 'ok') { return ok([name, { type: t[1], value: x[1] }]) }
    // A record that a term could not read: in a program, the object of the heap that the literal is.
    const o = linking(scope) ? objectOfRecord(scope, x[1]) : null
    if (o === null) { return read }
    /** @type {(ot: Type) => Result<readonly [string, ConstantOf<Term>], string>} */
    const constantOf = ot => mapOk(() => /** @type {const} */ ([name, { type: ot, value: o }]))(readOf(ot))
    return okThen(constantOf)(typeOf(scope.ir)(o))
}

/** A refusal `first` of D1's decisions, and `second`, the one without D1: both, D1's first, or one that is the same both ways. @type {(first: string, second: string) => string} */
const refusedTwice = (first, second) => second === first ? first : `${first}; without D1: ${second}`


/** The module's own constants that a term reads. @type {(t: Term) => readonly string[]} */
const reads = collect(t => t[0] === 'constant' && t[1] === 'self' ? [t[2]] : [])

/** The names of `xs`, each once, where it is first. @type {(xs: readonly string[]) => readonly string[]} */
const distinct = xs => setValues(fromValues(xs))

/** A name and its function or constant, with the constants and the functions that its term reads and calls. @type {<T extends Fn | ConstantOf<Term>>(entry: readonly [string, T], t: Term) => _Reading<T>} */
const readingOf = (entry, t) => ({ entry, reads: distinct(reads(t)), uses: distinct(uses(t)) })

/** A function with what it reads and calls. @type {(entry: readonly [string, Fn]) => _Reading<Fn>} */
const readingFn = entry => readingOf(entry, entry[1].body)

/**
 * The constants of `candidates` that `functions` read and those that
 * `required` names, themselves or through a constant after it, in their
 * order.
 *
 * @type {(candidates: readonly _Reading<ConstantOf<Term>>[], required: PersistentSet<string>) => (functions: readonly _Reading<Fn>[]) => readonly _Reading<ConstantOf<Term>>[]}
 */
const keep = (candidates, required) => functions => {
    /** @type {(needed: PersistentSet<string>, names: readonly string[]) => PersistentSet<string>} */
    const addAll = (needed, names) => names.reduce((m, x) => addName(x)(m), needed)
    /** @type {readonly [List<_Reading<ConstantOf<Term>>>, PersistentSet<string>]} */
    const start = [null, functions.reduce((m, f) => addAll(m, f.reads), required)]
    /** @type {(state: typeof start, c: _Reading<ConstantOf<Term>>) => typeof start} */
    const keepOne = ([later, needed], c) => has(c.entry[0])(needed) ? [{ first: c, tail: later }, addAll(needed, c.reads)] : [later, needed]
    const [kept] = candidates.reduceRight(keepOne, start)
    return toArray(kept)
}

// programs

/**
 * The signature of an export of a program that the table does not name:
 * each parameter, `p0` first, and the result, of `any`.
 *
 * @type {(f: FastFunction) => Signature}
 */
const untyped = f => signature(f.parameters.map((_, k) => /** @type {const} */ ([`p${k}`, any])), any)

/**
 * The lifted code of each closure that the terms of a program reach, by
 * the names in `todo`, themselves or through the code of others, in the
 * order that they are reached, with why the first that the lowering
 * refuses is refused, or `null`. A closure that `prior` holds, lowered by
 * an earlier round, is taken from it rather than lowered again: lowering
 * one reads nothing that a round changes. What each one's lowering found of
 * the calls that pass the bound on inlining, from `held` on, is given to the
 * next, and is the third item of the answer.
 *
 * @type {(lowerClosure: (entry: readonly [FastFunction, _Closure], held: _Held) => readonly [Result<_Reading<Fn>, string>, _Held], closures: OrderedMap<readonly [FastFunction, _Closure]>, todo: readonly string[], prior: OrderedMap<_Reading<Fn>>, held: _Held) => readonly [readonly _Reading<Fn>[], string | null, _Held]}
 */
const madeClosures = (lowerClosure, closures, todo, prior, held) => {
    let known = held
    /** @type {List<_Reading<Fn>>} */
    let made = null
    /** @type {PersistentSet<string>} */
    let seen = noNames
    let names = todo
    while (names.length > 0) {
        /** @type {List<string>} */
        let following = null
        for (const name of names) {
            const c = has(name)(seen) ? null : at(name)(closures)
            if (c === null) { continue }
            seen = addName(name)(seen)
            const earlier = at(name)(prior)
            const [lowered, after] = earlier !== null ? /** @type {const} */ ([ok(earlier), known]) : lowerClosure(c, known)
            known = after
            if (lowered[0] === 'error') { return [toArray(made).toReversed(), lowered[1], known] }
            made = { first: lowered[1], tail: made }
            following = concat(following)(lowered[1].uses)
        }
        names = toArray(following)
    }
    return [toArray(made).toReversed(), null, known]
}

/** What each binding has, the first of its entries where it repeats. @type {<T>(entries: readonly (readonly [BindingId, T])[]) => ById<T>} */
const firstBy = entries => idFrom(entries.toReversed())

/** What each function has, the first of its entries where it repeats, found as a reference is. @type {(entries: readonly (readonly [FastFunction, unknown])[]) => RefMap} */
const refsOf = entries => entries.toReversed().reduce((/** @type {RefMap} */ m, [f, x]) => m(f, x)[1], noRefs)

/** Each function to lower that a binding defines, by the binding. @type {<T extends readonly [string, FastFunction, Signature, BindingId | null]>(functions: readonly T[]) => readonly (readonly [BindingId, T])[]} */
const bindingsOf = functions => functions.flatMap(x => {
    const [, , , binding] = x
    return binding === null ? [] : [/** @type {const} */ ([binding, x])]
})

/**
 * Drop every `bracket.body.` prefix so a refusal names the user's export,
 * not the body that {@link linkBrackets} moved aside for the entry that
 * brackets the Heap.
 *
 * @type {(s: string) => string}
 */
const withoutBracketBody = s => s.split('bracket.body.').join('')

/** What is held before any function is lowered. @type {_Held} */
const nothing = { limit: undefined, past: undefined }

/** A lowering done in turn. @type {(tasks: _Tasks) => Result<_Made, string>} */
const aloneOf = ({ alone }) => alone()

/**
 * The lowering of a module: the signatures of the exported functions to
 * lower, by their names, and the runtime, where the module is lowered over
 * it: the specifiers by which it imports the L0 view and L1's native rows,
 * whose interfaces it then imports, and, where the module reads L1's error
 * table, its specifier and the table, which [`errorTable`](./link/module.f.js#errortable)
 * reads from its text, and where it reads L1's tables, their specifier and
 * the tables, which [`tablesOf`](./link/module.f.js#tablesof) reads from
 * their text and the lowering makes constants of, and, for a program, L1's plain stage, which
 * [`link`](./link/module.f.js#link) merges into it, and for a program the
 * IR heap path ([crossing.md](../../../doc/sasha-gil/ir/crossing.md) H3d):
 * Any's module that holds arrays, objects and function values in the IR
 * heap, `withFunctions` (its debug variant `checkedWithFunctions` where
 * `checkedKind` is set), String's heap module, and the paged heap by
 * default (H4e), its debug variant `checkedPaged` where `checkedKind` is
 * set. `debug` links every debug variant; `checkedKind` remains the name
 * of the Any part and `debug` sets it; `paged: false` links the arenas in
 * its place, the release arena or the debug `counted`, as before H4e.
 * `inlineLimit` bounds a program's inlining: a call of a function of the
 * module that it does not export, whose body inlined has more nodes than
 * the limit, is a call of its own IR function, `#o0` first, of `any` alone;
 * a limit for each function, by its name, where it is a function. `reuse`
 * gives, by name, a function that an earlier lowering of the same module
 * made, which this one keeps; `made` of {@link lowerMade} is each that a
 * lowering made, as a value.
 * A program builds its own arrays, objects and function values in the IR
 * heap, a closure's frame and a call's arguments as its other arrays
 * ([functions.md](../../../doc/sasha-gil/ir/functions.md)), and nothing
 * that it holds crosses into another form: the host reads each value of
 * the IR in place (S2 of the post-step-7 plan). Then the normalized FAST of the module's text and its
 * imports. The functions keep the order of the exports. Each other
 * definition of the module is a constant, named for its place among them,
 * `#c0` first, whose term reads the constants before it; the module keeps
 * those that the functions read, and a program those whose value may throw
 * as `init` evaluates it, themselves or through the constants that they
 * read, in their order.
 *
 * The functions are lowered in rounds, each of which avoids what the ones
 * before it refused: an IR function of `#o` that a round could not make, of
 * `any` alone, whose calls each keep the body inlined; and a unit that D1's
 * decisions refused (an export, a helper or a closure's code), which is
 * lowered again without D1, by the lowering's own rules. A round keeps what
 * the one before it made that does not call what it refused.
 *
 * A constant takes D1's decisions, and the rules without D1 where those
 * refuse it. Where D1 makes a constant `any`, such as a field of a literal
 * that another function makes an object, and the module is refused, it is
 * lowered once more with the constants the other way round, `plain`: each
 * by the rules without D1, which keep the field's type, and by D1's
 * decisions where those refuse it.
 *
 * The answer is what is left to do: a graph of tasks that depend on nothing
 * of each other, one for each function that the program may reach, and
 * `whole`, which makes the module of their answers and lowers what they do
 * not have, or `alone`, which does it all in turn.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime: _LowerRuntime, plain: boolean) => (fast: Block, imports: readonly AstImport[]) => Result<_Tasks, string>}
 */
const lowerTasks = (signatures, runtime, plain) => ({ statements, exit }, imports) => {
    const table = Object.entries(signatures)
    const exports = exit[0] === 'yield' && exit[1].length === 1 ? exit[1][0] : null
    if (!(exports instanceof Array) || exports[0] !== 'object') { return error('a module that yields no object of exports is not in this slice') }
    /** @type {(entry: Entry<Value>) => Result<readonly [string, readonly Statement[], Value], string>} */
    const entry = entry => entry[0] === '...' || typeof entry[1] !== 'string' ? error('an export of a computed name is not in this slice') : ok([entry[1], ...unwrapped(entry[2])])
    const entries = okList(exports[1].map(entry))
    if (entries[0] === 'error') { return entries }
    const all = entries[1].map(([key, , v]) => /** @type {const} */ ([key, v]))
    const stray = table.find(([k]) => !all.some(([key]) => key === k))
    if (stray !== undefined) { return error(`${stray[0]} has a signature, and the module exports no function ${stray[0]}`) }
    /** What an export of a module of the runtime stands for, by the module's specifier and the export's name. @type {(specifier: string, name: string) => _Sourced | null} */
    const source = (x, name) => {
        if (runtime === null) { return null }
        const { errors, tables } = runtime
        const t = tables !== undefined && x === tables.specifier ? tables.table.find(([k]) => k === name) : undefined
        return x === runtime.l0 ? ['l0', name]
            : x === runtime.native ? ['native', name]
            : tables !== undefined && x === tables.specifier ? (t === undefined ? ['refused', `${x} exports no table ${name}`] : ['table', t[1]])
            : errors === undefined || x !== errors.specifier ? null
            : name === 'error' ? ['errors', errors.table]
            : ['refused', `${x} exports error, and no ${name} that is in this slice`]
    }
    const [defined, importOf] = globals(source, imports, [...statements, ...entries[1].flatMap(([, ss]) => ss)], freeBindings({ statements, exit }), specialOf)
    const definedBy = firstBy(defined)
    /** @type {(b: BindingId) => _Global | undefined} */
    const globalOf = b => idGet(definedBy, b)
    const l1 = runtime === null ? null : runtime.l1 ?? null
    /**
     * An export that the table names, or in a program any export, as the
     * function to lower, its signature, which an export that the table
     * does not name has of `any` alone, and the binding that defines it,
     * if one does.
     *
     * @type {(key: string, v: Value, s: Signature | null) => Result<readonly [string, FastFunction, Signature, BindingId | null], string>}
     */
    const choose = (key, v, s) => {
        if (v instanceof Array && v[0] === 'function') { return ok([key, v[1], s ?? untyped(v[1]), null]) }
        const b = v instanceof Array && v[0] === 'ref' ? v[1] : null
        const g = b === null ? undefined : globalOf(b)
        return b !== null && g !== undefined && g[0] === 'function' ? ok([key, g[1], s ?? untyped(g[1]), b])
            : g !== undefined && g[0] === 'refused' ? error(`${key}: ${g[1]}`)
            : error(`${key}: an export that is not a function is not in this slice`)
    }
    const chosen = okList(all.flatMap(([key, v]) => {
        const s = table.find(([k]) => k === key)
        return s !== undefined ? [choose(key, v, s[1])] : l1 === null ? [] : [choose(key, v, null)]
    }))
    if (chosen[0] === 'error') { return chosen }
    const lowered = chosen[1]
    const exportedBy = firstBy(bindingsOf(lowered))
    // In a program, a function of the module that calls itself and that it does not export is a function of the IR, `#h0` first, of `any` alone: its copies would never end.
    /** @type {readonly (readonly [string, FastFunction, Signature, BindingId | null])[]} */
    const helpers = l1 === null ? [] : defined
        .flatMap(([b, g]) => g[0] === 'function' && g[1].self !== null && !idHas(exportedBy, b) ? [/** @type {const} */ ([b, g[1]])] : [])
        .map(([b, f], k) => /** @type {const} */ ([`#h${k}`, f, untyped(f), b]))
    const own = [...lowered, ...helpers]
    const ownBy = firstBy(bindingsOf(own))
    const unexported = defined.flatMap(([, g]) => g[0] === 'function' ? [g[1]] : [])
    // In a program with a bound on inlining, each other function of the module that it does not export may be a function of the IR, `#o0` first, of `any` alone, called where its body inlined would pass the bound.
    const limit = l1 === null ? undefined : runtime?.inlineLimit
    /** @type {readonly (readonly [string, FastFunction, Signature, BindingId | null])[]} */
    const outlines = limit === undefined ? [] : defined
        .flatMap(([b, g]) => g[0] === 'function' && g[1].self === null && g[1].rest === null && g[1].group === undefined && !idHas(ownBy, b) ? [/** @type {const} */ ([b, g[1]])] : [])
        .map(([b, f], k) => /** @type {const} */ ([`#o${k}`, f, untyped(f), b]))
    const limitOf = typeof limit === 'number' ? () => limit : limit
    const tops = [...lowered.map(([, f]) => f), ...unexported]
    // A program makes its functions of FAST as values, each of its lifted code.
    const closures = l1 === null ? [] : closuresOf(tops, unexported, [statements, entries[1]])
    const framedOnes = idsWith(null, closures.flatMap(([, { frame }]) => frame.map(({ value: v }) => /** @type {readonly ['ref', BindingId]} */ (v)[1])))
    const closureBy = refsOf(closures)
    /** @type {(f: FastFunction) => _Closure | null} */
    const closureOf = f => /** @type {_Closure | undefined} */ (closureBy(f)[0]) ?? null
    const interfaces = runtime === null ? [] : [...l0, /** @type {const} */ (['Native', native]), /** @type {const} */ (['Arrays', arraysIface])]
    // The helpers that L1 has a body for, each with its lifted code and one value that `init` makes.
    /** @type {readonly (readonly [string, Fn])[]} */
    const helpersBound = l1 === null ? [] : boundHelpers.flatMap(id => {
        const bodies = helperBodies(id).map(k => l1.functions.find(([x]) => x === k)?.[1])
        const body = bodies[0]
        return body === undefined || bodies.some(f => f === undefined) ? [] : [/** @type {const} */ ([id, helperCode(id, body, arrayBuilderOf(interfaces), fixing(interfaces))])]
    })
    // A function of a program that is a function of the IR has a direct call target and, where a term reads it as a
    // value, the one constant that holds its value, as each other function of the module does.
    /** @type {_Context['functionOf']} */
    const functionOf = (name, f) => ['function', name, closureOf(f)?.shared ?? null]
    // The functions of the module that have one value, by the constant that holds it: a term asks at each constant that it reads.
    const sharedClosures = fromEntries(closures.flatMap(c => c[1].shared === null ? [] : [/** @type {const} */ ([c[1].shared, c])]))
    /** What the constant `name` stands for where it is the one value of a function of the module. @type {(name: string) => _Meaning | null} */
    const sharedOf = name => { const c = at(name)(sharedClosures); return c === null ? null : memberOf(fixedOf(interfaces, c[0], c[1].group), c[1].code, name) }
    /** A member of a group of the module: its code, where that is fixed, and the constant that holds its one value. @type {(f: FastFunction) => Result<_Meaning, string>} */
    const groupMember = f => { const c = assertNotNullish(closureOf(f)); return ok(memberOf(fixedOf(interfaces, f, c.group), c.code, assertNotNullish(c.shared))) }
    /** The first export that names each binding. */
    const exportNames = firstBy(all.flatMap(([key, v]) => v instanceof Array && v[0] === 'ref' ? [/** @type {const} */ ([v[1], key])] : []))
    /**
     * What a term that the lowering makes reads where it reads `b`, once it
     * has made the constants in `done`: a function, which it calls or
     * inlines, a name of an import, or a constant.
     *
     * @type {(done: ById<_Lowered>) => (b: BindingId) => Result<_Meaning, string>}
     */
    const captureIn = done => b => {
        const mine = idGet(ownBy, b)
        const g = globalOf(b)
        const exported = idEntry(exportNames, b)
        return mine !== undefined ? ok(functionOf(mine[0], mine[1]))
            : g === undefined || g[0] === 'args' ? error("a capture of the module's imports is not in this slice")
            : g[0] === 'refused' ? error(g[1])
            : g[0] === 'constant' ? ofConstant(idGet(done, b), sharedOf)
            : g[0] !== 'function' ? ok(g)
            : exported !== null ? error(`${exported[1]} has no signature`)
            // A member of a group of the module is called through its constant, never inlined: its copies would never end.
            : g[1].group !== undefined ? groupMember(g[1])
            : ok(['module', g[1]])
    }
    // A module lowered over a runtime, a program or L1 itself, builds its own arrays and objects, and a program its
    // function values, in the IR heap, through `Arrays` (no-Rust 7d3; the opt-outs went in S2).
    const irArrays = runtime !== null
    // D1 over the same FAST, before any function is lowered: which literals of a program must be objects.
    const d1 = runtime?.d1 ?? {}
    const represented = l1 === null || d1 === false ? null : represent({ statements, exit }, d1.depth, d1.budget)
    /** @type {(done: ById<_Lowered>) => (v: Value) => Result<_Meaning, string>} */
    const moduleIn = done => ofModule(interfaces, captureIn(done))
    const ir = {
        functions: [
            ...[...own, ...outlines].map(([key, , s]) => /** @type {const} */ ([key, s])),
            ...(l1 === null ? [] : l1.functions.map(([k, f]) => /** @type {const} */ ([linkedName(k), signature(f.params, f.result)]))),
            ...closures.map(([f, { code, group }]) => /** @type {const} */ ([code, signature(codeParams(fixedOf(interfaces, f, group)), any)])),
            ...helpersBound.map(([id, f]) => /** @type {const} */ ([helperCodeOf(id), signature(f.params, any)])),
        ],
        imports: interfaces,
        closureOf, functionOf,
        trusted: runtime?.trusted === true,
        /** @type {(b: BindingId) => boolean} */
        framed: b => idHas(framedOnes, b),
        ...(represented === null ? {} : { represent: represented.of }),
    }
    // The empty frame of each such value below is the IR heap's where function values are (no-Rust 7b2,
    // host-boundary-inventory.md finding 7), so `init` asks NaNVM for nothing.
    const frames = arrayBuilderOf(interfaces)
    // Each function of the module that it does not export has one value, a constant that `init` makes, where a term reads it.
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    const sharedConstants = closures.flatMap(([f, { code, shared: name, group }]) => name === null ? [] : [/** @type {const} */ ([name, {
        type: func,
        value: madeOf(fixedOf(interfaces, f, group), codeOf(code), frames.seal(frames.begin(n(0n)), 'array'), n(BigInt(lengthOf(f)))),
    }])])
    const helperConstants = helpersBound.map(([id, f]) => /** @type {const} */ ([helperValueOf(id), {
        type: func,
        value: helperValue(id, f, frames),
    }]))
    const sharedTypes = [...sharedConstants, ...helperConstants].map(([name, { type }]) => /** @type {const} */ ([name, type]))
    /** What every term sees over a view of the checker's, whose constants the term may read. @type {(prepared: Prepared) => typeof ir & Pick<_Context, 'constants' | 'prepared'>} */
    const viewing = prepared => ({ ...ir, constants: prepared.of[2], prepared })
    /**
     * The constants that the lowering made, and the next, which reads those; the checker's view of the functions and
     * the imports is made once, and each constant adds its type to it.
     *
     * @type {(state: readonly [ById<_Lowered>, Prepared], definition: readonly [BindingId, Value], k: number) => readonly [ById<_Lowered>, Prepared]}
     */
    const addConstant = ([before, view], [b, v], k) => {
        const context = viewing(view)
        /** @type {_Context} */
        const withoutD1 = { ...context, represent: noObjects }
        /** @type {(c: _Context) => Result<readonly [string, ConstantOf<Term>], string>} */
        const lowering = c => lowerConstant(c, captureIn(before), importOf)(`#c${k}`, v)
        const [preferred, other] = plain ? [withoutD1, context] : [context, withoutD1]
        const first = lowering(preferred)
        const [firstTag, firstValue] = first
        const second = firstTag === 'ok' || represented === null ? first : lowering(other)
        const [secondTag, secondValue] = second
        const made = firstTag === 'ok' || secondTag === 'ok' ? second : error(refusedTwice(firstValue, secondValue))
        const [tag, value] = made
        if (tag === 'error') { return [idSet(before, b, made), view] }
        const [name, { type }] = value
        return [idSet(before, b, made), extend(view, [[name, type]])]
    }
    const constantsOf = defined.flatMap(([b, g]) => g[0] === 'constant' ? [/** @type {const} */ ([b, g[1]])] : [])
    const [done, view] = constantsOf.reduce(addConstant, [null, extend(prepare(ir.functions, ir.imports, null), sharedTypes)])
    const capture = captureIn(done)
    const made = constantsOf.flatMap(([b]) => {
        const r = assertNotNullish(idGet(done, b))
        return r[0] === 'ok' ? [r[1]] : []
    })
    // A program's `init` throws what a constant's value throws, whether or not a function reads the constant.
    const throwing = okList(l1 === null ? [] : constantsOf.flatMap(([b, v]) => mayThrow(v) ? [assertNotNullish(idGet(done, b))] : []))
    const required = throwing[0] === 'ok' ? fromValues(throwing[1].map(([name]) => name)) : noNames
    const candidates = [...sharedConstants, ...helperConstants, ...made].map(c => readingOf(c, c[1].value))
    const kept = keep(candidates, required)
    // The functions that have a task, but the closures.
    const direct = [...lowered, ...helpers, ...outlines]
    const closureEntries = fromEntries(closures.map(c => /** @type {const} */ ([c[1].code, c])))
    /** The functions, lowered with none of what `avoided` names, keeping those of `prior`. @type {(avoided: readonly string[], prior: OrderedMap<_Reading<Fn>>) => Result<_Made, string>} */
    const round = (avoided, prior) => settleSplit(opened(avoided, prior).whole(null))
    /** What a round is of: the lowering of each function, and what follows it. @type {(avoided: readonly string[], prior: OrderedMap<_Reading<Fn>>) => _Opened} */
    const opened = (avoided, prior) => {
        const outlineNames = refsOf(outlines.flatMap(([k, f]) => avoided.includes(k) ? [] : [/** @type {const} */ ([f, k])]))
        const outline = limitOf === undefined ? {} : { outline: { limitOf, nameOf: /** @type {(f: FastFunction) => string | null} */ (f => /** @type {string | undefined} */ (outlineNames(f)[0]) ?? null) } }
        // The checker's view for every term that the functions' lowering types.
        /** @type {typeof ir & Pick<_Context, 'constants' | 'prepared' | 'outline' | 'past'>} */
        const context = { ...viewing(view), ...outline }
        // D1's relaxed decisions first, which keep more products; a unit that the lowering refuses so takes the strict ones.
        const relaxedContext = represented === null ? context : { ...context, represent: represented.relaxed }
        /**
         * The function `key`: one that an earlier lowering made, where `reuse` keeps it, or the round before this one,
         * else lowered.
         *
         * `held` is what the functions lowered before it found of the calls that pass the bound on inlining, which the
         * answer has with what this one found: such a call is of a function of the module on what the call gives it, so
         * it passes the same bound in every function. A lowering by other decisions of D1 takes none of it.
         *
         * @type {(key: string, lowering: (c: typeof context) => _LoweredOf<readonly [string, Fn]>, held: _Held) => readonly [Result<_Reading<Fn>, string>, _Held]}
         */
        const functionAt = (key, lowering, held) => {
            const earlier = runtime?.reuse?.(key)
            if (earlier !== undefined) { return [ok(readingFn([key, earlier])), held] }
            const before = at(key)(prior)
            if (before !== null) { return [ok(before), held] }
            if (avoided.includes(key)) { return [mapOk(readingFn)(withoutType(lowering({ ...context, represent: noObjects }))), held] }
            const limit = limitOf?.(key)
            const past = held.limit === limit ? held.past : undefined
            const r = lowering({ ...relaxedContext, past })
            return [mapOk(readingFn)(withoutType(r[0] === 'ok' ? r : lowering(context))), { limit, past: pastOf(r) ?? past }]
        }
        // A body that lowers or checks only with the types of its arguments, which `any` alone loses (such as
        // `[Math.sqrt(x)]`), stays inlined: lower again without the IR function that the refusal names.
        // A unit (an export, a helper or a lifted closure) that D1's decisions refuse takes the rules without D1, which D1 only adds objects to: an object
        // that another unit's context asks of a literal may take a type away from this unit's (a field's f64 read as `any`).
        // Of `made`, what this round made, the next one keeps those that do not call the refused one.
        /** @type {(refusal: string, made: readonly _Reading<Fn>[]) => Result<_Made, string>} */
        const blamed = (refusal, made) => {
            const first = withoutBracketBody(refusal)
            const key = first.split(':')[0]
            const again = () => round([...avoided, key], fromEntries(made.flatMap(f => f.entry[0] === key || f.uses.includes(key) ? [] : [/** @type {const} */ ([f.entry[0], f])])))
            if (avoided.includes(key)) { return error(first) }
            if (outlines.some(([k]) => k === key)) { return again() }
            if (represented === null || !([...lowered, ...helpers].some(([k]) => k === key) || at(key)(closureEntries) !== null)) { return error(first) }
            // A refusal without D1 too names both, D1's first.
            const second = again()
            const [tag, value] = second
            return tag === 'ok' ? second : error(refusedTwice(first, value))
        }
        /** The function of the task `k`. @type {(k: number) => Result<_Reading<Fn>, string>} */
        const task = k => {
            if (k < direct.length) {
                const [key, f, s] = direct[Number(k)]
                const [made] = functionAt(key, c => lowerFn(c, capture)([key, f, s]), nothing)
                return made
            }
            const entry = closures[Number(k - direct.length)]
            const [made] = functionAt(entry[1].code, c => lowerClosure(c, moduleIn(done))(entry), nothing)
            return made
        }
        /** The module of the functions, of which `given` has those that the tasks made. @type {(given: OrderedMap<Result<_Reading<Fn>, string>>) => Split<Result<_Made, string>>} */
        const whole = given => {
            /** The function `key` as a task made it, or as {@link functionAt} does. @type {typeof functionAt} */
            const madeAt = (key, lowering, held) => {
                const byTask = at(key)(given)
                return byTask === null ? functionAt(key, lowering, held) : [byTask, held]
            }
            /** The functions of `entries` that the lowering makes, why it refuses the first that it does, or `null`, and what is held after them. @type {(entries: readonly (readonly [string, FastFunction, Signature, BindingId | null])[], held: _Held) => readonly [readonly _Reading<Fn>[], string | null, _Held]} */
            const lowerAll = (entries, held) => {
                /** @type {List<Result<_Reading<Fn>, string>>} */
                let last = null
                let known = held
                for (const [key, f, s] of entries) {
                    const [first, after] = madeAt(key, c => lowerFn(c, capture)([key, f, s]), known)
                    last = { first, tail: last }
                    known = after
                }
                const all = toArray(last).toReversed()
                return [all.flatMap(r => r[0] === 'ok' ? [r[1]] : []), all.flatMap(r => r[0] === 'error' ? [r[1]] : [])[0] ?? null, known]
            }
            const [exported, refused, first] = lowerAll(lowered, nothing)
            if (refused !== null) { return settledAs(blamed(refused, exported)) }
            // After the exports, whose refusal says which of them reads the constant.
            if (throwing[0] === 'error') { return settledAs(throwing) }
            /** @type {(entry: readonly [FastFunction, _Closure], held: _Held) => readonly [Result<_Reading<Fn>, string>, _Held]} */
            const closureAt = (entry, held) => madeAt(entry[1].code, c => lowerClosure(c, moduleIn(done))(entry), held)
            // The constants that the functions read keep the code of the closures that they make, whose code may read more,
            // and the functions of the module that call themselves are lowered once something reached calls them.
            /** @type {readonly _Reading<Fn>[]} */
            let made = []
            /** @type {readonly _Reading<Fn>[]} */
            let called = []
            let held = first
            let growing = true
            while (growing) {
                const before = fromValues(called.map(f => f.entry[0]))
                /** @type {readonly _Reading<Fn>[]} */
                const reached = [...exported, ...called, ...made]
                const used = distinct([...reached, ...kept(reached)].flatMap(x => x.uses))
                const usedNames = fromValues(used)
                const [wanted, unwanted, more] = lowerAll([...helpers, ...outlines].filter(([k]) => has(k)(usedNames) && !has(k)(before)), held)
                if (unwanted !== null) { return settledAs(blamed(unwanted, [...reached, ...wanted])) }
                const [closed, unclosed, most] = madeClosures(closureAt, closureEntries, used, fromEntries(made.map(f => /** @type {const} */ ([f.entry[0], f]))), more)
                if (unclosed !== null) { return settledAs(blamed(unclosed, [...reached, ...wanted, ...closed])) }
                growing = closed.length > made.length || wanted.length > 0
                made = closed
                called = [...called, ...wanted]
                held = most
            }
            /** @type {readonly _Reading<Fn>[]} */
            const reached = [...exported, ...called, ...made]
            const codes = fromValues([...reached, ...kept(reached)].flatMap(x => x.uses))
            /** @type {readonly _Reading<Fn>[]} */
            const everything = [...reached, ...helpersBound.flatMap(([id, f]) => has(helperCodeOf(id))(codes) ? [readingFn([helperCodeOf(id), f])] : [])]
            const functions = everything.map(f => f.entry)
            /** @type {Module} */
            const m = { imports: interfaces, constants: kept(everything).map(c => c.entry), functions, exports: lowered.map(([key]) => key) }
            if (runtime === null || l1 === null) { return settledAs(ok({ module: literals(m), made: functions })) }
            // A program is linked by the steps of the linking chain, in its order (./link/chain).
            // `debug` links every debug variant; `checkedKind` is the Any part's name and also
            // selects the debug heap (checkedPaged, or the counted arena under `paged: false`),
            // since checkedWithFunctions asks Heap.type_of.
            const linking = splitOk(selected => linkedSplit(programSteps(l1, selected, irArrays))(m), settledAs(compose(runtime)))
            /** @type {(linked: Result<Module, string>) => Result<_Made, string>} */
            const ended = ([tag, value]) =>
                // linkBrackets moves export bodies to `bracket.body.*`; refuse under the export's own name.
                tag === 'ok' ? ok({ module: value, made: functions, ...(represented === null ? {} : { d1: represented.stats }) }) : blamed(value, reached)
            return splitThen(linked => settledAs(ended(linked)), linking)
        }
        return { task, whole }
    }
    /**
     * What the rounds answered, or where they refused a module some of whose constants D1 made `any`, what the
     * lowering with the constants the other way round makes.
     *
     * @type {(result: Result<_Made, string>) => Result<_Made, string>}
     */
    const orPlain = result => {
        if (result[0] === 'ok' || plain || represented === null || !made.some(([, { type }]) => isAny(type) && type[3] === null)) { return result }
        const other = okThen(aloneOf)(lowerTasks(signatures, runtime, true)({ statements, exit }, imports))
        return other[0] === 'ok' ? other : result
    }
    // The tasks: each function that the program may reach, then each constant, which only leads to others.
    const names = [...direct.map(([key]) => key), ...closures.map(([, { code }]) => code)]
    const numbers = fromEntries([...names, ...candidates.map(({ entry: [name] }) => name)].map((name, k) => /** @type {const} */ ([name, k])))
    /** The tasks of what a term uses. @type {(uses: readonly string[]) => readonly number[]} */
    const tasksOf = uses => uses.flatMap(name => {
        const k = at(name)(numbers)
        return k === null ? [] : [k]
    })
    const { task, whole } = opened([], null)
    return ok({
        count: names.length + candidates.length,
        roots: [...lowered.map((_, k) => k), ...candidates.flatMap(({ entry: [name] }, j) => has(name)(required) ? [names.length + j] : [])],
        task: k => {
            if (k >= names.length) { return [null, tasksOf(candidates[Number(k - names.length)].uses)] }
            const r = task(k)
            return [r, r[0] === 'ok' ? tasksOf(r[1].uses) : []]
        },
        whole: answers => splitThen(result => settledAs(orPlain(result)), whole(fromEntries(answers.flatMap((r, k) =>
            r === undefined || r === null ? [] : [/** @type {const} */ ([names[Number(k)], r])])))),
        alone: () => orPlain(round([], null)),
    })
}

/**
 * {@link lowerTasks} over the FAST with no lazy definition
 * ([`withoutLazy`](./lazies/module.f.js)),
 * whose source `for…of` folds are loops again: the source writer's
 * recovery ([`forOfLoops`](../../edag/to_fast/source/for_of/module.f.js))
 * turns each `tryFold` of the compiler's canonical shape into a loop over
 * the items by index, which lowers with no call of L1's `tryFold`, no
 * callback and no array for each item
 * ([for-of-arrays.md](../../../doc/sasha-gil/ir/for-of-arrays.md)). A
 * fold it does not recover stays a call of L1's `tryFold`.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime: _LowerRuntime) => (fast: Block, imports: readonly AstImport[]) => Result<_Tasks, string>}
 */
const tasksIn = (signatures, runtime) => (fast, imports) => {
    const typed = stringSet(Object.keys(signatures))
    // Only a program exports what the table does not name, and so a value.
    const module = runtime?.l1 === undefined ? fast : valueExports(k => contains(k)(typed))(fast)
    return lowerTasks(signatures, runtime, false)(apart(forOfLoops(withoutLazy(module))), imports)
}

/**
 * A module lowered, and the functions that the lowering made, one after
 * another.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime?: _LowerRuntime) => (fast: Block, imports?: readonly AstImport[]) => Result<_Made, string>}
 */
export const lowerMade = (signatures, runtime = null) => (fast, imports = []) => okThen(aloneOf)(tasksIn(signatures, runtime)(fast, imports))

/** {@link lowerMade} of a program, as tasks that a host may do at the same time. @type {(runtime: _LowerRuntime) => (fast: Block) => Result<_Tasks, string>} */
export const lowerParts = runtime => fast => tasksIn({}, runtime)(fast, [])

/**
 * The module that {@link lowerMade} makes.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime?: _LowerRuntime) => (fast: Block, imports?: readonly AstImport[]) => Result<Module, string>}
 */
export const lower = (signatures, runtime = null) => (fast, imports = []) => mapOk(/** @type {(r: _Made) => Module} */ (r => r.module))(lowerMade(signatures, runtime)(fast, imports))

/**
 * A module lowered over a runtime with no L1, linked to run on its own: Any's module that holds arrays and
 * function values, String's heap path, the Heap and the brackets of its entries, as a program is
 * linked (S2 of the post-step-7 plan: a module with no L1 builds its containers in the IR heap too, so it needs
 * them to run). `options` picks the debug variants and the heap, as `lower`'s runtime does.
 *
 * @type {(options?: { readonly checkedKind?: boolean, readonly debug?: boolean, readonly paged?: boolean }) => (m: Module) => Result<Module, string>}
 */
export const linkAlone = (options = {}) => m => {
    /** @type {(selected: Providers) => Result<Module, string>} */
    const linkModule = selected => linkedBy(aloneSteps(selected))(m)
    const linked = okThen(linkModule)(compose(options))
    return linked[0] === 'error' ? error(withoutBracketBody(linked[1])) : linked
}
