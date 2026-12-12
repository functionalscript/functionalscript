/**
 * No two source bindings of a parsed module have one number, in whatever
 * the module declares: imports, parameters and a rest, patterns with
 * defaults, rests, discards and empty patterns, loops, function groups and
 * nested functions.
 *
 * @import { BindingId } from '../../../js/ast/types.ts'
 * @import { SourceBlock, SourceStatement } from '../../../js/ast/sugar/source.ts'
 * @import { ResolvedModule } from '../types.ts'
 */

import { assert, assertStructurallySame } from '../../../asserts/module.f.js'
import { examples } from '../../examples/module.f.js'
import { parseFromTokens } from '../module.f.js'
import { tokenizeString } from '../proof.f.js'
import { sourceBindings, sourceCollisions } from './module.f.js'

/** The parsed module of a source text. @type {(source: string) => ResolvedModule} */
const parsed = source => {
    const [tag, value] = parseFromTokens(tokenizeString(source))
    if (tag === 'error') { throw value }
    return value
}

/** Numbers in ascending order. @type {(numbers: readonly number[]) => readonly number[]} */
const sorted = numbers => numbers.toSorted((a, b) => a - b)

/** The sorted numbers of a source text's bindings. @type {(text: string) => readonly number[]} */
const numbers = text => sorted(sourceBindings(parsed(text)))

/** @type {(statements?: SourceBlock['statements'], exit?: SourceBlock['exit']) => SourceBlock} */
const block = (statements = [], exit = ['yield', 0]) => ({ statements, exit })

/** A `for…of` of an item and a body. @type {(item: BindingId, body: SourceBlock) => SourceStatement} */
const forOf = (item, body) => ['for-of', { target: { kind: 'loop', index: 0 }, events: [], source: 0, item, body }]

/** A module that states the declarations given, over a body. @type {(ids: readonly BindingId[], body?: SourceBlock) => Pick<ResolvedModule, 'bindings' | 'body'>} */
const moduleOf = (ids, body = block()) => ({ bindings: ids.map(id => ({ id, isMutable: false, capturedBy: [] })), body })

/** Each program with how many source bindings it has at least. @type {readonly (readonly [string, number])[]} */
const programs = [
    // two declarations, which were both numbered zero
    ['const a = 1\nconst b = 2\nexport default [a, b]\n', 2],
    // imports and exports
    ['import a from "./a.f.js"\nimport b from "./b.f.js"\nexport const c = [a, b]\nexport const d = c\n', 4],
    // parameters, a rest, and functions inside functions
    ['export default (a, b, ...r) => (c, d) => { const e = x => [x, a, b, c, d, r]; return e }\n', 7],
    // patterns in parameters and in declarations, with a default, a rest and an elision
    ['export default ([a, , b = 1, ...c], { d, e: { f }, ...g }) => { const [h, [i]] = a; const { j, ...k } = d; return [b, c, f, g, h, i, j, k] }\n', 14],
    // a discard and an empty pattern, whose check has a binding and no token
    ['export default v => { const {} = v; const [] = v; const _ = v; const { length: n } = v; return n }\n', 6],
    // a loop's item and its pattern, twice
    ['export default v => { let n = 0; for (const [a, b] of v) { n = n + a + b } for (const c of v) { n = n + c } return n }\n', 8],
    // a function group, and one inside a function
    ['const a = () => b()\nconst b = () => a()\nexport default () => { const c = () => d(); const d = () => c(); return [a, b, c, d] }\n', 4],
    // the same name in sibling and nested scopes
    ['export default x => { const f = x => { const y = x; return y }; const g = x => { const y = x; return y }; return [f, g, x] }\n', 7],
]

export const proof = {
    // The declarations a module states, then the item of each `for…of` a
    // block of its body holds, however deep and each block once. A number
    // that stands anywhere else is no binding: a literal, a loop's source,
    // a write's target, a target's index.
    sourceBindings: () => {
        const inner = block([forOf(7, block())])
        const body = block([['if', 5, inner, inner], forOf(8, block([['write', 6, 9]]))], ['yield', ['array', [3, ['block', block([forOf(10, block())])]]]])
        assertStructurallySame(sourceBindings(moduleOf([4, 2])), [4, 2])
        assertStructurallySame(sorted(sourceBindings(moduleOf([4, 2], body))), [2, 4, 7, 8, 10])
        assertStructurallySame(sourceBindings(moduleOf([4, 2], body)).slice(0, 2), [4, 2])
    },
    // A number two bindings have is named once, however many have it, and
    // an item's number is a declaration's as much as another declaration's.
    sourceCollisions: () => {
        assertStructurallySame(sourceCollisions(moduleOf([3, 1, 2])), [])
        assertStructurallySame(sourceCollisions(moduleOf([3, 1, 3, 1, 3, 2])), [1, 3])
        assertStructurallySame(sourceCollisions(moduleOf([3, 1], block([forOf(2, block())]))), [])
        assertStructurallySame(sourceCollisions(moduleOf([3, 1], block([forOf(3, block([forOf(1, block())]))]))), [1, 3])
    },
    parsed: () => {
        for (const [source, least] of programs) {
            const module = parsed(source)
            assert(sourceBindings(module).length >= least, source)
            assertStructurallySame(sourceCollisions(module), [])
        }
    },
    // A binding is numbered by where it stands, so the text read again is
    // numbered alike, and a line added above moves every number.
    numberedByPlace: () => {
        const [source] = programs[2]
        assertStructurallySame(numbers(source), numbers(source))
        assert(numbers(source).every(index => index < 0))
        assertStructurallySame(numbers(`\n${source}`), numbers(source).map(index => index - 0x1_0000_0000))
    },
    // Every program of the examples list the parser admits.
    examples: () => {
        let admitted = 0
        for (const [, source] of examples) {
            const [tag, value] = parseFromTokens(tokenizeString(source))
            if (tag === 'error') { continue }
            admitted += 1
            assertStructurallySame(sourceCollisions(value), [])
        }
        assert(admitted > 20, admitted)
    },
}
