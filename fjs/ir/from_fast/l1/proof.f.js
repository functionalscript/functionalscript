import { assertEq } from '../../../asserts/module.f.js'
import { caseTables, l1Runtime, l1Throws, l1Whole } from './module.f.js'

export const proof = /** @type {const} */ ({
    runtime: () => {
        const { errors, tables } = l1Runtime([['a', 'A']])
        assertEq(errors.table[0][1], 'A')
        assertEq(tables.table, caseTables)
        assertEq(caseTables.map(([name]) => name).join(), 'upperRuns,upperSpecialPoints,upperSpecialMaps,lowerRuns,lowerSpecialPoints,lowerSpecialMaps,cased,caseIgnorable')
    },
    // Every subject of the slices is one of the whole's.
    whole: () => {
        assertEq(l1Whole.functionText.params.length, l1Throws.functionText.params.length)
        assertEq(l1Whole.mapMethod.params.map(([name]) => name).join(), 'o,args')
        assertEq(l1Whole.reduceFrom.params.map(([name]) => name).join(), 'o,a,b')
        assertEq(l1Whole.sliceFrom.params.map(([name]) => name).join(), 'o,a')
    },
})
