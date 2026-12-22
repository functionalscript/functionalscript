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
 * - **A module is the exported functions that a table names**, each by its
 *   export, and a call of another one, or of itself, is a `call` of `self`.
 *   The lowering reads the module's functions, not its evaluation: nothing
 *   else of the module is read unless a function that it lowers reads it.
 * - **A function that the module does not export is inlined at each
 *   call**, typed by what the call gives, as a function inside a function
 *   is; its captures are what the module's bindings are. One that calls
 *   itself, by its name or through others, is refused.
 * - **Each other definition of the module is a constant**, named for its
 *   place among them, `#c0` first, whose term reads only the constants
 *   before it, as `init` evaluates them in their order
 *   ([L0 design §20](../../../doc/sasha-gil/wasm/l0-design.md#20-a-program-is-one-module-with-an-init-export)).
 *   Its term is lowered as a function's body is, and reads an import itself
 *   where the normalization writes the read there. The module keeps the
 *   constants that the functions read, themselves or through the constants
 *   that they read. A constant of a record is refused, since no global
 *   holds one, and so is a read of a constant before its definition. A
 *   definition of `Math.abs` or `Math.sqrt` is that operator.
 * - **FAST has no types, so the table gives them**: each function's
 *   parameters and result, as a TypeScript signature names and types them.
 *   A `number` is an `f64`, a `boolean` a `bool`, a `bigint` the range that
 *   the table gives it, and a value of unknown kind `any`.
 * - **A program links L1** ([slice 11a](../todo/slices.md)): where the
 *   runtime gives L1's plain stage, every export is lowered, one that the
 *   table does not name of `any` alone, and an operator, a member read,
 *   `?.` and a call of operands that the IR does not take, values of
 *   `any` among them, is a call of L1's body, each float or boolean boxed
 *   as `any`. [`link`](./link/module.f.js#link) merges the bodies that the program reaches
 *   into the module, by their `l1.` names. A function of the module that
 *   calls itself, not last, and that the module does not export is a
 *   function of the IR there, `#h0` first, of `any` alone, which no export
 *   names: its copies, inlined, would never end.
 * - **An import of the L0 view is L0, and one of L1's native rows is
 *   `Native`.** The caller names the runtime, the specifiers of the view
 *   and of the rows, and the module then imports
 *   [the interfaces of L0](../l0/module.f.js) and
 *   [of the rows](../native/module.f.js). JavaScript reads a tag and a
 *   length as numbers, so each is a float here: `kind(v)` is
 *   `float(Any.kind(v))`, and a tag such as `BOOLEAN` is its float.
 *   `undefined` and `null` are Any's constants, which the host makes
 *   ([L0 design §3](../../../doc/sasha-gil/wasm/l0-design.md#3-constants-imported-immutable-globals)).
 *   `asBoolean`, `asNumber`, `asString`, `asArray`, `asObject` and
 *   `asFunction` are casts, to `to_bool`, `to_f64` and the value itself, and
 *   `length(v)` is a `match` of `v`'s kinds, an arm for each module of L0
 *   that has a `length`, and a trap for the kinds that none takes, or a call
 *   where one module takes them all. `unit(s, i)` reads the integer that the
 *   float `i` holds exactly, and traps where it holds none, and so do
 *   `fromUnit`, `substring` and `item` with their numbers. `find(o, k)` is
 *   Containers' `find` as a float, `text(f)` and `join(parts, separator)`
 *   Functions' `text` and Containers' `join`. `same`, `concat` and each
 *   native row cast each argument to the kinds that they take. `fromUnit`,
 *   `concat`, `substring`, `join` and `text` answer a string (or
 *   `undefined`, for `text`) and `item` a value that the caller owns, which
 *   the [lifetime pass](../lifetime/module.f.js) drops: the lowering writes
 *   the plain stage. A call of a function value is L0 `call(f, args)` with
 *   an args array, built by Containers or passed as it is when a single
 *   spread names a known array. `%` of two floats is the row
 *   `numberRemainder`. Any other import is refused, and so is a cast of a
 *   value that never holds its kind, which would always trap.
 * - **A throw is `Functions.throw`** of its value
 *   ([L0 design §13](../../../doc/sasha-gil/wasm/l0-design.md#13-errors-a-throw-traps)),
 *   a term of type `never`, which ends its block as a `return` does, and
 *   the checker types its value as `any`. A read of L1's error table,
 *   `error.k`, is the string literal of its text, which the runtime gives
 *   from the table's own text, so that the module throws what L1 throws.
 * - **An object literal of names and values whose fields are not all
 *   values of `any` is a record**, a product of its keys in their order,
 *   and `r.k` its field. A record stays in its function: the checker
 *   refuses one in a signature. One whose every value is of `any`, with the
 *   runtime, is built by Containers as an object. A spread in an object
 *   literal is refused outside a program; in one, it is L1's
 *   `objectSpread` of its value, as `spreadObject` builds it.
 * - **An array literal is built by Containers**
 *   ([L0 design §8](../../../doc/sasha-gil/wasm/l0-design.md#8-containers-a-builder-handle-then-seal)):
 *   its items first, each lowered where it stands as an argument is, then
 *   `seal` of a `push` of each item, in their order, onto `begin_array` of
 *   their count. Nothing between `begin_array` and `seal` traps or leaves,
 *   so the builder, which is linear, is never left behind. An item is a
 *   value of `any`: a number or a boolean meets it through `from_f64` or
 *   `from_bool`. An array in a module lowered without the runtime is
 *   refused, and so is a spread outside a program; in one, a spread in an
 *   array or in the arguments of a call is L1's `toIterable` of its value,
 *   and Containers' `push_all` pushes its items, as `spreadArray` builds it
 *   ([slice 11c](../todo/slices.md#decisions-for-slice-11-2026-11-20)).
 *   A module lowered over a runtime builds its
 *   arrays in the IR heap instead, through `Arrays`: `array_begin`, `array_push`,
 *   `array_append` and `array_seal`, whose builder is the array's own
 *   owned box, threaded through each push
 *   ([containers.md](../../../doc/sasha-gil/ir/containers.md), choices 3
 *   and 7). The arrays that the lowering makes itself, a call's arguments
 *   and a closure's frame, are the IR heap's too where function values
 *   are, with containers (choice 3; the `functions: false` opt-out went
 *   in S2 of the post-step-7 plan); L1's stay NaNVM's.
 * - **`buildArray(n, s, next, at)` of the L0 view is one loop of
 *   Containers' builder**
 *   ([L0 design §22](../../../doc/sasha-gil/wasm/l0-design.md#22-building-in-one-pass)):
 *   `begin_array` of `n`, which must hold an index exactly, then each round
 *   pushes `at` of the state and, before the last item, steps it by
 *   `next`, and the round after the last seals the builder. The callbacks
 *   are arrow literals, inlined, so no closure is made. A throw inside one
 *   is refused, since it would leave the builder behind; a call there that
 *   fails abandons it, as a trap does. `asArray` is a cast.
 * - **`buildObject` and object literals of values of `any`**: Containers'
 *   `begin_object` / `push_property` / `seal`; arrow callbacks of
 *   `buildObject` inline as `buildArray`'s do; `asObject` is a cast.
 *   Float records stay products. A `{ ...v }` literal of a program copies
 *   what `objectSpread` makes, key by key, with Containers' `key`. By
 *   they build an object of the IR heap through
 *   `Arrays`' `object_begin`, `object_push` and `object_seal`, as arrays
 *   are built there.
 * - **A read of an array at a number key is L1's `get` for that case**:
 *   the item where the key is an index of the array, an integer from `0`
 *   up to its length, and `undefined` where it is anything else. A member
 *   or index of sealed `any` of another kind is a call of the module's
 *   `get` where the signature table names it: `undefined` and `null`
 *   throw, and an object or a string reads by a string. Without `get` in
 *   the table, that read is refused.
 * - **The checker types the terms** that the lowering makes, so that the
 *   operand's type picks the operator where JavaScript has one for two
 *   types: `-x` is `neg` of a float and `0n - x` of an integer, `===` of two
 *   booleans is a `match`, and `Number(x)` is `float` of an integer.
 * - **A binding is a `let`**, of a local named by how many locals of FAST
 *   enclose it: `#0` is the first of a function, and the arms of a `match`
 *   may each have their own. A binding of a local is that local, and a
 *   `let` whose body is only its local is its value.
 * - **A `return` is the body's value in the tail of a function**, and a
 *   `br` to `return` anywhere else.
 * - **A statement that never completes ends its block**: a block or an `if`
 *   whose every path ends in a transfer stands where the block's end
 *   would, and what follows it is never reached.
 * - **A loop is a `loop`**, labelled by how many loops enclose it, `L0`.
 *   Its parameters are locals of the types of their first values, a float
 *   widened to `f64`, in a record too. `continue` is a `br` to it, and
 *   `break` is its value where it ends the loop's body.
 * - **A nonrecursive local function is inlined where it is called.**
 *   In a program a recursive local instead calls through its closure.
 *   Normalized FAST makes a function of each loop and calls it once. Its
 *   parameters stand for the arguments, each lowered where it stands: a
 *   term that does nothing as itself and anything else bound to a local,
 *   in whose scope the arguments after it are lowered. Its captures stand
 *   for what they read where the call stands, and the `return` that ends
 *   its body for its value.
 * - **A definition that only one function reads comes in a block around
 *   that function**, where the normalization puts it: a `const` that only a
 *   loop reads, or an import that only one function of the module reads.
 *   The block's statements stand where the function is defined.
 * - **A cast narrows the rest of its block**
 *   ([definition.md, rule 4](../../../doc/sasha-gil/ir/definition.md#from-normalized-fast-to-the-ir)).
 *   Where the first thing that a definition's value does is a cast of a
 *   local, `asString(a)` say, a `cast` of the local wraps the definition and
 *   the rest of the block, which read it at the cast's kind: `a.string`.
 *
 * The answer is a module for the [checker](../check/module.f.js), which
 * refuses what the IR does not admit, such as a `match` of a float.
 *
 * @module
 *
 * @import { Result } from '../../types/result/types.ts'
 * @import { AstImport } from '../../compiler/ast/types.ts'
 * @import { BindingId, Block, Entry, Function as FastFunction, Item, Loop, Statement, Step, Value } from '../../js/ast/types.ts'
 * @import { Primitive } from '../../media/datajs/types.ts'
 * @import { Providers } from './composition/types.ts'
 * @import { ConstantOf, Fn, LoopParamOf, Module, OpName, Param, Signature, Term, Type } from '../types.ts'
 * @import { ArrayBuilder } from './spread/module.f.js'
 * @import { _Closure, _Context, _LowerRuntime, _Made, _Errors, _FirstCast, _Global, _Import, _Lowered, _Sourced, _LowerBlock, _LowerStatement, _LowerValue, _Meaning, _Part, _Scope, _Tail } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { isAllowedCall } from '../../js/prototype/module.f.js'
import { error, mapOk, ok, okList, okThen } from '../../types/result/module.f.js'
import { guardLate, prepare, typeOf } from '../check/module.f.js'
import { any, array, builder, func, kinds, l0, object, string } from '../l0/module.f.js'
import {
    add, bool, call, cast, codeOf, collect, constant, div, eq, equal, exact, f64, f64c, false_, field, float, fn, get, if_, le, let_, lit, loop, lt,
    make, match, mul, n, ne, neg, next, not, only, product, signature, sub, terms, trap, true_, u,
} from '../module.f.js'
import { native } from '../native/module.f.js'
import { andRow, asAny, bitwiseNotRow, boolean, complementRow, floats, inOrder, isAny, isFloat, numberRow, numeric, orRow, primitive, remainderRow, shiftLeftRow, shiftRightRow, unsignedShiftRightRow, xorRow } from './numbers/module.f.js'
import { records } from '../records/module.f.js'
import { inline as inlineHinted } from '../inline/module.f.js'
import { literals } from './literals/module.f.js'
import { _sourceForOf } from '../../edag/to_fast/source/for_of/module.f.js'
import { represent } from './d1/module.f.js'
import { lengthRead } from './reads/module.f.js'
import { everyLoop, filterLoops, locals as callbackLocals, names as callbackNames } from './callbacks/module.f.js'
import { arrayBuilderOf, arrayBuilt, objectBuilderOf, objectBuilt } from './spread/module.f.js'
import { bindTerm, castCall, getOf, isPure, isSpread, l1Of, linking, pure, refuse, settled, settledDeep, settledParts, standIn, standsFor, values } from './scope/module.f.js'
import { components, compose } from './composition/module.f.js'
import { iface as arraysIface } from '../runtime/containers/module.f.js'
import { link, linkAny, linkBrackets, linkHeap, linkString, linkedName, nameHost, rootConstants, uses } from './link/module.f.js'
import { show } from '../print/module.f.js'
import { fromUnitTerm, localOf, paramsOf, tags, viewFunctions, viewTerm } from './view/module.f.js'
import { lengthOf, logicalChoice } from '../../js/ast/module.f.js'
import { closuresOf, member } from './group/module.f.js'
import { aligned, anyOf, globals, binary, bind, bindAll, boxedFor, boxedParts, boxes, breaks, calleeOf, calling, choiceOf, builtOf, codeParams, fixedCall, fixedOf, madeOf, comparable, completes, condition, count, exceeds, exitTerm, firstCast, framedRecord, holding, indexed, left, local, loopTerm, loose, meaning, nameOf, narrow, objectOfRecord, outlinedCall, padded, pickedOf, readsLocal, recordsIn, same, sameTerm, sequence, spreadBy, spreadObject, spreadRecords, stringIs, unary, unwrapped, viaL1, yieldsNone } from './flow/module.f.js'
import { boundHelpers, boundStatics, helperBodies, helperLength } from './bind/module.f.js'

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

/** @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, c: Value, a: Block, b: Block, tail: _Tail) => Result<Term, string>} */
const choice = (lowerValue, lowerBlock, scope, c, a, b, tail) =>
    choiceOf(lowerValue, scope, c, () => lowerBlock(lowerValue, scope, a, tail), () => lowerBlock(lowerValue, scope, b, tail))

// loops and inlined functions

/**
 * A group that a function defines, at its first member, in a program: the
 * array of its frame, in a local, then each member made of it, each in a
 * local that each read of the member reads, as a value or to call it.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, members: readonly FastFunction[], rest: (scope: _Scope) => Result<Term, string>) => Result<Term, string>}
 */
const defineGroup = (lowerValue, scope, f, members, rest) => {
    // a member's place is in the low 3 bits of its group's 8-aligned address, which `address` answers for it
    if (members.length > 8) { return refuse(scope)(`a group of ${members.length} functions is not in this slice: a group holds at most 8`) }
    const cs = members.map(m => assertNotNullish(scope.closureOf(m)))
    const { ir, depth } = scope
    const names = [`#${depth}`, ...members.map((_, k) => `#${depth + 1 + k}`)]
    /** @type {_Scope} */
    const inner = { ...scope, ir: { ...ir, locals: [...ir.locals, ...names.map((x, k) => /** @type {const} */ ([x, k === 0 ? array : func]))] }, depth: depth + names.length }
    const peers = assertNotNullish(f.group)
    /** The group's frame, then each member made of it, around what follows them. @type {(frame: Term) => Result<Term, string>} */
    const around = frame => mapOk(/** @type {(body: Term) => Term} */ (body => let_(names[0], frame, cs.reduceRight((x, c, k) => let_(names[Number(k + 1)], member(members, k, c.code, get(names[0])), x), body))))(
        rest(peers.reduce((s, b, k) => standsFor(s, b, ['local', names[Number(k + 1)]]), inner)))
    return okThen(around)(lowerValue(scope, ['array', cs.flatMap(c => c.frame.map(({ value: v }) => v))]))
}

/**
 * A function that a function defines, `b`: inlined where it is called. In
 * a program, its value is made where it is defined, in a local that each
 * read of it as a value reads, so that each read is the same function, as
 * in JavaScript, and the `let` is left out where nothing reads it. A
 * recursive local uses the same value for calls. Its lifted code receives
 * that value as #self without adding a cycle to the captured frame.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, b: BindingId, f: readonly ['function', FastFunction], rest: (scope: _Scope) => Result<Term, string>) => Result<Term, string>}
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
    const inner = { ...scope, ir: { ...ir, locals: [...ir.locals, /** @type {const} */ ([name, func])] }, depth: depth + 1 }
    const body = rest(standsFor(inner, b, inlined.self === null ? ['closure', inlined, name] : ['local', name]))
    if (body[0] === 'error') { return body }
    return ok(readsLocal(name)(body[1]) ? let_(name, made[1], body[1]) : body[1])
}

/** @type {(lowerValue: _LowerValue, lowerBlock: _LowerBlock, scope: _Scope, s: Statement, tail: _Tail, rest: (scope: _Scope) => Result<Term, string>) => Result<Term, string>} */
const statement = (lowerValue, lowerBlock, scope, s, tail, rest) => {
    const no = refuse(scope)
    switch (s[0]) {
        case 'define': {
            const [, b, v, kind] = s
            if (kind === 'lazy') { return no('a lazy definition is not in this slice') }
            // A function is inlined where it is called. The statements of the blocks around it stand where it is defined.
            const [around, f] = unwrapped(v)
            if (f instanceof Array && f[0] === 'function') {
                const [, inlined] = f
                return sequence(statement, lowerValue, lowerBlock, scope, around, tail, next => defineFunction(lowerValue, next, b, f, rest))
            }
            const op = staticOf(v)
            if (op !== null) { return rest(standsFor(scope, b, ['op', op])) }
            const bound = boundStaticOf(v)
            if (bound !== null) { return rest(standsFor(scope, b, ['static', bound])) }
            const c = firstCast(scope, v)
            return c instanceof Array ? narrow(scope, c, next => statement(lowerValue, lowerBlock, next, s, tail, rest)) : bind(scope, b, framedRecord(scope, b, lowerValue(scope, v)), rest)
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
                const made = ['rest', results, next => mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => make(xs.map((x, j) => /** @type {const} */ ([`${j}`, x])))))(values(lowerValue, next, results.map(r => /** @type {Value} */ (['ref', r])))), ['value']]
                const x = choiceOf(lowerValue, scope, c, () => lowerBlock(lowerValue, scope, a, made), () => lowerBlock(lowerValue, scope, b, made))
                return x[0] === 'error' ? x : bindTerm(scope, x[1], (next, name) => bindAll(next, results, results.map((_, j) => field(get(name), `${j}`)), rest))
            }
            if (results.length !== 1 || breaks(a) || breaks(b)) {
                // One arm completes, of other than one result or where an arm may break: where it yields, it binds the
                // results and goes on with what follows the `if`, in its tail, and any other exit ends where `tail`
                // says. What follows is lowered once, in the arm that completes.
                /** @type {_Tail} */
                const then = ['rest', results, rest, tail]
                return choiceOf(lowerValue, scope, c, () => lowerBlock(lowerValue, scope, a, then), () => lowerBlock(lowerValue, scope, b, then))
            }
            return bind(scope, results[0], framedRecord(scope, results[0], choice(lowerValue, lowerBlock, scope, c, a, b, ['value'])), rest)
        }
        default: {
            const [, l] = s
            if (l.results.length === 1) { return bind(scope, l.results[0], loopTerm(lowerValue, lowerBlock, scope, l, anyOf), rest) }
            // A loop of any other count of results breaks with a record of their values, which the results then read.
            const x = loopTerm(lowerValue, lowerBlock, scope, l, anyOf)
            return x[0] === 'error' ? x : bindTerm(scope, x[1], (next, name) => bindAll(next, l.results, l.results.map((_, j) => field(get(name), `${j}`)), rest))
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

/** What a parameter stands for where its argument does nothing: the local that the argument reads, or its term. @type {(x: Term) => _Meaning} */
const argument = x => x[0] === 'get' ? ['local', x[1]] : ['term', x]

/**
 * The body of a function that the lowering inlines, applied to terms that
 * do nothing, one for each of its parameters and one more for its rest
 * parameter, which the caller has checked: its parameters stand for them,
 * its captures for what `resolve`
 * makes of them, and the `return` that ends its body for its value.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, xs: readonly Term[], resolve: (v: Value) => Result<_Meaning, string>) => Result<Term, string>}
 */
const inlineTerms = (lowerValue, scope, f, xs, resolve) => {
    const no = refuse(scope)
    const captured = okList(f.captures.map(({ binding, value: v }) => {
        const m = resolve(v)
        return m[0] === 'error' ? no(m[1]) : ok(/** @type {const} */ ([binding, m[1]]))
    }))
    if (captured[0] === 'error') { return captured }
    // A `return` before the end of the body leaves the block around it.
    const returnTo = `#r${scope.depth}`
    const body = block(lowerValue, {
        ...scope,
        ir: { ...scope.ir, labels: [...scope.ir.labels ?? [], [returnTo, ['open']]] },
        bindings: [
            ...scope.bindings,
            ...captured[1],
            ...f.parameters.map((b, j) => /** @type {const} */ ([b, argument(xs[Number(j)])])),
            ...(f.rest === null ? [] : [/** @type {const} */ ([f.rest, argument(xs[Number(f.parameters.length)])])]),
        ],
        inlining: [f, ...scope.inlining],
        returnTo,
    }, f.body, ['return'])
    return okThen(left(scope, returnTo, 'an inlined function whose returns before the end of its body'))(body)
}

/**
 * The arguments of an inlined call, where a program builds a record
 * literal among them as an object: each such object built once, in a
 * local, so that each use of its parameter is the same object, as in
 * JavaScript, and not a new one boxed at each use.
 *
 * @type {(s: _Scope, xs: readonly Term[], next: (s: _Scope, xs: readonly Term[]) => Result<Term, string>) => Result<Term, string>}
 */
const objectsOnce = (s, xs, next) => {
    // Only a program boxes a record as an object, and only a program's inlined calls come here.
    const j = xs.findIndex(x => x[0] === 'make' && objectOfRecord(s, x) !== null)
    if (j < 0) { return next(s, xs) }
    const o = /** @type {Term} */ (objectOfRecord(s, xs[Number(j)]))
    return pure(s, o, (t, r) => objectsOnce(t, [...xs.slice(0, j), r, ...xs.slice(j + 1)], next))
}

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
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction, vs: readonly Value[], resolve: (v: Value) => Result<_Meaning, string>) => Result<Term, string>}
 */
const inline = (lowerValue, scope, f, vs, resolve) => {
    const no = refuse(scope)
    if (f.self !== null || scope.inlining.includes(f)) { return no('a function that calls itself is not in this slice') }
    const p = f.parameters.length
    if (f.rest !== null && !scope.ir.imports.some(([k]) => k === 'Containers')) {
        return no('a rest parameter is an array that Containers builds, which a module lowered without the runtime does not import')
    }
    // A parameter that the call gives no argument for is `undefined`; an
    // argument past the parameters is lowered where it stands, and stands
    // for none of them.
    const given = [...vs, ...f.parameters.slice(vs.length).map(() => undefined)]
    /** The body applied to the arguments `xs`, lowered in `s`. @type {(s: _Scope, xs: readonly Term[]) => Result<Term, string>} */
    const applied = (s, xs) => {
        if (f.rest === null) { return inlineTerms(lowerValue, s, f, xs, resolve) }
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
        return pure(s, rest, (t, r) => inlineTerms(lowerValue, t, f, [...xs.slice(0, p), r], resolve))
    }
    return settled(lowerValue, scope, given, (s, xs) => {
        const plain = applied(s, xs)
        if (plain[0] === 'error' || !linking(s)) { return plain }
        // A record literal, or one among its fields, boxed at more than one use or in a loop, or held whole at more
        // than one, where a later use may box each, is built as its object once instead.
        const twice = xs.some(x => recordsIn(x).some(r => {
            const o = objectOfRecord(s, r)
            return o !== null && (holding(o)(plain[1]) > 1 || holding(r)(plain[1]) > 1)
        }))
        return twice ? objectsOnce(s, xs, applied) : plain
    })
}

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
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => Result<Term, string>}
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
            ir: { ...s.ir, locals: [...s.ir.locals, [b, how.type], [st, state], [i, f64]] },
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, vs: readonly Value[]) => Result<Term, string>}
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
            ir: { ...s.ir, locals: [...s.ir.locals, [b, how.type], [st, state], [i, f64]] },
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, name: string, vs: readonly Value[]) => Result<Term, string>}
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, name: string, vs: readonly Value[]) => Result<Term, string>}
 */
const nativeCall = (lowerValue, scope, name, vs) => {
    const row = native.functions.find(([k]) => k === name)
    return row === undefined ? refuse(scope)(`${name} of L1's native rows is not in this slice`)
        : vs.length !== row[1].params.length ? refuse(scope)(`${name} takes ${count(row[1].params.length, 'argument')}, not ${vs.length}`)
        : castCall(lowerValue, scope, 'Native', name, row[1].params, vs)
}

// records

/**
 * An object literal, as a product of its keys in their order: each entry a
 * key that is a name and its value. A record never leaves its function, so
 * nothing reads it as an object, and the checker refuses a name given
 * twice.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => Result<Term, string>}
 */
const record = (lowerValue, scope, entries) => {
    const fields = okList(entries.map(e => {
        const k = nameOf(e)
        if (k === null) { return refuse(scope)('an entry of an object that is not a name and its value is not in this slice') }
        const x = lowerValue(scope, /** @type {Value} */ (e[2]))
        return x[0] === 'error' ? x : ok(/** @type {const} */ ([k, x[1]]))
    }))
    return fields[0] === 'error' ? fields : ok(make(fields[1]))
}

// spread

/**
 * An array of parts, one or more of them spread, as a program builds one:
 * L1's `toIterable` of each spread, then the builder of each part, in
 * their order, an item by `push` and a spread by one `push_all`, labelled
 * `S` and the depth. The array, a call's arguments too, is the IR heap's
 * where the module imports `Arrays`, as every module lowered over a runtime
 * does (S2 of the post-step-7 plan).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, items: readonly Item<Value>[], what: string) => Result<Term, string>}
 */
const spreadArray = (lowerValue, scope, items, what) => settledParts(lowerValue, scope, items, spreadBy('toIterable'), (s, parts) => {
    const boxed = boxedParts(s, parts, what)
    return boxed[0] === 'error' ? boxed : ok(arrayBuilt(arrayBuilderOf(s.ir.imports), `S${s.depth}`, boxed[1]))
})


/**
 * An object literal built by Containers: each name:value as a
 * `push_property` of a string literal and a value of `any`. Where a value
 * is not of `any`, the literal is a record instead. The choice is made
 * before any `let` binds a field: falling back to a record from inside
 * `settled` would re-lower fields under those binds and shadow their `#n`
 * names. A spread is refused here — see `objectLiteral`.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => Result<Term, string>}
 */
const objectOf = (lowerValue, scope, entries) => {
    // Spread and a missing Containers import are refused or redirected in
    // `objectLiteral` before this runs; here every entry is a name:value.
    const no = refuse(scope)
    const parsed = okList(entries.map(e => {
        const k = nameOf(e)
        if (k === null) { return no('an entry of an object that is not a name and its value is not in this slice') }
        return ok(/** @type {const} */ ([k, /** @type {Value} */ (e[2])]))
    }))
    if (parsed[0] === 'error') { return parsed }
    const named = parsed[1]
    // Peek each field as a sibling term (same scope): decide record vs Containers
    // before `settled` binds any of them.
    const peeked = okList(named.map(([, v]) => lowerValue(scope, v)))
    if (peeked[0] === 'error') { return peeked }
    const typed = okList(peeked[1].map(x => typeOf(scope.ir)(x)))
    if (typed[0] === 'error') { return typed }
    // A record owns no value of `any`: where the literal makes one, such as an array, it is an object, of each other
    // value boxed as `any`, unless one of them is no float or boolean.
    const owns = typed[1].some((t, i) => isAny(t) && !isPure(peeked[1][Number(i)]))
    const boxable = typed[1].every((t, i) => boxes(t, peeked[1][Number(i)]))
    // D1: a literal that must be an object is one, made where it stands.
    const d1 = linking(scope) && scope.represent?.(entries) === 'object'
    if (typed[1].some(t => !isAny(t)) && !((owns || d1) && boxable)) {
        return ok(make(named.map(([k], i) => /** @type {const} */ ([k, peeked[1][Number(i)]]))))
    }
    // Bind each value that does something, at any depth of a record literal among them, before begin/push/seal, so
    // the builder stays linear between those calls. `seal` answers array|object; `begin_object` makes an object
    // alone, so narrow.
    return settled(lowerValue, scope, named.map(([, v]) => v), (s, xs) => {
        const how = objectBuilderOf(s.ir.imports)
        const boxed = okList(xs.map(x => okThen(/** @type {(t: Type) => Result<Term, string>} */ (t => ok(assertNotNullish(asAny(t, x) ?? objectOfRecord(s, x)))))(typeOf(s.ir)(x))))
        return mapOk(/** @type {(ys: readonly Term[]) => Term} */ (ys => how.seal(ys.reduce(
            (b, x, i) => how.put(b, lit(string, named[Number(i)][0]), x),
            how.begin(n(BigInt(ys.length))),
        ), 'object')))(boxed)
    }, settledDeep)
}

/**
 * An object literal: a Containers object where every value is of `any` and
 * the runtime is present, otherwise a record. One that holds a spread is
 * `spreadObject`'s in a program, and refused elsewhere, unless each spread
 * copies fields known where it is lowered (`spreadRecords`).
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, entries: readonly Entry<Value>[]) => Result<Term, string>}
 */
const objectLiteral = (lowerValue, scope, entries) => {
    if (entries.some(e => e[0] === '...')) {
        const plain = spreadRecords(lowerValue, scope, entries)
        if (plain !== null) { return objectLiteral(lowerValue, scope, plain) }
        return linking(scope) ? spreadObject(lowerValue, scope, entries) : refuse(scope)('a spread in an object literal is not in this slice')
    }
    // A computed key: a program builds the object, reading each key before its value.
    if (linking(scope) && entries.some(e => nameOf(e) === null)) { return spreadObject(lowerValue, scope, entries) }
    if (!scope.ir.imports.some(([k]) => k === 'Containers')) { return record(lowerValue, scope, entries) }
    return objectOf(lowerValue, scope, entries)
}

/**
 * A field of a record: of a record that is made where it is read, whose
 * other fields do nothing, the field's own term, so that an inlined
 * function that takes a record reads what its call gives.
 *
 * @type {(x: Term, key: string) => Term}
 */
const fieldOf = (x, key) => {
    const given = x[0] === 'make' && x[1].every(([k, t]) => k === key || isPure(t)) ? x[1].find(([k]) => k === key) : undefined
    return given === undefined ? field(x, key) : given[1]
}

// arrays

/**
 * An array literal, as Containers builds one: its items first, each lowered
 * where it stands as the arguments of a call are, so that each is a term
 * that does nothing, then `seal` of a `push` of each, in their order, onto
 * `begin_array` of their count. Nothing between `begin_array` and `seal`
 * traps or leaves, so the builder, which is linear, is never left behind.
 * An item is a value of `any`, or a float or boolean boxed as one. A
 * spread is `spreadArray`'s in a program, and refused elsewhere.
 *
 * `build`, where given, builds something else of the boxed items.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, items: readonly Item<Value>[], build?: (xs: readonly Term[]) => Term) => Result<Term, string>}
 */
const arrayOf = (lowerValue, scope, items, build) => {
    const no = refuse(scope)
    if (!scope.ir.imports.some(([k]) => k === 'Containers')) { return no('an array is a value that Containers builds, which a module lowered without the runtime does not import') }
    const vs = items.flatMap(item => isSpread(item) ? [] : [item])
    if (vs.length !== items.length) {
        return linking(scope) ? spreadArray(lowerValue, scope, items, 'an item of an array') : no('a spread in an array literal is not in this slice')
    }
    return settled(lowerValue, scope, vs, (s, xs) => {
        // Each item is a term that does nothing, but a pure one, such as a read
        // of a field a record has not, may still not type-check.
        const typed = okList(xs.map(x => typeOf(s.ir)(x)))
        if (typed[0] === 'error') { return typed }
        const boxed = okList(typed[1].map((t, i) => {
            const y = anyOf(s, t, xs[Number(i)])
            return y === null ? no(`an item of an array is a value of any, and item ${i} is ${show(t)}`) : ok(y)
        }))
        if (boxed[0] === 'error') { return boxed }
        const how = arrayBuilderOf(s.ir.imports)
        return ok(build?.(boxed[1]) ?? how.seal(boxed[1].reduce((b, x) => how.put(b, x), how.begin(n(BigInt(boxed[1].length)))), 'array'))
    })
}

/**
 * A call of a function value whose callee `lowered` lowers where it stands,
 * before its arguments: `valueCall`'s, and in a program that links L1, a
 * call of a value of `any` that may be no function is L1's `call`, which
 * throws what JavaScript throws for one.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, lowered: () => Result<Term, string>, callee: Value, items: readonly Item<Value>[]) => Result<Term, string>}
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
        return pure(scope, r[1], (t, f) => {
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
    return pure(scope, r[1], (t, f) => settled(lowerValue, t, plain, (s, xs) => {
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, callee: Value, items: readonly Item<Value>[]) => Result<Term, string>}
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
 * @type {(lowerValue: _LowerValue, s: _Scope, name: string, f: FastFunction, o: Term, held: readonly string[], slow: (s: _Scope, y: Term) => Result<Term, string>) => Result<Term, string> | null}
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
        ir: { ...s.ir, locals: [...s.ir.locals, [a, only(any, 'array')], ...callbackLocals(label, building ? how.type : null)] },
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
    const r = slow({ ...s, ir: { ...s.ir, locals: [...s.ir.locals, [other, only(any, ...rest)]] } }, get(other))
    return mapOk(/** @type {(y: Term) => Term} */ (y => match(o, [[['array'], a, arm], [null, other, y]])))(r)
}

/** The methods that L1 has an operation for, each of the receiver and one argument: `o.name(x)` is `l1.name(o, x)`. @type {readonly string[]} */
const methods = ['charCodeAt', 'at', 'every', 'filter']

/**
 * A call `o.name(...)` of a method in {@link methods}, in a program that
 * links L1. A string or an array takes L1's body of one argument,
 * `undefined` where the call omitted it, extras dropped. Any other
 * receiver calls its own member with the arguments as passed. JavaScript
 * reads `o.name` before the arguments, so a receiver that may be
 * `undefined` or `null` passes `requireObjectCoercible` first where an
 * argument can throw. A record reads and calls its member as any callee.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, name: string, items: readonly Item<Value>[]) => Result<Term, string>}
 */
const methodCall = (lowerValue, scope, receiver, name, items) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(scope, r[1], (s, x) => {
        const t = typeOf(s.ir)(x)
        if (t[0] === 'error') { return t }
        const o = asAny(t[1], x)
        // A binding of no FAST binding stands for the receiver, read once.
        const id = standIn(s)
        if (o === null) { return valueCall(lowerValue, standsFor(s, id, ['term', x]), ['.', ['ref', id], name], items) }
        const held = t[1][0] === 'sealed' ? t[1][3] ?? kinds : []
        const member = l1Of(s, `${name}Method`)
        if (!methods.includes(name)) {
            // Another member function of the specification: L1's body of it, of the receiver and the array of the arguments.
            if (member === null) { return refuse(s)(`the member function ${name} is not in this slice`) }
            const pureArgs = items.every(v => !(v instanceof Array) || v[0] === 'ref' || v[0] === 'function')
            /** @type {(u: _Scope, y: Term) => Result<Term, string>} */
            const apply = (u, y) => mapOk(/** @type {(a: Term) => Term} */ (a => call('self', member, [y, a])))(spreadArray(lowerValue, u, items, 'an argument of a member function'))
            return pureArgs || !held.some(k => k === 'undefined' || k === 'null') ? apply(s, o) : pure(s, call('self', 'l1.requireObjectCoercible', [o]), apply)
        }
        const spreads = items.some(isSpread)
        const given = items.flatMap(item => isSpread(item) ? [] : [item])
        const [v, ...rest] = given
        const quiet = !spreads && given.every(item => !(item instanceof Array) || item[0] === 'ref' || item[0] === 'function') || !held.some(k => k === 'undefined' || k === 'null')
        const body = /** @type {readonly string[]} */ (name === 'at' ? ['array', 'string'] : name === 'charCodeAt' ? ['string'] : ['array'])
        /** The first item of `args`, or `undefined` where the call passed none. @type {(args: Term) => Term} */
        const firstOf = args => if_(lt(n(0n), call('Containers', 'length', [args])), call('Containers', 'item', [args, n(0n)]), constant('Any', 'undefined'))
        /** L1's body of a kind that has it, else the own member with `a` as passed. @type {(w: _Scope, y: Term, a: Term) => Result<Term, string>} */
        const applied = (w, y, a) => {
            const builtin = call('self', `l1.${name}`, [y, firstOf(a)])
            const own = call('self', 'l1.call', [call('self', 'l1.get', [y, lit(string, name)]), a])
            const kindsOf = (/** @type {{ readonly 1: { readonly 3?: readonly string[] } }} */ (typeOf(w.ir)(y)))[1][3] ?? kinds
            return ok(kindsOf.every(k => body.includes(k)) ? builtin
                : kindsOf.some(k => body.includes(k)) ? match(y, [[body, null, builtin], [null, null, own]])
                : own)
        }
        /** The argument, boxed, extras evaluated and dropped, where `y` stands for the receiver. @type {(s: _Scope, y: Term) => Result<Term, string>} */
        const then = (u, y) => {
            if (!spreads && rest.length === 0 && v !== undefined) {
                return settled(lowerValue, u, [v], (w, [a]) => {
                    const at = typeOf(w.ir)(a)
                    if (at[0] === 'error') { return at }
                    const b = asAny(at[1], a)
                    return b === null ? refuse(w)(`the argument of the method ${name} is ${show(at[1])}`) : ok(call('self', `l1.${name}`, [y, b]))
                })
            }
            return okThen(/** @type {(args: Term) => Result<Term, string>} */ (args =>
                pure(u, args, (w, a) => applied(w, y, a))))(spreadArray(lowerValue, u, items, `an argument of the method ${name}`))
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
    const f = scope.ir.functions.find(([k]) => k === name)
    return f === undefined || items.some(isSpread) || (!variadic && f[1].params.length !== items.length) ? null : [name, variadic]
}

/**
 * A call of a static's body, {@link staticBody}: its arguments each boxed
 * as `any`, or for a variadic one an array of them, as L1's variadic
 * operations take them.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, bound: readonly [name: string, variadic: boolean], items: readonly Item<Value>[]) => Result<Term, string>}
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, callee: Value, items: readonly Item<Value>[]) => Result<Term, string>}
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
        case 'closure': { return inline(lowerValue, scope, m[1], vs, local(scope)) }
        case 'module': {
            const t = inline(lowerValue, scope, m[1], vs, scope.module)
            // Past the program's bound, the call is of the function's own IR function, where it has one, not its body inlined.
            const name = scope.outline === undefined || t[0] === 'error' || !exceeds(scope.outline.limitOf(assertNotNullish(entry(scope.ir, 'name'))), t[1]) ? null : scope.outline.nameOf(m[1])
            if (name === null) { return t }
            return okThen(/** @type {(xs: readonly Term[]) => Result<Term, string>} */ (xs => {
                const o = outlinedCall(scope, name, xs, /** @type {Term} */ (t[1]))
                return o === null ? t : ok(o)
            }))(values(lowerValue, scope, vs))
        }
        default: {
            const xs = values(lowerValue, scope, vs)
            if (xs[0] === 'error') { return xs }
            if (m[0] === 'function') { return ok(call('self', m[1], boxedFor(scope, m[1], padded(scope, m[1], xs[1])))) }
            // An operator of the IR takes floats: a static's argument of another type calls the static's body, where L1 has one.
            // Each static that is an operator is bound to a body.
            const name = `l1.${assertNotNullish(boundStatics.find(([id]) => staticOp(id) === m[1]))[1]}`
            const floating = xs[1].every(x => {
                const t = typeOf(scope.ir)(x)
                return t[0] === 'ok' && isFloat(t[1])
            })
            return ok(floating || !scope.ir.functions.some(([k]) => k === name) ? ['op', m[1], xs[1]] : call('self', name, boxedFor(scope, name, xs[1])))
        }
    }
}


/**
 * `a > b` as `lt(b, a)`, and `a >= b` as `le(b, a)`, with `a` still done
 * first: where it is no local or literal it is bound to a local before `b`,
 * since either may trap and a loop may never end.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: (a: Term, b: Term) => Term, a: Value, b: Value) => Result<Term, string>}
 */
const swapped = (lowerValue, scope, f, a, b) => {
    const x = lowerValue(scope, a)
    if (x[0] === 'error') { return x }
    /** `b`, where `s` is the scope, before `y`. @type {(s: _Scope, y: Term) => Result<Term, string>} */
    const before = (s, y) => {
        const r = lowerValue(s, b)
        return r[0] === 'error' ? r : ok(f(r[1], y))
    }
    return isPure(x[1]) ? before(scope, x[1]) : bindTerm(scope, x[1], (s, name) => before(s, get(name)))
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction) => Result<Term, string>}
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, f: FastFunction) => Result<Term, string>}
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
 * @type {(lowerValue: _LowerValue, scope: _Scope, m: _Meaning | null) => Result<Term, string>}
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
        : m[0] === 'function' && m[2] !== null ? ok(constant('self', m[2]))
        : m[0] === 'closure' ? ok(get(m[2]))
        : m[0] === 'module' ? shared(lowerValue, scope, m[1])
        : m[0] === 'static' ? lowerValue(scope, /** @type {Value} */ ([m[1]]))
        : no('a function as a value is not in this slice')
}

/**
 * A read of one of L1's errors, `error.k`: the string literal of its text
 * in the table that the runtime gives, which the module's start function
 * makes once.
 *
 * `key` is `null` for a read that goes on, as a call of the member does.
 *
 * @type {(scope: _Scope, table: _Errors, key: unknown) => Result<Term, string>}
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

/**
 * A member read or a call that goes on by `step`, as the read or call of
 * what it goes on from: `a.b.c` is `(a.b).c` and `o.f(x)` is `(o.f)(x)`,
 * since FunctionalScript has no `this`, and a guarded call `f?.(x)` the
 * guarded call of what it goes on from, with the steps after it. `null`
 * for a step that is asserted, which this slice does not lower.
 *
 * @type {(v: Value, step: Step<Value>) => Value | null}
 */
const unstep = (v, step) => {
    // A guarded call takes the steps after it, which it short-circuits.
    if (step[0] === '|?.()') { return step.length === 2 ? ['?.()', v, step[1]] : ['?.()', v, step[1], step[2]] }
    /** @type {Value | null} */
    const head = step[0] === '|.' ? ['.', v, step[1]] : step[0] === '|()' ? ['()', v, step[1]] : null
    return head === null || step.length === 2 ? head : unstep(head, step[2])
}

/**
 * `o?.k` or `f?.(...)`, and the steps after it, in a program that links
 * L1: `undefined` where `o` is `undefined` or `null`, which short-circuits
 * the whole chain, arguments included, and else what `first` makes of a
 * binding that stands for `o` at its other kinds, named `o.value`, and the
 * steps after it. `o` is read once, where it stands.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, first: (id: BindingId) => Value, step: Step<Value> | null, what: string) => Result<Term, string>}
 */
const guarded = (lowerValue, scope, receiver, first, step, what) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(scope, r[1], (s, x) => {
        const no = refuse(s)
        const t = typeOf(s.ir)(x)
        if (t[0] === 'error') { return t }
        // A float or a boolean is boxed, as JavaScript reads its members.
        const y = asAny(t[1], x)
        if (y === null) { return no(`${what} of ${show(t[1])} is not in this slice`) }
        const ty = t[1]
        const held = ty[0] === 'sealed' ? ty[3] ?? kinds : [isFloat(ty) ? 'number' : 'boolean']
        /** @type {readonly string[]} */
        const nullish = held.filter(k => k === 'undefined' || k === 'null')
        const others = held.filter(k => !nullish.includes(k))
        const undefined_ = constant('Any', 'undefined')
        if (others.length === 0) { return ok(undefined_) }
        // A binding of no FAST binding stands for the receiver where it is no `undefined` or `null`.
        const id = standIn(s)
        const head = first(id)
        const read = step === null ? head : unstep(head, step)
        if (read === null) { return no(`a guarded or asserted step after ${what} is not in this slice`) }
        const base = localOf(x, '?.')
        const binder = `${base}.value`
        if (nullish.length === 0) { return lowerValue(standsFor(s, id, ['term', y]), read) }
        /** @type {_Scope} */
        const narrowed = { ...s, ir: { ...s.ir, locals: [...s.ir.locals, [binder, only(any, ...others)]] } }
        const inner = standsFor(narrowed, id, ['local', binder])
        const body = lowerValue(inner, read)
        return body[0] === 'error' ? body : ok(match(x, [[nullish, null, undefined_], [others, binder, body[1]]]))
    })
}

/**
 * `o.name?.(...)` of a method in {@link methods}, in a program that links
 * L1 and its body of `name`: the method of a receiver whose kind has it
 * (an array's or a string's `at`, a string's `charCodeAt`, an array's
 * `every` and `filter`), which L1's body calls as {@link methodCall}
 * does, and of any other receiver the guarded
 * call of its member `name`, which is `undefined` where the member is
 * `undefined` or `null`. `o` is read once, where it stands.
 *
 * @type {(lowerValue: _LowerValue, scope: _Scope, receiver: Value, name: string, items: readonly Item<Value>[], step: Step<Value> | null) => Result<Term, string>}
 */
const guardedMethod = (lowerValue, scope, receiver, name, items, step) => {
    const r = lowerValue(scope, receiver)
    if (r[0] === 'error') { return r }
    return pure(scope, r[1], (s, x) => {
        // A binding of no FAST binding stands for the receiver.
        const id = standIn(s)
        const inner = standsFor(s, id, ['term', x])
        /** @type {Value} */
        const ref = ['ref', id]
        /** @type {Value} */
        const called = ['()', ['.', ref, name], items]
        // FAST escapes a chain by an asserted call, `(o?.k)(x)`, only right after a guarded read, never after a guarded call.
        const read = step === null ? called : assertNotNullish(unstep(called, step))
        /** @type {Value} */
        const isArray = ['instanceof', ref, 'Array']
        /** @type {Value} */
        const isString = ['===', ['typeof', ref], 'string']
        // Only `at` is both an array's and a string's; `charCodeAt` is a string's alone, `every` and `filter` an array's.
        /** @type {Value} */
        const owns = name === 'at' ? ['||', isArray, isString] : name === 'charCodeAt' ? isString : isArray
        return choiceOf(lowerValue, inner, owns, () => lowerValue(inner, read),
            () => guarded(lowerValue, inner, ['.', ref, name], m => ['()', ['ref', m], items], step, '?.()'))
    })
}

/** `a % b` or a bit operator of two floats, as L1's native row `row`, of the operands lowered in their order. @type {(lowerValue: _LowerValue, op: string, row: string, scope: _Scope, vs: readonly Value[]) => Result<Term, string>} */
const rowOf = (lowerValue, op, row, scope, vs) => {
    const xs = values(lowerValue, scope, vs)
    return xs[0] === 'error' ? xs : numberRow(op, row)(scope, xs[1])
}

/** `~` of one value over L1's native row `numberXor` of it and `-1`, in a module that links no L1. @type {(lowerValue: _LowerValue, scope: _Scope, v: Value) => Result<Term, string>} */
const notRow = (lowerValue, scope, v) => okThen(/** @type {(x: Term) => Result<Term, string>} */ (x => complementRow(scope, [x, lit(f64, -1)])))(lowerValue(scope, v))

/** The lifted code of a helper that a program binds. @type {(id: string) => string} */
const helperCodeOf = id => `#helper.${id}`

/** The module's constant that holds a bound helper's one function value. @type {(id: string) => string} */
const helperValueOf = id => `#helper.${id}.value`

/** The item `j` of a lifted code's `#args`, or `undefined` past its length, as a closure's code reads a parameter. @type {(j: bigint) => Term} */
const argOf = j => {
    const args = get('#args')
    return if_(lt(n(j), call('Containers', 'length', [args])), call('Containers', 'item', [args, n(j)]), constant('Any', 'undefined'))
}

/**
 * The frame of a bound helper's one value: `refMap`'s, the empty map, holds
 * its trie, `undefined`; the others' is empty.
 *
 * @type {(id: string, how: ArrayBuilder) => Term}
 */
const helperFrame = (id, how) => how.seal(id === 'refMap' ? how.put(how.begin(n(1n)), constant('Any', 'undefined')) : how.begin(n(0n)), 'array')

/**
 * The lifted code of a reference map, `refMap`'s value and each map that a
 * call of one makes: a function value whose frame holds the map's trie,
 * whose call reads the key's value with L1's `refMapRead`, and answers it
 * with the map itself where the value is `undefined`, or else with a new
 * map, of this code and the trie that L1's `refMapWrite` makes, which
 * throws for a key that is no reference. Both are made before the answer's
 * builder begins, so nothing between its `begin_array` and `seal` traps or
 * throws. A map's frame holds its trie, which holds its keys, so a key's
 * address is no other key's while the map lives (Sasha, 2026-12-15).
 *
 * @type {(how: ArrayBuilder) => Fn}
 */
const refMapCode = how => {
    const self = get('#self')
    return fn([['#self', func], ['#args', array]], any,
        let_('#root', call('Functions', 'frame', [self, n(0n)]), root =>
            let_('#key', argOf(0n), key =>
                let_('#value', argOf(1n), v =>
                    let_('#old', call('self', 'l1.refMapRead', [root, key]), old =>
                        let_('#map', if_(eq(call('Any', 'kind', [v]), n(0n)), self,
                            call('Functions', 'make_function', [
                                codeOf(helperCodeOf('refMap')),
                                how.seal(how.put(how.begin(n(1n)), call('self', 'l1.refMapWrite', [root, key, v])), 'array'),
                                n(2n),
                                constant('Any', 'undefined'),
                            ])), map =>
                            how.seal(how.put(how.put(how.begin(n(2n)), old), map), 'array')))))))
}

/**
 * The lifted code of a helper or a static that a program binds to L1's
 * function `body` of `params`: each parameter an item of `#args`,
 * `undefined` past its length, as a closure's code reads them, `#args`
 * itself for a variadic static, or the receiver and exactly `start` and
 * `end` as an array for `slice`, and L1's answer, boxed as `any`; `refMap`'s
 * is {@link refMapCode}. The L1 body is the first of {@link helperBodies}.
 *
 * @type {(id: string, body: Signature, how: ArrayBuilder) => Fn}
 */
const helperCode = (id, body, how) => {
    if (id === 'refMap') { return refMapCode(how) }
    const bound = boundStatics.find(([k]) => k === id)
    // `sliceMethod` takes the receiver and exactly `start` and `end` as one
    // array, `undefined` where the call omitted one, as the helper
    // `(s, start, end) => s.slice(start, end)` calls the method; a variadic
    // static takes every argument as one array.
    const args = id === 'slice'
        ? [argOf(0n), how.seal(how.put(how.put(how.begin(n(2n)), argOf(1n)), argOf(2n)), 'array')]
        : bound?.[3] === true ? [get('#args')]
        : body.params.map((_, j) => argOf(BigInt(j)))
    const name = assertNotNullish(helperBodies(id)[0])
    return fn([['#self', func], ['#args', array]], any, assertNotNullish(asAny(body.result, call('self', `l1.${name}`, args))))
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
            const parts = values(value, scope, [v[1], v[2], v[3]])
            if (parts[0] === 'error') { return parts }
            const [left, right] = aligned(scope, parts[1][1], parts[1][2])
            return ok(if_(condition(scope, parts[1][0]), left, right))
        }
        // `&&`, `||` and `??` as the conditional each selects with, the left
        // value named by a stand-in: the right operand is an arm, lowered
        // only where it is selected
        case '&&': case '||': case '??': { return value(scope, ['block', logicalChoice(v[0], v[1], v[2], standIn(scope))]) }
        case '()': { return callTerm(value, scope, v[1], v[2]) }
        case '-': {
            /** @type {(t: Type, x: Term) => Term | null} */
            const negative = (t, x) => t[0] === 'int' ? sub(n(0n), x) : isFloat(t) ? neg(x) : null
            return v.length === 3 ? viaL1(value, scope, 'subtract', numeric, [v[1], v[2]], inOrder(sub)) ?? binary(value, scope, sub, v[1], v[2])
                : viaL1(value, scope, 'negate', numeric, [v[1]], (xs, ts) => pickedOf(scope, '-', ts[0], xs[0], negative)) ?? unary(value, scope, '-', v[1], negative)
        }
        case '+': { return v.length === 3 ? viaL1(value, scope, 'add', numeric, [v[1], v[2]], inOrder(add)) ?? binary(value, scope, add, v[1], v[2]) : no('+ of one operand is not in this slice') }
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
        // `BigInt(x)`: L1's conversion, of the operand boxed.
        case 'BigInt': { return viaL1(value, scope, 'bigInt', null, [v[1]], null) ?? no('BigInt is not in this slice') }
        // `String(x)`, which a template literal writes for each value that it holds.
        // A function that a program makes has no text yet, so its text is refused rather than thrown at run time.
        case 'String': {
            return viaL1(value, scope, 'toString', ts => equal(ts[0], string) || equal(ts[0], func), [v[1]],
                (xs, ts) => equal(ts[0], string) ? ok(xs[0]) : no('the text of a function that a program makes is not in this slice')) ?? no('String is not in this slice')
        }
        case '*': { return viaL1(value, scope, 'multiply', numeric, [v[1], v[2]], inOrder(mul)) ?? binary(value, scope, mul, v[1], v[2]) }
        case '/': { return viaL1(value, scope, 'divide', numeric, [v[1], v[2]], inOrder(div)) ?? binary(value, scope, div, v[1], v[2]) }
        case '%': { return viaL1(value, scope, 'remainder', floats, [v[1], v[2]], remainderRow) ?? rowOf(value, '%', 'numberRemainder', scope, [v[1], v[2]]) }
        case '>>': { return viaL1(value, scope, 'shiftRight', floats, [v[1], v[2]], shiftRightRow) ?? rowOf(value, '>>', 'numberShiftRight', scope, [v[1], v[2]]) }
        case '&': { return viaL1(value, scope, 'bitwiseAnd', floats, [v[1], v[2]], andRow) ?? rowOf(value, '&', 'numberAnd', scope, [v[1], v[2]]) }
        case '|': { return viaL1(value, scope, 'bitwiseOr', floats, [v[1], v[2]], orRow) ?? rowOf(value, '|', 'numberOr', scope, [v[1], v[2]]) }
        case '^': { return viaL1(value, scope, 'bitwiseXor', floats, [v[1], v[2]], xorRow) ?? rowOf(value, '^', 'numberXor', scope, [v[1], v[2]]) }
        case '<<': { return viaL1(value, scope, 'shiftLeft', floats, [v[1], v[2]], shiftLeftRow) ?? rowOf(value, '<<', 'numberShiftLeft', scope, [v[1], v[2]]) }
        case '>>>': { return viaL1(value, scope, 'unsignedShiftRight', floats, [v[1], v[2]], unsignedShiftRightRow) ?? rowOf(value, '>>>', 'numberUnsignedShiftRight', scope, [v[1], v[2]]) }
        case '~': { return viaL1(value, scope, 'bitwiseNot', floats, [v[1]], bitwiseNotRow) ?? notRow(value, scope, v[1]) }
        case '**': { return viaL1(value, scope, 'exponentiate', null, [v[1], v[2]], null) ?? no('** is not in this slice') }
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
            const goes = v.length === 4 && l1Of(scope, 'get') !== null ? unstep(['.', v[1], key], v[3]) : null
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
        case '===': { return stringIs(value, scope, v[1], v[2], false) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => ok(sameTerm(xs[0], xs[1], ts, false))) ?? same(value, scope, v[1], v[2], false) }
        case '!==': { return stringIs(value, scope, v[1], v[2], true) ?? viaL1(value, scope, 'strictEquals', comparable, [v[1], v[2]], (xs, ts) => ok(sameTerm(xs[0], xs[1], ts, true)), not) ?? same(value, scope, v[1], v[2], true) }
        case 'in': {
            // The common runtime's `in` of a key the parser admits: a call of L1's body of the key and the operand.
            const f = l1Of(scope, 'inOperator')
            if (f === null) { return no('in is not in this slice') }
            return mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => call('self', f, boxedFor(scope, f, xs))))(values(value, scope, [v[1], v[2]]))
        }
        case 'tryFold': {
            // The common runtime's fold: a call of L1's body of its four operands, in their order.
            if (!scope.ir.functions.some(([k]) => k === 'l1.tryFold')) { return no('tryFold is not in this slice') }
            return mapOk(/** @type {(xs: readonly Term[]) => Term} */ (xs => call('self', 'l1.tryFold', boxedFor(scope, 'l1.tryFold', xs))))(values(value, scope, [v[1], v[2], v[3], v[4]]))
        }
        default: {
            if (!boundHelpers.includes(v[0])) { return no(`${v[0]} is not in this slice`) }
            // The language's helper or static as a value: the module's one function value of L1's body.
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
 * @type {(context: _Context, capture: (b: BindingId) => Result<_Meaning, string>) => (entry: readonly [string, FastFunction, Signature]) => Result<readonly [string, Fn], string>}
 */
const lowerFn = ({ functions, imports, constants, prepared, closureOf, functionOf, framed, outline, represent }, capture) => ([name, f, { params, result }]) => {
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
    const body = block(value, { ir: { name, locals: params, result, functions, imports, constants, prepared }, bindings, outer: outside, imported: outside, depth: 0, loops: [], inlining: [], building: [], module, closureOf, framed, outline, represent }, f.body, ['return'])
    return body[0] === 'error' ? body : ok([name, fn(params, result, body[1])])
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
 * @type {(context: _Context, module: (v: Value) => Result<_Meaning, string>) => (entry: readonly [FastFunction, _Closure]) => Result<readonly [string, Fn], string>}
 */
const lowerClosure = ({ functions, imports, constants, prepared, closureOf, framed, outline, represent }, module) => ([f, c]) => {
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
    const body = block(value, { ir, bindings, outer: outside, imported: outside, depth, loops: [], inlining: [], building: [], module, closureOf, framed, outline, represent }, f.body, ['return'])
    if (body[0] === 'error') { return body }
    const inner = f.rest === null ? body[1] : let_(restName, restOf(arrayBuilderOf(imports), args, f.parameters.length), body[1])
    const lets = items.reduceRight((x, t, k) => let_(names[Number(k)], t, x), inner)
    return ok([c.code, fn(params, any, g === undefined ? lets : cast(array, call('Functions', 'frame', [self, n(0n)]), '#group', lets))])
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
const lowerConstant = ({ functions, imports, constants, prepared, closureOf }, capture, importOf) => (name, v) => {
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
    }
    const x = value(scope, v)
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


/** The module's own constants that a term reads. @type {(t: Term) => readonly string[]} */
const reads = collect(t => t[0] === 'constant' && t[1] === 'self' ? [t[2]] : [])

/** The types of the constants that the lowering made. @type {(done: readonly _Lowered[]) => _Context['constants']} */
const typesOf = done => done.flatMap(([, r]) => r[0] === 'ok' ? [/** @type {const} */ ([r[1][0], r[1][1].type])] : [])

/**
 * What a read of a constant stands for: its term, which borrows it, or why
 * the lowering refused it. The normalization defines a constant before
 * anything that reads it.
 *
 * @type {(made: Result<readonly [string, ConstantOf<Term>], string> | undefined) => Result<_Meaning, string>}
 */
const ofConstant = made => made === undefined ? error('a constant that is read before its definition is not in this slice')
    : made[0] === 'error' ? made
    : ok(['term', constant('self', made[1][0])])

/**
 * The constants that the module keeps, those after `c` first, and what
 * they and the functions read: `c` is kept where one of them reads it.
 *
 * @type {(state: readonly [readonly (readonly [string, ConstantOf<Term>])[], readonly string[]], c: readonly [string, ConstantOf<Term>]) => readonly [readonly (readonly [string, ConstantOf<Term>])[], readonly string[]]}
 */
const keep = ([later, needed], c) => needed.includes(c[0]) ? [[c, ...later], [...needed, ...reads(c[1].value)]] : [later, needed]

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
 * order that they are reached. A closure that `prior` holds, lowered by an
 * earlier round, is taken from it rather than lowered again: lowering one
 * reads nothing that a round changes.
 *
 * @type {(lowerClosure: (entry: readonly [FastFunction, _Closure]) => Result<readonly [string, Fn], string>, closures: readonly (readonly [FastFunction, _Closure])[], todo: readonly string[], prior: readonly (readonly [string, Fn])[]) => Result<readonly (readonly [string, Fn])[], string>}
 */
const madeClosures = (lowerClosure, closures, todo, prior) => {
    let left = todo
    /** @type {readonly (readonly [string, Fn])[]} */
    let made = []
    while (left.length > 0) {
        const [name, ...rest] = left
        left = rest
        const c = closures.find(([, { code }]) => code === name)
        if (c !== undefined && !made.some(([k]) => k === name)) {
            const earlier = prior.find(([k]) => k === name)
            const lowered = earlier !== undefined ? ok(earlier) : lowerClosure(c)
            if (lowered[0] === 'error') { return lowered }
            made = [...made, lowered[1]]
            left = [...left, ...uses(lowered[1][1].body)]
        }
    }
    return ok(made)
}

/**
 * Drop every `bracket.body.` prefix so a refusal names the user's export,
 * not the body that {@link linkBrackets} moved aside for the entry that
 * brackets the Heap.
 *
 * @type {(s: string) => string}
 */
const withoutBracketBody = s => s.split('bracket.body.').join('')

/** Rename a linked program's host imports in the successful result. */
const nameHostOk = okThen(/** @type {(p: Module) => Result<Module, string>} */ (p => ok(nameHost(p))))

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
 * those that the functions read, themselves or through the constants that
 * they read, in their order.
 *
 * `avoided` names what a lowering before this one refused: an IR function
 * of `#o` that it could not make, of `any` alone, whose calls each keep the
 * body inlined; and a unit that D1's decisions refused (an export, a helper
 * or a closure's code, which `blamed` adds), which is lowered again without
 * D1, by the lowering's own rules.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime: _LowerRuntime, avoided: readonly string[]) => (fast: Block, imports?: readonly AstImport[]) => Result<_Made, string>}
 */
const lowerAvoiding = (signatures, runtime, avoided) => ({ statements, exit }, imports = []) => {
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
    const [defined, importOf] = globals(source, imports, [...statements, ...entries[1].flatMap(([, ss]) => ss)], specialOf)
    /** @type {(b: BindingId) => _Global | undefined} */
    const globalOf = b => defined.find(([x]) => x === b)?.[1]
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
    const shared = lowered.find(([, , , b], k) => b !== null && lowered.findIndex(([, , , x]) => x === b) !== k)
    if (shared !== undefined) {
        return error(`${shared[0]} exports the same function as ${lowered.find(([, , , b]) => b === shared[3])?.[0]}`)
    }
    // In a program, a function of the module that calls itself and that it does not export is a function of the IR, `#h0` first, of `any` alone: its copies would never end.
    /** @type {readonly (readonly [string, FastFunction, Signature, BindingId | null])[]} */
    const helpers = l1 === null ? [] : defined
        .flatMap(([b, g]) => g[0] === 'function' && g[1].self !== null && !lowered.some(([, , , x]) => x === b) ? [/** @type {const} */ ([b, g[1]])] : [])
        .map(([b, f], k) => /** @type {const} */ ([`#h${k}`, f, untyped(f), b]))
    const own = [...lowered, ...helpers]
    const unexported = defined.flatMap(([, g]) => g[0] === 'function' ? [g[1]] : [])
    // In a program with a bound on inlining, each other function of the module that it does not export may be a function of the IR, `#o0` first, of `any` alone, called where its body inlined would pass the bound.
    const limit = l1 === null ? undefined : runtime?.inlineLimit
    /** @type {readonly (readonly [string, FastFunction, Signature, BindingId | null])[]} */
    const outlines = limit === undefined ? [] : defined
        .flatMap(([b, g]) => g[0] === 'function' && g[1].self === null && g[1].rest === null && g[1].group === undefined && !own.some(([, , , x]) => x === b) ? [/** @type {const} */ ([b, g[1]])] : [])
        .map(([b, f], k) => /** @type {const} */ ([`#o${k}`, f, untyped(f), b]))
        .filter(([key]) => !avoided.includes(key))
    const limitOf = typeof limit === 'number' ? () => limit : limit
    const outline = limitOf === undefined ? {} : { outline: { limitOf, nameOf: /** @type {(f: FastFunction) => string | null} */ (f => outlines.find(([, g]) => g === f)?.[0] ?? null) } }
    const tops = [...lowered.map(([, f]) => f), ...unexported]
    // A program makes its functions of FAST as values, each of its lifted code.
    const closures = l1 === null ? [] : closuresOf(tops, unexported, [statements, entries[1]])
    const framedOnes = closures.flatMap(([, { frame }]) => frame.map(({ value: v }) => /** @type {readonly ['ref', BindingId]} */ (v)[1]))
    /** @type {(f: FastFunction) => _Closure | null} */
    const closureOf = f => closures.find(([g]) => g === f)?.[1] ?? null
    const interfaces = runtime === null ? [] : [...l0, /** @type {const} */ (['Native', native]), /** @type {const} */ (['Arrays', arraysIface])]
    // The helpers that L1 has a body for, each with its lifted code and one value that `init` makes.
    /** @type {readonly (readonly [string, Fn])[]} */
    const helpersBound = l1 === null ? [] : boundHelpers.flatMap(id => {
        const bodies = helperBodies(id).map(k => l1.functions.find(([x]) => x === k)?.[1])
        const body = bodies[0]
        return body === undefined || bodies.some(f => f === undefined) ? [] : [/** @type {const} */ ([id, helperCode(id, body, arrayBuilderOf(interfaces))])]
    })
    // A recursive module helper has both a direct call target and a single
    // shared function value. Export signatures and recursive groups do not.
    /** @type {_Context['functionOf']} */
    const functionOf = (name, f) => {
        const helper = f.group === undefined && helpers.some(([k, g]) => k === name && g === f)
        return ['function', name, helper ? assertNotNullish(closureOf(f)).shared : null]
    }
    /** A member of a group of the module: the constant that holds its one value. @type {(f: FastFunction) => Result<_Meaning, string>} */
    const groupMember = f => ok(['term', constant('self', assertNotNullish(assertNotNullish(closureOf(f)).shared))])
    /**
     * What a term that the lowering makes reads where it reads `b`, once it
     * has made the constants in `done`: a function, which it calls or
     * inlines, a name of an import, or a constant.
     *
     * @type {(done: readonly _Lowered[]) => (b: BindingId) => Result<_Meaning, string>}
     */
    const captureIn = done => b => {
        const mine = own.find(([, , , x]) => x === b)
        const g = globalOf(b)
        const exported = all.find(([, v]) => v instanceof Array && v[0] === 'ref' && v[1] === b)
        return mine !== undefined ? ok(functionOf(mine[0], mine[1]))
            : g === undefined || g[0] === 'args' ? error("a capture of the module's imports is not in this slice")
            : g[0] === 'refused' ? error(g[1])
            : g[0] === 'constant' ? ofConstant(done.find(([x]) => x === b)?.[1])
            : g[0] !== 'function' ? ok(g)
            : exported !== undefined ? error(`${exported[0]} has no signature`)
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
    /** @type {(done: readonly _Lowered[]) => (v: Value) => Result<_Meaning, string>} */
    const moduleIn = done => ofModule(interfaces, captureIn(done))
    const ir = {
        functions: [
            ...[...own, ...outlines].map(([key, , s]) => /** @type {const} */ ([key, s])),
            ...(l1 === null ? [] : l1.functions.map(([k, f]) => /** @type {const} */ ([linkedName(k), signature(f.params, f.result)]))),
            ...closures.map(([f, { code, group }]) => /** @type {const} */ ([code, signature(codeParams(fixedOf(interfaces, f, group)), any)])),
            ...helpersBound.map(([id]) => /** @type {const} */ ([helperCodeOf(id), signature([['#self', func], ['#args', array]], any)])),
        ],
        imports: interfaces,
        closureOf, functionOf,
        /** @type {(b: BindingId) => boolean} */
        framed: b => framedOnes.includes(b),
        ...outline,
        ...(represented === null ? {} : { represent: represented.of }),
    }
    // The empty frame of each such value below is the IR heap's where function values are (no-Rust 7b2,
    // host-boundary-inventory.md finding 7), so `init` asks NaNVM for nothing.
    const frames = arrayBuilderOf(interfaces)
    /** The constants that the lowering made, and the next, which reads those. @type {(done: readonly _Lowered[], definition: readonly [BindingId, Value], k: number) => readonly _Lowered[]} */
    // Each function of the module that it does not export has one value, a constant that `init` makes, where a term reads it.
    /** @type {readonly (readonly [string, ConstantOf<Term>])[]} */
    const sharedConstants = closures.flatMap(([f, { code, shared: name, group }]) => name === null ? [] : [/** @type {const} */ ([name, {
        type: func,
        value: madeOf(fixedOf(interfaces, f, group), codeOf(code), frames.seal(frames.begin(n(0n)), 'array'), n(BigInt(lengthOf(f)))),
    }])])
    const helperConstants = helpersBound.map(([id]) => /** @type {const} */ ([helperValueOf(id), {
        type: func,
        value: call('Functions', 'make_function', [codeOf(helperCodeOf(id)), helperFrame(id, frames), n(helperLength(id)), constant('Any', 'undefined')]),
    }]))
    /** @type {_Context['constants']} */
    const sharedTypes = [...sharedConstants, ...helperConstants].map(([name, { type }]) => /** @type {const} */ ([name, type]))
    // The checker's view of the functions and imports, made once; each constant adds its prefix of constants.
    const modular = prepare(ir.functions, ir.imports, [])
    /** The constants that the lowering made, and the next, which reads those. @type {(done: readonly _Lowered[], definition: readonly [BindingId, Value], k: number) => readonly _Lowered[]} */
    const addConstant = (done, [b, v], k) => {
        /** @type {_Context['constants']} */
        const constants = [...sharedTypes, ...typesOf(done)]
        return [...done, [b, lowerConstant({ ...ir, constants, prepared: prepare(ir.functions, ir.imports, constants, modular) }, captureIn(done), importOf)(`#c${k}`, v)]]
    }
    const done = defined.flatMap(([b, g]) => g[0] === 'constant' ? [/** @type {const} */ ([b, g[1]])] : []).reduce(addConstant, [])
    const capture = captureIn(done)
    /** @type {_Context['constants']} */
    const types = [...sharedTypes, ...typesOf(done)]
    // The checker's view for every term that the functions' lowering types.
    const context = { ...ir, constants: types, prepared: prepare(ir.functions, ir.imports, types, modular) }
    // D1's relaxed decisions first, which keep more products; a unit that the lowering refuses so takes the strict ones.
    const relaxedContext = represented === null ? context : { ...context, represent: represented.relaxed }
    /** @type {(key: string, lowering: (c: typeof context) => Result<readonly [string, Fn], string>) => Result<readonly [string, Fn], string>} */
    const firstOk = (key, lowering) => {
        if (avoided.includes(key)) { return lowering({ ...context, represent: noObjects }) }
        const r = lowering(relaxedContext)
        return r[0] === 'ok' ? r : lowering(context)
    }
    // A body that lowers or checks only with the types of its arguments, which `any` alone loses (such as
    // `[Math.sqrt(x)]`), stays inlined: lower again without the IR function that the refusal names.
    // A unit (an export, a helper or a lifted closure) that D1's decisions refuse takes the rules without D1, which D1 only adds objects to: an object
    // that another unit's context asks of a literal may take a type away from this unit's (a field's f64 read as `any`).
    /** @type {(refusal: string, otherwise: () => Result<_Made, string>) => Result<_Made, string>} */
    const blamed = (refusal, otherwise) => {
        const key = withoutBracketBody(refusal).split(':')[0]
        const again = () => lowerAvoiding(signatures, runtime, [...avoided, key])({ statements, exit }, imports)
        if (outlines.some(([k]) => k === key)) { return again() }
        if (represented === null || avoided.includes(key) || !([...lowered, ...helpers].some(([k]) => k === key) || closures.some(([, c]) => c.code === key))) { return otherwise() }
        // A refusal without D1 too names both, D1's first.
        const second = again()
        const first = withoutBracketBody(refusal)
        return second[0] === 'ok' || second[1] === first ? second : error(`${first}; without D1: ${second[1]}`)
    }
    /** A function that an earlier lowering made, where `reuse` keeps it, else lowered again. @type {(name: string, again: () => Result<readonly [string, Fn], string>) => Result<readonly [string, Fn], string>} */
    const reused = (name, again) => {
        const earlier = runtime?.reuse?.(name)
        return earlier === undefined ? again() : ok([name, earlier])
    }
    const functions = okList(lowered.map(([key, f, s]) => reused(key, () => firstOk(key, c => lowerFn(c, capture)([key, f, s])))))
    if (functions[0] === 'error') { return blamed(functions[1], () => functions) }
    /** @type {(entry: readonly [FastFunction, _Closure]) => Result<readonly [string, Fn], string>} */
    const lowerOne = entry => reused(entry[1].code, () => firstOk(entry[1].code, c => lowerClosure(c, moduleIn(done))(entry)))
    const candidates = [...sharedConstants, ...helperConstants, ...done.flatMap(([, r]) => r[0] === 'ok' ? [r[1]] : [])]
    // The constants that the functions read keep the code of the closures that they make, whose code may read more,
    // and the functions of the module that call themselves are lowered once something reached calls them.
    /** @type {readonly (readonly [string, Fn])[]} */
    let made = []
    /** @type {readonly (readonly [string, Fn])[]} */
    let called = []
    let growing = true
    while (growing) {
        const before = called
        const reached = [...functions[1], ...before, ...made]
        const [kept] = candidates.reduceRight(keep, [[], reached.flatMap(([, f]) => reads(f.body))])
        const used = [...reached.flatMap(([, f]) => uses(f.body)), ...kept.flatMap(([, c]) => uses(c.value))]
        const wanted = okList([...helpers, ...outlines].filter(([k]) => used.includes(k) && !before.some(([h]) => h === k)).map(([key, f, s]) => reused(key, () => firstOk(key, c => lowerFn(c, capture)([key, f, s])))))
        if (wanted[0] === 'error') { return blamed(wanted[1], () => wanted) }
        const next = madeClosures(lowerOne, closures, used, made)
        if (next[0] === 'error') { return blamed(next[1], () => next) }
        growing = next[1].length > made.length || wanted[1].length > 0
        made = next[1]
        called = [...called, ...wanted[1]]
    }
    const reachedFns = /** @type {const} */ ([...functions[1], ...called, ...made])
    const [kept] = candidates.reduceRight(keep, [[], reachedFns.flatMap(([, f]) => reads(f.body))])
    const reachedCodes = /** @type {const} */ ([...reachedFns.flatMap(([, f]) => uses(f.body)), ...kept.flatMap(([, c]) => uses(c.value))])
    const everything = [...reachedFns, ...helpersBound.flatMap(([id, f]) => reachedCodes.includes(helperCodeOf(id)) ? [/** @type {const} */ ([helperCodeOf(id), f])] : [])]
    const [constants] = candidates.reduceRight(keep, [[], everything.flatMap(([, f]) => reads(f.body))])
    /** @type {Module} */
    const m = { imports: interfaces, constants, functions: everything, exports: lowered.map(([key]) => key) }
    if (runtime === null || l1 === null) { return ok({ module: literals(m), made: everything }) }
    // a program: L1's bodies linked in, then the objects that it only reads back split, then its boxed numbers made once (still as Any.from_f64), then each constant that may hold a long IR string rooted at init (H4e), then Any's module that holds function values so scalar ops and the IR heap's values are local, then String's heap path (length/unit/concat/substring), then the Heap (paged, or the arenas under `paged: false`; the debug variant under debug / checkedKind), then each entry that a host calls bracketed with the Heap's enter and leave (L3), then the calls that a hint asks for inlined
    // `debug` links every debug variant; `checkedKind` is the Any part's name and also
    // selects the debug heap (checkedPaged, or the counted arena under `paged: false`),
    // since checkedWithFunctions asks Heap.type_of.
    /** @type {(selected: Providers) => Result<Module, string>} */
    const linkProgram = selected => nameHostOk(okThen(inlineHinted)(okThen(guardLate)(okThen(linkBrackets)(okThen(linkHeap(selected.heap))(okThen(linkString(selected.string))(okThen(linkAny(selected.any))(okThen(p => rootConstants(p, irArrays))(mapOk(x => literals(records('l1.get')(x)))(link(l1)(m))))))))))
    const linked = okThen(linkProgram)(compose(components(runtime)))
    // linkBrackets moves export bodies to `bracket.body.*`; refuse under the export's own name.
    if (linked[0] === 'ok') { return ok({ module: linked[1], made: everything, ...(represented === null ? {} : { d1: represented.stats }) }) }
    return blamed(linked[1], () => error(withoutBracketBody(linked[1])))
}

/**
 * {@link lowerAvoiding} with no IR function of `#o` avoided, over the FAST
 * whose source `for…of` folds are loops again: the source writer's
 * recovery ([`_sourceForOf`](../../edag/to_fast/source/for_of/module.f.js))
 * turns each `tryFold` of the compiler's canonical shape into a loop over
 * the items by index, which lowers with no call of L1's `tryFold`, no
 * callback and no array for each item
 * ([for-of-arrays.md](../../../doc/sasha-gil/ir/for-of-arrays.md)). A
 * fold it does not recover stays a call of L1's `tryFold`.
 *
 * @type {(signatures: Readonly<Record<string, Signature>>, runtime?: _LowerRuntime) => (fast: Block, imports?: readonly AstImport[]) => Result<_Made, string>}
 */
export const lowerMade = (signatures, runtime = null) => (fast, imports = []) => lowerAvoiding(signatures, runtime, [])(_sourceForOf(fast), imports)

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
    const linkModule = selected => nameHostOk(okThen(inlineHinted)(okThen(linkBrackets)(okThen(linkHeap(selected.heap))(okThen(linkString(selected.string))(okThen(linkAny(selected.any))(rootConstants(m, true)))))))
    const linked = okThen(linkModule)(compose(components(options)))
    return linked[0] === 'error' ? error(withoutBracketBody(linked[1])) : linked
}
