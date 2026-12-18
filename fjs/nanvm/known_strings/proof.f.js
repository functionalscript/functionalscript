import { assertEq } from '../../asserts/module.f.js'
import { occurrences } from '../../types/string/module.f.js'
import { generate, knownStrings } from './module.f.js'

export const proof = {
    descriptors: () => {
        const rust = generate().replaceAll('\n    ', ' ').replaceAll('\n};', ' };')
        for (const [value, name] of Object.entries(knownStrings)) {
            const units = `static UNITS: [u8; ${value.length}] = *b"${value}";`
            assertEq(occurrences(`pub static ${name}: StaticString = { ${units} ascii(&UNITS) };`)(rust), 1)
        }
    },
}
