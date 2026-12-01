import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { reduce, reduceRight } from './module.f.js'

/** @type {(accumulator: unknown, value: unknown, index: number) => readonly unknown[]} */
const step = (accumulator, value, index) => [accumulator, value, index]

/** @type {(accumulator: unknown, value: unknown) => never} */
const fail = (_accumulator, value) => { throw value }

export const proof = /** @type {const} */ ({
    order: () => {
        const input = /** @type {const} */ (['a', 'b', 'c'])
        assertStructurallySame(reduce(input, step), [['a', 'b', 1], 'c', 2])
        assertStructurallySame(reduceRight(input, step), [['c', 'b', 1], 'a', 0])
        assertStructurallySame(reduce(input, step, '>'), [[['>', 'a', 0], 'b', 1], 'c', 2])
        assertStructurallySame(reduceRight(input, step, '>'), [[['>', 'c', 2], 'b', 1], 'a', 0])
    },
    identity: () => {
        const seed = /** @type {const} */ ({})
        const first = /** @type {const} */ ({})
        const last = /** @type {const} */ ({})
        const input = /** @type {const} */ ([first, last])
        /** @type {(firstIndex: number) => (...args: readonly [unknown, unknown, number, readonly unknown[]]) => unknown} */
        const visit = firstIndex => (...args) => {
            const [prior, value, index, receiver] = args
            assertEq(args.length, 4)
            assertEq(receiver, input)
            assertEq(value, input[Number(index)])
            assertEq(prior, index === firstIndex ? seed : input[Number(firstIndex)])
            return value
        }
        assertEq(reduce(input, visit(0), seed), last)
        assertEq(reduceRight(input, visit(1), seed), first)
        for (const fold of /** @type {const} */ ([reduce, reduceRight])) {
            assertEq(fold([], fail, seed), seed)
            assertEq(fold([first], fail), first)
            assertEq(fold([], fail, undefined), undefined)
            assertStructurallySame(fold([first], step, undefined, 'ignored'), [undefined, first, 0])
        }
    },
    throw: {
        leftInvalidEmpty: () => reduce([], undefined),
        rightInvalidEmpty: () => reduceRight([], undefined),
        leftInvalidSingleton: () => reduce([0], {}),
        rightInvalidSingleton: () => reduceRight([0], {}),
        leftEmpty: () => reduce([], step),
        rightEmpty: () => reduceRight([], step),
        leftCallback: () => reduce(['left', 'right'], fail, undefined),
        rightCallback: () => reduceRight(['left', 'right'], fail, undefined),
    },
})
