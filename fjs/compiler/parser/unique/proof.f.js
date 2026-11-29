/**
 * No two source bindings of a parsed module have one number, in whatever
 * the module declares: imports, parameters and a rest, patterns with
 * defaults, rests, discards and empty patterns, loops, function groups and
 * nested functions.
 */

import { assert, assertEq, assertStructurallySame } from '../../../asserts/module.f.js'
import { examples } from '../../examples/module.f.js'
import { parseFromTokens } from '../module.f.js'
import { tokenizeString } from '../proof.f.js'
import { sourceBindings, sourceCollisions } from './module.f.js'

/** The parsed module of a source text. @type {(source: string) => unknown} */
const parsed = source => {
    const [tag, value] = parseFromTokens(tokenizeString(source))
    assert(tag === 'ok', value)
    return value
}

/** The sorted numbers of a source text's bindings. @type {(text: string) => readonly number[]} */
const numbers = text => sourceBindings(parsed(text)).map(item => item.index).toSorted((a, b) => a - b)

/** A binding of a number, as a value of no known type. @type {(index: number) => unknown} */
const binding = index => ({ index })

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
    // The walk finds a binding wherever it is held, once for each object,
    // and takes nothing else for one.
    sourceBindings: () => {
        const a = /** @type {const} */ ({ index: 1 })
        const b = /** @type {const} */ ({ index: 1 })
        const tree = /** @type {const} */ ([a, { held: [a, b], target: { kind: 'loop', index: 1 }, text: 'index', none: null, empty: {} }])
        const found = sourceBindings(tree)
        assertEq(found.length, 2)
        assert(found.includes(a) && found.includes(b))
        assertStructurallySame(sourceBindings(7), [])
        assertStructurallySame(sourceBindings(a), [a])
    },
    // A number two bindings have is named once, however many have it.
    sourceCollisions: () => {
        assertStructurallySame(sourceCollisions([binding(3), binding(1), binding(2)]), [])
        assertStructurallySame(sourceCollisions([binding(3), binding(1), binding(3), binding(1), binding(3), binding(2)]), [1, 3])
        // one object held twice is one binding
        const shared = binding(5)
        assertStructurallySame(sourceCollisions([shared, shared]), [])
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
