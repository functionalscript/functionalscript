/**
 * Proofs of [the number paths](./module.f.js): the type predicates, the
 * depth after a term's locals, and each way `numberPath` answers.
 *
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Param, Term, Type } from '../../types.ts'
 * @import { _LoweredTerm, _Scope } from '../types.ts'
 */

import { assertEq, assertNotNullish, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { error, ok } from '../../../types/result/module.f.js'
import { any, l0, string } from '../../l0/module.f.js'
import { native as rows } from '../../native/module.f.js'
import { add, bool, call, constant, eq, f64, f64c, false_, get, if_, int, let_, lit, loop, lt, match, n, only, sealed, sub, trap, true_, u } from '../../module.f.js'
import { pure } from '../scope/module.f.js'
import {
    arithmetic, asAny, boolean, depthAfter, floats, inOrder, isAny, isFloat, numberOps, numbered, numberPath, numberRow, numeric, primitive, remainderRow, shiftRightRow, andRow, shiftLeftRow, bitwiseNotRow,
} from './module.f.js'
import { withoutType } from '../scope/module.f.js'

/** A scope of the lowering at a depth, with locals of these types. @type {(depth: number, locals: readonly Param[]) => _Scope} */
const scopeOf = (depth, locals) => ({
    ir: { name: 'f', locals, functions: [], imports: l0 },
    bindings: [],
    outer: () => null,
    imported: () => null,
    depth,
    loops: [],
    inlining: [],
    building: [],
    module: () => error('no module'),
    closureOf: () => null,
})

/** Each operand as it stands, as an operand that does nothing would be. @type {(scope: _Scope, x: Term, rest: (scope: _Scope, y: Term) => _LoweredTerm) => _LoweredTerm} */
const asIs = (scope, x, rest) => rest(scope, x)

/** The IR's operator of two operands, as `native` gives it. @type {(f: (a: Term, b: Term) => Term) => (xs: readonly Term[]) => Result<Term, string>} */
const native = f => xs => ok(f(xs[0], xs[1]))

/** L1's call of the operands. @type {(ys: readonly Term[]) => Term} */
const slow = ys => call('self', 'l1.add', ys)

/** The match of an operand of `any` at local `#k`, its number at `#k+1`. @type {(y: Term, k: number, then: Term, ys: readonly Term[]) => Term} */
const matchOf = (y, k, then, ys) => match(y, [
    [['number'], `#${k}`, let_(`#${k + 1}`, call('Any', 'to_f64', [get(`#${k}`)]), then)],
    [null, null, slow(ys)],
])

export const proof = {
    // A value of `any` is itself, a float or a boolean is boxed, and an integer is not.
    asAny: () => {
        assertStructurallySame(asAny(any, get('v')), get('v'))
        assertStructurallySame(asAny(f64c, get('x')), call('Any', 'from_f64', [get('x')]))
        assertStructurallySame(asAny(bool, get('b')), call('Any', 'from_bool', [get('b')]))
        assertEq(asAny(u(8), get('i')), null)
        // An integer literal is the bigint that L1's native row makes of its text, and so is a read of a local of the
        // type, once its `let` has answered. A read of a constant stays, as the test of an `if` of two such arms, so
        // the constant, and with it an `init` that may throw, is kept.
        assertStructurallySame(asAny(int(3n, 3n), n(3n)), call('Native', 'stringToBigInt', [lit(string, '3')]))
        assertStructurallySame(asAny(int(3n, 3n), constant('self', 'k')),
            if_(eq(constant('self', 'k'), n(3n)), call('Native', 'stringToBigInt', [lit(string, '3')]), call('Native', 'stringToBigInt', [lit(string, '3')])))
        assertStructurallySame(asAny(int(3n, 3n), get('k')), call('Native', 'stringToBigInt', [lit(string, '3')]))
        assertEq(asAny(int(3n, 3n), call('self', 'g', [])), null)
        // A `let` and a `match` are boxed where they answer, and not where an arm is neither a literal nor a read.
        assertStructurallySame(asAny(int(3n, 3n), let_('x', get('a'), n(3n))), let_('x', get('a'), call('Native', 'stringToBigInt', [lit(string, '3')])))
        assertStructurallySame(asAny(int(3n, 3n), match(get('b'), [[['true'], null, n(3n)], [['false'], null, n(3n)]])),
            match(get('b'), [[['true'], null, call('Native', 'stringToBigInt', [lit(string, '3')])], [['false'], null, call('Native', 'stringToBigInt', [lit(string, '3')])]]))
        assertEq(asAny(int(3n, 3n), match(get('b'), [[['true'], null, n(3n)], [['false'], null, call('self', 'g', [])]])), null)
        assertEq(asAny(int(3n, 3n), let_('x', get('a'), call('self', 'g', []))), null)
    },
    // Each kind of primitive, and those that need the runtime, refused without it.
    primitive: () => {
        assertStructurallySame(assertOk(withoutType(primitive([], 1.5))), lit(f64c, 1.5))
        assertStructurallySame(assertOk(withoutType(primitive([], 3n))), n(3n))
        // A bigint that no word holds is L1's native row of its text, where the module imports the rows.
        assertStructurallySame(assertOk(withoutType(primitive([], 2n ** 64n))), n(2n ** 64n))
        assertStructurallySame(assertOk(withoutType(primitive([...l0, ['Native', rows]], 2n ** 64n))), call('Native', 'stringToBigInt', [lit(string, '18446744073709551616')]))
        assertStructurallySame(assertOk(withoutType(primitive([], true))), true_)
        assertStructurallySame(assertOk(withoutType(primitive([], false))), false_)
        assertStructurallySame(assertOk(withoutType(primitive(l0, 'x'))), lit(string, 'x'))
        assertStructurallySame(assertOk(withoutType(primitive(l0, null))), constant('Any', 'null'))
        assertStructurallySame(assertOk(withoutType(primitive(l0, undefined))), constant('Any', 'undefined'))
        assertEq(primitive([], 'x')[0], 'error')
        assertEq(primitive([], null)[1], 'null is a constant of Any, which a module lowered without the runtime does not import')
    },
    // Which operands an operator of the IR takes.
    operands: () => {
        assertEq(numeric([f64, f64c]), true)
        assertEq(numeric([u(8), u(8)]), true)
        assertEq(numeric([u(8), f64]), false)
        assertEq(boolean([bool, bool]), true)
        assertEq(boolean([bool, f64]), false)
        assertEq(floats([f64, f64c]), true)
        assertEq(floats([u(8)]), false)
        assertEq(arithmetic([f64, f64c]), true)
        assertEq(arithmetic([u(8), int(1n, 1n)]), true)
        assertEq(arithmetic([int(1n, 1n), int(2n, 2n)]), false)
        assertEq(arithmetic([u(8), f64]), false)
        assertStructurallySame(assertOk(withoutType(inOrder(sub)([get('a'), get('b')]))), sub(get('a'), get('b')))
    },
    // `>>` and `&` test both operands against their ranges, and take the IR's operator or the native row.
    bitRows: () => {
        /** @type {(t: unknown) => readonly string[]} */
        const words = t => t instanceof Array ? t.flatMap(words) : typeof t === 'string' ? [t] : []
        const shift = words(assertOk(withoutType(shiftRightRow([get('a'), get('b')]))))
        assertEq(shift.includes('shr') && shift.includes('numberShiftRight'), true)
        const both = words(assertOk(withoutType(andRow([get('a'), get('b')]))))
        assertEq(both.includes('and') && both.includes('numberAnd'), true)
        // `<<` calls its native row with both operands, and `~` the row of `^` with its operand and `-1`.
        assertStructurallySame(assertOk(withoutType(shiftLeftRow([get('a'), get('b')]))), call('Native', 'numberShiftLeft', [get('a'), get('b')]))
        assertStructurallySame(assertOk(withoutType(bitwiseNotRow([get('a')]))), call('Native', 'numberXor', [get('a'), lit(f64, -1)]))
    },
    remainderRow: () => {
        const term = assertOk(withoutType(remainderRow([get('left'), get('right')])))
        assertEq(term[0], 'let')
    },
    // A native row of two floats, refused for other operands, without the rows, or where an operand has no type.
    numberRow: () => {
        const scope = scopeOf(0, [['a', f64], ['b', f64c], ['i', u(8)]])
        const native = { ir: { ...scope.ir, imports: [...l0, /** @type {const} */ (['Native', rows])] } }
        const row = numberRow('%', 'numberRemainder')
        assertStructurallySame(assertOk(row(native, [get('a'), get('b')])), call('Native', 'numberRemainder', [get('a'), get('b')]))
        assertEq(row(native, [get('a'), get('i')])[1], 'f: % of f64 and u(8) is not in this slice')
        assertEq(row(scope, [get('a'), get('b')])[1], "f: % of two floats calls L1's native rows, which a module lowered without the runtime does not import")
        assertEq(row(native, [get('missing'), get('b')])[0], 'error')
    },
    isFloat: () => {
        assertEq(isFloat(f64), true)
        assertEq(isFloat(f64c), true)
        assertEq(isFloat(bool), false)
    },
    isAny: () => {
        assertEq(isAny(any), true)
        assertEq(isAny(only(any, 'number')), true)
        assertEq(isAny(sealed('Other', 'any')), false)
        assertEq(isAny(sealed('Any', 'other')), false)
        assertEq(isAny(f64), false)
    },
    numberOps: () => assertEq(numberOps.includes('add') && !numberOps.includes('concat'), true),
    numbered: () => {
        assertEq(numbered('remainder', [any, any]), true)
        assertEq(numbered('strictEquals', [any, f64c]), true)
        assertEq(numbered('strictEquals', [f64, any]), true)
        assertEq(numbered('strictEquals', [any, any]), false)
        assertEq(numbered('concat', [any, f64c]), false)
    },
    // The depth after `#k` that a `let`, a loop or a match binds, at any depth; other names do not count.
    depthAfter: () => {
        assertEq(depthAfter(get('x')), 0)
        assertEq(depthAfter(let_('#4', lit(f64c, 1), get('#4'))), 5)
        assertEq(depthAfter(let_('#c0', lit(f64c, 1), let_('#', lit(f64c, 2), let_('x', lit(f64c, 3), get('x'))))), 0)
        assertEq(depthAfter(loop('L', [['#2', f64, lit(f64c, 0)], ['i', f64, lit(f64c, 0)]], trap('t'))), 3)
        assertEq(depthAfter(match(get('a'), [[['number'], '#7', get('#7')], [null, null, let_('#1', get('a'), get('#1'))]])), 8)
    },
    numberPath: {
        // A float operand is read as it is; the `any` is matched, and a float answer is boxed.
        anyAndFloat: () => assertStructurallySame(
            assertOk(withoutType(assertNotNullish(numberPath(asIs, scopeOf(0, [['a', any], ['b', f64c]]), [get('a'), get('b')], [any, f64c], [0, 0], native(add), slow, any))[0])),
            matchOf(get('a'), 0, call('Any', 'from_f64', [add(get('#1'), get('b'))]), [get('a'), get('b')]),
        ),
        // Two values of `any`, each matched once; a boolean answer is not boxed.
        bothAny: () => assertStructurallySame(
            assertOk(withoutType(assertNotNullish(numberPath(asIs, scopeOf(0, [['a', any], ['b', any]]), [get('a'), get('b')], [any, any], [0, 0], native(lt), slow, bool))[0])),
            matchOf(get('a'), 0, matchOf(get('b'), 2, lt(get('#1'), get('#3')), [get('a'), get('b')]), [get('a'), get('b')]),
        ),
        // The new locals come after those an operand binds itself.
        afterOperand: () => {
            const x = let_('#4', get('a'), get('#4'))
            const [r, depth] = assertNotNullish(numberPath(asIs, scopeOf(1, [['a', any], ['b', f64c]]), [x, get('b')], [any, f64c], [depthAfter(x), 0], native(add), slow, any))
            assertStructurallySame(assertOk(withoutType(r)), matchOf(x, 5, call('Any', 'from_f64', [add(get('#6'), get('b'))]), [x, get('b')]))
            assertEq(depth, 7)
        },
        // An operand that does something is bound around the match, with the type that came with it, and the depth after
        // the whole term is read from the match alone. A refusal has the depth that the operands end at.
        bound: () => {
            const x = call('self', 'f', [])
            const scope = scopeOf(1, [['b', f64c]])
            /** @type {(scope: _Scope, y: Term, rest: (scope: _Scope, y: Term) => _LoweredTerm, known?: Type) => _LoweredTerm} */
            const trusting = (s, y, rest, known) => pure({ ...s, trusted: true }, y, rest, known)
            const [r, depth] = assertNotNullish(numberPath(trusting, scope, [x, get('b')], [any, f64c], [0, 0], native(add), slow, any))
            assertStructurallySame(assertOk(withoutType(r)), let_('#1', x, matchOf(get('#1'), 2, call('Any', 'from_f64', [add(get('#3'), get('b'))]), [get('#1'), get('b')])))
            assertEq(depth, depthAfter(assertOk(withoutType(r))))
            const [refused, end] = assertNotNullish(numberPath(() => error('no'), scope, [x, get('b')], [any, f64c], [4, 0], native(add), slow, any))
            assertEq(refused[0], 'error')
            assertEq(end, 4)
        },
        // An `any` that holds a number alone is read with no match. With no operand matched, a float answer stays a float.
        onlyNumber: () => assertStructurallySame(
            assertOk(withoutType(assertNotNullish(numberPath(asIs, scopeOf(0, [['a', only(any, 'number')], ['b', f64c]]), [get('a'), get('b')], [only(any, 'number'), f64c], [0, 0], native(add), slow, any))[0])),
            let_('#0', call('Any', 'to_f64', [get('a')]), add(get('#0'), get('b'))),
        ),
        // Beside an operand that is matched, it is read in its turn, and the answer is boxed as the slow arm's is.
        onlyNumberAndAny: () => assertStructurallySame(
            assertOk(withoutType(assertNotNullish(numberPath(asIs, scopeOf(0, [['a', only(any, 'number')], ['b', any]]), [get('a'), get('b')], [only(any, 'number'), any], [0, 0], native(add), slow, any))[0])),
            let_('#0', call('Any', 'to_f64', [get('a')]), matchOf(get('b'), 1, call('Any', 'from_f64', [add(get('#0'), get('#2'))]), [get('a'), get('b')])),
        ),
        // Floats alone, an `any` that holds no number, or a boolean: L1's call alone.
        none: () => {
            /** @type {(ts: readonly Type[]) => unknown} */
            const of = ts => numberPath(asIs, scopeOf(0, [['a', ts[0]], ['b', ts[1]]]), [get('a'), get('b')], ts, [0, 0], native(add), slow, any)
            assertEq(of([f64c, f64]), null)
            assertEq(of([only(any, 'string', 'bigint'), any]), null)
            assertEq(of([bool, any]), null)
        },
    },
}

