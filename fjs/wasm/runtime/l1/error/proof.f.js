import { assert } from '../../../../asserts/module.f.js'
import { error } from './module.f.js'

export const proof = {
    // Each value is NaNVM's shape: the error's name, a colon, the message; but `in` of a value that is no object,
    // whose text is NaNVM's known string `IN_NOT_OBJECT` as it is.
    shape: () => {
        for (const [name, value] of Object.entries(error)) {
            assert(name === 'inNotAnObject' || value.startsWith('TypeError: ') || value.startsWith('RangeError: ') || value.startsWith('SyntaxError: '), name)
        }
        assert(error.inNotAnObject === 'in: not an object')
    },
}
