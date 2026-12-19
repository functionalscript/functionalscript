/**
 * A guard and its loop are prepared as slots and one `for…of` statement
 * for source and native loop output.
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

/** A block that ends a round: the next count, then each variable's next value. @type {(next: readonly Value[], statements?: readonly Statement[]) => Block} */
const again = (next, statements = []) => ({ statements, exit: ['continue', target, [['+', ref(cursor), 1], ...next]] })

/** The loop statement over two variables, `a` from 0 and `b` from 1, of one round. @type {(round: Block) => Statement} */
const loopOf = round => ['loop', {
    target, parameters: [cursor, a, b], initial: [0, 0, 1], results: [resultA, resultB],
    body: { statements: [['if', [], ['<', ref(cursor), ['.', ref(items), 'length']], round,
        { statements: [], exit: ['break', target, [ref(a), ref(b)]] }]], exit: ['yield', []] },
}]

/** The loop statement whose round ends at its end. @type {(statements: readonly Statement[], next: readonly Value[]) => Statement} */
const loop = (statements, next) => loopOf(again(next, statements))

/** @type {Value} */
const both = ['array', [ref(resultA), ref(resultB)]]

/** What a text holds from its loop's round on. @type {(text: string) => string} */
const round = text => {
    const head = 'const $0=[];let $1=0;let $2=1;for(const $3 of $0){'
    assert(text.startsWith(head), text)
    return text.slice(head.length)
}

/** The source text of a loop's round, what follows the loop yielding `end`. @type {(loop: Statement, end?: Value) => string} */
const textOf = (loop, end = both) => round(stringify(prepare({ statements: [define(given, ['array', []]), guard(items, ref(given)), loop], exit: ['yield', [end]] }, { sourceLoops: true })))

/** The source text of a round that ends at its end. @type {(statements: readonly Statement[], next: readonly Value[], end?: Value) => string} */
const text = (statements, next, end = both) => textOf(loop(statements, next), end)

/** Whether the item is negative. @type {Value} */
const negative = ['<', access(items, cursor), 0]

/** A block that is a decision alone, after its statements. @type {(then: Block, otherwise: Block, statements?: readonly Statement[]) => Block} */
const whether = (then, otherwise, statements = []) => ({ statements: [...statements, ['if', [], negative, then, otherwise]], exit: ['yield', []] })

/** The source text of a round that is a decision of its ends. @type {(then: Block, otherwise: Block, statements?: readonly Statement[]) => string} */
const decided = (then, otherwise, statements) => textOf(loopOf(whether(then, otherwise, statements)))

/** An end that changes neither variable. @type {Block} */
const skipped = again([ref(a), ref(b)])

/** What follows every loop of two results. @type {string} */
const tail = '}export default [$1,$2];'

/** @type {Value} */
const sum = ['+', ref(a), access(items, cursor)]

export const proof = /** @type {const} */ ({
    nativeSwap: () => {
        const prepared = prepare({ statements: [guard(items, ref(given)), loop([], [ref(b), ref(a)])], exit: ['yield', [both]] }, { nativeForOf: true })
        const statement = prepared.statements[2]
        assert(statement[0] === 'for-of' && statement[1].body.exit[0] === 'continue')
    },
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
    // A round that is a decision of its ends: each end writes what it
    // changes and continues, and the second arm follows the first.
    continues: () => {
        /** An end that adds the item to `a` and sets `b`. @type {(b: Value) => Block} */
        const added = b => again([ref(nextA), b], [define(nextA, sum)])
        /** A block that fails in a block of its own. @type {Block} */
        const failing = { statements: [['block', [], { statements: [], exit: ['throw', 1] }]], exit: ['yield', []] }
        /** @type {readonly string[]} */
        const texts = [
            decided(skipped, again([ref(nextA), ref(nextB)], [define(nextA, sum), define(nextB, ['*', ref(b), 2])])),
            // an arm that is a decision in turn, and a variable an end leaves as it is
            decided(whether(skipped, added(ref(b))), again([ref(a), ref(nextB)], [define(nextB, sum)])),
            // an arm that ends by no `continue`, first or second
            decided({ statements: [], exit: ['throw', 1] }, added(0)),
            decided(failing, added(0)),
            decided(added(0), failing),
            // a definition read twice stays one, and closes its block
            decided(skipped, again([ref(nextA), ref(nextA)], [define(nextA, sum)])),
            // a variable an end reads after writing it is named at the top of the round
            decided(skipped, again([ref(b), ref(a)])),
            decided(skipped, again([ref(nextA), ref(nextB)], [define(nextA, sum), define(nextB, ['*', ref(a), ref(b)])])),
            // and so is one a lazy definition reads, or a function of the round captures
            decided(skipped, again([ref(nextA), ref(inside)], [['define', inside, ['array', [ref(a)]], 'lazy'], define(nextA, sum)])),
            decided(skipped, again([ref(nextA), ref(nextB)], [define(nextA, sum), define(nextB, reader(b))])),
        ]
        assertEq(texts.join('|'), [
            'if($3<0){continue;}$1=$1+$3;$2=$2*2;continue;',
            'if($3<0){if($3<0){continue;}$1=$1+$3;continue;}$2=$1+$3;continue;',
            'if($3<0){throw 1;}$1=$1+$3;$2=0;continue;',
            'if($3<0){{throw 1;}}$1=$1+$3;$2=0;continue;',
            'if($3<0){$1=$1+$3;$2=0;continue;}{throw 1;}',
            'if($3<0){continue;}const $4=$1+$3;$1=$4;$2=$4;continue;',
            'const $4=$1;if($3<0){continue;}$1=$2;$2=$4;continue;',
            'const $4=$1;if($3<0){continue;}$1=$4+$3;$2=$4*$2;continue;',
            'const $4=$1;if($3<0){continue;}const $5=(()=>{let $6,$7=false;return()=>{if(!$7){$6=[$4];$7=true;}return $6;};})();$1=$4+$3;$2=$5();continue;',
            'const $4=$2;if($3<0){continue;}$1=$1+$3;$2=()=>$4;continue;',
        ].map(round => `${round}${tail}`).join('|'))
    },
    // A loop of the round that takes a variable at entry and answers its
    // next value counts in the variable; one whose round also reads the
    // variable has a slot of its own.
    inner: () => {
        const list = 11
        const count = 12
        const taken = 13
        const answer = 14
        /** @type {number} */
        const summed = 15
        /** An end of the inner loop's round. @type {(next: Value) => Block} */
        const counted = next => ({ statements: [], exit: ['continue', innerTarget, [['+', ref(count), 1], next]] })
        /** @type {(round: Block, initial: Value) => Loop} */
        const over = (round, initial) => ({
            target: innerTarget, parameters: [count, taken], initial: [0, initial], results: [answer],
            body: { statements: [['if', [], ['<', ref(count), ['.', ref(list), 'length']], round,
                { statements: [], exit: ['break', innerTarget, [ref(taken)]] }]], exit: ['yield', []] },
        })
        /** @type {(round: Value, initial: Value) => Loop} */
        const counting = (round, initial) => over(counted(round), initial)
        /** @type {(round: Value, initial?: Value) => string} */
        const nested = (round, initial = ref(a)) => text([define(item, access(items, cursor)), guard(list, ref(item)), ['loop', counting(round, initial)]], [ref(answer), ref(item)])
        assertEq(nested(['+', ref(taken), access(list, count)]), 'for(const $4 of $3){$1=$1+$4;}$2=$3;}export default [$1,$2];')
        assertEq(nested(['+', ['+', ref(taken), access(list, count)], ref(a)]),
            'let $4=$1;for(const $5 of $3){$4=$4+$5+$1;}$1=$4;$2=$3;}export default [$1,$2];')
        // One that starts from anything but the variable itself keeps
        // what it starts from, in a slot of its own.
        assertEq(nested(['+', ref(taken), access(list, count)], ['+', ref(a), 1]), 'let $4=$1+1;for(const $5 of $3){$4=$4+$5;}$1=$4;$2=$3;}export default [$1,$2];')
        // A loop whose round is a decision of its ends counts in the
        // variable all the same.
        /** @type {Value} */
        const added = ['+', ref(taken), access(list, count)]
        /** @type {Block} */
        const skipping = { statements: [['if', [], ['<', access(list, count), 0], counted(ref(taken)),
            { statements: [define(summed, added)], exit: ['continue', innerTarget, [['+', ref(count), 1], ref(summed)]] }]], exit: ['yield', []] }
        /** @type {readonly Statement[]} */
        const counts = [guard(list, ref(item)), ['loop', over(skipping, ref(a))]]
        assertEq(text([define(item, access(items, cursor)), ...counts], [ref(answer), ref(item)]),
            `for(const $4 of $3){if($4<0){continue;}$1=$1+$4;continue;}$2=$3;${tail}`)
        // So does a loop of a block that ends a round, where that block
        // reads the variable nowhere else.
        assertEq(decided(skipped, again([ref(answer), ref(item)], counts), [define(item, access(items, cursor))]),
            `if($3<0){continue;}for(const $4 of $3){if($4<0){continue;}$1=$1+$4;continue;}$2=$3;continue;${tail}`)
        // The variable read after the loop is named at the top of the round.
        assertEq(decided(skipped, again([ref(answer), ref(a)], counts), [define(item, access(items, cursor))]),
            `const $4=$1;if($3<0){continue;}for(const $5 of $3){if($5<0){continue;}$1=$1+$5;continue;}$2=$4;continue;${tail}`)
        // One that starts from anything but the variable itself has a slot of its own.
        assertEq(decided(skipped, again([ref(answer), ref(item)], [guard(list, ref(item)), ['loop', counting(added, ['+', ref(a), 1])]]), [define(item, access(items, cursor))]),
            `if($3<0){continue;}let $4=$1+1;for(const $5 of $3){$4=$4+$5;}$1=$4;$2=$3;continue;${tail}`)
    },
})
