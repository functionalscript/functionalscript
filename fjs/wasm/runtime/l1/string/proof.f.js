import { assertEq, assertStructurallySame } from '../../../../asserts/module.f.js'
import { error } from '../error/module.f.js'
import {
    charAtMethod, codePointAtMethod, endsWithMethod, isWellFormedMethod, padEndMethod, padStartMethod, repeatMethod, replaceAllMethod,
    replaceMethod, splitMethod, startsWith, startsWithMethod, substringMethod, toLowerCaseMethod, toUpperCaseMethod, toWellFormedMethod, trimEndMethod,
    trimMethod, trimStartMethod,
} from './module.f.js'
import { all, ownReads, readArgLists, readStrings, throwingString } from '../testlib.f.js'

/** @typedef {(o: unknown, args: readonly unknown[]) => unknown} Method */

/** @typedef {(o: any, args: readonly unknown[]) => unknown} Twin */

/** The read members of strings: each with its twin in JavaScript and its receivers. @type {readonly (readonly [Method, Twin, readonly unknown[]])[]} */
const stringReads = [
    [charAtMethod, (o, xs) => o.charAt(...xs), readStrings],
    [codePointAtMethod, (o, xs) => o.codePointAt(...xs), readStrings],
    [substringMethod, (o, xs) => o.substring(...xs), readStrings],
    [startsWithMethod, (o, xs) => o.startsWith(...xs), readStrings],
    [endsWithMethod, (o, xs) => o.endsWith(...xs), readStrings],
]

/** Strings that the string builds run over. @type {readonly string[]} */
const buildStrings = ['', 'a', 'abcab', 'aaa', ' \t\n a b \u00a0\u2028\ufeff', '\u1680\u2000x\u200a\u3000\u0085', 'a\u{1F600}b', '\ud800a\udc00', 'x\ud83d', '\ude00y', '$a$']

/** A replacement that shows its arguments. @type {(...xs: readonly unknown[]) => unknown} */
const atJoined = (...xs) => xs.join('|')

/** @type {readonly (readonly unknown[])[]} */
const replaceArgs = [[], ['a'], ['a', 'X'], ['', '-'], ['ab', '[$&]'], ['a', '$$'], ['b', '$`'], ['b', "$'"], ['a', '$1$<n>$'], ['a', '$$&'],
    ['aa', 'b'], ['z', 'y'], [undefined, 'u'], [1, 2], ['a', atJoined], ['', atJoined], ['a', null], [{ toString: () => 'b' }, { toString: () => '$&!' }]]

/** @type {readonly (readonly unknown[])[]} */
const splitArgs = [[], [undefined], [','], ['a'], [''], ['', 2], ['a', 1], ['a', 0], [undefined, 0], ['ab'], ['b', -1], ['a', 4_294_967_297], ['a', NaN], ['a', '2'], [null], ['\ud800']]

/** @type {readonly (readonly unknown[])[]} */
const repeatArgs = [[], [0], [1], [3], ['2'], [2.9], [NaN], [-0.5], [null], [undefined]]

/** @type {readonly (readonly unknown[])[]} */
const padArgs = [[], [5], [5, '-'], [9, 'xyz'], [7, ''], [2, 'q'], [-1], [NaN], [6, undefined], [6, null], [6, 12], ['8', '\u{1F600}'], [Infinity, '']]

/**
 * Strings with their upper and lower cases, as Unicode 17 maps them: maps to
 * more than one code point, code points past U+FFFF, lone surrogates and the
 * final sigma's contexts.
 *
 * @type {readonly (readonly [string, string, string])[]}
 */
const caseGoldens = [
    ['', '', ''],
    // U+0345 is cased and case-ignorable: the final sigma context skips it.
    ['\u0345\u03A3', '\u0399\u03A3', '\u0345\u03C3'],
    ['A\u03A3\u0345', 'A\u03A3\u0399', 'a\u03C2\u0345'],
    ['aZ09!', 'AZ09!', 'az09!'],
    ['\u0100\u0101\u0130', '\u0100\u0100\u0130', '\u0101\u0101i\u0307'],
    ['stra\u00DFe \uFB00 \u0149', 'STRASSE FF \u02BCN', 'stra\u00DFe \uFB00 \u0149'],
    ['\u0130I\u0131i', '\u0130III', 'i\u0307i\u0131i'],
    ['\u{10400}\u{10428}\u{1E900}', '\u{10400}\u{10400}\u{1E900}', '\u{10428}\u{10428}\u{1E922}'],
    ['\uD800a\uDC00', '\uD800A\uDC00', '\uD800a\uDC00'],
    ['\u01C5\u1E9E\u2126', '\u01C4\u1E9E\u2126', '\u01C6\u00DF\u03C9'],
    ['\u0390\u1F80', '\u0399\u0308\u0301\u1F08\u0399', '\u0390\u1F80'],
    ['\u0391\u03A3', '\u0391\u03A3', '\u03B1\u03C2'],
    ['\u03A3', '\u03A3', '\u03C3'],
    ['\u0391\u03A3\u0391', '\u0391\u03A3\u0391', '\u03B1\u03C3\u03B1'],
    ["\u0391'\u03A3'", "\u0391'\u03A3'", "\u03B1'\u03C2'"],
    ["\u0391\u03A3'\u0391", "\u0391\u03A3'\u0391", "\u03B1\u03C3'\u03B1"],
    ['\u0391 \u03A3', '\u0391 \u03A3', '\u03B1 \u03C3'],
    ['\u{10400}\u03A3\u{E0001}', '\u{10400}\u03A3\u{E0001}', '\u{10428}\u03C2\u{E0001}'],
    ['\u03A3\u{10400}', '\u03A3\u{10400}', '\u03C3\u{10428}'],
    ['a\u0345\u03A3', 'A\u0399\u03A3', 'a\u0345\u03C2'],
]

/** The string members that build a string: each with its name, its twin in JavaScript and its argument lists. @type {readonly (readonly [string, (o: unknown, xs: readonly unknown[]) => unknown, (o: any, xs: readonly any[]) => unknown, readonly (readonly unknown[])[]])[]} */
const builds = [
    ['replace', replaceMethod, (o, xs) => o.replace(...xs), replaceArgs],
    ['replaceAll', replaceAllMethod, (o, xs) => o.replaceAll(...xs), replaceArgs],
    ['split', splitMethod, (o, xs) => o.split(...xs), splitArgs],
    ['repeat', repeatMethod, (o, xs) => o.repeat(...xs), repeatArgs],
    ['padStart', padStartMethod, (o, xs) => o.padStart(...xs), padArgs],
    ['padEnd', padEndMethod, (o, xs) => o.padEnd(...xs), padArgs],
    ['trim', trimMethod, o => o.trim(), [[]]],
    ['trimStart', trimStartMethod, o => o.trimStart(), [[]]],
    ['trimEnd', trimEndMethod, o => o.trimEnd(), [[]]],
    ['isWellFormed', isWellFormedMethod, o => o.isWellFormed(), [[]]],
    ['toWellFormed', toWellFormedMethod, o => o.toWellFormed(), [[]]],
    ['toUpperCase', toUpperCaseMethod, o => o.toUpperCase(), [[]]],
    ['toLowerCase', toLowerCaseMethod, o => o.toLowerCase(), [[]]],
]

export const proof = {
    // `toUpperCase` and `toLowerCase` answer the goldens of Unicode 17, which Node 26 (ICU 78) applies: another engine
    // may apply another version of Unicode, so the proof checks the goldens, not the engine at hand.
    cases: () => {
        for (const [s, upper, lower] of caseGoldens) {
            assertEq(toUpperCaseMethod(s, []), upper)
            assertEq(toLowerCaseMethod(s, []), lower)
        }
    },
    // The string members without a callback, each argument list against JavaScript's.
    readFunctions: () => {
        for (const [method, twin, receivers] of stringReads) {
            for (const r of receivers) {
                for (const xs of readArgLists) {
                    assertStructurallySame(method(r, xs), twin(r, xs), `${String(r)} ${String(xs)}`)
                }
            }
        }
        // an object's own member is called, with the arguments as passed
        for (const [method] of stringReads) {
            assertStructurallySame(method(ownReads, [1, undefined]), [1, undefined])
        }
        // `startsWith` of exactly one argument, against the same twins
        for (const o of readStrings) {
            for (const x of [undefined, '', 'a', 1, null]) { assertEq(startsWith(o, x), /** @type {any} */ (o).startsWith(x)) }
        }
        assertStructurallySame(startsWith(ownReads, undefined), [undefined])
    },
    // The string members that build a string (G5), against JavaScript's, and an object's own member of each called.
    stringBuilds: () => {
        for (const [name, method, twin, argLists] of builds) {
            for (const r of buildStrings) {
                for (const xs of argLists) {
                    assertStructurallySame(method(r, xs), twin(r, xs), `${String(r)} ${String(xs)}`)
                }
            }
            assertStructurallySame(method({ [name]: all }, [1, undefined]), [1, undefined])
        }
        // a replacement function is called with each match, its position and the string
        assertEq(replaceAllMethod('xaxa', ['a', (/** @type {unknown[]} */ ...xs) => `[${xs.join(',')}]`]), 'x[a,1,xaxa]x[a,3,xaxa]')
        // the filler converts only where it pads
        assertEq(padStartMethod('abc', [2, { toString: () => { throw 'filler' } }]), 'abc')
        assertEq(repeatMethod('', [1e9]), '')
        assertEq(error.invalidCount, 'RangeError: Invalid count value')
        assertEq(error.stringTooLong, 'RangeError: Invalid string length')
    },
    // Each throw is JavaScript's, with NaNVM's text.
    throw: {
        startsWithOneArray: () => { startsWith([], 'a') },
        startsWithArray: () => { startsWithMethod([], ['a']) },
        splitSeparator: () => { splitMethod('a', [throwingString]) },
        splitLimit: () => { splitMethod('a', ['a', { valueOf: () => { throw 'l' } }]) },
        // `repeat` of a negative or infinite count, even of `''`, and a string past NaNVM's longest
        repeatNegative: () => { repeatMethod('', [-1]) },
        repeatInfinite: () => { repeatMethod('a', [Infinity]) },
        repeatLong: () => { repeatMethod('ab', [2_147_483_648]) },
        padLong: () => { padEndMethod('a', [4_294_967_296]) },
        replaceThrows: () => { replaceAllMethod('aa', ['a', () => { throw 'r' }]) },
        splitBigint: () => { splitMethod('a', ['a', 1n]) },
        trimArray: () => { trimMethod([], []) },
    },
}
