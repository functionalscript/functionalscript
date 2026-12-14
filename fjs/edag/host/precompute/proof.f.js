/**
 * What `precompute` answers over host values: the closure it builds,
 * written out as evaluated EDAG, and what calling it answers beside the
 * function it was given. The fixtures are written as evaluated EDAG and
 * taken to host values.
 *
 * @import { Exp } from '../../types.ts'
 * @import { Closure, Function as HostFunction, Group, Value, Values } from '../types.ts'
 * @import { Fixture } from '../fixture/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame as same } from '../../../asserts/module.f.js'
import { call } from '../call/module.f.js'
import { fromEdag } from '../fixture/module.f.js'
import { eachWith, invoke } from '../memo/module.f.js'
import { toEdag } from '../module.f.js'
import { described } from '../operations/module.f.js'
import { structEq } from '../semantics/module.f.js'
import { precompute } from './module.f.js'

const run = precompute(undefined, 1_000)

/** @type {(v: Value, args?: Values) => Value} */
const apply = (v, args = []) => assertOk(call(v, args, invoke))

/** What a closure is. @type {(v: Value) => Closure} */
const closureOf = v => {
    assert(typeof v === 'function')
    const description = v()
    assert(description[0] === '=>')
    return description
}

/** A function as a value. @type {(v: Value) => HostFunction} */
const fnOf = v => {
    assert(typeof v === 'function')
    return v
}

/** An array as a value. @type {(v: Value) => Values} */
const items = v => {
    assert(v instanceof Array)
    return v
}

/** The precomputed function of a fixture. @type {(fixture: Fixture) => HostFunction} */
const closure = fixture => fnOf(run(fromEdag(fixture)))

/** The precomputed function of a fixture, written out. @type {(fixture: Fixture) => unknown} */
const written = fixture => toEdag(closure(fixture))

/** Precomputing a fixture answers the function it was given. @type {(fixture: Fixture) => void} */
const untouched = fixture => {
    const fn = fromEdag(fixture)
    assert(run(fn) === fn)
}

/** Both functions answer the same content for `args`. @type {(a: Value, b: Value, args?: Values) => void} */
const agree = (a, b, args) => { assert(structEq(apply(a, args), apply(b, args))) }

/** A fixture precomputed is `expected`, and answers what the fixture does for `args`. @type {(fixture: Fixture, expected: unknown, args?: Values) => HostFunction} */
const becomes = (fixture, expected, args) => {
    const fn = fromEdag(fixture)
    const result = fnOf(run(fn))
    same(toEdag(result), expected)
    agree(fn, result, args)
    return result
}

/** `() => [1, 2]` */
const pairFixture = /** @type {const} */ (['=>', 0, [], ['[]', [1, 2]]])

/** `() => [1, 2]`, precomputed and written out. */
const pairDone = /** @type {const} */ (['=>', 0, [['[]', [1, 2]]], ['frame', 0]])

/** `x => [x]` */
const make = /** @type {const} */ (['=>', 1, [], ['[]', [['arg', 0]]]])

/** The empty reference map. */
const refMap = () => assertOk(eachWith(undefined, 1_000)([], [['refMap']])[0])

export const proof = /** @type {const} */ ({
    primitive: () => {
        // `() => 2 + 2` is `() => 4`
        same(written(['=>', 0, [], ['+', 2, 2]]), ['=>', 0, [], 4])
    },
    primitiveOverCapture: () => {
        // `() => two + 2` with `two` captured is `() => 4`, capturing nothing
        same(written(['=>', 0, [2], ['+', ['frame', 0], 2]]), ['=>', 0, [], 4])
    },
    primitiveBody: () => {
        untouched(['=>', 0, [], 4])
    },
    endless: () => {
        // `() => forever()` over `const forever = () => forever()`: the call
        // ends with the count and is left where it is
        untouched(['=>', 0, [['=>', 0, [], ['()', ['self'], []]]], ['()', ['frame', 0], []]])
    },
    nullResult: () => {
        // `() => [null][0]` is `() => null`, and `x => [x, [null][0]]` is `x => [x, null]`
        same(written(['=>', 0, [], ['.', ['[]', [null]], 0]]), ['=>', 0, [], null])
        same(written(['=>', 1, [], ['[]', [['arg', 0], ['.', ['[]', [null]], 0]]]]), ['=>', 1, [], ['[]', [['arg', 0], null]]])
    },
    undefinedResult: () => {
        // `() => [].x` is `() => undefined`
        same(written(['=>', 0, [], ['.', ['[]', []], 'x']]), ['=>', 0, [], ['undefined']])
    },
    container: () => {
        const pair = fromEdag(pairFixture)
        const result = becomes(pairFixture, pairDone)
        // one array where two calls answered two
        assert(apply(pair) !== apply(pair))
        assert(apply(result) === apply(result))
    },
    open: () => {
        // `(a, ...r) => [a, r, self]` computes nothing ahead of a call
        untouched(['=>', 1, [], ['[]', [['arg', 0], ['rest'], ['self']]]])
    },
    leaves: () => {
        // a read of a slot and a node with no operand are left where they are
        untouched(['=>', 1, [7], ['[]', [['arg', 0], ['frame', 0], ['undefined']]]])
    },
    closedPart: () => {
        // `x => [x, [1, 2], 2 + 2]`
        becomes(
            ['=>', 1, [], ['[]', [['arg', 0], ['[]', [1, 2]], ['+', 2, 2]]]],
            ['=>', 1, [['[]', [1, 2]]], ['[]', [['arg', 0], ['frame', 0], 4]]],
            [5])
    },
    failure: () => {
        // `x => x ? null.x : [1]`: the read fails at a call and not before
        /** @type {Exp} */
        const boom = ['.', null, 'x']
        const result = becomes(
            ['=>', 1, [], ['?:', ['arg', 0], boom, ['[]', [1]]]],
            ['=>', 1, [['[]', [1]]], ['?:', ['arg', 0], boom, ['frame', 0]]],
            [false])
        const [, , , body] = closureOf(result)
        assert(body instanceof Array && body[2] === boom)
        assertError(call(result, [true], invoke))
    },
    frame: () => {
        // `make` captured: `() => make(1)` calls it once, here, and `make`,
        // read no more, is no longer captured
        becomes(['=>', 0, [make], ['()', ['frame', 0], [1]]], ['=>', 0, [['[]', [1]]], ['frame', 0]])
    },
    comma: () => {
        // `x => ([1], x)` is `x => x`: an operand evaluated ahead is done
        same(written(['=>', 1, [], [',', [['[]', [1]], ['arg', 0]]]]), ['=>', 1, [], ['arg', 0]])
        // `f => ([1], f(), 5)` keeps the call
        same(
            written(['=>', 1, [], [',', [['[]', [1]], ['()', ['arg', 0], []], 5]]]),
            ['=>', 1, [], [',', [['()', ['arg', 0], []], 5]]])
    },
    renumbered: () => {
        // `x => [x, make(1), seven]`: the captures left are read by their new slots
        becomes(
            ['=>', 1, [make, 7], ['[]', [['arg', 0], ['()', ['frame', 0], [1]], ['frame', 1]]]],
            ['=>', 1, [7, ['[]', [1]]], ['[]', [['arg', 0], ['frame', 1], ['frame', 0]]]],
            [5])
    },
    sharedNode: () => {
        // `x => { const c = []; return [x, c, [c]] }`: `c` stays one array
        /** @type {Exp} */
        const c = ['[]', []]
        const fixture = /** @type {const} */ (['=>', 1, [], ['[]', [['arg', 0], c, ['[]', [c]]]]])
        const result = closure(fixture)
        same(closureOf(result)[3], ['[]', [['arg', 0], ['frame', 0], ['frame', 1]]])
        const [, first, inner] = items(apply(result, [0]))
        assert(first === items(inner)[0])
        agree(fromEdag(fixture), result, [0])
    },
    nested: () => {
        // `x => [y => [x, y, [1]], () => 2 + 2]`: the open function's `[1]`
        // is made once and handed to it through a slot, and the closed
        // function is made once
        const result = closure(['=>', 1, [], ['[]', [
            ['=>', 1, [['arg', 0]], ['[]', [['frame', 0], ['arg', 0], ['[]', [1]]]]],
            ['=>', 0, [], ['+', 2, 2]],
        ]]])
        same(toEdag(result), ['=>', 1, [['[]', [1]], ['=>', 0, [], ['+', 2, 2]]], ['[]', [
            ['=>', 1, [['arg', 0], ['frame', 0]], ['[]', [['frame', 0], ['arg', 0], ['frame', 1]]]],
            ['frame', 1],
        ]]])
        const [inner] = items(apply(result, [3]))
        same(apply(inner, [4]), [3, 4, [1]])
        // one array for every call of every inner function
        const [again] = items(apply(result, [5]))
        assert(items(apply(inner, [4]))[2] === items(apply(again, [6]))[2])
    },
    nestedKnownSlot: () => {
        // `x => y => [x, make(1), five]`, `make` captured: the inner slots
        // holding `make` and `5` are known, so the call is made here, and
        // `make` is captured by neither function afterwards
        const fixture = /** @type {const} */ (['=>', 1, [make], ['=>', 1, [['arg', 0], ['frame', 0], 5],
            ['[]', [['frame', 0], ['()', ['frame', 1], [1]], ['frame', 2]]]]])
        const result = closure(fixture)
        same(toEdag(result), ['=>', 1, [['[]', [1]]], ['=>', 1, [['arg', 0], 5, ['frame', 0]],
            ['[]', [['frame', 0], ['frame', 2], ['frame', 1]]]]])
        same(apply(apply(result, [7]), [8]), apply(apply(fromEdag(fixture), [7]), [8]))
    },
    nestedUnknownSlot: () => {
        // a closed slot that fails is unknown, and fails at the call as before
        /** @type {Exp} */
        const inner = ['[]', [['frame', 0], ['frame', 1], ['[]', [1]]]]
        const result = closure(['=>', 1, [], ['=>', 0, [['arg', 0], ['.', null, 'x']], inner]])
        same(toEdag(result), ['=>', 1, [['[]', [1]]], ['=>', 0, [['arg', 0], ['.', null, 'x'], ['frame', 0]],
            ['[]', [['frame', 0], ['frame', 1], ['frame', 2]]]]])
        assertError(call(result, [1], invoke))
    },
    nestedUntouched: () => {
        // `x => [y => [x, y], y => 5, [1]]`: nothing to evaluate in either inner function
        /** @type {Exp} */
        const pairOf = ['=>', 1, [['arg', 0]], ['[]', [['frame', 0], ['arg', 0]]]]
        /** @type {Exp} */
        const five = ['=>', 1, [['arg', 0]], 5]
        const result = closure(['=>', 1, [], ['[]', [pairOf, five, ['[]', [1]]]]])
        same(toEdag(result), ['=>', 1, [['[]', [1]]], ['[]', [pairOf, five, ['frame', 0]]]])
        const [, [first, second]] = /** @type {readonly [string, readonly unknown[]]} */ (closureOf(result)[3])
        assert(first === pairOf)
        assert(second === five)
    },
    group: () => {
        // `() => { const even = …; const odd = …; return [even(2), x] }`:
        // a closed call into a function group is made, and the group goes
        // with the node it was read by
        /** @type {Exp} */
        const members = ['group', [], [
            [1, ['?:', ['===', ['arg', 0], 0], true, ['()', ['self', 1], [['-', ['arg', 0], 1]]]]],
            [1, ['?:', ['===', ['arg', 0], 0], false, ['()', ['self', 0], [['-', ['arg', 0], 1]]]]],
        ]]
        becomes(
            ['=>', 1, [], ['[]', [['()', ['fn', members, 0], [2]], ['arg', 0]]]],
            ['=>', 1, [], ['[]', [true, ['arg', 0]]]],
            [7])
    },
    groupFunction: () => {
        // a function of a group is answered as itself: nothing is
        // precomputed in a member's body yet
        const member = described(['fn', ['group', [], [[0, ['+', 2, 2]]]], 0])
        assertEq(run(member), member)
    },
    groupCaptures: () => {
        // `const key = () => 1 + 1`, held by a group of two functions and
        // beside them: the group's capture is the answer the other place
        // has, so what one object was is one still, and both functions
        // are of one group
        const key = fromEdag(['=>', 0, [], ['+', 1, 1]])
        /** @type {Group} */
        const group = ['group', [key, 7], [[0, ['frame', 0]], [0, ['frame', 1]]]]
        const [answered, first, second, again] = items(run([key, described(['fn', group, 0]), described(['fn', group, 1]), described(['fn', group, 0])]))
        same(toEdag(answered), ['=>', 0, [], 2])
        const one = fnOf(first)()
        const other = fnOf(second)()
        assert(one[0] === 'fn' && other[0] === 'fn')
        const [, made, index] = one
        assert(made !== group && made === other[1])
        const [, captures, members] = made
        assert(captures[0] === answered)
        assertEq(captures[1], 7)
        assertEq(members, group[2])
        same([index, other[2]], [0, 1])
        assert(fnOf(again)()[1] === made)
        assert(apply(first) === answered)
        // and answered again it is itself
        assertEq(run(first), first)
        // a group whose captures nothing changes is left as it is, for
        // each of its functions
        /** @type {Group} */
        const plain = ['group', [7], [[0, ['frame', 0]], [0, 1]]]
        /** @type {Values} */
        const both = [described(['fn', plain, 0]), described(['fn', plain, 1])]
        assertEq(run(both), both)
    },
    capturedOnce: () => {
        // `pair(s, s)` of `(a, b) => x => [a, b, x]`: two captures of one
        // value are one
        const s = /** @type {const} */ ([1])
        const fn = described(['=>', 1, [s, s], ['[]', [['frame', 0], ['frame', 1], ['arg', 0]]]])
        const result = run(fn)
        same(toEdag(result), ['=>', 1, [['[]', [1]]], ['[]', [['frame', 0], ['frame', 0], ['arg', 0]]]])
        assert(closureOf(result)[2][0] === s)
        agree(fn, result, [7])
    },
    capturedOnceByValue: () => {
        // one value is one capture whichever node holds it: `undefined`
        // and a built-in spelled twice, a number and `NaN`; `0` and `-0`
        // are two values, and two equal arrays are two
        same(
            written(['=>', 1, [['undefined'], ['undefined'], ['Object.is'], ['Object.is'], 1, 1, NaN, NaN, 0, -0, ['[]', []], ['[]', []]],
                ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['frame', 3], ['frame', 4], ['frame', 5], ['frame', 6], ['frame', 7], ['frame', 8], ['frame', 9], ['frame', 10], ['frame', 11], ['arg', 0]]]]),
            ['=>', 1, [['undefined'], ['Object.is'], 1, NaN, 0, -0, ['[]', []], ['[]', []]],
                ['[]', [['frame', 0], ['frame', 0], ['frame', 1], ['frame', 1], ['frame', 2], ['frame', 2], ['frame', 3], ['frame', 3], ['frame', 4], ['frame', 5], ['frame', 6], ['frame', 7], ['arg', 0]]]])
    },
    capturedOnceNested: () => {
        // a function the body makes reads the one slot twice, and its other
        // slots, a primitive and a node, stay
        const s = /** @type {const} */ ([1])
        const fn = described(['=>', 1, [s, s], ['=>', 0, [['frame', 0], ['frame', 1], 5, ['[]', [['arg', 0]]]],
            ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['frame', 3]]]]])
        const result = run(fn)
        same(toEdag(result), ['=>', 1, [['[]', [1]]], ['=>', 0, [['frame', 0], 5, ['[]', [['arg', 0]]]],
            ['[]', [['frame', 0], ['frame', 0], ['frame', 1], ['frame', 2]]]]])
        assert(structEq(apply(apply(fn, [7])), apply(apply(result, [7]))))
    },
    capturedOnceLifted: () => {
        // a function a closed node answers captures each value once too
        const s = /** @type {const} */ ([1])
        same(
            toEdag(run(described(['=>', 0, [s, s], ['=>', 0, [['frame', 0], ['frame', 1]], ['[]', [['frame', 0], ['frame', 1]]]]]))),
            ['=>', 0, [['=>', 0, [['[]', [1]]], ['[]', [['frame', 0], ['frame', 0]]]]], ['frame', 0]])
    },
    existing: () => {
        // what exists is never made again: a container nothing changed in
        // is itself, and beside a function that changed its neighbours are
        const data = /** @type {const} */ ([1, { a: [] }])
        assert(run(data) === data)
        // `NaN` is the value it was, so what holds it is itself
        const holder = /** @type {const} */ ([NaN])
        assert(run(holder) === holder)
        const pair = fromEdag(pairFixture)
        const result = run({ data, pair })
        assert(typeof result === 'object' && result !== null && !(result instanceof Array))
        assert(result.data === data)
        same(toEdag(result.pair), pairDone)
        // a function over a capture that changed, with nothing of its own to evaluate
        const [, , [inner], body] = closureOf(run(described(['=>', 1, [pair], ['[]', [['frame', 0], ['arg', 0]]]])))
        same(toEdag(inner), pairDone)
        same(body, ['[]', [['frame', 0], ['arg', 0]]])
    },
    referenceMap: () => {
        // a reference map nothing changed in is itself; one holding a
        // function that changed is the same calls over its answer, and its
        // key is still the array the value holds beside it
        const key = /** @type {const} */ ([1])
        const data = items(apply(refMap(), [key, 7]))[1]
        assert(run(data) === data)
        const filled = items(apply(data, [key, fromEdag(pairFixture)]))[1]
        const [result, beside] = items(run([filled, key]))
        const description = fnOf(result)()
        assert(description[0] === 'refMap' && description.length === 5)
        const [, , made, held, item] = description
        assert(made === data && held === key && beside === key)
        same(toEdag(item), pairDone)
        // and the map answers the key with it
        assert(items(apply(result, [key]))[0] === item)
    },
    openComma: () => {
        // `f => (f(), f)` has nothing evaluated ahead and stays as it is
        untouched(['=>', 1, [], [',', [['()', ['arg', 0], []], ['arg', 0]]]])
    },
    refused: () => {
        // a body the analysis refuses, a function of no canonical length
        // in it, stays as it is
        untouched(['=>', 0, [], ['[]', [['[]', []], ['=>', 0.5, [], 1]]]])
    },
    twoScopes: () => {
        // a node under two functions is a node of each: it is evaluated
        // for the body and again for the function the body makes, which
        // is handed its own through a slot
        /** @type {Exp} */
        const n = ['[]', []]
        const result = closure(['=>', 1, [], ['[]', [n, ['=>', 0, [['arg', 0]], ['[]', [n, ['frame', 0]]]]]]])
        same(toEdag(result), ['=>', 1, [['[]', []], ['[]', []]],
            ['[]', [['frame', 0], ['=>', 0, [['arg', 0], ['frame', 1]], ['[]', [['frame', 1], ['frame', 0]]]]]]])
        const [, , [first, second]] = closureOf(result)
        assert(first !== second)
    },
    optional: () => {
        // `(x, y = [2]) => [x, y, [1]]`: a function with optional
        // parameters is left as it is, its closed nodes where they are
        /** @type {Exp} */
        const inner = ['=>', 1, [['arg', 0]], ['[]', [['frame', 0], ['arg', 1], ['[]', [1]]]], [['[]', [2]]]]
        untouched(['=>', 1, [], ['[]', [['arg', 0], ['arg', 1], ['[]', [1]]]], [['[]', [2]]]])
        // and so is one a body makes, while the body around it is reduced
        const fixture = /** @type {const} */ (['=>', 1, [], ['[]', [inner, ['[]', [3]]]]])
        const result = closure(fixture)
        same(toEdag(result), ['=>', 1, [['[]', [3]]], ['[]', [inner, ['frame', 0]]]])
        same(apply(items(apply(result, [4]))[0], [5]), [4, [2], [1]])
        // its two slots of one value stay two, reading the one slot kept
        const twice = fromEdag(['=>', 0, [['[]', []]], ['frame', 0]])
        const captured = apply(twice)
        const doubled = fnOf(run(described(['=>', 1, [captured, captured],
            ['=>', 0, [['frame', 0], ['frame', 1], ['arg', 0]], ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['arg', 0]]], [6]]])))
        same(toEdag(doubled), ['=>', 1, [['[]', []]],
            ['=>', 0, [['frame', 0], ['frame', 0], ['arg', 0]], ['[]', [['frame', 0], ['frame', 1], ['frame', 2], ['arg', 0]]], [6]]])
        same(apply(apply(doubled, [5])), [[], [], 5, 6])
        // its captures are precomputed, and it keeps its defaults over them
        const over = fnOf(run(described(['=>', 0, [fromEdag(pairFixture)], ['[]', [['frame', 0], ['arg', 0]]], [7]])))
        same(toEdag(over), ['=>', 0, [pairDone], ['[]', [['frame', 0], ['arg', 0]]], [7]])
        const [pair, seven] = items(apply(over))
        same(apply(pair), [1, 2])
        assertEq(seven, 7)
    },
    values: () => {
        // a value reached twice is answered once, in an array and an object
        const pair = fromEdag(pairFixture)
        const [first, holder, one, none, over] = items(run([pair, { a: pair }, 1, undefined, described(['=>', 0, [pair], ['frame', 0]])]))
        same(toEdag(first), pairDone)
        assert(typeof holder === 'object' && holder !== null && !(holder instanceof Array))
        assert(first === holder.a)
        assert(first === closureOf(over)[2][0])
        assertEq(one, 1)
        assertEq(none, undefined)
    },
})
