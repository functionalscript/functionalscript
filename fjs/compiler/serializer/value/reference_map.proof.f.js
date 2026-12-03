/**
 * A reference map written from its value is the built-in and the calls
 * that filled it, and what reads that text reads a reference map: the
 * parser answers `['refMap']`, never an ordinary function standing in for
 * one, however many entries the map holds and however often it is written
 * and read again.
 *
 * @import { Exp } from '../../../edag/types.ts'
 * @import { EdagValue } from '../../../edag/value/types.ts'
 */

import { assert, assertEq, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { analysis } from '../../../edag/analysis/module.f.js'
import { memo } from '../../../edag/host/memo/module.f.js'
import { toEdag } from '../../../edag/host/module.f.js'
import { unresolved } from '../../edag/module.f.js'
import { _stringifyTree } from '../../module.f.js'
import { parseFromTokens } from '../../parser/module.f.js'
import { tokenizeString } from '../../parser/proof.f.js'
import { stringify } from './module.f.js'

/** @type {(node: Exp) => EdagValue} */
const evaluate = node => toEdag(assertOk(memo(assertOk(analysis(node)))({ args: [] })))

/** The graph a text is parsed to. @type {(text: string) => Exp} */
const parse = text => {
    const [tag, value] = parseFromTokens(tokenizeString(text))
    assert(tag === 'ok', value)
    return unresolved(value).edag
}

/** A value written and read again: what the written module exports. @type {(value: EdagValue) => EdagValue} */
const again = value => evaluate(['.', parse(stringify(value)), 'default'])

/** How many `['refMap']` nodes a graph is written with. @type {(node: Exp) => number} */
const refMaps = node => _stringifyTree(node).split('["refMap"]').length - 1

/**
 * `[map, keys]` with one more key set: the map called with a new array,
 * and the array after the keys there were. The value held for a key is
 * its position.
 *
 * @type {(pair: EdagValue, value: number) => EdagValue}
 */
const grow = (pair, value) => {
    /** @type {Exp} */
    const key = ['[]', [value]]
    return evaluate(['()', ['=>', 1, [], ['[]', [
        ['.', ['()', ['.', ['arg', 0], 0], [key, value]], 1],
        ['[]', [['...', ['.', ['arg', 0], 1]], key]],
    ]]], [pair]])
}

/**
 * What `[map, keys]` reads for each of its first `count` keys, and for a
 * key it does not hold, with what kind of value the map is.
 *
 * @type {(pair: EdagValue, count: number) => readonly EdagValue[]}
 */
const reads = (pair, count) => {
    /** @type {readonly EdagValue[]} */
    let result = []
    for (let i = 0; i < count; i += 1) {
        result = [...result, evaluate(['.', ['()', ['.', pair, 0], [['.', ['.', pair, 1], i]]], 0])]
    }
    return [...result, evaluate(['[]', [
        ['.', ['()', ['.', pair, 0], [['[]', [0]]]], 0],
        ['typeof', ['.', pair, 0]],
        ['.', ['.', pair, 0], 'length'],
    ]])]
}

/** What {@link reads} answers of a key no map holds. @type {EdagValue} */
const rest = ['[]', [['undefined'], 'function', 2]]

/** @type {EdagValue} */
const none = ['[]', [['refMap'], ['[]', []]]]

export const proof = {
    // The texts themselves: the built-in once, and one call for each key
    // set, in the order they were set.
    text: () => {
        const empty = stringify(none)
        assert(empty.startsWith('export default [(()=>{const $0=($1,$2)=>{const $3=new WeakMap();'), empty)
        assert(empty.endsWith('return $0;})(),[]];'), empty)
        const one = stringify(grow(none, 0))
        assert(one.startsWith('const $0=(()=>{const $1=($2,$3)=>{const $4=new WeakMap();'), one)
        assert(one.endsWith('return $1;})();const $24=[0];export default [$0($24,0)[1],[$24]];'), one)
        const two = stringify(grow(grow(none, 0), 1))
        // a map read from a call's answer is called as a value, not as a
        // member of that answer, so that the call is a bare one
        assert(two.endsWith('return $1;})();const $24=[0];const $25=[1];export default [(0,$0($24,0)[1])($25,1)[1],[$24,$25]];'), two)
    },
    // Written, read, given one more key and written again, eight times
    // over: the text read is always the built-in, once, with its calls;
    // the value read back is written as the value it was read from; and
    // each key reads what was set for it.
    recognizedAfterEveryCall: () => {
        /** @type {EdagValue} */
        let pair = none
        for (let i = 0; i < 8; i += 1) {
            const text = stringify(pair)
            const graph = parse(text)
            assertEq(refMaps(graph), 1, text)
            // nothing in the text is a function but the built-in
            assert(!_stringifyTree(graph).includes('"=>"'), text)
            const back = again(pair)
            assertEq(stringify(back), text)
            assertEq(stringify(again(back)), text)
            /** @type {readonly EdagValue[]} */
            let expected = []
            for (let j = 0; j < i; j += 1) { expected = [...expected, j] }
            assertStructurallySame(reads(back, i), [...expected, rest])
            pair = grow(back, i)
        }
    },
    // A key set twice holds the newer value, in the map written out too,
    // and the older map is still the map it was.
    overwritten: () => {
        const one = grow(none, 0)
        const two = evaluate(['()', ['=>', 1, [], ['[]', [
            ['.', ['()', ['.', ['arg', 0], 0], [['.', ['.', ['arg', 0], 1], 0], 7]], 1],
            ['.', ['arg', 0], 1],
            ['.', ['arg', 0], 0],
        ]]], [one]])
        const back = again(two)
        const text = stringify(two)
        assert(text.endsWith('const $24=[0];const $25=$0($24,0)[1];export default [$25($24,7)[1],[$24],$25];'), text)
        // both maps are the built-in's: no ordinary function is written
        const tree = _stringifyTree(parse(text))
        assert(tree.includes('["refMap"]') && !tree.includes('"=>"'), text)
        assertEq(stringify(back), text)
        assertStructurallySame(reads(back, 1), [7, rest])
        assertStructurallySame(reads(evaluate(['[]', [['.', back, 2], ['.', back, 1]]]), 1), [0, rest])
    },
}
