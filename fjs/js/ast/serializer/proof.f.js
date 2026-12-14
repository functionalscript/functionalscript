/**
 * Prepared syntax retains operation grouping, lexical identities and token
 * marks. Evaluation and graph placement are tested at their own boundaries.
 *
 * @import { BindingId } from '../types.ts'
 * @import { Block, Function as PreparedFunction, Value } from '../prepare/types.ts'
 * @import { Values } from '../../../edag/host/types.ts'
 * @import { ValueResult } from '../../../edag/host/call/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { toFast } from '../../../edag/to_fast/module.f.js'
import { prepare } from '../prepare/module.f.js'
import { identityAnalysis } from '../../../edag/analysis/module.f.js'
import { invoke, memo } from '../../../edag/host/memo/module.f.js'
import { call } from '../../../edag/host/call/module.f.js'
import { ok } from '../../../types/result/module.f.js'
import { _defaultExport, unresolved } from '../../../compiler/edag/module.f.js'
import { parse } from '../../../compiler/source/module.f.js'
import { fromTagged, tagged, untagged, withNames } from '../../../text/marked/module.f.js'
import { disagreement } from '../../marked/module.f.js'
import { functionStringify, render, renderModule, stringify, stringifyModule } from './module.f.js'
import { generate } from '../../../types/array/module.f.js'

/** @type {(index: number) => BindingId} */
const id = index => index

/** @type {(value: Value) => Block} */
const yielding = value => ({ statements: [], exit: ['yield', [value]] })

/** Prepared choice fixtures. @type {(condition: Value, then: Value, otherwise: Value) => Value} */
const choice = (condition, then, otherwise) => ['if', condition, yielding(then), yielding(otherwise)]

/** @type {(value: Value) => string} */
const expression = value => stringify(yielding(value), 'expression')

/** A block with a statement of its own: `const x = value + 1`, yielding `x * x`. @type {(binding: BindingId, value: Value) => Block} */
const squaring = (binding, value) => ({ statements: [['define', binding, ['+', value, 1]]], exit: ['yield', [['*', ['ref', binding], ['ref', binding]]]] })

/** Read actual FJS source before calling its represented export.
 * @type {(source: string, args?: Values) => ValueResult}
 */
const invokeSource = (source, args = []) => {
    const graph = _defaultExport(unresolved(assertOk(parse('/prepared-guard.f.mjs')(source))).edag)
    const fn = memo(assertOk(identityAnalysis(graph)))({ args: [] })
    return call(assertOk(fn), args, invoke)
}

export const proof = {
    directText: () => {
        /** @type {readonly Value[]} */
        const values = [['+', ['+', 1]], ['+', 1, ['+', 2]], ['-', -0], ['-', 1, -2n], ['-', -Infinity],
            '\u0000!fast0\u0000\u0001\u0002\ud800', ['entry'], ['memberPresent', null, 'key']]
        const block = yielding(['array', values])
        for (const kind of /** @type {const} */ (['expression', 'factory', 'module'])) {
            assertEq(stringify(block, kind), untagged(render(block, kind)))
        }
        const named = yielding(['object', [[':', '$0', ['refMap']], [':', 'default', ['+', ['+', 1]]]]])
        assertEq(stringifyModule(named), untagged(renderModule(named)))
        assert(stringifyModule(named).endsWith('export default + +1;'))
    },
    // A parameter past the function's `length` is written with its
    // default, which is what ends the count in the text too; one the
    // `length` counts is a name alone.
    parametersPastLength: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        /** @type {PreparedFunction} */
        const fn = { target, parameters: [id(0), id(1), id(2)], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['array', [['ref', id(0)], ['ref', id(1)], ['ref', id(2)]]]] } }
        assertEq(expression(['function', fn]), '($0,$1,$2)=>[$0,$1,$2]')
        assertEq(expression(['function', { ...fn, defaults: [undefined, undefined, undefined] }]), '($0=undefined,$1=undefined,$2=undefined)=>[$0,$1,$2]')
        const text = expression(['function', { ...fn, defaults: [undefined, undefined] }])
        assertEq(text, '($0,$1=undefined,$2=undefined)=>[$0,$1,$2]')
        // the text read back is the function it was written from
        assertStructurallySame(invokeSource(`export default () => (${text}).length`), ok(1))
        assertStructurallySame(invokeSource(`export default ${text}`, [7, 8]), ok([7, 8, undefined]))
    },
    sourceKeepsPrunedGroupReferences: () => {
        /** @type {(source: string) => import('../../../edag/types.ts').Exp} */
        const graph = source => _defaultExport(unresolved(assertOk(parse('/group.f.js')(source))).edag)
        for (const source of [
            'const a=()=>{return 0;const x=b};const b=()=>a;export default [a,b]',
            'const a=()=>{const x=b;return 0};const b=()=>{const x=a;return 0};export default [a,b]',
            'export default n=>{const a=()=>[b,n];const b=()=>a;return [a,b]}',
        ]) {
            const original = graph(source)
            const block = prepare(assertOk(toFast(original)), { sourceLoops: true })
            const written = stringify(block)
            assertStructurallySame(assertOk(identityAnalysis(graph(written))), assertOk(identityAnalysis(original)))
        }
    },
    emptyAlternativeSpellsAnAdmittedTerminatingGuard: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const selected = id(0)
        /** @type {PreparedFunction} */
        const fn = { target, parameters: [selected], rest: null, self: null, captures: [], body: {
            statements: [['if', ['ref', selected], { statements: [], exit: ['return', target, 7] }, { statements: [], exit: ['yield', []] }]],
            exit: ['return', target, 9],
        } }
        for (const runtime of [false, true]) {
            const block = yielding(['function', fn])
            const source = stringify(block, 'module', runtime)
            assertEq(source, 'export default ($0)=>{if($0){return 7;}return 9;};')
            assertEq(untagged(render(block, 'module', runtime)), source)
            assertEq(assertOk(invokeSource(source, [true])), 7)
            assertEq(assertOk(invokeSource(source, [false])), 9)
            /** @type {PreparedFunction} */
            const failing = { ...fn, parameters: [], body: { ...fn.body,
                statements: [['if', ['.', null, 'required test'], { statements: [], exit: ['return', target, 7] }, { statements: [], exit: ['yield', []] }]],
            } }
            assertError(invokeSource(stringify(yielding(['function', failing]), 'module', runtime)))
        }
    },
    nonemptyAlternativesKeepTheirLexicalScope: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const loop = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const selected = id(0)
        /** @type {PreparedFunction} */
        const fn = { target, parameters: [selected], rest: null, self: null, captures: [], body: {
            statements: [], exit: ['loop', loop, {
                statements: [['if', ['ref', selected], { statements: [], exit: ['return', target, 7] },
                    { statements: [['define', selected, false]], exit: ['return', target, ['ref', selected]] },
                ]], exit: ['continue', loop],
            }],
        } }
        for (const runtime of [false, true]) {
            const block = yielding(['function', fn])
            const source = stringify(block, 'module', runtime)
            assertEq(source, `export default ($0)=>{${runtime ? 'L0:' : ''}while(true){if($0){return 7;}else{const $0=false;return $0;}continue${runtime ? ' L0' : ''};}};`)
            assertEq(untagged(render(block, 'module', runtime)), source)
            if (!runtime) {
                assertEq(assertOk(invokeSource(source, [true])), 7)
                assertEq(assertOk(invokeSource(source, [false])), false)
            }
        }
    },
    stackSafety: () => {
        /** @type {number} */
        const count = 20_000
        /** @type {Value} */
        let unary = 1
        /** @type {Value} */
        let binary = 1
        /** @type {Value} */
        let access = 1
        /** @type {Value} */
        let pure = 1
        /** @type {Value} */
        let required = 1
        for (let index = 0; index < count; index += 1) {
            unary = ['!', unary]
            binary = ['+', binary, 1]
            access = ['.', access, 'x']
            pure = ['block', yielding(pure)]
            required = ['block', { statements: [['define', id(index), index]], exit: ['yield', [required]] }]
        }
        assertEq(expression(unary), `${'!'.repeat(count)}1`)
        assertEq(expression(binary), `1${'+1'.repeat(count)}`)
        assertEq(expression(access), `(1)${'.x'.repeat(count)}`)
        assertEq(expression(pure), '1')
        assertEq(expression(required), `(()=>{${generate(count, index => `const $${index}=${count - index - 1};`).join('')}return 1;})()`)
    },
    operatorGrouping: () => {
        const andValue = choice(true, 1, true)
        const orValue = choice(false, false, 1)
        const nullishValue = choice(choice(['===', undefined, null], true, ['===', undefined, undefined]), 2, undefined)
        /** @type {readonly Value[]} */
        const values = [
            undefined, null, true, false, NaN, Infinity, -0, 4n, 'literal',
            ['block', yielding(['block', yielding(1)])],
            ['entry'], ['hasEntry'], ['slice'], ['Object.is'],
            ['array', [1, ['...', ['array', [2, 3]]]]],
            ['object', [[':', 'x', 1], [':', '__proto__', 2], [':', ['+', 'x', 'y'], 3], ['...', ['object', [[':', 'z', 4]]]]]],
            ['.', ['array', [2]], 0], ['.', ['object', [[':', 'a-b', 2]]], 'a-b'],
            ['memberPresent', ['array', [2]], 'map'], ['memberPresent', ['array', [2]], ['Number', '0']],
            ['?.', null, 'key'], ['?.', null, 0], ['?.', null, ['Number', 'x']],
            ['.', ['object', [[':', 'NaN', 3]]], ['Number', 'x']],
            ['()', ['entry'], [['object', [[':', 'x', 3]]], 'x']],
            ['()', ['.', ['object', [[':', 'f', ['entry']]]], 'f'], []],
            ['?.()', undefined, [2]],
            ['?.()', undefined, [], ['|.', 'length']],
            ['?.', null, 'a', ['|.', ['Number', 'x'], ['|()', [1], ['|.', 0]]]],
            ['.', ['object', []], 'f', ['|?.()', [], ['|.', 'x']]],
            ['?.', null, 'f', ['|!()', []]],
            [',', []], [',', [1, 2]], ['?:', true, 1, 2],
            ['Boolean', 0], ['Number', '2'], ['BigInt', '2'], ['String', 2], ['typeof', 2], ['~', 1], ['!', 1], ['-', 1], ['-', 3, 1],
            ['+', 1, ['*', 2, 3]], ['+', 1, ['+', 2, 3]], ['+', 1, ['+', 2]],
            ['**', ['**', 2, 3], 4], ['**', 2, ['**', 3, 2]],
            choice(false, false, 2), nullishValue, choice(true, 2, true),
            ['|', 1, 2], ['^', 1, 2], ['&', 1, 2], ['===', 1, 2], ['!==', 1, 2],
            ['<', 1, 2], ['<=', 1, 2], ['>', 1, 2], ['>=', 1, 2], ['instanceof', ['array', []], 'Array'],
            ['in', 'x', ['object', []]], ['in', 'a-b', ['<', 1, 2]],
            ['<<', 1, 2], ['>>', 8, 2], ['>>>', -1, 2], ['*', 2, 3], ['/', 4, 2], ['%', 5, 2],
            choice(choice(['===', andValue, null], true, ['===', andValue, undefined]), 2, andValue), choice(true, nullishValue, true),
            choice(choice(['===', orValue, null], true, ['===', orValue, undefined]), choice(true, 2, true), orValue),
            ['block', yielding(['+', 1, 2])],
            ['if', ['?:', false, 0, true], yielding(1), yielding(2)],
        ]
        for (const value of values) {
            const block = yielding(value)
            assertEq(untagged(render(block, 'expression')), stringify(block, 'expression'))
            assertEq(typeof expression(value), 'string')
        }
        assertEq(expression(['+', 1, ['*', 2, 3]]), '1+2*3')
        assertEq(expression(['Boolean', undefined]), 'Boolean(undefined)')
        assertEq(expression(['.', ['Boolean', 0], 'x']), 'Boolean(0).x')
        assertEq(expression(['()', ['Boolean', 0], [1]]), 'Boolean(0)(1)')
        assertEq(expression(['+', 1, ['+', 2, 3]]), '1+(2+3)')
        assertEq(expression(choice(choice(['===', andValue, null], true, ['===', andValue, undefined]), 2, andValue)), '((true?1:true)===null?true:(true?1:true)===undefined)?2:true?1:true')
        assertEq(expression(['.', ['object', [[':', 'a-b', 2]]], 'a-b']), '{"a-b":2}["a-b"]')
        assertEq(expression(['()', -1, []]), '(-1)()')
        assertEq(expression(['?.()', -1n, []]), '(-1n)?.()')
        // the key is a string literal, and the right operand groups as `<`'s right operand would
        assertEq(expression(['in', 'a-b', ['<', 1, 2]]), '"a-b" in (1<2)')
        assertEq(expression(['in', 'x', ['+', 1, 2]]), '"x" in 1+2')
    },
    tryFoldExpression: () => {
        const block = yielding(['tryFold', ['Object.is'], ['Math.abs'], ['array', []], -2])
        const value = stringify(block, 'expression')
        const marked = render(block, 'expression')
        assertEq(untagged(marked), value)
        assertEq(disagreement(withNames(assertOk(fromTagged(marked)))), null)
        assert(value.includes('for(const item of '))
        const graph = _defaultExport(unresolved(assertOk(parse('/fold.f.js')(`export default ${value};`))).edag)
        assertStructurallySame(graph, ['tryFold', ['Object.is'], ['Math.abs'], ['[]', []], -2])
    },
    expressionBoundaryGrouping: () => {
        assertEq(expression(['()', ['Object.is'], [1, 1]]), 'Object.is(1,1)')
        assertEq(expression(['()', ['slice'], ['abc', 1, 2]]), '(($0,$1,$2)=>$0.slice($1,$2))("abc",1,2)')
        assertEq(expression(['.', ['?.', null, 'x'], 'y']), '(null?.x).y')
        assertEq(expression(['.', ['.', 'a', 'b', ['|?.()', []]], 'c']), '("a".b?.()).c')
        // a call of an optional call's result is outside its chain
        assertEq(expression(['()', ['?.()', null, [1]], [2]]), '(null?.(1))(2)')
        // a guarded call of a member that is a value, not a method step, is detached as a plain call is
        assertEq(expression(['?.()', ['.', ['array', []], 'includes'], [1]]), '(0,[].includes)?.(1)')
        assertEq(expression(['?.()', ['block', yielding(['.', ['array', []], 'includes'])], [1]]), '(0,[].includes)?.(1)')
        assertEq(expression(['()', ['block', yielding(['?.()', null, [1]])], [2]]), '(null?.(1))(2)')
        assertEq(expression(['+', 1, ['+', 2]]), '1+ +2')
        assertEq(expression(['+', ['+', 2]]), '+ +2')
        assertEq(expression(['-', ['-', 1]]), '- -1')
        assertEq(expression(['-', 1, -2]), '1- -2')
        assertEq(expression(['**', -2n, 3]), '(-2n)**3')
        assertEq(expression(['**', ['-', 2], 3]), '(-2)**3')
        // a base that is a block with statements of its own is a call, whatever it answers
        assertEq(expression(['**', ['block', { statements: [['define', id(0), ['+', 1, 1]]], exit: ['yield', [['-', ['*', ['ref', id(0)], ['ref', id(0)]]]]] }], 3]), '(()=>{const $0=1+1;return -($0*$0);})()**3')
    },
    detachedWrappedCallees: () => {
        const member = /** @type {Value} */ (['.', 'abc', 'slice'])
        const optional = /** @type {Value} */ (['?.', null, 'slice'])
        for (const value of /** @type {readonly Value[]} */ ([member, optional])) {
            const syntax = expression(value)
            const block = /** @type {Value} */ (['block', yielding(value)])
            const nested = /** @type {Value} */ (['block', yielding(['block', yielding(value)])])
            for (const callee of /** @type {readonly Value[]} */ ([value, block, nested])) {
                assertEq(expression(['()', callee, [1]]), `(0,${syntax})(1)`)
            }
            assertEq(expression(['()', [',', [value]], [1]]), `(0,(${syntax}))(1)`)
            assertEq(expression(['()', ['block', yielding([',', [['block', yielding(value)]]])], [1]]), `(0,(${syntax}))(1)`)
            assertEq(expression(['()', [',', [0, value]], [1]]), `(0,${syntax})(1)`)
            assertEq(expression(['()', choice(true, value, value), [1]]), `(true?${syntax}:${syntax})(1)`)
        }
        // the `0` that detaches a callee is a number, marked as every other
        assert(render(yielding(['()', member, [1]]), 'expression').startsWith(`(${tagged('number')('0')},`))
        assertEq(expression(['()', [',', [3]], [1]]), '(3)(1)')
        assertEq(expression(['()', [',', []], [1]]), '(undefined)(1)')
        assertEq(expression(['.', 'abc', 'slice', ['|()', [1]]]), '"abc".slice(1)')
        assertEq(expression(['?.', null, 'slice', ['|()', [1]]]), 'null?.slice(1)')
    },
    blockOfOneCalledDefinitionIsTheCall: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const f = id(0), a = id(1), other = id(2), self = id(3)
        /** @type {(value: Value, items: Extract<Value, readonly ['()', unknown, unknown]>[2]) => Block} */
        const calling = (value, items) => ({ statements: [['define', f, value]], exit: ['yield', [['()', ['ref', f], items]]] })
        /** @type {(block: Block) => string} */
        const written = block => stringify(block, 'expression')
        /** @type {PreparedFunction} */
        const identity = { target, parameters: [a], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['ref', a]] } }
        // the callee in place, grouped where a callee needs it
        assertEq(written(calling(['()', ['Object.is'], [1]], [2])), 'Object.is(1)(2)')
        assertEq(written(calling(['()', ['Object.is'], [1]], [['...', ['array', [2]]], 3])), 'Object.is(1)(...[2],3)')
        assertEq(written(calling(['function', identity], [2])), '(($0)=>$0)(2)')
        assertEq(written(calling(['?:', true, 1, 2], [3])), '(true?1:2)(3)')
        assertEq(written(calling(choice(true, 1, 2), [3])), '(true?1:2)(3)')
        assertEq(written(calling([',', [1, 2]], [3])), '(1,2)(3)')
        assertEq(written(calling(['+', 1, 2], [3])), '(1+2)(3)')
        assertEq(written(calling(['typeof', 1], [3])), '(typeof 1)(3)')
        assertEq(written(calling(-1, [3])), '(-1)(3)')
        assertEq(written(calling(['array', []], [3])), '[](3)')
        // a member read as a value is called without its object, an optional
        // call from outside its chain
        assertEq(written(calling(['.', 'abc', 'slice'], [1])), '(0,"abc".slice)(1)')
        assertEq(written(calling(['?.', null, 'slice'], [1])), '(0,null?.slice)(1)')
        assertEq(written(calling(['.', 'abc', 'slice', ['|()', [1]]], [2])), '(0,"abc".slice(1))(2)')
        assertEq(written(calling(['?.()', null, [1]], [2])), '(null?.(1))(2)')
        // a result region of the block, and a value position inside a value
        assertEq(written({ statements: [], exit: ['yield', [['block', calling(['Object.is'], [1])]]] }), 'Object.is(1)')
        assertEq(expression(['array', [['block', calling(['Object.is'], [1])]]]), '[Object.is(1)]')
        assertEq(expression(choice(true, ['block', calling(['Object.is'], [1])], 2)), 'true?Object.is(1):2')
        // the call's own value is no definition's: a function in it is not named by the one around it
        assertEq(stringify({ statements: [['define', other, ['block', calling(['function', identity], [2])]]], exit: ['yield', [['ref', other]]] }),
            'const $0=(($1)=>$1)(2);export default $0;')
        const source = stringify(yielding(['function', { ...identity, parameters: [other], body: { statements: [], exit: ['return', target, ['block', calling(['function', identity], [['ref', other]])]] } }]))
        assertEq(source, 'export default ($0)=>(($1)=>$1)($0);')
        assertEq(assertOk(invokeSource(source, [7])), 7)
        // every other block keeps its own region: the value named again,
        // as an argument, a spread, a capture, an entry or a step,
        /** @type {string} */
        const wrapped = '(()=>{const $0=Object.is;return $0('
        /** @type {PreparedFunction} */
        const capturing = { ...identity, parameters: [], captures: [{ binding: a, value: ['ref', f] }] }
        for (const [items, text] of /** @type {readonly (readonly [Extract<Value, readonly ['()', unknown, unknown]>[2], string])[]} */ ([
            [[['ref', f]], '$0'],
            [[['...', ['ref', f]]], '...$0'],
            [[['function', capturing]], '()=>$0'],
            [[['object', [[':', 'a', ['ref', f]]]]], '{"a":$0}'],
            [[['.', 1, 'a', ['|()', [['ref', f]]]]], '(1).a($0)'],
            [[['block', { statements: [['define', a, ['ref', f]]], exit: ['yield', [['ref', a]]] }]], '(()=>{const $1=$0;return $1;})()'],
        ])) {
            assertEq(written(calling(['Object.is'], items)), `${wrapped}${text});})()`)
        }
        // a function retaining self, in either mode,
        /** @type {Value} */
        const recursive = ['function', { ...identity, self, body: { statements: [], exit: ['return', target, ['ref', self]] } }]
        assertEq(written(calling(recursive, [2])), '(()=>{const $0=($1)=>$0;return $0(2);})()')
        assertEq(written(calling(['block', yielding(recursive)], [2])), '(()=>{const $0=($1)=>$0;return $0(2);})()')
        assertEq(stringify(calling(recursive, [2]), 'expression', true), '(()=>{const $0=(function $1($2){return $1;});return $0(2);})()')
        // a function of no parameters called with no arguments, which is a
        // block's own spelling, where one of either is not,
        /** @type {PreparedFunction} */
        const constant = { ...identity, parameters: [], body: { statements: [], exit: ['return', target, 1] } }
        assertEq(written(calling(['function', constant], [])), '(()=>{const $0=()=>1;return $0();})()')
        assertEq(written(calling([',', [['function', constant]]], [])), '(()=>{const $0=(()=>1);return $0();})()')
        assertEq(written(calling(['function', constant], [2])), '(()=>1)(2)')
        assertEq(written(calling(['function', constant], [['...', ['array', []]]])), '(()=>1)(...[])')
        assertEq(written(calling(['function', identity], [])), '(($0)=>$0)()')
        assertEq(written(calling(['function', { ...constant, rest: a, body: identity.body }], [])), '((...$0)=>$0)()')
        // more than one statement, a statement that defines nothing,
        assertEq(written({ statements: [['define', f, ['Object.is']], ['define', a, 1]], exit: ['yield', [['()', ['ref', f], [['ref', a]]]]] }),
            '(()=>{const $0=Object.is;const $1=1;return $0($1);})()')
        assertEq(written({ statements: [['slot', f, ['Object.is'], false]], exit: ['yield', [['()', ['ref', f], [1]]]] }), '(()=>{let $0=Object.is;return $0(1);})()')
        // and an exit that is no value, no call, a call of another value, or no yield
        assertEq(written({ statements: [['define', f, ['Object.is']]], exit: ['yield', []] }), '(()=>{const $0=Object.is;})()')
        assertEq(written({ statements: [['define', f, ['Object.is']]], exit: ['yield', [3]] }), '(()=>{const $0=Object.is;return 3;})()')
        assertEq(written({ statements: [['define', f, ['Object.is']]], exit: ['yield', [['ref', f]]] }), '(()=>{const $0=Object.is;return $0;})()')
        assertEq(written({ statements: [['define', f, ['Object.is']]], exit: ['yield', [['array', [['ref', f]]]]] }), '(()=>{const $0=Object.is;return [$0];})()')
        assertEq(written({ statements: [['define', f, 1]], exit: ['yield', [['()', ['Object.is'], [2]]]] }), '(()=>{const $0=1;return Object.is(2);})()')
        assertEq(written({ statements: [['define', f, 1], ['define', a, ['Object.is']]], exit: ['yield', [['()', ['ref', a], [2]]]] }), '(()=>{const $0=1;const $1=Object.is;return $1(2);})()')
        assertEq(written({ statements: [['define', f, 1]], exit: ['yield', [['()', 2, [3]]]] }), '(()=>{const $0=1;return 2(3);})()')
        assertEq(written({ statements: [['define', f, ['Object.is']]], exit: ['throw', ['()', ['ref', f], [1]]] }), '(()=>{const $0=Object.is;throw $0(1);})()')
    },
    // A choice a function answers, between blocks of which one holds a
    // statement, is the `if` statement, each block returning for itself: no
    // function is made and called for a block at every call.
    returnedChoiceBetweenBlocksIsAStatement: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const a = id(0), b = id(1), x = id(2), y = id(3), z = id(4)
        /** @type {Value} */
        const A = ['ref', a]
        /** @type {Value} */
        const B = ['ref', b]
        /** @type {(value: Value) => PreparedFunction} */
        const answering = value => ({ target, parameters: [a, b], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, value] } })
        /** @type {Block} */
        const throwing = { statements: [], exit: ['throw', B] }
        /** @type {Block} */
        const calling = { statements: [['define', x, ['()', ['Object.is'], [1]]]], exit: ['yield', [['()', ['ref', x], [B]]]] }
        /** @type {Value} */
        const early = ['if', A, squaring(x, B), yielding(1)]
        /**
         * The value answered, the function's text, and what the text read
         * back answers, or throws, for each pair of arguments.
         *
         * @type {readonly (readonly [Value, string, readonly (readonly [readonly [number, number], 'ok' | 'error', number])[]])[]}
         */
        const cases = [
            // the statements in the block taken, in the other, and in both:
            // the other block follows the `if`, in braces where it declares
            [early, '($0,$1)=>{if($0){const $2=$1+1;return $2*$2;}return 1;}', [[[1, 2], 'ok', 9], [[0, 2], 'ok', 1]]],
            [['if', A, yielding(1), squaring(x, B)], '($0,$1)=>{if($0){return 1;}else{const $2=$1+1;return $2*$2;}}', [[[1, 2], 'ok', 1], [[0, 2], 'ok', 9]]],
            [['if', A, squaring(x, B), squaring(y, A)], '($0,$1)=>{if($0){const $2=$1+1;return $2*$2;}else{const $3=$0+1;return $3*$3;}}', [[[1, 2], 'ok', 9], [[0, 2], 'ok', 1]]],
            // a chain of three, each early return after the one before it
            [['if', A, squaring(x, B), yielding(['if', B, squaring(y, A), yielding(['if', ['===', A, B], squaring(z, 3), yielding(0)])])],
                '($0,$1)=>{if($0){const $2=$1+1;return $2*$2;}if($1){const $3=$0+1;return $3*$3;}if($0===$1){const $4=3+1;return $4*$4;}return 0;}',
                [[[1, 2], 'ok', 9], [[0, 3], 'ok', 1], [[0, 0], 'ok', 16], [[0, NaN], 'ok', 0]]],
            // a choice in turn: in the block taken, after a statement of
            // the other, and at the end of a chain of values
            [['if', A, yielding(['if', B, squaring(x, B), yielding(2)]), yielding(3)],
                '($0,$1)=>{if($0){if($1){const $2=$1+1;return $2*$2;}return 2;}return 3;}', [[[1, 2], 'ok', 9], [[1, 0], 'ok', 2], [[0, 2], 'ok', 3]]],
            [['if', A, yielding(1), { statements: [['define', x, ['+', B, 1]]], exit: ['yield', [['if', ['ref', x], squaring(y, ['ref', x]), yielding(['ref', x])]]] }],
                '($0,$1)=>{if($0){return 1;}else{const $2=$1+1;if($2){const $3=$2+1;return $3*$3;}return $2;}}', [[[1, 2], 'ok', 1], [[0, 2], 'ok', 16], [[0, -1], 'ok', 0]]],
            [['if', A, yielding(1), yielding(['if', B, yielding(2), squaring(x, B)])],
                '($0,$1)=>{if($0){return 1;}if($1){return 2;}else{const $2=$1+1;return $2*$2;}}', [[[1, 0], 'ok', 1], [[0, 2], 'ok', 2], [[0, 0], 'ok', 1]]],
            // a block that throws, or returns, is no value: it is the
            // statement, taken or not
            [['if', A, throwing, yielding(2)], '($0,$1)=>{if($0){throw $1;}return 2;}', [[[1, 7], 'error', 7], [[0, 7], 'ok', 2]]],
            [['if', A, yielding(1), throwing], '($0,$1)=>{if($0){return 1;}throw $1;}', [[[1, 7], 'ok', 1], [[0, 7], 'error', 7]]],
            [['if', A, { statements: [], exit: ['return', target, 5] }, yielding(6)], '($0,$1)=>{if($0){return 5;}return 6;}', [[[1, 0], 'ok', 5], [[0, 0], 'ok', 6]]],
            // behind result blocks that hold nothing, the choice is the same
            [['block', yielding(['block', yielding(early)])], '($0,$1)=>{if($0){const $2=$1+1;return $2*$2;}return 1;}', [[[1, 2], 'ok', 9], [[0, 2], 'ok', 1]]],
            // a choice between values stays the conditional, a chain of
            // them too, down either arm,
            [['if', A, yielding(choice(B, 1, 2)), yielding(choice(B, 3, choice(A, 4, 5)))], '($0,$1)=>$0?$1?1:2:$1?3:$0?4:5',
                [[[1, 1], 'ok', 1], [[1, 0], 'ok', 2], [[0, 1], 'ok', 3], [[0, 0], 'ok', 5]]],
            // and so does a block written as the call it is, which needs no
            // function either; beside a block that does, it is a statement
            [['if', A, calling, yielding(2)], '($0,$1)=>$0?Object.is(1)($1):2', [[[0, 0], 'ok', 2]]],
            [['if', A, calling, squaring(y, B)], '($0,$1)=>{if($0){const $2=Object.is(1);return $2($1);}else{const $3=$1+1;return $3*$3;}}', [[[0, 2], 'ok', 9]]],
            // a choice that is not what the function answers is an operand
            // still; in a block written in place it is what the block's
            // function answers
            [['array', [early]], '($0,$1)=>[$0?(()=>{const $2=$1+1;return $2*$2;})():1]', []],
            [['.', ['array', [['block', { statements: [['define', x, ['+', B, 1]]], exit: ['yield', [['if', A, squaring(y, ['ref', x]), yielding(['ref', x])]]] }]]], 0],
                '($0,$1)=>[(()=>{const $2=$1+1;if($0){const $3=$2+1;return $3*$3;}return $2;})()][0]', [[[1, 2], 'ok', 16], [[0, 2], 'ok', 3]]],
        ]
        for (const [value, text, runs] of cases) {
            const fn = answering(value)
            const block = yielding(['function', fn])
            const source = stringify(block)
            assertEq(source, `export default ${text};`)
            // the runtime spelling and the code-only text are the same,
            assertEq(stringify(block, 'module', true), source)
            assertEq(functionStringify(fn), text)
            // and the marks are the tokenizer's
            assertEq(untagged(render(block)), source)
            assertEq(disagreement(withNames(assertOk(fromTagged(render(block))))), null)
            for (const [args, tag, expected] of runs) {
                const [got, result] = invokeSource(source, args)
                assertEq(got, tag, source)
                assertEq(result, expected, source)
            }
        }
        // `return` leaves a function: a module's value and an expression's
        // stay the conditional, a factory's body is a function's,
        /** @type {Block} */
        const top = yielding(['if', true, squaring(x, 2), yielding(1)])
        assertEq(stringify(top), 'export default true?(()=>{const $0=2+1;return $0*$0;})():1;')
        assertEq(stringify(top, 'expression'), 'true?(()=>{const $0=2+1;return $0*$0;})():1')
        assertEq(untagged(renderModule(yielding(['object', [[':', 'default', ['if', true, squaring(x, 2), yielding(1)]]]]))), stringify(top))
        assertEq(stringify(top, 'factory'), 'export default()=>{if(true){const $0=2+1;return $0*$0;}return 1;};')
        // and a return from inside a loop or a statement's block is one too
        const loop = /** @type {const} */ ({ kind: 'loop', index: 0 })
        assertEq(expression(['function', { ...answering(0), body: { statements: [], exit: ['loop', loop, { statements: [], exit: ['return', target, early] }] } }]),
            '($0,$1)=>{while(true){if($0){const $2=$1+1;return $2*$2;}return 1;}}')
        const guarded = stringify(yielding(['function', { ...answering(0), body: {
            statements: [['if', B, { statements: [], exit: ['return', target, early] }, { statements: [], exit: ['yield', []] }]], exit: ['return', target, 9],
        } }]))
        assertEq(guarded, 'export default ($0,$1)=>{if($1){if($0){const $2=$1+1;return $2*$2;}return 1;}return 9;};')
        assertEq(assertOk(invokeSource(guarded, [1, 2])), 9)
        assertEq(assertOk(invokeSource(guarded, [0, 2])), 1)
        assertEq(assertOk(invokeSource(guarded, [1, 0])), 9)
        // Captures are read in place, by the names they capture, in
        // whatever order the statements read them.
        const outer = id(5), second = id(6), first = id(7), last = id(8), self = id(9)
        /** @type {(taken: BindingId, other: BindingId) => string} */
        const capturing = (taken, other) => stringify({ statements: [['define', outer, ['array', [1]]], ['define', second, ['array', [2]]]], exit: ['yield', [['function', {
            ...answering(['if', A, { statements: [['define', x, ['array', [['ref', taken]]]]], exit: ['yield', [['array', [['ref', x], ['ref', x]]]]] }, yielding(['ref', other])]),
            captures: [{ binding: first, value: ['ref', outer] }, { binding: last, value: ['ref', second] }],
        }]]] }, 'expression')
        assertEq(capturing(first, last), '(()=>{const $0=[1];const $1=[2];return ($2,$3)=>{if($2){const $4=[$0];return [$4,$4];}return $1;};})()')
        assertEq(capturing(last, first), '(()=>{const $0=[1];const $1=[2];return ($2,$3)=>{if($2){const $4=[$1];return [$4,$4];}return $0;};})()')
        // A function retaining self names itself in either block, by its
        // definition's name in source and its own at run time.
        /** @type {Block} */
        const recursive = { statements: [['define', outer, ['function', { ...answering(
            ['if', A, { statements: [['define', x, ['-', A, 1]]], exit: ['yield', [['+', ['()', ['ref', self], [['ref', x], B]], ['ref', x]]]] }, yielding(B)],
        ), self }]]], exit: ['yield', [['ref', outer]]] }
        const recursion = stringify(recursive)
        assertEq(recursion, 'const $0=($1,$2)=>{if($1){const $3=$1-1;return $0($3,$2)+$3;}return $2;};export default $0;')
        assertEq(stringify(recursive, 'module', true), 'const $0=(function $1($2,$3){if($2){const $4=$2-1;return $1($4,$3)+$4;}return $3;});export default $0;')
        assertEq(assertOk(invokeSource(recursion, [0, 7])), 7)
        assertEq(assertOk(invokeSource(recursion, [3, 7])), 10)
    },
    // A logical operator is written as itself, at its own level, and its
    // right operand is evaluated only where it is selected.
    lazyOperatorsAreOperators: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const a = id(0), b = id(1), c = id(2), t = id(3), x = id(5)
        /** @type {Value} */
        const A = ['ref', a]
        /** @type {Value} */
        const B = ['ref', b]
        /** @type {Value} */
        const C = ['ref', c]
        /** @type {(body: Block) => PreparedFunction} */
        const answering = ({ statements, exit }) => ({ target, parameters: [a, b, c], rest: null, self: null, captures: [], body: {
            statements, exit: exit[0] === 'yield' ? ['return', target, exit[1][0]] : exit,
        } })
        /** @type {PreparedFunction} */
        const identity = { target, parameters: [x], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['ref', x]] } }
        /** @type {Value} */
        const AB = ['||', A, B]
        /** @type {Value} */
        const AC = ['&&', A, C]
        // an operand that fails where it is evaluated
        /** @type {Value} */
        const failing = ['.', null, 'x']
        /**
         * A function's body, its text, and what the text read back answers
         * for each triple of arguments, or that it fails.
         *
         * @type {readonly (readonly [Block, string, readonly (readonly [readonly [number | null, number, number], 'ok' | 'error', number?])[]])[]}
         */
        const cases = [
            // each operator, with the operand not needed left unevaluated
            [yielding(AB), '($0,$1,$2)=>$0||$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2]]],
            [yielding(['&&', A, B]), '($0,$1,$2)=>$0&&$1', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [yielding(['||', A, failing]), '($0,$1,$2)=>$0||null.x', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'error']]],
            [yielding(['&&', A, failing]), '($0,$1,$2)=>$0&&null.x', [[[0, 2, 3], 'ok', 0], [[1, 2, 3], 'error']]],
            // a chain
            [yielding(['||', AB, C]), '($0,$1,$2)=>$0||$1||$2', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2], [[0, 0, 3], 'ok', 3]]],
            [yielding(['&&', ['&&', A, B], C]), '($0,$1,$2)=>$0&&$1&&$2', [[[1, 2, 3], 'ok', 3], [[1, 0, 3], 'ok', 0]]],
            // the two levels, each way: `&&` binds tighter, and an operator
            // of its own level to the right keeps its parentheses
            [yielding(['||', ['&&', A, B], C]), '($0,$1,$2)=>$0&&$1||$2', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 3]]],
            [yielding(['&&', AB, C]), '($0,$1,$2)=>($0||$1)&&$2', [[[1, 2, 3], 'ok', 3], [[0, 0, 3], 'ok', 0]]],
            [yielding(['||', A, ['&&', B, C]]), '($0,$1,$2)=>$0||$1&&$2', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 3]]],
            [yielding(['&&', A, ['||', B, C]]), '($0,$1,$2)=>$0&&($1||$2)', [[[1, 0, 3], 'ok', 3], [[0, 2, 3], 'ok', 0]]],
            [yielding(['||', A, ['||', B, C]]), '($0,$1,$2)=>$0||($1||$2)', [[[0, 0, 3], 'ok', 3]]],
            [yielding(['&&', A, ['&&', B, C]]), '($0,$1,$2)=>$0&&($1&&$2)', [[[1, 2, 3], 'ok', 3]]],
            // below a choice and above every other operator
            [yielding(choice(AB, 1, 2)), '($0,$1,$2)=>$0||$1?1:2', [[[0, 2, 3], 'ok', 1], [[0, 0, 3], 'ok', 2]]],
            [yielding(['?:', ['&&', A, B], 1, 2]), '($0,$1,$2)=>$0&&$1?1:2', [[[1, 2, 3], 'ok', 1], [[1, 0, 3], 'ok', 2]]],
            [yielding(choice(A, ['||', B, C], ['&&', B, C])), '($0,$1,$2)=>$0?$1||$2:$1&&$2', [[[1, 0, 3], 'ok', 3], [[0, 0, 3], 'ok', 0]]],
            [yielding(['||', choice(A, B, C), 4]), '($0,$1,$2)=>($0?$1:$2)||4', [[[1, 0, 3], 'ok', 4], [[0, 2, 3], 'ok', 3]]],
            [yielding(['&&', ['?:', A, B, C], 4]), '($0,$1,$2)=>($0?$1:$2)&&4', [[[1, 0, 3], 'ok', 0], [[0, 2, 3], 'ok', 4]]],
            [yielding(['||', [',', [A, B]], C]), '($0,$1,$2)=>($0,$1)||$2', [[[1, 0, 3], 'ok', 3], [[0, 2, 3], 'ok', 2]]],
            [yielding(['||', ['===', A, 1], ['===', B, 2]]), '($0,$1,$2)=>$0===1||$1===2', []],
            [yielding(['+', AB, 1]), '($0,$1,$2)=>($0||$1)+1', [[[0, 2, 3], 'ok', 3]]],
            [yielding(['+', 1, ['&&', A, B]]), '($0,$1,$2)=>1+($0&&$1)', [[[1, 2, 3], 'ok', 3]]],
            [yielding(['**', AB, 2]), '($0,$1,$2)=>($0||$1)**2', [[[0, 3, 3], 'ok', 9]]],
            [yielding(['**', 2, AB]), '($0,$1,$2)=>2**($0||$1)', [[[0, 3, 3], 'ok', 8]]],
            [yielding(['**', ['-', AB], 2]), '($0,$1,$2)=>(-($0||$1))**2', [[[0, 3, 3], 'ok', 9]]],
            [yielding(['===', AB, AC]), '($0,$1,$2)=>($0||$1)===($0&&$2)', []],
            [yielding(['!', AB]), '($0,$1,$2)=>!($0||$1)', []],
            [yielding(['-', ['&&', A, B]]), '($0,$1,$2)=>-($0&&$1)', [[[1, 2, 3], 'ok', -2]]],
            [yielding(['typeof', AB]), '($0,$1,$2)=>typeof ($0||$1)', []],
            [yielding(['instanceof', AB, 'Array']), '($0,$1,$2)=>($0||$1) instanceof Array', []],
            [yielding(['in', 'x', AB]), '($0,$1,$2)=>"x" in ($0||$1)', []],
            [yielding(['.', AB, 'x']), '($0,$1,$2)=>($0||$1).x', []],
            [yielding(['?.', AB, 'x']), '($0,$1,$2)=>($0||$1)?.x', []],
            [yielding(['()', AB, [C]]), '($0,$1,$2)=>($0||$1)($2)', []],
            // and bare where the syntax around it ends the operand
            [yielding(['()', ['Object.is'], [AB, AC]]), '($0,$1,$2)=>Object.is($0||$1,$0&&$2)', []],
            [yielding(['array', [AB, ['...', AC]]]), '($0,$1,$2)=>[$0||$1,...$0&&$2]', []],
            [yielding(['array', [['object', [[':', 'k', AB]]]]]), '($0,$1,$2)=>[{"k":$0||$1}]', []],
            // a function to the right is grouped, as any operand looser than the operator
            [yielding(['||', A, ['function', identity]]), '($0,$1,$2)=>$0||(($3)=>$3)', [[[1, 2, 3], 'ok', 1]]],
            // a right operand with a statement of its own is a function
            // called in place, evaluated only where it is selected
            [yielding(['||', A, ['block', squaring(t, B)]]), '($0,$1,$2)=>$0||(()=>{const $3=$1+1;return $3*$3;})()', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 9]]],
            // and one with no statement is the value it yields, wherever it stands
            [yielding(['||', A, ['block', yielding(['&&', B, C])]]), '($0,$1,$2)=>$0||$1&&$2', [[[0, 2, 3], 'ok', 3]]],
            [yielding(['||', A, ['block', yielding(['||', B, C])]]), '($0,$1,$2)=>$0||($1||$2)', [[[0, 0, 3], 'ok', 3]]],
            [yielding(['.', ['block', yielding(AB)], 'x']), '($0,$1,$2)=>($0||$1).x', []],
            // what a block throws is written as what it answers is
            [{ statements: [], exit: ['throw', AB] }, '($0,$1,$2)=>{throw $0||$1;}', [[[1, 2, 3], 'error'], [[0, 2, 3], 'error']]],
            // `??` takes the right operand for `null` and `undefined` alone
            [yielding(['??', A, B]), '($0,$1,$2)=>$0??$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 0], [[null, 2, 3], 'ok', 2]]],
            [yielding(['??', undefined, B]), '($0,$1,$2)=>undefined??$1', [[[1, 2, 3], 'ok', 2]]],
            [yielding(['??', A, failing]), '($0,$1,$2)=>$0??null.x', [[[0, 2, 3], 'ok', 0], [[null, 2, 3], 'error']]],
            [yielding(['??', undefined, failing]), '($0,$1,$2)=>undefined??null.x', [[[1, 2, 3], 'error']]],
            [yielding(['??', ['??', A, B], C]), '($0,$1,$2)=>$0??$1??$2', [[[null, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [yielding(['??', A, ['??', B, C]]), '($0,$1,$2)=>$0??($1??$2)', [[[null, 2, 3], 'ok', 2]]],
            // and stands bare beside neither `||` nor `&&`, on either side
            [yielding(['||', ['??', A, B], C]), '($0,$1,$2)=>($0??$1)||$2', [[[null, 0, 3], 'ok', 3], [[1, 0, 3], 'ok', 1]]],
            [yielding(['&&', ['??', A, B], C]), '($0,$1,$2)=>($0??$1)&&$2', [[[null, 0, 3], 'ok', 0], [[1, 0, 3], 'ok', 3]]],
            [yielding(['||', A, ['??', B, C]]), '($0,$1,$2)=>$0||($1??$2)', [[[0, 2, 3], 'ok', 2]]],
            [yielding(['&&', A, ['??', B, C]]), '($0,$1,$2)=>$0&&($1??$2)', [[[1, 2, 3], 'ok', 2]]],
            [yielding(['??', AB, C]), '($0,$1,$2)=>($0||$1)??$2', [[[0, 0, 3], 'ok', 0], [[1, 0, 3], 'ok', 1]]],
            [yielding(['??', ['&&', A, B], C]), '($0,$1,$2)=>($0&&$1)??$2', [[[1, 2, 3], 'ok', 2], [[null, 2, 3], 'ok', 3]]],
            [yielding(['??', A, ['||', B, C]]), '($0,$1,$2)=>$0??($1||$2)', [[[null, 0, 3], 'ok', 3]]],
            [yielding(['??', A, ['&&', B, C]]), '($0,$1,$2)=>$0??($1&&$2)', [[[null, 2, 3], 'ok', 3]]],
            // a conditional's test takes it as it stands, and so does an
            // arm; its own operands bind as `|` does
            [yielding(choice(['??', A, B], 1, 2)), '($0,$1,$2)=>$0??$1?1:2', [[[null, 0, 3], 'ok', 2], [[1, 0, 3], 'ok', 1]]],
            [yielding(['?:', ['??', A, B], 1, 2]), '($0,$1,$2)=>$0??$1?1:2', []],
            [yielding(choice(A, ['??', B, C], 4)), '($0,$1,$2)=>$0?$1??$2:4', []],
            [yielding(['??', choice(A, B, C), 4]), '($0,$1,$2)=>($0?$1:$2)??4', []],
            [yielding(['??', ['|', A, B], ['|', B, C]]), '($0,$1,$2)=>$0|$1??$1|$2', [[[1, 2, 4], 'ok', 3]]],
            [yielding(['|', ['??', A, B], C]), '($0,$1,$2)=>($0??$1)|$2', [[[null, 2, 4], 'ok', 6]]],
            [yielding(['+', 1, ['??', A, B]]), '($0,$1,$2)=>1+($0??$1)', []],
            [yielding(['??', A, ['function', identity]]), '($0,$1,$2)=>$0??(($3)=>$3)', []],
            // A conditional is written as itself, whatever its arms: one
            // that selects as an operator would is no operator.
            [yielding(choice(A, A, B)), '($0,$1,$2)=>$0?$0:$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2]]],
            [yielding(choice(A, B, A)), '($0,$1,$2)=>$0?$1:$0', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [yielding(choice(choice(['===', A, null], true, ['===', A, undefined]), B, A)), '($0,$1,$2)=>($0===null?true:$0===undefined)?$1:$0', [[[null, 2, 3], 'ok', 2]]],
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(['ref', t], ['ref', t], B)]] }, '($0,$1,$2)=>{const $3=$0+1;return $3?$3:$1;}', [[[1, 2, 3], 'ok', 2], [[-1, 2, 3], 'ok', 2]]],
        ]
        for (const [body, text, runs] of cases) {
            const fn = answering(body)
            const block = yielding(['function', fn])
            const source = stringify(block)
            assertEq(source, `export default ${text};`)
            // the runtime spelling and the code-only text are the same,
            assertEq(stringify(block, 'module', true), source)
            assertEq(functionStringify(fn), text)
            // and the marks are the tokenizer's
            assertEq(untagged(render(block)), source)
            assertEq(disagreement(withNames(assertOk(fromTagged(render(block))))), null)
            for (const [args, tag, expected] of runs) {
                const [got, result] = invokeSource(source, args)
                assertEq(got, tag, source)
                assert(expected === undefined || result === expected, source)
            }
        }
        // a function whose body yields keeps its braces, and a module, an
        // expression, a factory and a memo are written the same way
        assertEq(expression(['function', { ...identity, body: yielding(['||', ['ref', x], 1]) }]), '($0)=>{return $0||1;}')
        /** @type {Block} */
        const top = yielding(['||', ['array', []], 1])
        assertEq(stringify(top), 'export default []||1;')
        assertEq(stringify(top, 'expression'), '[]||1')
        assertEq(stringify(top, 'factory'), 'export default()=>{return []||1;};')
        assertEq(untagged(renderModule({ statements: [['define', t, ['||', ['array', []], 1]]], exit: ['yield', [['object', [[':', 'default', ['ref', t]], [':', 'a', ['ref', t]]]]]] })),
            'const $0=[]||1;export const a=$0;export default $0;')
        assertEq(expression(['block', { statements: [['memo', { binding: a, valueSlot: b, doneSlot: c, initializer: top }]], exit: ['yield', [['demand', a]]] }]),
            '(()=>{const $0=(()=>{let $1,$2=false;return()=>{if(!$2){$1=[]||1;$2=true;}return $1;};})();return $0();})()')
        // Neither a chain nor an operand inside an operand uses the host stack.
        /** @type {number} */
        const count = 20_000
        /** @type {Value} */
        let chain = 0
        for (let index = 1; index <= count; index += 1) { chain = ['||', chain, index] }
        assertEq(expression(chain), generate(count + 1, index => `${index}`).join('||'))
        /** @type {Value} */
        let nested = count
        for (let index = count - 1; index >= 0; index -= 1) { nested = ['&&', index, nested] }
        assertEq(expression(nested), `${generate(count, index => `${index}&&`).join('(')}${count}${')'.repeat(count - 1)}`)
        /** @type {Value} */
        let coalesced = 0
        for (let index = 1; index <= count; index += 1) { coalesced = ['??', coalesced, index] }
        assertEq(expression(coalesced), generate(count + 1, index => `${index}`).join('??'))
        /** @type {Value} */
        let names = 1
        for (let index = 0; index < count; index += 1) { names = ['??', A, names] }
        assertEq(functionStringify({ ...identity, parameters: [a], body: { statements: [], exit: ['return', target, names] } }), `($0)=>${'$0??('.repeat(count - 1)}$0??1${')'.repeat(count - 1)}`)
    },
    identityCapture: () => {
        const outer = id(0)
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const fn = /** @type {PreparedFunction} */ ({ target, parameters: [], rest: null, self: null,
            captures: [{ binding: outer, value: ['ref', outer] }],
            body: { statements: [], exit: ['return', target, ['ref', outer]] },
        })
        const source = stringify({ statements: [['define', outer, 42]], exit: ['yield', [['function', fn]]] }, 'expression')
        assert(source.includes('return ()=>$0;'))
    },
    exportsAndModes: () => {
        const binding = id(0)
        const block = { statements: [], exit: /** @type {const} */ (['yield', [3]]) }
        assertEq(stringify(block), 'export default 3;')
        assertEq(stringify(block, 'factory'), 'export default()=>{return 3;};')
        assertEq(stringify({ statements: [], exit: ['yield', []] }), '')
        assertEq(stringify({ statements: [], exit: ['throw', 3] }), 'throw 3;')
        const module = renderModule({
            statements: [['define', binding, ['array', [3]]]],
            exit: ['yield', [['object', [[':', 'default', ['ref', binding]], [':', 'value', ['ref', binding]]]]]],
        })
        assertEq(untagged(module), 'const $0=[3];export const value=$0;export default $0;')
        assertEq(untagged(renderModule(yielding(['object', [[':', 'a', 1]]]))), 'export const a=1;')
    },
    functionsAndScopes: () => {
        const target = { kind: /** @type {const} */ ('function'), index: 0 }
        const a = id(0)
        const rest = id(1)
        const self = id(2)
        const captured = id(3)
        const binding = id(4)
        /** @type {PreparedFunction} */
        const plain = { target, parameters: [a], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['ref', a]] } }
        assertEq(functionStringify(plain), '($0)=>$0')
        assertEq(functionStringify({ ...plain, parameters: [], rest, body: { statements: [], exit: ['return', target, ['ref', rest]] } }), '(...$0)=>$0')
        assertEq(functionStringify({ ...plain, parameters: [], captures: [{ binding: captured, value: 1 }], body: { statements: [], exit: ['return', target, ['ref', captured]] } }), '()=>$0')
        // a function that took in what one it captured did answers with the
        // text of the function it was
        assertEq(functionStringify({ ...plain, body: { statements: [], exit: ['return', target, ['+', ['ref', a], 1]] },
            text: { ...plain, captures: [{ binding: captured, value: undefined }], body: { statements: [], exit: ['return', target, ['()', ['ref', captured], [['ref', a]]]] } } }), '($1)=>$0($1)')
        assert(functionStringify({ ...plain, self, body: { statements: [], exit: ['return', target, ['ref', self]] } }).includes('function '))
        assert(functionStringify({ ...plain, body: { statements: [], exit: ['return', target, ['object', []]] } }).includes('return {}'))
        assert(functionStringify({ ...plain, body: { statements: [['define', captured, 1]], exit: ['return', target, ['ref', captured]] } }).includes('const '))
        const source = stringify({
            statements: [['define', binding, ['function', { ...plain, parameters: [], self, body: { statements: [], exit: ['return', target, ['ref', self]] } }]]],
            exit: ['yield', [['ref', binding]]],
        }, 'expression')
        assert(source.includes('const $0=()=>$0;'))
        const outer = id(5)
        /** @type {PreparedFunction} */
        const closure = { ...plain, parameters: [], captures: [{ binding: captured, value: ['ref', outer] }], body: { statements: [], exit: ['return', target, ['ref', captured]] } }
        /** @type {Block} */
        const captureBlock = { statements: [['define', outer, ['array', [1]]]], exit: ['yield', [['function', closure]]] }
        assert(stringify(captureBlock, 'expression').includes('()=>'))
        assertEq(stringify(captureBlock, 'expression', true), stringify(captureBlock, 'expression'))
        assertEq(expression(['()', ['function', plain], [3]]), '(($0)=>$0)(3)')
        const second = id(6)
        const secondCapture = id(7)
        /** @type {PreparedFunction} */
        const reordered = {
            ...plain, parameters: [],
            captures: [{ binding: captured, value: ['ref', outer] }, { binding: secondCapture, value: ['ref', second] }],
            body: { statements: [], exit: ['return', target, ['array', [['ref', secondCapture], ['ref', captured]]]] },
        }
        const reversed = stringify({ statements: [['define', outer, ['array', [1]]], ['define', second, ['array', [2]]]], exit: ['yield', [['function', reordered]]] }, 'expression')
        // the captures are read as the names they capture, in the body's own
        // order and not the slots': no name of the function's stands for one
        assertEq(reversed, '(()=>{const $0=[1];const $1=[2];return ()=>[$1,$0];})()')
        // a body that is a block, and one that reads a slot twice, are no
        // different
        /** @type {Block['statements']} */
        const defined = [['define', outer, ['array', [1]]], ['define', second, ['array', [2]]]]
        /** @type {(body: Block) => string} */
        const written = body => stringify({ statements: defined, exit: ['yield', [['function', { ...reordered, body }]]] }, 'expression')
        assertEq(written({ statements: [], exit: ['return', target, ['array', [['ref', captured], ['ref', secondCapture], ['ref', captured]]]] }),
            '(()=>{const $0=[1];const $1=[2];return ()=>[$0,$1,$0];})()')
        const local = id(9)
        assertEq(written({ statements: [['define', local, ['array', [['ref', captured]]]]], exit: ['return', target, ['array', [['ref', local], ['ref', secondCapture]]]] }),
            '(()=>{const $0=[1];const $1=[2];return ()=>{const $2=[$0];return [$2,$1];};})()')
        assertEq(functionStringify(reordered), '()=>[$1,$0]')
        assertEq(expression(['function', { ...plain, parameters: [], body: { statements: [['define', id(8), 0]], exit: ['return', target, ['block', yielding(3)]] } }]), '()=>{const $0=0;return 3;}')
    },
    runtimeCaptureWrappersRetainValuesAndRepeatedSlots: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const first = id(0), second = id(1), outer = id(2)
        /** @type {PreparedFunction} */
        const fn = { target, parameters: [], rest: null, self: null,
            captures: [{ binding: first, value: ['array', [7]] }],
            body: { statements: [], exit: ['return', target, ['ref', first]] },
        }
        assertEq(stringify(yielding(['function', fn]), 'expression', true), '(($0)=>(()=>$0))([7])')
        /** @type {PreparedFunction} */
        const repeated = { ...fn, captures: [{ binding: first, value: ['ref', outer] }, { binding: second, value: ['ref', outer] }],
            body: { statements: [], exit: ['return', target, ['array', [['ref', first], ['ref', second]]]] },
        }
        const block = /** @type {Block} */ ({ statements: [['define', outer, ['array', [7]]]], exit: ['yield', [['function', repeated]]] })
        assertEq(stringify(block, 'expression', true), '(()=>{const $0=[7];return (($1,$2)=>(()=>[$1,$2]))($0,$0);})()')
    },
    physicalControl: () => {
        const slot = id(0)
        const memo = id(1)
        const valueSlot = id(2)
        const doneSlot = id(3)
        const whileSlot = id(4)
        const whileResult = id(5)
        const target = { kind: /** @type {const} */ ('loop'), index: 0 }
        const scalar = { kind: /** @type {const} */ ('loop'), index: 1 }
        const unchangedSlot = id(6)
        const unchangedResult = id(7)
        const unchanged = { kind: /** @type {const} */ ('loop'), index: 2 }
        /** @type {Block} */
        const block = {
            statements: [
                ['slot', slot, 0, true],
                ['block', { statements: [], exit: ['yield', []] }],
                ['memo', { binding: memo, valueSlot, doneSlot, initializer: yielding(['array', [3]]) }],
                ['loop', target, {
                    statements: [['if', ['<', ['ref', slot], 2], { statements: [['write', slot, ['+', ['ref', slot], 1]]], exit: ['continue', target] }, { statements: [], exit: ['break', target] }]],
                    exit: ['continue', target],
                }],
                ['while', { target: scalar, slot: whileSlot, initial: 0, condition: ['<', ['ref', whileSlot], 2], body: { statements: [['write', whileSlot, ['+', ['ref', whileSlot], 1]]], exit: ['yield', []] }, result: whileResult, mutable: true }],
                // a loop writing its variable nowhere writes it back
                // unchanged, so that the source reads back as a loop
                ['while', { target: unchanged, slot: unchangedSlot, initial: 1, condition: false, body: { statements: [], exit: ['yield', []] }, result: unchangedResult, mutable: false }],
            ],
            exit: ['yield', [['array', [['ref', slot], ['demand', memo], ['ref', whileResult], ['ref', unchangedResult]]]]],
        }
        const text = stringify(block, 'expression', true)
        assert(text.includes('continue L0;'))
        assert(text.includes('break L0;'))
        assert(text.includes('while('))
        assert(text.includes('while(false){$5=$5;}'), text)
        assertEq(untagged(render(block, 'expression', true)), text)
    },
    sourceLoopTransfersHaveNoLabels: () => {
        const slot = id(0)
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        /** @type {Block} */
        const block = { statements: [['slot', slot, 0, true], ['loop', target, {
            statements: [['if', ['<', ['ref', slot], 2],
                { statements: [['write', slot, ['+', ['ref', slot], 1]]], exit: ['continue', target] },
                { statements: [], exit: ['break', target] },
            ]], exit: ['yield', []],
        }]], exit: ['yield', [['ref', slot]]] }
        assertEq(stringify(block, 'expression'), '(()=>{let $0=0;while(true){if($0<2){$0=$0+1;continue;}else{break;}}return $0;})()')
        assertEq(untagged(render(block, 'expression')), stringify(block, 'expression'))
    },
    terminalLoopExitsKeepTheirActualTail: () => {
        const owner = /** @type {const} */ ({ kind: 'function', index: 0 })
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const local = id(0)
        /** @type {PreparedFunction} */
        const fn = { target: owner, parameters: [], rest: null, self: null, captures: [], body: {
            statements: [], exit: ['loop', target, {
                statements: [['define', local, 7]], exit: ['return', owner, ['ref', local]],
            }],
        } }
        assertEq(functionStringify(fn), '()=>{L0:while(true){const $0=7;return $0;}}')
        assertEq(expression(['function', fn]), '()=>{while(true){const $0=7;return $0;}}')
        const block = yielding(['function', fn])
        assertEq(untagged(render(block, 'expression', true)), stringify(block, 'expression', true))
        /** @type {Block} */
        const failing = { statements: [['define', local, 9]], exit: ['loop', target, {
            statements: [], exit: ['throw', ['ref', local]],
        }] }
        assertEq(stringify(failing), 'const $0=9;while(true){throw $0;}')
        assertEq(untagged(renderModule(failing)), stringify(failing))
        assertEq(stringify(failing, 'factory'), 'export default()=>{const $0=9;while(true){throw $0;}};')
        assertEq(stringify({ statements: [], exit: ['loop', target, { statements: [], exit: ['continue', target] }] }),
            'while(true){continue;}')
    },
    terminalLoopTargetsUseIdentity: () => {
        const outer = /** @type {const} */ ({ kind: 'loop', index: 0 })
        const inner = /** @type {const} */ ({ kind: 'loop', index: 0 })
        /** @type {Block} */
        const block = { statements: [], exit: ['loop', outer, {
            statements: [], exit: ['loop', inner, { statements: [], exit: ['continue', outer] }],
        }] }
        assertEq(stringify(block, 'module', true), 'L0:while(true){L1:while(true){continue L0;}}')
    },
    // A statement or an exit no case names is refused, not written as
    // `undefined`.
    throw: {
        unknownStatement: () => render({ statements: [/** @type {never} */ (['bogus'])], exit: ['yield', []] }),
        unknownExit: () => render({ statements: [], exit: /** @type {never} */ (['bogus']) }),
    },
}
