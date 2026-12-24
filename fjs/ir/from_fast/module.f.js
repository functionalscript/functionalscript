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
 * @import { BindingId, Block, Entry, Function as FastFunction, Statement, Value } from '../../js/ast/types.ts'
 * @import { ById } from '../../js/ast/by_id/types.ts'
 * @import { List } from '../../types/list/types.ts'
 * @import { OrderedMap } from '../../types/ordered_map/types.ts'
 * @import { PersistentSet } from '../../types/set/types.ts'
 * @import { RefMap } from '../../types/ref_map/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Providers } from './composition/types.ts'
 * @import { ConstantOf, Fn, Module, Param, Prepared, Signature, Term, Type } from '../types.ts'
 * @import { ArrayBuilder } from './spread/module.f.js'
 * @import { Known } from '../check/typing/types.ts'
 * @import { _Numbered } from './reached/types.ts'
 * @import { _Answers, _Closure, _Context, _LowerRuntime, _Made, _Errors, _Global, _Held, _Import, _Lowered, _LoweredOf, _LoweredTerm, _Opened, _Sourced, _LowerValue, _Meaning, _Reading, _Scope, _Tasks } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { isAllowedCall } from '../../js/prototype/module.f.js'
import { error, mapOk, ok, okList, okThen } from '../../types/result/module.f.js'
import { extend, prepare, typeOf } from '../check/module.f.js'
import { namesOf } from '../facts/module.f.js'
import { any, array, func, kinds, l0, string } from '../l0/module.f.js'
import { add, bool, call, cast, codeOf, constant, div, equal, exact, f64, f64c, false_, float, fn, get, if_, le, let_, lit, loop, lt, match, mul, n, neg, next, not, signature, sub, true_, u } from '../module.f.js'
import { native } from '../native/module.f.js'
import { show } from '../print/module.f.js'
import { andRow, arithmetic, asAny, bitwiseNotRow, boolean, complementRow, floats, inOrder, isAny, isFloat, numberRow, numeric, orRow, primitive, remainderRow, shiftLeftRow, shiftRightRow, unsignedShiftRightRow, xorRow } from './numbers/module.f.js'
import { concat } from '../../types/list/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { at, fromEntries } from '../../types/ordered_map/module.f.js'
import { add as addName, empty as noNames, fromValues, has, values as setValues } from '../../types/set/module.f.js'
import { contains, fromValues as stringSet } from '../../types/string_set/module.f.js'
import { empty as noRefs } from '../../types/ref_map/module.f.js'
import { literals } from './literals/module.f.js'
import { valueExports } from './values/module.f.js'
import { withoutLazy } from './lazies/module.f.js'
import { forOfLoops } from '../../edag/to_fast/source/for_of/module.f.js'
import { apart } from './apart/module.f.js'
import { represent } from './d1/bodies/module.f.js'
import { reachedBy } from './reached/module.f.js'
import { lengthRead } from './reads/module.f.js'
import { arrayBuilderOf } from './spread/module.f.js'
import { bindTerm, getOf, hasFunction, inTurn, isPure, knowing, l1Of, linking, lowerThen, okCall, okTyped, pastOf, refuse, settled, signatureOf, standIn, typeHint, values, withPast, withoutType } from './scope/module.f.js'
import { compose } from './composition/module.f.js'
import { linkedName, ownName } from './link/module.f.js'
import { aloneSteps, linkedBy, linkedSplit, programSteps } from './link/chain/module.f.js'
import { done as settledAs, settleSplit, splitOk, splitThen } from '../split/module.f.js'
import { localOf, tags } from './view/module.f.js'
import { lengthOf, logicalChoice } from '../../js/ast/module.f.js'
import { freeBindings } from '../../js/ast/control/module.f.js'
import { idEntry, idFrom, idGet, idHas, idSet, idsWith } from '../../js/ast/by_id/module.f.js'
import { closuresOf, member } from './group/module.f.js'
import { guarded, guardedMethod, sourceRead, unstep } from './guard/module.f.js'
import { arrayOf, fieldOf, objectLiteral } from './containers/module.f.js'
import { globals, binary, boxedCall, builtOf, codeParams, fixedOf, madeOf, comparable, condition, conditional, count, indexed, mayThrow, meaning, nullishIs, objectOfRecord, memberOf, ofConstant, pickedOf, same, sameTerm, stringIs, typeIn, unary, unwrapped, viaL1 } from './flow/module.f.js'
import { boundHelpers, helperBodies, specialOf } from './bind/module.f.js'
import { helperCode, helperCodeOf, helperValue, helperValueOf } from './bound/module.f.js'
import { choice, block } from './inlining/module.f.js'
import { methods, callTerm, isStaged, stagedOf } from './calls/module.f.js'

/** D1's answer where the rules without D1 decide alone: no literal must be an object. @type {() => 'product'} */
const noObjects = () => 'product'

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
    return isPure(x[1]) ? before(knowing(scope, x), x[1]) : bindTerm(knowing(scope, x), x[1], (s, name) => before(s, get(name)), typeHint(x))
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
    const x = withoutType(primitive(imports, v))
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
    return arrayOf(lowerValue, scope, c.frame.map(({ value: v }) => v), [builtOf(fixedOf(scope.ir.imports, f, c.group), codeOf(c.code), n(BigInt(lengthOf(f)))), func])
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
        // A literal given to a parameter that something reads as a value after all is made where it is read, of the bindings where it was written.
        : m[0] === 'callback' ? lift(lowerValue, { ...scope, bindings: m[2].bindings }, m[1])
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

/** A lowered term and its type. @type {(scope: _Scope, r: _LoweredTerm) => Result<readonly [Term, Type], string>} */
const typed = (scope, r) => r[0] === 'error' ? error(r[1]) : mapOk(/** @type {(t: Type) => readonly [Term, Type]} */ (t => [r[1], t]))(typeIn(scope, r))

/** A read of the member `key` of a term of a type: a field of a record, and else L1's `get` of the key. @type {(scope: _Scope, key: string) => (x: readonly [Term, Type]) => _LoweredTerm} */
const readKey = (scope, key) => ([x, t]) => {
    if (t[0] === 'product') { return okTyped(fieldOf(x, key), t[1].find(([k]) => k === key)?.[1] ?? null) }
    const g = getOf(scope)
    // In a program, a float or a boolean is boxed for L1's `get`, as JavaScript reads its members.
    const y = g === null ? null : isAny(t) ? x : linking(scope) ? asAny(t, x) : null
    if (y === null || g === null) { return refuse(scope)(`.${key} of ${show(t)} is not in this slice`) }
    /** L1's `get` of the key. @type {(z: Term) => _LoweredTerm} */
    const slow = z => okCall(scope, g, [z, lit(string, key)])
    // An array's or a string's length is read in place, where `get` is L1's own.
    return (key === 'length' && g === 'l1.get' ? lengthRead(x, t, slow, localOf(x, 'length')) : null) ?? slow(y)
}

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
            return viaL1(value, scope, 'toBoolean', boolean, [v[1]], (xs, ts) => pickedOf(scope, '!', ts[0], xs[0], negation, bool), not) ?? unary(value, scope, '!', v[1], negation, bool)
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
                return okTyped(!held.includes('array') ? false_
                    : held.length === 1 ? true_
                    : match(x, [[['array'], null, true_], [null, null, false_]]), bool)
            })
        }
        case 'typeof': {
            const f = l1Of(scope, 'typeOf')
            return f === null ? no('typeof is not in this slice') : unary(value, scope, 'typeof', v[1], (t, x) => {
                const y = asAny(t, x)
                return y === null ? null : call('self', f, [y])
            }, signatureOf(scope, f)?.result)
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
        case '**': { return viaL1(value, scope, 'exponentiate', floats, [v[1], v[2]], xs => okTyped(call('Native', 'numberPower', xs), f64)) ?? no('** is not in this slice') }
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
            const goes = v.length === 4 && l1Of(scope, 'get') !== null ? unstep(['.', v[1], key], v[3]) : v.length === 3 ? sourceRead(scope, v[1], key) : null
            return m !== null ? named(value, scope, m)
                : from !== null && from[0] === 'errors' ? errorOf(scope, from[1], v.length === 3 ? key : null)
                : goes !== null ? value(scope, goes)
                : v.length !== 3 ? no('a member read with a further step, such as a call of the member, is not in this slice')
                : typeof key === 'string' ? lowerThen(readKey(scope, key))(typed(scope, value(scope, v[1])))
                : indexed(value, scope, v[1], key)
        }
        case '<': { return viaL1(value, scope, 'lessThan', numeric, [v[1], v[2]], inOrder(lt)) ?? binary(value, scope, lt, v[1], v[2]) }
        case '<=': { return viaL1(value, scope, 'lessThanOrEqual', numeric, [v[1], v[2]], inOrder(le)) ?? binary(value, scope, le, v[1], v[2]) }
        case '>': { return viaL1(value, scope, 'greaterThan', numeric, [v[1], v[2]], flipped(lt)) ?? swapped(value, scope, lt, v[1], v[2]) }
        case '>=': { return viaL1(value, scope, 'greaterThanOrEqual', numeric, [v[1], v[2]], flipped(le)) ?? swapped(value, scope, le, v[1], v[2]) }
        case '===': { return stringIs(value, scope, v[1], v[2], false) ?? nullishIs(value, scope, v[1], v[2], false) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => okTyped(sameTerm(xs[0], xs[1], ts, false), bool)) ?? same(value, scope, v[1], v[2], false) }
        case '!==': { return stringIs(value, scope, v[1], v[2], true) ?? nullishIs(value, scope, v[1], v[2], true) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => okTyped(sameTerm(xs[0], xs[1], ts, true), bool), not) ?? same(value, scope, v[1], v[2], true) }
        case 'in': {
            // The common runtime's `in` of a key the parser admits: a call of L1's body of the key and the operand.
            const f = l1Of(scope, 'inOperator')
            if (f === null) { return no('in is not in this slice') }
            return lowerThen(/** @type {(xs: readonly Term[]) => _LoweredTerm} */ (xs => boxedCall(scope, f, xs)))(values(value, scope, [v[1], v[2]]))
        }
        case 'tryFold': {
            // The common runtime's fold: a call of L1's body of its four operands, in their order.
            if (!hasFunction(scope, 'l1.tryFold')) { return no('tryFold is not in this slice') }
            return lowerThen(/** @type {(xs: readonly Term[]) => _LoweredTerm} */ (xs => boxedCall(scope, 'l1.tryFold', xs)))(values(value, scope, [v[1], v[2], v[3], v[4]]))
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
    const items = c.direct === true ? [...c.frame, ...f.parameters].map((_, k) => get(`#d${k}`)) : [
        ...c.frame.map((_, k) => g === undefined ? call('Functions', 'frame', [self, n(BigInt(k))]) : call('Containers', 'item', [get('#group'), n(BigInt(g.offset + k))])),
        ...f.parameters.map((_, j) => p !== null ? get(`#a${j}`) : if_(
            lt(n(BigInt(j)), call('Containers', 'length', [args])),
            call('Containers', 'item', [args, n(BigInt(j))]),
            constant('Any', 'undefined'),
        )),
    ]
    const names = items.map((_, k) => `#${k}`)
    const restName = `#${items.length}`
    const params = c.direct === true ? items.map((_, k) => /** @type {const} */ ([`#d${k}`, any])) : codeParams(p)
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
    const t = typeIn(scope, x)
    if (t[0] === 'error') { return t }
    const readOf = (/** @type {Type} */ type) => typeOf({ name, locals: [], functions, imports, constants: [[name, type]], prepared })(constant('self', name))
    const read = readOf(t[1])
    if (read[0] === 'ok') { return ok([name, { type: t[1], value: x[1] }]) }
    // A record that a term could not read: in a program, the object of the heap that the literal is.
    const o = linking(scope) ? objectOfRecord(scope, x[1], t[1]) : null
    if (o === null) { return read }
    /** @type {(ot: Type) => Result<readonly [string, ConstantOf<Term>], string>} */
    const constantOf = ot => mapOk(() => /** @type {const} */ ([name, { type: ot, value: o }]))(readOf(ot))
    return okThen(constantOf)(typeOf(scope.ir)(o))
}

/** A refusal `first` of D1's decisions, and `second`, the one without D1: both, D1's first, or one that is the same both ways. @type {(first: string, second: string) => string} */
const refusedTwice = (first, second) => second === first ? first : `${first}; without D1: ${second}`

/** The names of `xs`, each once, where it is first. @type {(xs: readonly string[]) => readonly string[]} */
const distinct = xs => setValues(fromValues(xs))

/** A name and its function or constant, with the constants and the functions that its term reads and calls. @type {<T extends Fn | ConstantOf<Term>>(entry: readonly [string, T], t: Term) => _Reading<T>} */
const readingOf = (entry, t) => {
    const names = namesOf(t)
    return { entry, reads: distinct(names.flatMap(f => f[0] === 'constant' ? ownName(f) : [])), uses: distinct(names.flatMap(ownName)) }
}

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
    const interfaces = runtime === null ? [] : [...l0, /** @type {const} */ (['Native', native]), /** @type {const} */ (['Arrays', runtime.arrays])]
    // The helpers that L1 has a body for, each with its lifted code and one value that `init` makes.
    /** @type {readonly (readonly [string, Fn])[]} */
    const helpersBound = l1 === null ? [] : boundHelpers.flatMap(id => {
        const bodies = helperBodies(id).map(k => l1.functions.find(([x]) => x === k)?.[1])
        const body = bodies[0]
        return body === undefined || bodies.some(f => f === undefined) ? [] : [/** @type {const} */ ([id, helperCode(id, body, arrayBuilderOf(interfaces), interfaces)])]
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
            ...closures.flatMap(([f, c]) => isStaged(f, c) ? [/** @type {const} */ ([stagedOf(c.code), signature([...c.frame, ...f.parameters].map((_, k) => /** @type {const} */ ([`#d${k}`, any])), any)])] : []),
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
    /** The closures, each with the code of its calls that give every stage at once, where it has one. @type {readonly (readonly [FastFunction, _Closure])[]} */
    const lifted = closures.flatMap(c => [c, ...(isStaged(c[0], c[1]) ? [/** @type {readonly [FastFunction, _Closure]} */ ([c[0], { ...c[1], code: stagedOf(c[1].code), direct: true }])] : [])])
    const closureEntries = fromEntries(lifted.map(c => /** @type {const} */ ([c[1].code, c])))
    // The tasks: each function that the program may reach, then each constant, which only leads to others.
    const names = [...direct.map(([key]) => key), ...lifted.map(([, { code }]) => code)]
    const total = names.length + candidates.length
    // The number of each task by its name, and after them of the code of each helper that L1 has a body for.
    const numbers = fromEntries([...names, ...candidates.map(({ entry: [name] }) => name), ...helpersBound.map(([id]) => helperCodeOf(id))].map((name, k) => /** @type {const} */ ([name, k])))
    /** The numbers of the names that have one. @type {(ofThese: readonly string[]) => readonly number[]} */
    const numbersOf = ofThese => ofThese.flatMap(name => {
        const k = at(name)(numbers)
        return k === null ? [] : [k]
    })
    /** What something read uses and reads, by numbers. @type {(x: _Reading<Fn | ConstantOf<Term>>) => _Numbered} */
    const numbered = ({ uses, reads }) => ({ uses: numbersOf(uses), reads: numbersOf(reads) })
    // The constants that stay whether or not a function reads them.
    const staying = candidates.flatMap(({ entry: [name] }, j) => has(name)(required) ? [names.length + j] : [])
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
            const entry = lifted[Number(k - direct.length)]
            const [made] = functionAt(entry[1].code, c => lowerClosure(c, moduleIn(done))(entry), nothing)
            return made
        }
        /**
         * The module of the functions `reached`, exports first: with the code of each helper that `usesCode` says they
         * use, and the constants that `keptBy` says they and that code read.
         *
         * @type {(reached: readonly _Reading<Fn>[], usesCode: (name: string) => boolean, keptBy: (bound: readonly _Reading<Fn>[]) => readonly _Reading<ConstantOf<Term>>[]) => Split<Result<_Made, string>>}
         */
        const assembled = (reached, usesCode, keptBy) => {
            const bound = helpersBound.flatMap(([id, f]) => usesCode(helperCodeOf(id)) ? [readingFn([helperCodeOf(id), f])] : [])
            const functions = [...reached, ...bound].map(f => f.entry)
            /** @type {Module} */
            const m = { imports: interfaces, constants: keptBy(bound).map(c => c.entry), functions, exports: lowered.map(([key]) => key) }
            if (runtime === null || l1 === null) { return settledAs(ok({ module: literals(m), typing: null, made: functions })) }
            // A program is linked by the steps of the linking chain, in its order (./link/chain).
            // `debug` links every debug variant; `checkedKind` is the Any part's name and also
            // selects the debug heap (checkedPaged, or the counted arena under `paged: false`),
            // since checkedWithFunctions asks Heap.type_of.
            const linking = splitOk(selected => linkedSplit(programSteps(l1, selected, irArrays))(m), settledAs(compose(runtime)))
            /** @type {(linked: Result<Known, string>) => Result<_Made, string>} */
            const ended = ([tag, value]) =>
                // linkBrackets moves export bodies to `bracket.body.*`; refuse under the export's own name.
                tag === 'ok' ? ok({ ...value, made: functions, ...(represented === null ? {} : { d1: represented.stats }) }) : blamed(value, reached)
            return splitThen(linked => settledAs(ended(linked)), linking)
        }
        /**
         * {@link assembled} of what the rounds reach by the numbers of the tasks ([`reachedBy`](./reached/module.f.js)),
         * or `null` where they reach a function that `answers` has not, or has refused, or where a constant refuses:
         * the rounds by names then say why.
         *
         * @type {(answers: _Answers) => Split<Result<_Made, string>> | null}
         */
        const numberedWhole = answers => {
            if (throwing[0] === 'error') { return null }
            const given = names.map((_, k) => {
                const r = answers[Number(k)]
                return r === undefined || r === null || r[0] === 'error' ? null : r[1]
            })
            const found = reachedBy(given.map(r => r === null ? null : numbered(r)), candidates.map(numbered), staying, [lowered.length, direct.length, names.length])
            if (found === null) { return null }
            const reached = [...lowered.map((_, k) => k), ...found.called, ...found.made].map(k => assertNotNullish(given[Number(k)]))
            return assembled(
                reached,
                name => numbersOf([name]).some(found.uses),
                bound => found.kept(bound.flatMap(f => numbersOf(f.reads))).map(c => candidates[Number(c)]))
        }
        /** The module of the functions, of which `answers` has those that the tasks made, each at its number. @type {(answers: _Answers | null) => Split<Result<_Made, string>>} */
        const whole = answers => {
            const quick = answers === null ? null : numberedWhole(answers)
            if (quick !== null) { return quick }
            const given = fromEntries((answers ?? []).flatMap((r, k) => r === undefined || r === null ? [] : [/** @type {const} */ ([names[Number(k)], r])]))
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
            return assembled(reached, name => has(name)(codes), bound => kept([...reached, ...bound]))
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
    /** The tasks that the uses lead to. @type {(uses: readonly string[]) => readonly number[]} */
    const tasksOf = uses => numbersOf(uses).filter(k => k < total)
    const { task, whole } = opened([], null)
    return ok({
        count: total,
        roots: [...lowered.map((_, k) => k), ...staying],
        task: k => {
            if (k >= names.length) { return [null, tasksOf(candidates[Number(k - names.length)].uses)] }
            const r = task(k)
            return [r, r[0] === 'ok' ? tasksOf(r[1].uses) : []]
        },
        whole: answers => splitThen(result => settledAs(orPlain(result)), whole(answers)),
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
    const linkModule = selected => mapOk(/** @type {(k: Known) => Module} */ (({ module }) => module))(linkedBy(aloneSteps(selected))(m))
    const linked = okThen(linkModule)(compose(options))
    return linked[0] === 'error' ? error(withoutBracketBody(linked[1])) : linked
}
