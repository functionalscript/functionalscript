/**
 * A guard and its loop are prepared as slots and one `for…of` statement
 * for source output, and as the loop they were for every other target.
 * Where a round's variable is written before its last read, or a function
 * would capture what is reassigned, the value is named first.
 *
 * @import { BindingId, Block, Loop, Statement, Value } from '../types.ts'
 */

import { assert, assertEq } from '../../../asserts/module.f.js'
import { stringify } from '../serializer/module.f.js'
import { prepare } from './module.f.js'

const given = 0
const items = 1
const cursor = 2
const a = 3
const b = 4
const nextA = 5
const nextB = 6
const resultA = 7
const resultB = 8
const item = 9
const inside = 10
const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
const innerTarget = /** @type {const} */ ({ kind: 'loop', index: 1 })
const owner = /** @type {const} */ ({ kind: 'function', index: 2 })

/** @type {(id: BindingId) => Value} */
const ref = id => ['ref', id]

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** @type {(id: BindingId, value: Value) => Statement} */
const define = (id, value) => ['define', id, value, 'required']

/** @type {(id: BindingId, source: Value) => Statement} */
const guard = (id, source) => define(id, ['if', ['instanceof', source, 'Array'], yielding(source), yielding(['array', [['...', source]]])])

/** @type {(list: BindingId, count: BindingId) => Value} */
const access = (list, count) => ['.', ref(list), ['Number', ref(count)]]

/** A reader of what it captures. @type {(id: BindingId) => Value} */
const reader = id => ['function', { target: owner, parameters: [], rest: null, self: null, captures: [{ binding: 20 + id, value: ref(id) }], body: { statements: [], exit: ['return', owner, ref(20 + id)] } }]

/** The loop statement over two variables, `a` from 0 and `b` from 1. @type {(statements: readonly Statement[], next: readonly Value[]) => Statement} */
const loop = (statements, next) => ['loop', {
    target, parameters: [cursor, a, b], initial: [0, 0, 1], results: [resultA, resultB],
    body: { statements: [['if', [], ['<', ref(cursor), ['.', ref(items), 'length']],
        { statements, exit: ['continue', target, [['+', ref(cursor), 1], ...next]] },
        { statements: [], exit: ['break', target, [ref(a), ref(b)]] }]], exit: ['yield', []] },
}]

/** @type {Value} */
const both = ['array', [ref(resultA), ref(resultB)]]

/** What a text holds from its loop's round on. @type {(text: string) => string} */
const round = text => {
    const head = 'const $0=[];let $1=0;let $2=1;for(const $3 of $0){'
    assert(text.startsWith(head), text)
    return text.slice(head.length)
}

/** The source text of a round, what follows the loop yielding `end`. @type {(statements: readonly Statement[], next: readonly Value[], end?: Value) => string} */
const text = (statements, next, end = both) => round(stringify(prepare({ statements: [define(given, ['array', []]), guard(items, ref(given)), loop(statements, next)], exit: ['yield', [end]] }, { sourceLoops: true })))

/** @type {Value} */
const sum = ['+', ref(a), access(items, cursor)]

export const proof = /** @type {const} */ ({
    // A definition read once, as a next value, is the write; a next value
    // written in place closes the round.
    writes: () => {
        assertEq(text([define(nextA, sum), define(nextB, ['*', ref(b), 2])], [ref(nextA), ref(nextB)]),
            '$1=$1+$3;$2=$2*2;}export default [$1,$2];')
        assertEq(text([], [sum, ['*', ref(b), 2]]), '$1=$1+$3;$2=$2*2;}export default [$1,$2];')
        // a definition read twice stays one
        assertEq(text([define(nextA, sum)], [ref(nextA), ref(nextA)]), 'const $4=$1+$3;$1=$4;$2=$4;}export default [$1,$2];')
        // the item under the round's own name
        assertEq(text([define(item, access(items, cursor))], [['+', ref(a), ref(item)], ref(item)]), '$1=$1+$3;$2=$3;}export default [$1,$2];')
    },
    // Only source output has the statement.
    otherTargets: () => {
        /** @type {Block} */
        const block = { statements: [define(given, ['array', []]), guard(items, ref(given)), loop([], [sum, ['*', ref(b), 2]])], exit: ['yield', [both]] }
        assert(!stringify(prepare(block)).includes('for('))
    },
    // A variable read after its write is named at the top of the round.
    snapshots: () => {
        // the closing writes, in order: `b`'s reads `a` after `a`'s
        assertEq(text([], [ref(b), ref(a)]), 'const $4=$1;$1=$2;$2=$4;}export default [$1,$2];')
        // a statement after the write
        assertEq(text([define(nextA, sum), define(nextB, ['*', ref(a), ref(b)])], [ref(nextA), ref(nextB)]),
            'const $4=$1;$1=$4+$3;$2=$4*$2;}export default [$1,$2];')
        // a lazy definition, read whenever it is demanded
        assertEq(text([['define', inside, ['array', [ref(a)]], 'lazy'], define(nextA, sum)], [ref(nextA), ['if', ref(b), yielding(ref(inside)), yielding(0)]]).startsWith('const $4=$1;'), true)
        // a function of the round
        assertEq(text([], [sum, reader(b)]), 'const $4=$2;$1=$1+$3;$2=()=>$4;}export default [$1,$2];')
    },
    // A result a later function captures is named after the loop.
    capturedResults: () => {
        assertEq(text([], [sum, ['*', ref(b), 2]], ['array', [reader(resultA), reader(resultB)]]),
            '$1=$1+$3;$2=$2*2;}const $4=$1;const $5=$2;export default [()=>$4,()=>$5];')
        assertEq(text([], [sum, ['*', ref(b), 2]], ['array', [ref(resultA), reader(resultB)]]),
            '$1=$1+$3;$2=$2*2;}const $4=$2;export default [$1,()=>$4];')
    },
    // A loop of the round that takes a variable at entry and answers its
    // next value counts in the variable; one whose round also reads the
    // variable has a slot of its own.
    inner: () => {
        const list = 11
        const count = 12
        const taken = 13
        const answer = 14
        /** @type {(round: Value, initial: Value) => Loop} */
        const counting = (round, initial) => ({
            target: innerTarget, parameters: [count, taken], initial: [0, initial], results: [answer],
            body: { statements: [['if', [], ['<', ref(count), ['.', ref(list), 'length']],
                { statements: [], exit: ['continue', innerTarget, [['+', ref(count), 1], round]] },
                { statements: [], exit: ['break', innerTarget, [ref(taken)]] }]], exit: ['yield', []] },
        })
        /** @type {(round: Value, initial?: Value) => string} */
        const nested = (round, initial = ref(a)) => text([define(item, access(items, cursor)), guard(list, ref(item)), ['loop', counting(round, initial)]], [ref(answer), ref(item)])
        assertEq(nested(['+', ref(taken), access(list, count)]), 'for(const $4 of $3){$1=$1+$4;}$2=$3;}export default [$1,$2];')
        assertEq(nested(['+', ['+', ref(taken), access(list, count)], ref(a)]),
            'let $4=$1;for(const $5 of $3){$4=$4+$5+$1;}$1=$4;$2=$3;}export default [$1,$2];')
        // One that starts from anything but the variable itself keeps
        // what it starts from, in a slot of its own.
        assertEq(nested(['+', ref(taken), access(list, count)], ['+', ref(a), 1]), 'let $4=$1+1;for(const $5 of $3){$4=$4+$5;}$1=$4;$2=$3;}export default [$1,$2];')
    },
})
