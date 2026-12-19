/**
 * The generator of L1's [case tables](../gen.module.f.js), from the files of
 * the Unicode Character Database kept beside it (see [README](./README.md)):
 *
 * ```text
 * UnicodeData.txt, SpecialCasing.txt, DerivedCoreProperties.txt
 *     -> tablesText -> fjs/wasm/runtime/l1/case/gen.module.f.js
 * ```
 *
 * `toUpperCase` and `toLowerCase` apply the full case maps of Unicode
 * without a language: the simple map of `UnicodeData.txt` (fields 12 and
 * 13), replaced by the unconditional maps of `SpecialCasing.txt`. Its
 * conditional maps are left out: those of a language apply to no
 * JavaScript case conversion, and the only other one, the final sigma, is
 * L1's own rule, which reads the ranges of the properties `Cased` and
 * `Case_Ignorable` of `DerivedCoreProperties.txt`.
 *
 * The files are read from the repository, never from the network, so that
 * `npm run gen` writes the same tables on every run.
 *
 * @module
 * @import { Effect, IoChannel } from '../../../../../effects/types.ts'
 * @import { NodeProgram, ReadWhole } from '../../../../../effects/node/types.ts'
 * @import { StringMap } from '../../../../../types/object/types.ts'
 */

import { errorMessage, foldStep, pureError, pureOk, resultStep, step } from '../../../../../effects/module.f.js'
import { errorExit, readWholeBytes, writeFiles } from '../../../../../effects/node/module.f.js'
import { fromU8List } from '../../../../../text/utf8/module.f.js'
import { entry } from '../../../../../types/object/entry/module.f.js'

/** Where the source files are. @type {string} */
export const directory = 'fjs/wasm/runtime/l1/case/ucd'

/** Where the tables are written. @type {string} */
export const path = 'fjs/wasm/runtime/l1/case/gen.module.f.js'

/** The source files, in the order {@link tablesText} takes them. */
export const sources = /** @type {const} */ (['UnicodeData.txt', 'SpecialCasing.txt', 'DerivedCoreProperties.txt'])

/** A map of a code point: the code point and what it maps to. */
/** @typedef {readonly [number, readonly number[]]} Map1 */

/** The number of a code point written in hexadecimal, as the files write it. @type {(h: string) => number} */
const codePoint = h => Number(`0x${h}`)

/** The code points of a field: hexadecimal numbers apart by spaces. @type {(field: string) => readonly number[]} */
const codePoints = field => field.split(' ').filter(h => h !== '').map(codePoint)

/** The data of each line of a file: what precedes `#`, trimmed, and only lines with some. @type {(text: string) => readonly string[]} */
const dataLines = text => text.split('\n').map(line => line.split('#')[0].trim()).filter(line => line !== '')

/** The fields of a data line, apart by `;`, trimmed. @type {(line: string) => readonly string[]} */
const fields = line => line.split(';').map(f => f.trim())

/** The field `i` of `fs`, `''` where there is none. @type {(fs: readonly string[], i: number) => string} */
const field = (fs, i) => fs.at(i) ?? ''

/**
 * The full maps of `UnicodeData.txt`'s simple field `column` (12 upper, 13
 * lower), each replaced by the unconditional map of `SpecialCasing.txt`
 * where it has one (its field `special`: 1 lower, 3 upper), in code point
 * order, and only those to something other than the code point itself.
 *
 * @type {(unicodeData: string, specialCasing: string, column: number, special: number) => readonly Map1[]}
 */
export const fullMaps = (unicodeData, specialCasing, column, special) => {
    /** @type {StringMap<readonly number[]>} */
    const specials = Object.fromEntries(dataLines(specialCasing)
        .map(fields)
        .filter(fs => field(fs, 4) === '')
        .map(fs => [String(codePoint(field(fs, 0))), codePoints(field(fs, special))]))
    return dataLines(unicodeData)
        .map(fields)
        .map(fs => {
            const c = codePoint(field(fs, 0))
            const s = entry(specials, String(c))
            const simple = field(fs, column)
            /** @type {Map1} */
            const m = [c, s !== undefined ? s : simple === '' ? [c] : [codePoint(simple)]]
            return m
        })
        .filter(([c, m]) => m.length !== 1 || m[0] !== c)
}

/** A run: `start, end, delta, step`. */
/** @typedef {readonly [number, number, number, number]} Run */

/**
 * The runs of the maps of one code point to one other, in order: a map
 * joins the last run where it has the same delta, and it is 1 or 2 past a
 * run of one (which then takes that step), or its step past a longer one.
 *
 * @type {(maps: readonly Map1[]) => readonly Run[]}
 */
export const runsOf = maps => maps
    .filter(([, m]) => m.length === 1)
    .reduce((runs, [c, m]) => {
        const d = Number(m[0]) - c
        const last = runs.at(-1)
        if (last !== undefined) {
            const [start, end, delta, by] = last
            const gap = c - end
            if (delta === d && (start === end ? gap === 1 || gap === 2 : gap === by)) {
                /** @type {Run} */
                const joined = [start, c, d, gap]
                return [...runs.slice(0, -1), joined]
            }
        }
        /** @type {Run} */
        const run = [c, c, d, 1]
        return [...runs, run]
    }, /** @type {readonly Run[]} */ ([]))

/**
 * The ranges, inclusive, of the property `name` in `DerivedCoreProperties.txt`,
 * sorted, two adjacent ones made one.
 *
 * @type {(derived: string, name: string) => readonly (readonly [number, number])[]}
 */
export const rangesOf = (derived, name) => dataLines(derived)
    .map(fields)
    .filter(fs => field(fs, 1) === name)
    .map(fs => {
        const ends = field(fs, 0).split('..').map(codePoint)
        /** @type {readonly [number, number]} */
        const r = [Number(ends[0]), Number(ends.at(-1))]
        return r
    })
    .toSorted((x, y) => x[0] - y[0])
    .reduce((rs, [a, b]) => {
        const last = rs.at(-1)
        /** @type {readonly [number, number]} */
        const r = [a, b]
        return last !== undefined && last[1] + 1 === a ? [...rs.slice(0, -1), [last[0], b]] : [...rs, r]
    }, /** @type {readonly (readonly [number, number])[]} */ ([]))

/** Digits of a whole number in groups of three, apart by `_`. @type {(digits: string) => string} */
const grouped = digits => digits.length <= 3 ? digits : `${grouped(digits.slice(0, -3))}_${digits.slice(-3)}`

/** A delta: in groups of three from 10,000 on. @type {(n: number) => string} */
export const decimal = n => {
    const a = n < 0 ? -n : n
    return `${n < 0 ? '-' : ''}${a >= 10_000 ? grouped(String(a)) : String(a)}`
}

/** A code point: `0x`, upper case, the last four digits apart by `_` past four. @type {(n: number) => string} */
export const hex = n => {
    const h = n.toString(16).toUpperCase()
    return `0x${h.length > 4 ? `${h.slice(0, -4)}_${h.slice(-4)}` : h}`
}

/** A string literal of code points, escaping each past ASCII. @type {(cps: readonly number[]) => string} */
export const literal = cps => `'${cps.map(c =>
    c < 0x80 ? String.fromCharCode(c)
    : c <= 0xFFFF ? `\\u${c.toString(16).toUpperCase().padStart(4, '0')}`
    : `\\u{${c.toString(16).toUpperCase()}}`).join('')}'`

/** `xs` in parts of `n`. @type {(xs: readonly string[], n: number) => readonly (readonly string[])[]} */
const parts = (xs, n) => xs.length <= n ? [xs] : [xs.slice(0, n), ...parts(xs.slice(n), n)]

/**
 * Items as rows of 64, eight to a line: a lowering builds a literal of
 * rows, each a literal of 64 items, never one long literal.
 *
 * @type {(items: readonly string[]) => string}
 */
export const rows = items => parts(items, 64)
    .map(row => `    [\n${parts(row, 8).map(line => `        ${line.join(', ')},`).join('\n')}\n    ],`)
    .join('\n')

/** One exported table: its doc, name, item type and rows. @type {(doc: string, name: string, item: string, items: readonly string[]) => string} */
const table = (doc, name, item, items) =>
    `/** ${doc} */\nexport const ${name} = /** @type {readonly (readonly ${item}[])[]} */ ([\n${rows(items)}\n])`

/** The Unicode version that a file's first line names, such as `# SpecialCasing-17.0.0.txt`. @type {(text: string) => string} */
export const versionOf = text => {
    const first = text.split('\n', 1).join('')
    const name = first.split('-').slice(1, 2).join('')
    return name.split('.txt', 1).join('')
}

/** The items of runs, four each. @type {(runs: readonly Run[]) => readonly string[]} */
const runItems = runs => runs.flatMap(([a, b, d, by]) => [hex(a), hex(b), decimal(d), String(by)])

/** The maps to more than one code point. @type {(maps: readonly Map1[]) => readonly Map1[]} */
const specials = maps => maps.filter(([, m]) => m.length !== 1)

/** The items of ranges, two each. @type {(rs: readonly (readonly [number, number])[]) => readonly string[]} */
const rangeItems = rs => rs.flatMap(([a, b]) => [hex(a), hex(b)])

/**
 * The text of the tables, from the text of each of the {@link sources}.
 *
 * @type {(unicodeData: string, specialCasing: string, derived: string) => string}
 */
export const tablesText = (unicodeData, specialCasing, derived) => {
    const version = versionOf(specialCasing)
    const upper = fullMaps(unicodeData, specialCasing, 12, 3)
    const lower = fullMaps(unicodeData, specialCasing, 13, 1)
    return [
        '/**',
        ` * The case maps of Unicode ${version} that L1's \`toUpperCase\` and \`toLowerCase\``,
        ' * apply: the full maps without a language, read from the Unicode Character',
        ` * Database ${version} files in [ucd](./ucd/README.md) by [its generator](./ucd/module.f.js).`,
        ' * Another engine may use another version of Unicode: the proofs of L1',
        ' * check goldens, not the engine at hand.',
        ' *',
        ' * The numbers of a table are in rows of 64, so that no literal is long.',
        ' * A map of one code point to one other is a run `start, end, delta, step`:',
        ' * each code point from `start` to `end`, `step` apart, maps to itself',
        ' * plus `delta`. The runs are sorted and do not overlap. A map to more than',
        ' * one code point is in the special lists: the code points, sorted, and their maps.',
        ' *',
        ' * `cased` and `caseIgnorable` are the ranges, inclusive and sorted, of the',
        ' * properties `Cased` and `Case_Ignorable`, which the final sigma rule of',
        ' * `toLowerCase` reads.',
        ' *',
        ' * Generated by `npm run gen`: do not edit.',
        ' *',
        ' * @module',
        ' */',
        '',
        table('The runs of `toUpperCase`, four numbers each.', 'upperRuns', 'number', runItems(runsOf(upper))),
        '',
        table('The code points, sorted, that `toUpperCase` maps to more than one.', 'upperSpecialPoints', 'number', specials(upper).map(([c]) => hex(c))),
        '',
        table('The maps of {@link upperSpecialPoints}, in their order.', 'upperSpecialMaps', 'string', specials(upper).map(([, m]) => literal(m))),
        '',
        table('The runs of `toLowerCase`, four numbers each.', 'lowerRuns', 'number', runItems(runsOf(lower))),
        '',
        table('The code points, sorted, that `toLowerCase` maps to more than one.', 'lowerSpecialPoints', 'number', specials(lower).map(([c]) => hex(c))),
        '',
        table('The maps of {@link lowerSpecialPoints}, in their order.', 'lowerSpecialMaps', 'string', specials(lower).map(([, m]) => literal(m))),
        '',
        table('The ranges of `Cased`, two numbers each.', 'cased', 'number', rangeItems(rangesOf(derived, 'Cased'))),
        '',
        table('The ranges of `Case_Ignorable`, two numbers each.', 'caseIgnorable', 'number', rangeItems(rangesOf(derived, 'Case_Ignorable'))),
        '',
    ].join('\n')
}

/**
 * The texts of the {@link sources}, in their order, each refused unless it
 * is correct UTF-8.
 *
 * @type {Effect<ReadWhole, readonly string[], IoChannel | string>}
 */
const texts = foldStep(pureOk(sources), /** @type {readonly string[]} */ ([]), name => acc => step(
    readWholeBytes(`${directory}/${name}`),
    bytes => {
        const text = fromU8List(bytes)
        /** @type {Effect<never, readonly string[], string>} */
        const next = text === null ? pureError(`${directory}/${name}: not UTF-8 text`) : pureOk([...acc, text])
        return next
    }))

/**
 * Reads the {@link sources} and writes the tables at {@link path}; a source
 * that cannot be read, or is not UTF-8, exits with its message.
 *
 * @type {NodeProgram}
 */
export const main = _options => {
    const written = step(texts, ([unicodeData, specialCasing, derived]) =>
        writeFiles([[path, tablesText(String(unicodeData), String(specialCasing), String(derived))]]))
    return resultStep(written, r => r[0] === 'ok' ? pureOk(0) : errorExit(typeof r[1] === 'string' ? r[1] : errorMessage(r[1])))
}
