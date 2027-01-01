/**
 * The proofs of a program lowered as tasks (`lowerParts` of
 * [`lower`](./module.f.js)): in whichever tasks a host does them, the module
 * and the refusals are those of `lowerMade`.
 *
 * @import { _LowerRuntime, _Made, _Tasks } from './types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { reached } from '../../effects/node/tasks/module.f.js'
import { okThen } from '../../types/result/module.f.js'
import { any } from '../l0/module.f.js'
import { fn, get } from '../module.f.js'
import { settleSplit } from '../split/module.f.js'
import { lowerMade, lowerParts } from './module.f.js'
import { programRuntime, standIn } from './stand_in.f.js'
import { sourceOf } from './testlib.f.js'

/** The stand-in for L1, with the body of the helper `entry`. */
const withEntry = { ...standIn, functions: [...standIn.functions, /** @type {const} */ (['entry', fn([['o', any], ['k', any]], any, get('o'))])] }

/** @type {_LowerRuntime} */
const runtime = { ...programRuntime, l1: withEntry, inlineLimit: 0, d1: {} }

/** The program `text` made of its tasks, but the answers of those that `lost` names. @type {(text: string, lost: (k: number) => boolean) => Result<_Made, string>} */
const byTasks = (text, lost) => okThen(/** @type {(t: _Tasks) => Result<_Made, string>} */ (({ task, roots, count, whole }) =>
    settleSplit(whole(reached(task, roots, count).map((x, k) => lost(k) ? undefined : x)))))(lowerParts(runtime)(assertOk(sourceOf(text)).fast))

/** Both lowerings of `text`, which must be one, with every answer, with none, and with each second one. @type {(text: string) => Result<_Made, string>} */
const same = text => {
    const expected = lowerMade({}, runtime)(assertOk(sourceOf(text)).fast)
    for (const lost of [() => false, () => true, (/** @type {number} */ k) => k % 2 === 1]) {
        assertStructurallySame(byTasks(text, lost), expected)
    }
    return expected
}

/** A program with a function of each kind that has a task: exports, one that calls itself, outlined ones, closures, and a constant that makes one. */
const kinds = [
    'const table = { a: x => [x, 1], b: x => y => [x, y] }',
    'const twice = x => [x, x]',
    'const down = n => n === 0 ? [] : [twice(n), down(n - 1)]',
    'const unused = x => twice(twice(x))',
    'export const f = a => [down(a), table.b(a)]',
    'export const g = a => a.map(x => () => twice(x))',
    'export const h = 1',
].join('\n')

export const proof = {
    kinds: () => {
        const { made } = assertOk(same(kinds))
        const names = made.map(([k]) => k)
        // what no export reaches has no function
        assert(['f', 'g', '#h0', '#o0'].every(k => names.includes(k)), names)
    },
    // the code of a helper that L1 has a body for is in the module only where something reached uses it
    helpers: () => {
        const entry = 'const entry = (a, b) => {\n    const x = Object.getOwnPropertyDescriptor(a, b);\n    return x?.enumerable ? x.value : undefined;\n};\n'
        /** @type {(text: string) => boolean} */
        const has = text => assertOk(same(text)).made.some(([k]) => k === '#helper.entry')
        assert(has(`${entry}export const f = o => [o, entry]`))
        assert(!has(`${entry}export const f = o => [o]`))
    },
    // the code of a closure's calls that give every stage at once is a task's too
    staged: () => {
        const { made } = assertOk(same('const find = c => v => a => [c(v), a, v]\nconst cmp = x => [x]\nexport const f = (a, v) => find(cmp)(v)(a)'))
        assert(made.some(([k]) => k === '#f2$d'))
    },
    // a constant that no function reads is kept where its value may throw, and refuses the program where the lowering refuses it
    constants: () => {
        assertEq(assertOk(same('const k = null.a\nexport const f = a => a')).module.constants?.some(([k]) => k === '#c0'), true)
        assertEq(assertError(same('const k = 2n ** 2n\nexport const f = a => a')), '#c0: ** is not in this slice')
    },
    // a task leads to the ones that its function names, so those that nothing reaches are left
    roots: () => {
        const { task, roots, count } = assertOk(lowerParts(runtime)(assertOk(sourceOf(kinds)).fast))
        assertEq(roots.length, 3)
        assert(reached(task, roots, count).some(x => x === undefined))
    },
    // the first refusal in the module's order, whichever task found one
    refusals: () => {
        assertEq(assertError(same('export const f = a => a ** 2n\nexport const g = a => 1n ** a')), 'f: ** is not in this slice')
        assertEq(assertError(same('const h = x => x ** 1n + h(x)\nexport const f = a => a\nexport const g = a => h(a)')), '#h0: ** is not in this slice')
        assertEq(assertError(same('export const f = a => b => b ** a')), '#f1: ** is not in this slice')
    },
}
