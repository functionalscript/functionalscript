/**
 * Fixtures written as evaluated EDAG, taken to the host values they stand
 * for: what lets a proof of the host stack run the cases the present
 * stack is proved with ([the issue](../../todo/host-values.md)). The
 * other direction is [`toEdag`](../module.f.js).
 *
 * @module
 * @import { Value } from '../types.ts'
 * @import { Fixture } from './types.ts'
 */

import { isArray } from '../../../types/array/module.f.js'
import { isStatic } from '../../module.f.js'
import { described, staticFunction } from '../operations/module.f.js'

/**
 * The host value a fixture stands for: data as the host's, a closure over
 * its captures, a static as the one function of its name, and a helper as
 * a function of its own. Each call answers new containers and functions.
 *
 * @type {(fixture: Fixture) => Value}
 */
export const fromEdag = fixture => {
    if (!isArray(fixture)) { return fixture }
    switch (fixture[0]) {
        case 'undefined': { return undefined }
        case '[]': { return fixture[1].map(fromEdag) }
        case '{}': { return Object.fromEntries(fixture[1].map(([, key, held]) => [key, fromEdag(held)])) }
        case '=>': { return described(['=>', fixture[1], fixture[2].map(fromEdag), fixture[3]]) }
        default: { return isStatic(fixture) ? staticFunction(fixture[0]) : described(fixture) }
    }
}
