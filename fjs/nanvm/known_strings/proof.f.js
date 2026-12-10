import { assertEq } from '../../asserts/module.f.js'
import { occurrences } from '../../types/string/module.f.js'
import { generate, knownStrings } from './module.f.js'

export const proof = {
    descriptors: () => {
        const rust = generate().replaceAll('\n    ', ' ')
        for (const [value, name] of Object.entries(knownStrings)) {
            assertEq(occurrences(`pub static ${name}: StaticString = ascii("${value}");`)(rust), 1)
        }
    },
}
