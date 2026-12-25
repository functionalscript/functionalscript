/**
 * The statements and blocks of [the lowering](../module.f.js), and the
 * functions that it inlines: each statement as a `let` around what
 * follows it, a function that a function defines, and the body of a
 * function where a call of it stands, its parameters standing for the
 * arguments. A value of FAST is lowered by the `lowerValue` that each
 * takes, so nothing here reads one itself.
 *
 * @module
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { BindingId, Block, Function as FastFunction, Statement, Value } from '../../../js/ast/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _Arguments, _End, _LoweredTerm, _LowerBlock, _LowerStatement, _LowerValue, _Meaning, _Place, _Scope, _Tail } from '../types.ts'
 */

import { assertNotNullish } from '../../../asserts/module.f.js'
import { mapOk, ok, okList } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLabels, withLocals } from '../../check/scope/module.f.js'
import { array, func, object } from '../../l0/module.f.js'
import { field, get, let_, make, n } from '../../module.f.js'
import { reverse } from '../../../types/list/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { leftLazy } from '../lazies/module.f.js'
import { arrayBuilderOf } from '../spread/module.f.js'
import { bindTerm, isPure, isSpread, knowing, letIn, linking, lowerThen, mapTyped, pure, refuse, settled, standsFor, typeHint, values, withPast, withoutType } from '../scope/module.f.js'
import { show } from '../../print/module.f.js'
import { groupFrame, member } from '../group/module.f.js'
import { answered, calledOnce } from '../fresh/module.f.js'
import { guardedSource } from '../guard/module.f.js'
import { anyOf, bind, bindAll, breaks, calleeOf, choiceOf, completes, count, exitTerm, firstCast, framedRecord, holding, leftOf, local, loopTerm, meaning, narrow, objectOfRecord, readsLocal, recordsIn, sequence, unwrapped, yieldsNone } from '../flow/module.f.js'
import { boundStaticOf, staticOf } from '../bind/module.f.js'

/** @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, c: Value, a: Block, b: Block, tail: _Tail) => _LoweredTerm} */
export const choice = (lowerValue, lowerBlock, scope, c, a, b, tail) =>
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
    const around = frame => {
        const body = rest(peers.reduce((s, b, k) => standsFor(s, b, ['local', names[Number(k + 1)]]), inner))
        // Each local is of the type that the scope of `rest` has it of, so the `let`s are of the body's.
        return mapTyped(/** @type {(x: Term) => Term} */ (x => let_(names[0], frame, cs.reduceRight((y, c, k) => let_(names[Number(k + 1)], member(members, k, c.code, get(names[0])), y), x))), typeHint(body) ?? null)(body)
    }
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
    return pure(s, o, (t, r) => objectsOnce(t, [...xs.slice(0, j), r, ...xs.slice(j + 1)], next), object)
}

/**
 * What an argument stands for where it names a function of the module that the
 * lowering inlines: the parameter that takes it stands for that function, so a
 * call of the parameter is its body, and a read of it the function's one
 * value. `null` for any other argument.
 *
 * @type {(scope: _Scope, v: Value | undefined) => _Meaning | null}
 */
const knownFunction = (scope, v) => {
    if (!(v instanceof Array) || v[0] !== 'ref') { return null }
    const m = meaning(scope, v[1])
    return m !== null && m[0] === 'module' ? m : null
}

/** A scope at the place where a function literal is made, for its body. @type {(made: _Place) => (s: _Scope) => _Scope} */
export const within = ({ bindings, inlining, returnTo }) => s => ({ ...s, bindings, inlining, returnTo })

/**
 * A call in a program of a function that is inlined and answers with a
 * function literal: the function, what its captures resolve by, its
 * arguments, its statements, and the literal. `null` where it is no such
 * call.
 *
 * @type {(scope: _Scope, v: Value) => readonly [f: FastFunction, resolve: (v: Value) => Result<_Meaning, string>, given: readonly Value[], statements: readonly Statement[], answer: FastFunction, at: (s: _Scope) => _Scope] | null}
 */
const answering = (scope, v) => {
    if (!linking(scope) || !(v instanceof Array) || v[0] !== '()') { return null }
    const [, callee, items] = v
    const m = calleeOf(scope, callee)
    if (m === null || (m[0] !== 'inline' && m[0] !== 'module' && m[0] !== 'closure') || items.some(isSpread)) { return null }
    const [, f] = m
    // A literal that an earlier stage answered is inlined where that stage made it.
    const made = m[0] === 'closure' ? m[3] : undefined
    /** @type {(s: _Scope) => _Scope} */
    const at = made === undefined ? s => s : within(made)
    const a = f.rest !== null || at(scope).inlining.includes(f) ? null : answered(f)
    if (a === null) { return null }
    const [statements, answer] = a
    return [f, m[0] === 'module' ? scope.module : local(at(scope)), /** @type {readonly Value[]} */ (items), statements, answer, at]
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
    const [f, resolve, given, statements, g, at] = a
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
        objectsOnce(s, xs, (t, ys) => inlineTermsBy(lowerStatement, lowerBlock)(lowerValue, at(t), f, ys, resolve, f.parameters.map((_, j) => knownFunction(scope, given[Number(j)])), [statements, define])))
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
            // `f(a)(b)` is bound as a block that defines `f(a)` and yields its call: its statements stand here, so the call may be an answering one.
            if (!(c instanceof Array) && around.length > 0 && linking(scope) && f instanceof Array && f[0] === '()') {
                return sequence(statement, lowerValue, lowerBlock, scope, around, tail, next => defineAnswer(statement, lowerBlock, lowerValue, next, b, f, rest) ?? bind(next, b, framedRecord(next, b, lowerValue(next, f)), rest))
            }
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
            return x[0] === 'error' ? x : bindTerm(knowing(scope, x), x[1], (next, name) => bindAll(next, l.results, l.results.map((_, j) => field(get(name), `${j}`)), rest), typeHint(x))
        }
    }
}

/**
 * A block: its statements as `let`s around its exit, which ends where
 * `tail` says.
 *
 * @type {_LowerBlock}
 */
export const block = (lowerValue, scope, { statements, exit }, tail) => sequence(statement, lowerValue, block, scope, statements, tail, next => exitTerm(lowerValue, anyOf, next, exit, tail))

/** {@link inlineTermsBy} of the lowerings above. */
export const inlineTerms = inlineTermsBy(statement, block)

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
export const firstArguments = (lowerValue, scope, f, vs) => {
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
export const none = scope => [[], scope]

/**
 * The lowering of the arguments of a call in `scope`, each with its place
 * `j` among them: those that `known` holds as they are. A value with no
 * place is none of them.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, known: _Arguments) => (s: _Scope, v: Value, j?: number) => _LoweredTerm}
 */
export const reusing = (lowerValue, scope, known) => known.length === 0 ? lowerValue : (s, v, j) => {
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
export const measurable = (scope, f, vs) =>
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
export const inline = (lowerValue, scope, f, vs, resolve, known = [], at = s => s) => {
    const no = refuse(scope)
    if (f.self !== null || at(scope).inlining.includes(f)) { return no('a function that calls itself is not in this slice') }
    const p = f.parameters.length
    if (f.rest !== null && !scope.ir.imports.some(([k]) => k === 'Containers')) {
        return no('a rest parameter is an array that Containers builds, which a module lowered without the runtime does not import')
    }
    /** @type {readonly (_Meaning | null)[]} */
    const callbacks = linking(scope) ? calledOnce(f, vs).map((g, j) => g === null ? knownFunction(scope, vs[Number(j)]) : ['callback', g, scope]) : []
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
        return pure(s, rest, (t, r) => inlineTerms(lowerValue, at(t), f, [...xs.slice(0, p), r], resolve, callbacks), array)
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
