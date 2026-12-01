/**
 * The `for…of` statement is spelled as source reads it: the item a round's
 * own `const`, the loop over what it was given, and the round a block.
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

export const proof = /** @type {const} */ ({
    // Each loop names its item, and the marks are what the tokenizer finds.
    statement: () => {
        assertEq(stringify(block), 'const $0=[[1,2],"ab"];let $1=0;for(const $2 of $0){for(const $3 of $2){$1=$1+$3;}}export default $1;')
        assertEq(disagreement(withNames(assertOk(fromTagged(render(block))))), null)
    },
})
