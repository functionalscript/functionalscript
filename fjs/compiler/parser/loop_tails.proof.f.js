/** What follows a loop at the top of a function is the loop's own exit. */

import { assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { toData } from '../../edag/host/module.f.js'
import { parseFromTokens } from './module.f.js'
import { _evaluate, expectModule, tokenizeString } from './proof.f.js'

/**
 * The function's graph, and what its calls answer.
 *
 * @type {(fn: string, graph: string, calls: string, expected: unknown) => void}
 */
const expectFunction = (fn, graph, calls, expected) => {
    expectModule(`export default ${fn};`, `["{}",[[":","default",${graph}]]]`)
    assertStructurallySame(assertOk(toData(_evaluate(assertOk(parseFromTokens(tokenizeString(`const f = ${fn}; export default [${calls}];`)))))), { default: expected }, fn)
}

const counting = /** @type {const} */ ('["=>",1,[["arg",0]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["+",["arg",0],1]]],["arg",0]]]')

export const proof = /** @type {const} */ ({
    // A return in the loop and the code after it are answers of one helper:
    // no packet says which, and the caller tests none.
    returnsAndTheTailAreOneAnswer: () => expectFunction(
        '(few, xs) => { let size = 0; let top = xs; while (top !== null) { if (size > few) { return ["many", size]; } size = size + 1; top = top.tail; } return size > 1 ? ["some", size] : ["none"]; }',
        '["=>",2,[],["()",["=>",2,[["arg",0]],["?:",["!==",["arg",1],null],["?:",[">",["arg",0],["frame",0]],["[]",["many",["arg",0]]],["()",["self"],[["+",["arg",0],1],[".",["arg",1],"tail"]]]],["?:",[">",["arg",0],1],["[]",["some",["arg",0]]],["[]",["none"]]]]],[0,["arg",1]]]]',
        'f(1, null), f(1, { tail: { tail: null } }), f(1, { tail: { tail: { tail: null } } })',
        [['none'], ['some', 2], ['many', 2]]),
    // Several results reach the tail as the helper's own state: no array
    // carries them out, and one the tail does not read has no name.
    resultsNeedNoArray: () => expectFunction(
        'n => { let a = 0; let b = 1; while (a < n) { const t = a + b; a = b; b = t; } return [a]; }',
        '["=>",1,[],["()",["=>",2,[["arg",0]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["arg",1],["+",["arg",0],["arg",1]]]],["[]",[["arg",0]]]]],[0,1]]]',
        'f(0), f(6)',
        [[0], [8]]),
    // The later loop ends the break of the earlier one, and reads its
    // result there as a capture.
    aLaterLoopEndsAnEarlierOne: () => expectFunction(
        'n => { let a = 0; while (a < n) { a = a + 1; } let b = 0; while (b < a) { b = b + 2; } return [a, b]; }',
        '["=>",1,[],["()",["=>",1,[["arg",0]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["+",["arg",0],1]]],["()",["=>",1,[["arg",0]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["+",["arg",0],2]]],["[]",[["frame",0],["arg",0]]]]],[0]]]],[0]]]',
        'f(0), f(5)',
        [[0, 0], [5, 6]]),
    // A variable the loop only forwards is no state of the helper: the
    // loop and its tail read it where it stands.
    aForwardedInputStaysOutside: () => expectFunction(
        '(n, k) => { let a = 0; let step = k; while (a < n) { a = a + step; } return [a, step]; }',
        '["=>",2,[],["()",["=>",1,[["arg",0],["arg",1]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["+",["arg",0],["frame",1]]]],["[]",[["arg",0],["frame",1]]]]],[0]]]',
        'f(0, 1), f(7, 2)',
        [[0, 1], [8, 2]]),
    // A throw after the loop is the helper's.
    aThrowAfterTheLoop: () => expectModule(
        'export default n => { let r = 0; while (r < n) { r = r + 1; } throw r; };',
        '["{}",[[":","default",["=>",1,[],["()",["=>",1,[["arg",0]],["?:",["<",["arg",0],["frame",0]],["()",["self"],[["+",["arg",0],1]]],["throw",["arg",0]]]],[0]]]]]]'),
    // A self tail call after the loop stays the function's own, where the
    // shared tail-loop recovery makes a `while` of it: moved into the
    // helper it would be a call from the helper back into the function.
    aSelfTailCallStaysTheFunctions: () => {
        const source = /** @type {const} */ ('(n, acc) => { let i = 0; while (i < n) { i = i + 1; } return i === 0 ? acc : f(n - 1, acc + i); }')
        expectModule(`const f = ${source}; export default f;`,
            `["{}",[[":","default",["=>",2,[],["?:",["===",["()",${counting},[0]],0],["arg",1],["()",["self"],[["-",["arg",0],1],["+",["arg",1],["()",${counting},[0]]]]]]]]]]`)
        assertStructurallySame(assertOk(toData(_evaluate(assertOk(parseFromTokens(tokenizeString(`const f = ${source}; export default [f(0, 1), f(4, 1), f(3000, 0)];`)))))),
            { default: [1, 11, 4_501_500] })
    },
    // Two breaks would each repeat the tail: the loop stays a statement,
    // and its result is the helper's.
    twoBreaksKeepTheLoopAStatement: () => {
        const helper = /** @type {const} */ ('["=>",1,[["arg",0],["arg",1]],["?:",["<",["arg",0],["frame",0]],["?:",["===",["arg",0],["frame",1]],["arg",0],["()",["self"],[["+",["arg",0],1]]]],["arg",0]]]')
        expectFunction(
            '(n, m) => { let r = 0; while (r < n) { if (r === m) { break; } r = r + 1; } return [r, r]; }',
            `["=>",2,[],["[]",[["()",${helper},[0]],["()",${helper},[0]]]]]`,
            'f(5, 2), f(2, 9)',
            [[2, 2], [2, 2]])
    },
    // A name the break alone reads, for a result the tail does not read,
    // would have no reader: the loop stays a statement.
    anUnreadNameKeepsTheLoopAStatement: () => expectFunction(
        '(n, p) => { let r = 0; let x = 0; while (true) { if (r >= n) { x = p; break; } r = r + 1; } return [r]; }',
        '["=>",2,[],["[]",[[".",["()",["=>",2,[["arg",0],["arg",1]],["?:",[">=",["arg",0],["frame",0]],["[]",[["arg",0],["frame",1]]],["()",["self"],[["+",["arg",0],1],["arg",1]]]]],[0,0]],0]]]]',
        'f(0, 5), f(3, 7)',
        [[0], [3]]),
})
