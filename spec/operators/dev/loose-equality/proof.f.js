import { assert, assertEq } from '../../../../fjs/asserts/module.f.js'
import { report, suggestedText } from '../../../../fjs/compiler/refused_demo/module.f.js'
import alternative from './alternative.f.js'
import { demo, sample, suggestion } from './demo.f.js'

export const proof = {
    // `op.loose-equality` (spec/todo/refused-constructs.md): the message and the position.
    refused: () => {
        const r = report(sample)
        assert(r[0] === 'error', 'op.loose-equality is accepted')
        assertEq(r[1][1], "sample.mjs - error: == AST-to-FAST conversion is not implemented")
    },
    alternative: () => assertEq(String(alternative), "true"),
    // The proposed message is for the conversion refusal, and its fix is the alternative's line.
    suggested: () => {
        const r = report(sample)
        assert(r[0] === 'error')
        const text = suggestedText(suggestion)(sample)(r[1])
        assert(text.includes(`\n         ${suggestion.fix}\n`), text)
    },
    demo: () => assertEq(demo.init.source[0], 'loading'),
}
