/**
 * @import { State } from '../../../../../effects/node/virtual/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../../../../asserts/module.f.js'
import { foldStep, pureOk, step } from '../../../../../effects/module.f.js'
import { exitCode, mkdir, readUtf8File, writeFile, writeUtf8File } from '../../../../../effects/node/module.f.js'
import { defaultNodeProgramOptions, emptyState, virtual } from '../../../../../effects/node/virtual/module.f.js'
import { u8ListToVecMsb } from '../../../../../types/bit_vec/module.f.js'
import { decimal, directory, fullMaps, hex, literal, main, path, rangesOf, rows, runsOf, sources, tablesText, versionOf } from './module.f.js'

/** Lines of `UnicodeData.txt`: fields 0, 12 (upper) and 13 (lower) are what the tables read. */
const unicodeData = [
    '0041;LATIN CAPITAL LETTER A;Lu;0;L;;;;;N;;;;0061;',
    '0042;LATIN CAPITAL LETTER B;Lu;0;L;;;;;N;;;;0062;',
    '0044;LATIN CAPITAL LETTER D;Lu;0;L;;;;;N;;;;0064;',
    '0061;LATIN SMALL LETTER A;Ll;0;L;;;;;N;;;0041;;0041',
    '0062;LATIN SMALL LETTER B;Ll;0;L;;;;;N;;;0042;;0042',
    '0064;LATIN SMALL LETTER D;Ll;0;L;;;;;N;;;0044;;0044',
    '00DF;LATIN SMALL LETTER SHARP S;Ll;0;L;;;;;N;;;;;',
    '0100;LATIN CAPITAL LETTER A WITH MACRON;Lu;0;L;0041 0304;;;;N;;;;0101;',
    '0101;LATIN SMALL LETTER A WITH MACRON;Ll;0;L;0041 0304;;;;N;;;0100;;0100',
    '0102;LATIN CAPITAL LETTER A WITH BREVE;Lu;0;L;0041 0306;;;;N;;;;0103;',
    '0103;LATIN SMALL LETTER A WITH BREVE;Ll;0;L;0041 0306;;;;N;;;0102;;0102',
    '0130;LATIN CAPITAL LETTER I WITH DOT ABOVE;Lu;0;L;0049 0307;;;;N;;;;0069;',
    '03A3;GREEK CAPITAL LETTER SIGMA;Lu;0;L;;;;;N;;;;03C3;',
    '0030;DIGIT ZERO;Nd',
    '10400;DESERET CAPITAL LETTER LONG I;Lu;0;L;;;;;N;;;;10428;',
    '',
].join('\n')

/** `SpecialCasing.txt`: an unconditional map, a conditional one (left out), comments and blank lines. */
const specialCasing = [
    '# SpecialCasing-17.0.0.txt',
    '# Date: 2025-07-31',
    '',
    '00DF; 00DF; 0053 0073; 0053 0053; # LATIN SMALL LETTER SHARP S',
    '0130; 0069 0307; 0130; 0130; # LATIN CAPITAL LETTER I WITH DOT ABOVE',
    '03A3; 03C2; 03A3; 03A3; Final_Sigma; # GREEK CAPITAL LETTER SIGMA',
    '',
].join('\n')

/** `DerivedCoreProperties.txt`: two adjacent ranges made one, out of order, and another property. */
const derived = [
    '# DerivedCoreProperties-17.0.0.txt',
    '0061..007A    ; Cased # L&  [26]',
    '0041..005A    ; Cased # L&  [26]',
    '005B          ; Cased # Sm',
    '00AA          ; Cased # Lo',
    '0027          ; Case_Ignorable # Po',
    '',
].join('\n')

/** Each code point's char, as one byte, so a fixture can spell bytes that are no UTF-8. @type {(s: string) => readonly number[]} */
const bytesOf = s => [...s].map(c => c.codePointAt(0) ?? 0)

/** A virtual filesystem with the source files `texts`, by name. @type {(texts: readonly (readonly [string, string])[]) => State} */
const withSources = texts => {
    const made = mkdir(directory, { recursive: true })
    const written = foldStep(pureOk(texts), null, ([name, text]) => () => step(writeUtf8File(`${directory}/${name}`, text), () => pureOk(null)))
    return virtual(emptyState)(step(made, () => written))[0]
}

/** The three fixtures as the sources, in order. @type {readonly (readonly [string, string])[]} */
const fixtures = [[sources[0], unicodeData], [sources[1], specialCasing], [sources[2], derived]]

export const proof = {
    // Full maps: the simple map, replaced by an unconditional special one; a conditional one is left out; a map to itself is none.
    fullMaps: () => {
        assertStructurallySame(fullMaps(unicodeData, specialCasing, 12, 3), [
            [0x61, [0x41]], [0x62, [0x42]], [0x64, [0x44]], [0xDF, [0x53, 0x53]], [0x101, [0x100]], [0x103, [0x102]],
        ])
        assertStructurallySame(fullMaps(unicodeData, specialCasing, 13, 1), [
            [0x41, [0x61]], [0x42, [0x62]], [0x44, [0x64]], [0x100, [0x101]], [0x102, [0x103]], [0x130, [0x69, 0x307]], [0x3A3, [0x3C3]], [0x1_0400, [0x1_0428]],
        ])
    },
    // A run of one takes a step of 1 or 2; a longer run keeps its step; another delta starts a run.
    runsOf: () => {
        assertStructurallySame(runsOf([[0x41, [0x61]], [0x42, [0x62]], [0x44, [0x64]], [0x100, [0x101]], [0x102, [0x103]], [0x130, [0x69, 0x307]], [0x3A3, [0x3C3]], [0x3A5, [0x3C5]], [0xDF, [0x53, 0x53]]]), [
            [0x41, 0x42, 32, 1], [0x44, 0x44, 32, 1], [0x100, 0x102, 1, 2], [0x3A3, 0x3A5, 32, 2],
        ])
        assertStructurallySame(runsOf([]), [])
    },
    rangesOf: () => {
        assertStructurallySame(rangesOf(derived, 'Cased'), [[0x41, 0x5B], [0x61, 0x7A], [0xAA, 0xAA]])
        assertStructurallySame(rangesOf(derived, 'Case_Ignorable'), [[0x27, 0x27]])
        assertStructurallySame(rangesOf(derived, 'Lowercase'), [])
    },
    texts: () => {
        assertEq(decimal(-32), '-32')
        assertEq(decimal(42_561), '42_561')
        assertEq(decimal(-1_234_567), '-1_234_567')
        assertEq(decimal(9_999), '9999')
        assertEq(hex(0x61), '0x61')
        assertEq(hex(0x1_0428), '0x1_0428')
        assertEq(literal([0x53, 0x2BE, 0x1_F600]), "'S\\u02BE\\u{1F600}'")
        assertEq(versionOf(specialCasing), '17.0.0')
        assertEq(versionOf(''), '')
        assertEq(rows(['1', '2']), '    [\n        1, 2,\n    ],')
        const many = rows([...'x'.repeat(65)].map((_, i) => String(i)))
        assertEq(many.split('[').length, 3)
        assertEq(many.split('\n').length, 13)
    },
    tablesText: () => {
        const t = tablesText(unicodeData, specialCasing, derived)
        assert(t.startsWith('/**\n * The case maps of Unicode 17.0.0 '))
        assert(t.includes("export const upperSpecialMaps = /** @type {readonly (readonly string[])[]} */ ([\n    [\n        'SS',\n    ],\n])"))
        assert(t.includes('export const lowerRuns = /** @type {readonly (readonly number[])[]} */ ([\n    [\n        0x41, 0x42, 32, 1, 0x44, 0x44, 32, 1,\n'))
        assert(t.includes('export const caseIgnorable = /** @type {readonly (readonly number[])[]} */ ([\n    [\n        0x27, 0x27,\n    ],\n])'))
        assert(t.includes("export const lowerSpecialMaps = /** @type {readonly (readonly string[])[]} */ ([\n    [\n        'i\\u0307',\n    ],\n])"))
        assert(t.endsWith('])\n'))
    },
    main: {
        // The sources there: the tables written.
        writes: () => {
            const [state, r] = virtual(withSources(fixtures))(main(defaultNodeProgramOptions))
            assertEq(exitCode(r), 0)
            const [, read] = virtual(state)(readUtf8File(path))
            assertStructurallySame(read, ['ok', tablesText(unicodeData, specialCasing, derived)])
        },
        // A source that is not there: the read's error.
        missing: () => {
            const [, r] = virtual(withSources(fixtures.slice(0, 2)))(main(defaultNodeProgramOptions))
            assert(exitCode(r) !== 0)
        },
        // A source that is not UTF-8: refused.
        notUtf8: () => {
            const state = virtual(withSources(fixtures))(writeFile(`${directory}/${sources[1]}`, u8ListToVecMsb(bytesOf('\u00FF'))))[0]
            const [, r] = virtual(state)(main(defaultNodeProgramOptions))
            assert(exitCode(r) !== 0)
        },
    },
}
