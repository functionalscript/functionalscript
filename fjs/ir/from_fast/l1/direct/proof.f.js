import { assertEq } from '../../../../asserts/module.f.js'
import { directOf } from './module.f.js'

export const proof = {
    // a call has a body only for exactly the arguments that the body takes
    count: () => {
        assertEq(directOf('slice', 1), 'sliceFrom')
        assertEq(directOf('slice', 2), 'slice')
        assertEq(directOf('slice', 0), null)
        assertEq(directOf('map', 1), 'map')
        assertEq(directOf('map', 2), null)
    },
    // a member function that has none
    none: () => assertEq(directOf('concat', 1), null),
}
