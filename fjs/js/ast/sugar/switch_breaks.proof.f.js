/** A `break` anywhere in a case resumes after the switch, in a function body as in a loop's. */

import { assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { parse } from '../../../compiler/source/module.f.js'
import { unresolved } from '../../../compiler/edag/module.f.js'
import { analysis } from '../../../edag/analysis/module.f.js'
import { memo } from '../../../edag/host/memo/module.f.js'
import { toData } from '../../../edag/host/module.f.js'

/** @param {string} source */
const evaluate = source => assertOk(toData(assertOk(memo(assertOk(analysis(unresolved(assertOk(parse('/switch-breaks.f.js')(source))).edag)))({ args: [] }))))

/** The body's answers for `(x, y)` of `(0, 0)`, `(1, 0)`, `(1, 1)` and `(2, 1)`. @type {(body: string, expected: readonly number[]) => void} */
const answers = (body, expected) => assertStructurallySame(
    evaluate(`const f = (x, y) => { ${body} }; export default [f(0, 0), f(1, 0), f(1, 1), f(2, 1)];`), { default: expected }, body)

export const proof = /** @type {const} */ ({
    guardedBreakBeforeTheCaseReturns: () => {
        answers('switch (x) { case 1: { if (y) { break; } return 3; } } return 2;', [2, 3, 2, 2])
        answers('switch (x) { case 1: { if (y) { if (x) { break; } return 7; } return 3; } } return 2;', [2, 3, 2, 2])
        answers('switch (x) { case 1: { if (y) { return 4; } break; } } return 2;', [2, 2, 4, 2])
    },
    unreachableStatementsFollowABreak: () => answers('switch (x) { case 1: { break; return 3; } } return 2;', [2, 2, 2, 2]),
    defaultMayBreak: () => answers('switch (x) { case 1: { return 1; } default: { if (y) { break; } return 3; } } return 2;', [3, 1, 1, 2]),
    breakLeavesItsOwnSwitch: () => {
        answers('switch (x) { case 1: { switch (y) { case 1: { if (x) { break; } return 5; } } return 3; } } return 2;', [2, 3, 3, 2])
        answers('switch (x) { case 1: { switch (y) { case 1: { return 5; } } if (x) { break; } return 3; } } return 2;', [2, 2, 5, 2])
        answers('if (y) { switch (x) { case 1: { if (y) { break; } return 3; } } return 6; } return 2;', [2, 2, 6, 6])
    },
    writesSurviveABreak: () => answers('let s = 10; switch (x) { case 1: { s += 1; if (y) { s += 5; break; } return s; } } return s;', [10, 11, 16, 10]),
})
