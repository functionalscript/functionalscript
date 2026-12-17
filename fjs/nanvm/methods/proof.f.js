/**
 * Proofs for the completeness table.
 */

import { assert, assertEq } from '../../asserts/module.f.js'
import { allowedCalls, prohibitedCalls, prototypeNames } from '../../js/prototype/module.f.js'
import { generate, path, pending, rows, types } from './module.f.js'
import { dedup } from '../../types/array/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

/** @type {(pairs: readonly (readonly[string, string])[]) => readonly string[]} */
const keys = pairs => pairs.map(([t, n]) => `${t}.${n}`)

export const proof = {
    /**
     * The three rows partition every pair of a type and a name its
     * prototype has, `length` alone aside, which is on neither call list.
     */
    partition: () => {
        const r = rows(pending)
        const all = [...keys(r.answered), ...keys(r.pending), ...keys(r.prohibited)]
        assertEq(dedup(all).length, all.length)
        const expected = types.flatMap(([t, names]) =>
            names.filter(n => n !== 'length').map(n => `${t}.${n}`))
        assertEq(all.toSorted().join(), expected.toSorted().join())
    },
    /**
     * What the VM answers today, type by type: `toString` on all seven,
     * and each type's own built-ins that have landed.
     */
    answered: () => {
        /** @type {{ readonly [type in string]?: readonly string[] }} */
        const own = {
            Array: [
                'at', 'concat', 'every', 'filter', 'find', 'findIndex', 'findLast', 'findLastIndex',
                'flat', 'flatMap', 'includes', 'indexOf', 'join', 'lastIndexOf', 'map', 'reduce',
                'reduceRight', 'slice', 'some', 'toReversed', 'toSorted', 'toSpliced', 'with',
            ],
            Number: ['toExponential', 'toFixed', 'toPrecision'],
            String: [
                'at', 'charAt', 'charCodeAt', 'codePointAt', 'concat', 'endsWith', 'includes',
                'indexOf', 'isWellFormed', 'lastIndexOf', 'padEnd', 'padStart', 'repeat', 'replace',
                'replaceAll', 'slice', 'split', 'startsWith', 'substring', 'toLowerCase', 'toUpperCase',
                'toWellFormed', 'trim', 'trimEnd', 'trimStart',
            ],
        }
        const expected = types.flatMap(([t, names]) => names
            .filter(n => n === 'toString' || (entry(own, t) ?? []).includes(n))
            .map(n => `${t}.${n}`))
        assertEq(keys(rows(pending).answered).join(), expected.join())
    },
    /** A row holds names of its list only. */
    rows: () => {
        const r = rows(pending)
        /** @type {readonly string[]} */
        const allowed = allowedCalls
        /** @type {readonly string[]} */
        const prohibited = prohibitedCalls
        assert(r.answered.every(([, n]) => allowed.includes(n)))
        assert(r.pending.every(([, n]) => allowed.includes(n)))
        assert(r.prohibited.every(([, n]) => prohibited.includes(n)))
        assert(keys(r.prohibited).includes('Array.push'))
        // A known name on another type's prototype only, allowed or not.
        assert(keys(r.absent).includes('Array.charAt'))
        assert(keys(r.absent).includes('Number.map'))
        assert(keys(r.absent).includes('Array.bind'))
        // `length`, a property, on every type, whether its prototype has it or not.
        assert(types.every(([t]) => keys(r.absent).includes(`${t}.length`)))
        // Every known pair is in exactly one row.
        const onPrototype = [...keys(r.answered), ...keys(r.pending), ...keys(r.prohibited)]
        assert(r.absent.every(([t, n]) => !onPrototype.includes(`${t}.${n}`)))
        assertEq(onPrototype.length + r.absent.length, types.length * prototypeNames.length)
        // Every name any prototype has is some type's.
        /** @type {readonly string[]} */
        const names = types.flatMap(([, n]) => n)
        assert(prototypeNames.every(n => names.includes(n)))
        // An empty pending list answers every allowed pair.
        assertEq(rows({}).pending.length, 0)
        assertEq(rows({}).answered.length, r.answered.length + r.pending.length)
        // A listed pair moves from `answered` to `pending`: `isPending` reads
        // the type's own list, not a name `Object.prototype` has.
        const one = rows({ Array: ['at'] })
        assertEq(keys(one.pending).join(), 'Array.at')
        assert(!keys(one.answered).includes('Array.at'))
        assertEq(one.answered.length, r.answered.length - 1)
    },
    generate: () => {
        const rust = generate()
        for (const name of ['map', 'reduce', 'reduce_right']) {
            assert(rust.includes(`array: Some(method::array_${name}),`), rust)
        }
        assertEq(rust.split('Some(common::').length - 1, 4)
        assert(rust.includes('pub const RUNTIME_ONLY: &[(&str, &StaticString)] = &[\n    ("Array", &known_strings::CONCAT),\n    ("Array", &known_strings::MAP),\n    ("Array", &known_strings::REDUCE),\n    ("Array", &known_strings::REDUCE_RIGHT),\n    ("String", &known_strings::CODE_POINT_AT),\n    ("String", &known_strings::CONCAT),\n    ("String", &known_strings::STARTS_WITH),\n];'), rust)
        assert(rust.startsWith('// @generated by `npm run gen` from `fjs/nanvm/methods/module.f.js`. Do not edit: change the pending list there and regenerate.\n\n'), rust)
        assert(rust.includes('pub const ANSWERED: &[(&str, &str)] = &[\n    ("Object", "toString"),\n'), rust)
        assert(rust.includes('    ("Array", "at"),\n'), rust)
        // Nothing is pending: the list is empty, and so is its table.
        assertEq(rows(pending).pending.length, 0)
        assert(rust.includes('pub const PENDING: &[(&str, &str)] = &[\n];\n'), rust)
        assert(rust.includes('pub const PROHIBITED: &[(&str, &str)] = &[\n    ("Object", "__defineGetter__"),\n'), rust)
        assert(rust.includes('pub const ABSENT: &[(&str, &str)] = &[\n'), rust)
        assert(rust.includes('    ("Array", "charAt"),\n'), rust)
        assert(rust.includes('pub const STATICS: &[&[&str]] = &[\n    &["encodeURIComponent"],\n    &["Object", "is"],\n    &["Object", "entries"],\n    &["Object", "keys"],\n    &["Object", "values"],\n    &["String", "fromCharCode"],\n    &["Object", "fromEntries"],\n    &["Number", "isInteger"],\n    &["Number", "isSafeInteger"],\n    &["Number", "isNaN"],\n    &["Number", "isFinite"],\n    &["Math", "log2"],\n    &["Math", "trunc"],\n    &["Math", "floor"],\n    &["Math", "abs"],\n    &["Math", "sqrt"],\n    &["Math", "ceil"],\n    &["Math", "imul"],\n    &["Math", "max"],\n    &["Math", "min"],\n    &["Math", "fround"],\n    &["Math", "clz32"],\n    &["Math", "round"],\n];\n'), rust)
        assert(rust.endsWith('];\n'), rust)
        assertEq(path, 'nanvm/lib/src/vm/lambda/gen.methods.rs')
    },
    throw: {
        /** A name the type's prototype lacks, `push` being a mutator's. */
        notAllowed: () => rows({ Array: ['push'] }),
        /** A name of another type's prototype. */
        wrongType: () => rows({ Number: ['map'] }),
        /** A type there is no prototype of. */
        unknownType: () => rows({ Symbol: ['toString'] }),
        /** The same pair twice. */
        duplicate: () => rows({ Array: ['map', 'map'] }),
    },
}
