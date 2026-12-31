import { assert, assertEq } from '../../../../fjs/asserts/module.f.js'
import { report, suggestedText } from '../../../../fjs/compiler/refused_demo/module.f.js'
import alternative from './alternative.f.js'
import { demo, sample, suggestion } from './demo.f.js'

export const proof = {
    // `mod.export-after-default` (spec/todo/refused-constructs.md): the message and the position.
    refused: () => {
        const r = report(sample)
        assert(r[0] === 'error', 'mod.export-after-default is accepted')
        assertEq(r[1][1], "sample.mjs:2:1 - error: `export default` must be the last statement of the module")
    },
    alternative: () => assertEq(String(alternative), "1"),
    // The proposed message is at the refused token, and its fix is the alternative's line.
    suggested: () => {
        const r = report(sample)
        assert(r[0] === 'error')
        const text = suggestedText(suggestion)(sample)(r[1])
        assert(text.includes(`\n          ${suggestion.fix}\n`), text)
    },
    demo: () => assertEq(demo.init.source[0], 'loading'),
}
