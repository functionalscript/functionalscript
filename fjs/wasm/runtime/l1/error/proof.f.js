import { assert } from '../../../../asserts/module.f.js'
import { entry } from '../../../../types/object/entry/module.f.js'
import { error } from './module.f.js'

/** The entries that copy the common runtime's text, not NaNVM's: a static's that NaNVM never threw for. */
const fromRuntime = /** @type {const} */ (['fromEntriesNotAnArray', 'fromEntriesEntry'])

export const proof = {
    // Each value is NaNVM's shape: the error's name, a colon, the message, but those that copy the common runtime's.
    shape: () => {
        for (const [name, value] of Object.entries(error)) {
            assert(value.startsWith('TypeError: ') || value.startsWith('RangeError: ') || fromRuntime.some(k => k === name), name)
        }
        for (const name of fromRuntime) { assert(entry(error, name) !== undefined, name) }
    },
}
