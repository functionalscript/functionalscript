/**
 * The `for…of` statement is spelled as source reads it: the item a round's
 * own `const`, the loop over what it was given, and the round a block,
 * which a `continue` ends where the round does not end at its end.
 *
 * @import { Block } from '../prepare/types.ts'
 */

import { assertEq, assertOk } from '../../../asserts/module.f.js'
import { fromTagged, withNames } from '../../../text/marked/module.f.js'
import { disagreement } from '../../marked/module.f.js'
import { render, stringify } from './module.f.js'

const given = 0
const total = 1
const item = 2
const inner = 3
const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
const nested = /** @type {const} */ ({ kind: 'loop', index: 1 })

/** A total over the items of the items of an array. @type {Block} */
const block = {
    statements: [
        ['define', given, ['array', [['array', [1, 2]], 'ab']]],
        ['slot', total, 0, true],
        ['for-of', { target, item, source: ['ref', given], body: {
            statements: [['for-of', { target: nested, item: inner, source: ['ref', item], body: {
                statements: [['write', total, ['+', ['ref', total], ['ref', inner]]]],
                exit: ['yield', []],
            } }]],
            exit: ['yield', []],
        } }],
    ],
    exit: ['yield', [['ref', total]]],
}

/** The total of the items that are not negative: each arm of the round ends it. @type {Block} */
const skipping = {
    statements: [
        ['define', given, ['array', [1, -2]]],
        ['slot', total, 0, true],
        ['for-of', { target, item, source: ['ref', given], body: {
            statements: [
                ['if', ['<', ['ref', item], 0], { statements: [], exit: ['continue', target] }, { statements: [], exit: ['yield', []] }],
                ['write', total, ['+', ['ref', total], ['ref', item]]],
            ],
            exit: ['continue', target],
        } }],
    ],
    exit: ['yield', [['ref', total]]],
}

export const proof = /** @type {const} */ ({
    // Each loop names its item, and the marks are what the tokenizer finds.
    statement: () => {
        assertEq(stringify(block), 'const $0=[[1,2],"ab"];let $1=0;for(const $2 of $0){for(const $3 of $2){$1=$1+$3;}}export default $1;')
        assertEq(disagreement(withNames(assertOk(fromTagged(render(block))))), null)
    },
    // A round's own `continue` is written bare.
    continues: () => {
        assertEq(stringify(skipping), 'const $0=[1,-2];let $1=0;for(const $2 of $0){if($2<0){continue;}$1=$1+$2;continue;}export default $1;')
        assertEq(disagreement(withNames(assertOk(fromTagged(render(skipping))))), null)
    },
})
