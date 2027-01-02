/**
 * The calls of [the lowering](../module.f.js): of the L0 view and of L1's
 * native rows, of a function value, of a built-in method and a static, and
 * of a function that is inlined or is a function of the IR. A value of
 * FAST is lowered by the `lowerValue` that each takes.
 *
 * @module
 *
 * @import { Function as FastFunction, Item, Value } from '../../../js/ast/types.ts'
 * @import { Term } from '../../types.ts'
 * @import { _Closure, _LoweredTerm, _LowerValue, _Part, _Scope } from '../types.ts'
 */

import { assert, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import { isAllowedCall } from '../../../js/prototype/module.f.js'
import { mapOk, ok, okList, unwrap } from '../../../types/result/module.f.js'
import { typeOf } from '../../check/module.f.js'
import { withLocals } from '../../check/scope/module.f.js'
import { any, array, func, kinds, string } from '../../l0/module.f.js'
import { bool, call, cast, constant, equal, get, if_, lit, lt, match, n, only, true_ } from '../../module.f.js'
import { native } from '../../native/module.f.js'
import { asAny, isAny, isFloat } from '../numbers/module.f.js'
import { everyLoop, filterLoops, locals as callbackLocals, names as callbackNames } from '../callbacks/module.f.js'
import { directOf } from '../l1/direct/module.f.js'
import { arrayBuilderOf } from '../spread/module.f.js'
import { bodyIn, castCall, givenOf, hasFunction, inTurn, isPure, isSpread, knowing, l1Of, linking, lowerThen, mapTyped, okCall, okTyped, passed, passes, passing, pure, refuse, settled, signatureOf, standIn, standsFor, typeHint, values, withPast, withoutType } from '../scope/module.f.js'
import { show } from '../../print/module.f.js'
import { fromUnitTerm, localOf, paramsOf, viewFunctions, viewTerm } from '../view/module.f.js'
import { arrayOf, spreadArray } from '../containers/module.f.js'
import { anyOf, boxedCall, boxedParts, calleeOf, calling, fixedCall, conditionTyped, count, exceeds, joinHints, local, outlinedCall, calledOf, typeIn } from '../flow/module.f.js'
import { boundStatics, staticOp } from '../bind/module.f.js'
import { within, inlineTerms, firstArguments, none, reusing, measurable, inline } from '../inlining/module.f.js'
import { buildObjectOf, buildArrayOf } from '../builds/module.f.js'

/** The name of the IR function that the code of a closure is where its captures are parameters, before its own. @type {(code: string) => string} */
export const stagedOf = code => `${code}$d`

/** Whether a function literal has such a function: it reads no value of itself. @type {(f: FastFunction, c: _Closure) => boolean} */
export const isStaged = (f, c) => c.group === undefined && f.self === null && f.rest === null

/**
 * A call of a function literal that is past the program's bound, as a call of
 * its code with its captures, read where the literal is made (`made`), before
 * its arguments. `null` where the literal has no such code, a capture does
 * something where it is read, or the body answers no value of `any`.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, made: _Scope, lowerArg: (s: _Scope, v: Value, j?: number) => _LoweredTerm, s: _Scope, vs: readonly Value[], body: _LoweredTerm) => _LoweredTerm | null}
 */
const directCall = (lowerValue, scope, f, made, lowerArg, s, vs, body) => {
    const c = scope.closureOf(f)
    if (c === null || !isStaged(f, c) || vs.length > f.parameters.length) { return null }
    const captured = c.frame.map(({ value: v }) => withoutType(lowerValue(made, v)))
    const [rs, after] = inTurn(lowerArg, s, vs)
    const o = mapOk(/** @type {(xs: readonly Term[]) => Term | null} */ (xs => outlinedCall(s, stagedOf(c.code), xs, body)))(okList([...captured, ...rs.map(withoutType)]))
    // A capture is read where the call stands, not where the literal was made: one that does something there stays in the function value.
    return captured.every(r => r[0] !== 'ok' || isPure(r[1])) && o[0] === 'ok' && o[1] !== null ? withPast(ok(o[1]), after.past) : null
}

/** Whether a term is past the program's bound on inlining, where it has one. @type {(scope: _Scope, t: Term) => boolean} */
const pastLimit = (scope, t) => scope.outline !== undefined && exceeds(scope.outline.limitOf(assertNotNullish(entry(scope.ir, 'name'))), t)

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
            return args[0] === 'error' ? args : okTyped(c[1](args[1]), any)
        }, typeHint(r))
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
            return okTyped(call('Functions', 'call', [fn, arr]), any)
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
        return okTyped(fixedCall(s, f, ft, boxed[1], slow) ?? slow(), any)
    }), typeHint(r))
}

/**
 * A call of a function value: L0 `call(f, args)` with an args array
 * ([L0 design §12](../../../../doc/sasha-gil/wasm/l0-design.md#12-functions-a-code-index-a-frame-a-length-and-a-text)).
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
 * [`from_fast/callbacks`](../callbacks/module.f.js) writes it (lever P6 of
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
    const tested = conditionTyped(inner, body[1], typeHint(body))
    const condition = typeHint(tested)
    if (condition === undefined || !equal(condition, bool)) { return null }
    const test = unwrap(withoutType(tested))
    const arm = building ? filterLoops(how, label, get(a), test) : call('Any', 'from_bool', [everyLoop(label, get(a), test)])
    const rest = held.filter(k => k !== 'array')
    const armed = building ? array : only(any, 'boolean')
    if (rest.length === 0) { return okTyped(match(o, [[['array'], a, arm]]), armed) }
    const r = slow({ ...s, ir: withLocals(s.ir, [[other, only(any, ...rest)]]) }, get(other))
    return mapTyped(/** @type {(y: Term) => Term} */ (y => match(o, [[['array'], a, arm], [null, other, y]])), joinHints(s, [armed, typeHint(r)]))(r)
}

/** The methods that L1 has an operation for, each of the receiver and one argument: `o.name(x)` is `l1.name(o, x)`. @type {readonly string[]} */
export const methods = ['charCodeAt', 'at', 'every', 'filter']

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
                ? lowerThen(/** @type {(a: Term) => _LoweredTerm} */ (a => okCall(u, member, [y, a])))(spreadArray(lowerValue, u, items, what))
                : settled(lowerValue, u, /** @type {readonly Value[]} */ (items), (w, xs) =>
                    lowerThen(/** @type {(parts: readonly _Part[]) => _LoweredTerm} */ (parts => okCall(w, body, [y, ...parts.map(([, x]) => x)])))(boxedParts(w, xs.map(x => [false, x]), what)))
            return pureArgs || !held.some(k => k === 'undefined' || k === 'null') ? apply(s, o) : pure(s, call('self', 'l1.requireObjectCoercible', [o]), apply, signatureOf(s, 'l1.requireObjectCoercible')?.result)
        }
        const spreads = items.some(isSpread)
        const given = items.flatMap(item => isSpread(item) ? [] : [item])
        const [v, ...rest] = given
        const quiet = !spreads && given.every(item => !(item instanceof Array) || item[0] === 'ref' || item[0] === 'function') || !held.some(k => k === 'undefined' || k === 'null')
        const body = /** @type {readonly string[]} */ (name === 'at' ? ['array', 'string'] : name === 'charCodeAt' ? ['string'] : ['array'])
        /** The first item of `args`, or `undefined` where the call passed none. @type {(args: Term) => Term} */
        const firstOf = args => if_(lt(n(0n), call('Containers', 'length', [args])), call('Containers', 'item', [args, n(0n)]), constant('Any', 'undefined'))
        /** L1's body of a kind that has it, else the own member with `a` as passed, each of which answers any value. Kinds are those of the boxed receiver. @type {(y: Term, a: Term) => _LoweredTerm} */
        const applied = (y, a) => {
            const builtin = call('self', `l1.${name}`, [y, firstOf(a)])
            const own = call('self', 'l1.call', [call('self', 'l1.get', [y, lit(string, name)]), a])
            const kindsOf = boxed[1][0] !== 'sealed' || boxed[1][3] === null ? kinds : boxed[1][3]
            return okTyped(kindsOf.every(k => body.includes(k)) ? builtin
                : kindsOf.some(k => body.includes(k)) ? match(y, [[body, null, builtin], [null, null, own]])
                : own, any)
        }
        /** The argument, boxed, extras evaluated and dropped, where `y` stands for the receiver. @type {(s: _Scope, y: Term) => _LoweredTerm} */
        const then = (u, y) => {
            if (!spreads && rest.length === 0 && v !== undefined) {
                return settled(lowerValue, u, [v], (w, [a]) => {
                    const at = typeOf(w.ir)(a)
                    if (at[0] === 'error') { return at }
                    const b = asAny(at[1], a)
                    return b === null ? refuse(w)(`the argument of the method ${name} is ${show(at[1])}`) : okCall(w, `l1.${name}`, [y, b])
                })
            }
            return lowerThen(/** @type {(args: Term) => _LoweredTerm} */ (args =>
                pure(u, args, (_w, a) => applied(y, a), array)))(spreadArray(lowerValue, u, items, `an argument of the method ${name}`))
        }
        const f = !spreads && rest.length === 0 && v instanceof Array && v[0] === 'function' ? v[1] : null
        if (f !== null && (name === 'every' || name === 'filter') && f.rest === null && f.self === null && f.parameters.length <= 3 && isAny(t[1]) && held.includes('array')) {
            const inlined = inlinedCallback(lowerValue, s, name, f, o, held, then)
            if (inlined !== null) { return inlined }
        }
        return quiet ? then(s, o) : pure(s, call('self', 'l1.requireObjectCoercible', [o]), then, signatureOf(s, 'l1.requireObjectCoercible')?.result)
    }, typeHint(r))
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
        return args[0] === 'error' ? args : okCall(scope, name, [args[1]])
    }
    // A static that is not variadic has a body only for a call without a spread, {@link staticBody}.
    const xs = values(lowerValue, scope, /** @type {readonly Value[]} */ (items))
    return xs[0] === 'error' ? xs : boxedCall(scope, name, xs[1])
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
export const callTerm = (lowerValue, scope, callee, items) => {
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
            if (m[0] !== 'closure' || t[0] !== 'ok' || !pastLimit(scope, t[1])) { return t }
            // The literal's code is called with its captures as arguments, and no function value is built for the call.
            const direct = directCall(lowerValue, scope, f, within(made)(scope), reusing(lowerValue, scope, known), knowing(called, t), vs, t)
            return direct ?? valueCall(reusing(lowerValue, scope, known), knowing(called, t), callee, items)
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
            const [rs, after] = inTurn(lowerValue, scope, vs)
            const xs = withPast(okList(rs.map(withoutType)), after.past)
            if (xs[0] === 'error') { return xs }
            if (m[0] === 'function' || m[0] === 'code') { return withPast(calledOf(scope, m, xs[1], rs, () => valueCall(lowerValue, after, callee, items)), after.past) }
            // An operator of the IR takes floats: a static's argument of another type calls the static's body, where L1 has one.
            // Each static that is an operator is bound to a body.
            const name = `l1.${assertNotNullish(boundStatics.find(([id]) => staticOp(id) === m[1]))[1]}`
            const ts = rs.map(r => typeIn(scope, r))
            const floating = ts.every(t => t[0] === 'ok' && isFloat(t[1]))
            return floating || !hasFunction(scope, name) ? ok(['op', m[1], xs[1]]) : boxedCall(scope, name, xs[1], ts)
        }
    }
}
