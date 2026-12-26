/**
 * @import { TNode } from '../types/types.ts'
 */

import { set as setSet } from './module.f.js'
import { cmp } from '../../string/module.f.js'
import { assertEq } from '../../../asserts/module.f.js'
import { stringifySorted } from '../../../media/json/module.f.js'
import { expectedSquares, set, squares } from '../testlib.f.js'

/** @type {(node: TNode<string>) => (value: string) => (g: (v: string | null) => string) => TNode<string>} */
const replace = node => value => g =>
    setSet(cmp(value))(g)(node)

export const proof = /** @type {const} */ ({
    // One entry per `n`, each building its tree from scratch, so a reshaping
    // bug is reported at the first `n` it breaks rather than at every later
    // one.
    growth: expectedSquares.map(([n, expected]) => () => assertEq(stringifySorted(squares(n)), expected)),
    replace: [
        () => {
            const tree = /** @type {const} */ (['1'])
            const replaced = replace(tree)('1')(value => {
                assertEq(value, '1')
                return '1-updated'
            })
            assertEq(stringifySorted(replaced), '["1-updated"]')
        },
        () => {
            const tree = /** @type {const} */ (['1', '2'])
            const replaced = replace(tree)('2')(value => {
                assertEq(value, '2')
                return '2-updated'
            })
            assertEq(stringifySorted(replaced), '["1","2-updated"]')
        },
        // Replacing a key already stored as a branch separator (rather than in
        // a leaf) exercises the replacing arms of the walk's branch cases,
        // which plain sequential inserts never reach.
        () => {
            const _map = squares(10)
            // top level is a Branch3 with "4" as its separator
            assertEq(stringifySorted(_map), '[[["1","100"],"16",["25","36"]],"4",[["49"],"64",["81","9"]]]')
            const replaced = replace(_map)('4')(() => '4-updated')
            assertEq(stringifySorted(replaced), '[[["1","100"],"16",["25","36"]],"4-updated",[["49"],"64",["81","9"]]]')
        },

        () => {
            const _map = squares(13)
            // top level is a Branch5 with "16" as its first separator (i === 1)
            // and "4" as its second separator (i === 3), so both replacing
            // arms of a branch of width 5 are reachable from this one fixture.
            assertEq(
                stringifySorted(_map),
                '[[["1"],"100",["121","144"]],"16",[["169"],"25",["36"]],"4",[["49"],"64",["81","9"]]]',
            )
            const replacedFirst = replace(_map)('16')(() => '16-updated')
            assertEq(
                stringifySorted(replacedFirst),
                '[[["1"],"100",["121","144"]],"16-updated",[["169"],"25",["36"]],"4",[["49"],"64",["81","9"]]]',
            )
            const replacedSecond = replace(_map)('4')(() => '4-updated')
            assertEq(
                stringifySorted(replacedSecond),
                '[[["1"],"100",["121","144"]],"16",[["169"],"25",["36"]],"4-updated",[["49"],"64",["81","9"]]]',
            )
        },

        // Replacing the first value of a two-value leaf exercises the
        // `i === 1` arm of `leaf2`, which the fixtures above never reach:
        // their two-value-leaf replaces all land on the second value.
        () => {
            /** @type {TNode<string>} */
            const _map = set(['1'])('2')
            assertEq(stringifySorted(_map), '["1","2"]')
            const replaced = replace(_map)('1')(() => '1-updated')
            assertEq(stringifySorted(replaced), '["1-updated","2"]')
        },
    ],
    throw: {
        // A node of no B-tree width is refused, as `find` refuses it.
        rejectsWidth: () => replace(/** @type {never} */ (['1', '2', '3', '4']))('1')(() => '1'),
        // An answer of the comparison that is no sign is refused, at each comparison of each width.
        rejectsSign: [1, 2, 5, 13].flatMap(n => {
            /** @type {(answer: (value: string) => number) => TNode<string>} */
            const insert = answer => setSet(/** @type {never} */ (answer))(() => 'x')(squares(n))
            return [() => insert(() => NaN), () => insert(() => 2)]
        }),
        // the second value of a leaf and of a branch: every comparison before it answers 1
        rejectsSecondSign: [[2, '4'], [13, '4']].map(([n, at]) => () =>
            setSet(/** @type {never} */ (/** @type {(value: string) => number} */ (value => value === at ? NaN : 1)))(() => 'x')(squares(Number(n)))),
    },
})
