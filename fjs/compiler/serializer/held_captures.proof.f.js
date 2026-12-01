/**
 * What a called function's captures hold is named once. A capture a called
 * function names is written in the caller's block, ahead of the function,
 * and a call or a member read every edge to which lies inside that capture
 * is named with it: one node is one evaluation in the text, and the text
 * reads back to the same table and writes itself again.
 *
 * @import { Exp } from '../../edag/types.ts'
 */

import { assertEq, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { analysis } from '../../edag/analysis/module.f.js'
import { _defaultExport, unresolved } from '../edag/module.f.js'
import { parse } from '../source/module.f.js'
import { tryStringify } from './module.f.js'

/** The text of a graph, read back to the same table and written again as itself. @type {(e: Exp, expected: string) => void} */
const writes = (e, expected) => {
    const text = assertOk(tryStringify(e))
    const module = unresolved(assertOk(parse('/held-captures.f.js')(text)))
    assertEq(module.imports.length, 0)
    const read = _defaultExport(module.edag)
    assertStructurallySame(assertOk(analysis(read)), assertOk(analysis(e)), text)
    assertEq(assertOk(tryStringify(read)), text)
    assertEq(text, expected)
}

/** `(...a) => (n => body)(0)`, the inner function over the captures given. @type {(captures: readonly Exp[], body: Exp) => Exp} */
const called = (captures, body) => ['=>', 0, [], ['()', ['=>', 1, captures, body], [0]]]

/** @type {Exp} */
const a = ['rest']

export const proof = /** @type {const} */ ({
    aCallHeldByACapturedChoice: () => {
        /** @type {Exp} */
        const c = ['()', a, []]
        writes(called([['?:', c, c, ['[]', [c]]]], ['?:', ['arg', 0], ['arg', 0], ['frame', 0]]),
            'export default (...$0)=>{const $1=$0();const $2=$1?$1:[$1];const $3=($4)=>$4?$4:$2;return $3(0);};')
    },
    aCallHeldByTwoCaptures: () => {
        /** @type {Exp} */
        const c = ['()', a, []]
        writes(called([['[]', [c, 1]], ['[]', [c, 2]]], ['?:', ['arg', 0], ['frame', 0], ['frame', 1]]),
            'export default (...$0)=>{const $1=$0();const $2=[$1,1];const $3=[$1,2];const $4=($5)=>$5?$2:$3;return $4(0);};')
    },
    aMemberReadAsACallIs: () => {
        /** @type {Exp} */
        const r = ['.', a, 0]
        writes(called([['?:', r, r, ['[]', [r]]]], ['?:', ['arg', 0], ['arg', 0], ['frame', 0]]),
            'export default (...$0)=>{const $1=$0[0];const $2=$1?$1:[$1];const $3=($4)=>$4?$4:$2;return $3(0);};')
    },
})
