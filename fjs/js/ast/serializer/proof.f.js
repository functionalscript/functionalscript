/**
 * Prepared syntax retains operation grouping, lexical identities and token
 * marks. Evaluation and graph placement are tested at their own boundaries.
 *
 * @import { BindingId } from '../types.ts'
 * @import { Block, Function as PreparedFunction, Value } from '../prepare/types.ts'
 * @import { Values } from '../../../edag/value/types.ts'
 * @import { ValueResult } from '../../../edag/value/control/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../../asserts/module.f.js'
import { toFast } from '../../../edag/to_fast/module.f.js'
import { prepare } from '../prepare/module.f.js'
import { identityAnalysis } from '../../../edag/analysis/module.f.js'
import { invoke, memo } from '../../../edag/memo/module.f.js'
import { call } from '../../../edag/value/call/module.f.js'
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

/** Prepared choice fixtures; source logical lowering is tested in sugar. @type {(condition: Value, then: Value, otherwise: Value) => Value} */
const choice = (condition, then, otherwise) => ['if', condition, yielding(then), yielding(otherwise)]

/** @type {(value: Value) => string} */
const expression = value => stringify(yielding(value), 'expression')

/** A block with a statement of its own: `const x = value + 1`, yielding `x * x`. @type {(binding: BindingId, value: Value) => Block} */
const squaring = (binding, value) => ({ statements: [['define', binding, ['+', value, 1]]], exit: ['yield', [['*', ['ref', binding], ['ref', binding]]]] })

/** @type {(binding: BindingId, left: Value, right: Value) => Block} */
const either = (binding, left, right) => ({ statements: [['define', binding, left]], exit: ['yield', [choice(['ref', binding], ['ref', binding], right)]] })
/** @type {(binding: BindingId, left: Value, right: Value) => Block} */
const both = (binding, left, right) => ({ statements: [['define', binding, left]], exit: ['yield', [choice(['ref', binding], right, ['ref', binding])]] })
/** @type {(binding: BindingId, left: Value, right: Value) => Value} */
const or = (binding, left, right) => ['block', either(binding, left, right)]
/** @type {(binding: BindingId, left: Value, right: Value) => Value} */
const and = (binding, left, right) => ['block', both(binding, left, right)]
/** `value === null ? true : value === undefined`, the test `??` is lowered to. @type {(value: Value) => Value} */
const absent = value => choice(['===', value, null], true, ['===', value, undefined])
/** @type {(binding: BindingId, left: Value, right: Value) => Block} */
const coalesce = (binding, left, right) => ({ statements: [['define', binding, left]], exit: ['yield', [choice(absent(['ref', binding]), right, ['ref', binding])]] })
/** @type {(binding: BindingId, left: Value, right: Value) => Value} */
const nc = (binding, left, right) => ['block', coalesce(binding, left, right)]
/** @type {(index: number) => Value} */
const named = index => ['ref', id(index)]

/** Read actual FJS source before calling its represented export.
 * @type {(source: string, args?: Values) => ValueResult}
 */
const invokeSource = (source, args = []) => {
    const graph = _defaultExport(unresolved(assertOk(parse('/prepared-guard.f.mjs')(source))).edag)
    const fn = memo(assertOk(identityAnalysis(graph)))({ args: [] })
    return call(fn, args.map(value => () => ok(value)), invoke)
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
    // A definition that only the choice on it reads is the left operand of
    // a lazy operator, `a || b` for `const t = a; t ? t : b` and `a && b`
    // for `t ? b : t`: no name, and no function made to hold the definition.
    lazyOperatorsAreOperators: () => {
        const target = /** @type {const} */ ({ kind: 'function', index: 0 })
        const a = id(0), b = id(1), c = id(2), t = id(3), u = id(4), x = id(5), k = id(6)
        /** @type {Value} */
        const A = ['ref', a]
        /** @type {Value} */
        const B = ['ref', b]
        /** @type {Value} */
        const C = ['ref', c]
        /** @type {Value} */
        const T = ['ref', t]
        /** @type {(body: Block) => PreparedFunction} */
        const answering = ({ statements, exit }) => ({ target, parameters: [a, b, c], rest: null, self: null, captures: [], body: {
            statements, exit: exit[0] === 'yield' ? ['return', target, exit[1][0]] : exit,
        } })
        /** @type {PreparedFunction} */
        const identity = { target, parameters: [x], rest: null, self: null, captures: [], body: { statements: [], exit: ['return', target, ['ref', x]] } }
        /** A definition of `t` as the call of `a`, before a value that chooses on it. @type {(value: Value) => Block} */
        const after = value => ({ statements: [['define', t, ['()', A, []]]], exit: ['yield', [value]] })
        /** @type {Value} */
        const TB = choice(T, T, B)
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
            [either(t, A, B), '($0,$1,$2)=>$0||$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2]]],
            [both(t, A, B), '($0,$1,$2)=>$0&&$1', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [either(t, A, failing), '($0,$1,$2)=>$0||null.x', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'error']]],
            [both(t, A, failing), '($0,$1,$2)=>$0&&null.x', [[[0, 2, 3], 'ok', 0], [[1, 2, 3], 'error']]],
            // a chain, as blocks and as the statements of one region
            [either(u, or(t, A, B), C), '($0,$1,$2)=>$0||$1||$2', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2], [[0, 0, 3], 'ok', 3]]],
            [{ statements: [['define', t, A], ['define', u, choice(T, T, B)]], exit: ['yield', [choice(['ref', u], ['ref', u], C)]] },
                '($0,$1,$2)=>$0||$1||$2', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2], [[0, 0, 3], 'ok', 3]]],
            [both(u, and(t, A, B), C), '($0,$1,$2)=>$0&&$1&&$2', [[[1, 2, 3], 'ok', 3], [[1, 0, 3], 'ok', 0]]],
            // the two levels, each way: `&&` binds tighter, and an operator
            // of its own level to the right keeps its parentheses
            [either(u, and(t, A, B), C), '($0,$1,$2)=>$0&&$1||$2', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 3]]],
            [both(u, or(t, A, B), C), '($0,$1,$2)=>($0||$1)&&$2', [[[1, 2, 3], 'ok', 3], [[0, 0, 3], 'ok', 0]]],
            [either(t, A, and(u, B, C)), '($0,$1,$2)=>$0||$1&&$2', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 3]]],
            [both(t, A, or(u, B, C)), '($0,$1,$2)=>$0&&($1||$2)', [[[1, 0, 3], 'ok', 3], [[0, 2, 3], 'ok', 0]]],
            [either(t, A, or(u, B, C)), '($0,$1,$2)=>$0||($1||$2)', [[[0, 0, 3], 'ok', 3]]],
            [both(t, A, and(u, B, C)), '($0,$1,$2)=>$0&&($1&&$2)', [[[1, 2, 3], 'ok', 3]]],
            // below a choice and above every other operator
            [yielding(choice(or(t, A, B), 1, 2)), '($0,$1,$2)=>$0||$1?1:2', [[[0, 2, 3], 'ok', 1], [[0, 0, 3], 'ok', 2]]],
            [yielding(['?:', and(t, A, B), 1, 2]), '($0,$1,$2)=>$0&&$1?1:2', [[[1, 2, 3], 'ok', 1], [[1, 0, 3], 'ok', 2]]],
            [yielding(choice(A, or(t, B, C), and(u, B, C))), '($0,$1,$2)=>$0?$1||$2:$1&&$2', [[[1, 0, 3], 'ok', 3], [[0, 0, 3], 'ok', 0]]],
            [either(t, choice(A, B, C), 4), '($0,$1,$2)=>($0?$1:$2)||4', [[[1, 0, 3], 'ok', 4], [[0, 2, 3], 'ok', 3]]],
            [both(t, ['?:', A, B, C], 4), '($0,$1,$2)=>($0?$1:$2)&&4', [[[1, 0, 3], 'ok', 0], [[0, 2, 3], 'ok', 4]]],
            [either(t, [',', [A, B]], C), '($0,$1,$2)=>($0,$1)||$2', [[[1, 0, 3], 'ok', 3], [[0, 2, 3], 'ok', 2]]],
            [either(t, ['===', A, 1], ['===', B, 2]), '($0,$1,$2)=>$0===1||$1===2', []],
            [yielding(['+', or(t, A, B), 1]), '($0,$1,$2)=>($0||$1)+1', [[[0, 2, 3], 'ok', 3]]],
            [yielding(['+', 1, and(t, A, B)]), '($0,$1,$2)=>1+($0&&$1)', [[[1, 2, 3], 'ok', 3]]],
            [yielding(['**', or(t, A, B), 2]), '($0,$1,$2)=>($0||$1)**2', [[[0, 3, 3], 'ok', 9]]],
            [yielding(['**', 2, or(t, A, B)]), '($0,$1,$2)=>2**($0||$1)', [[[0, 3, 3], 'ok', 8]]],
            // an optional chain a block's definition folds into ends where the block does
            [yielding(['.', ['block', { statements: [['define', t, A]], exit: ['yield', [['?.', TB, 'x']]] }], 'y']), '($0,$1,$2)=>(($0||$1)?.x).y', [[[null, 3, 3], 'error']]],
            [yielding(['()', ['block', { statements: [['define', t, A]], exit: ['yield', [['?.()', TB, []]]] }], []]), '($0,$1,$2)=>(($0||$1)?.())()', [[[null, 3, 3], 'error']]],
            // and a member it folds into is called detached, as the block's answer is
            [yielding(['()', ['block', { statements: [['define', t, A]], exit: ['yield', [['.', TB, 'x']]] }], []]), '($0,$1,$2)=>(0,($0||$1).x)()', [[[null, 3, 3], 'error']]],
            [yielding(['()', [',', [['block', { statements: [['define', t, A]], exit: ['yield', [['.', TB, 'x']]] }]]], []]), '($0,$1,$2)=>(0,(($0||$1).x))()', [[[null, 3, 3], 'error']]],
            [yielding(['?.()', ['block', { statements: [['define', t, A]], exit: ['yield', [['.', TB, 'x']]] }], []]), '($0,$1,$2)=>(0,($0||$1).x)?.()', [[[null, 3, 3], 'ok']]],
            // a sign over an operator a block's definition folds into is grouped as any signed base is
            [yielding(['**', ['block', { statements: [['define', t, A]], exit: ['yield', [['-', TB]]] }], 2]), '($0,$1,$2)=>(-($0||$1))**2', [[[0, 3, 3], 'ok', 9]]],
            [yielding(['===', or(t, A, B), and(u, A, C)]), '($0,$1,$2)=>($0||$1)===($0&&$2)', []],
            [yielding(['!', or(t, A, B)]), '($0,$1,$2)=>!($0||$1)', []],
            [yielding(['-', and(t, A, B)]), '($0,$1,$2)=>-($0&&$1)', [[[1, 2, 3], 'ok', -2]]],
            [yielding(['typeof', or(t, A, B)]), '($0,$1,$2)=>typeof ($0||$1)', []],
            [yielding(['instanceof', or(t, A, B), 'Array']), '($0,$1,$2)=>($0||$1) instanceof Array', []],
            [yielding(['in', 'x', or(t, A, B)]), '($0,$1,$2)=>"x" in ($0||$1)', []],
            [yielding(['.', or(t, A, B), 'x']), '($0,$1,$2)=>($0||$1).x', []],
            [yielding(['?.', or(t, A, B), 'x']), '($0,$1,$2)=>($0||$1)?.x', []],
            [yielding(['()', or(t, A, B), [C]]), '($0,$1,$2)=>($0||$1)($2)', []],
            // and bare where the syntax around it ends the operand
            [yielding(['()', ['Object.is'], [or(t, A, B), and(u, A, C)]]), '($0,$1,$2)=>Object.is($0||$1,$0&&$2)', []],
            [yielding(['array', [or(t, A, B), ['...', and(u, A, C)]]]), '($0,$1,$2)=>[$0||$1,...$0&&$2]', []],
            [yielding(['array', [['object', [[':', 'k', or(t, A, B)]]]]]), '($0,$1,$2)=>[{"k":$0||$1}]', []],
            // a function to the right is grouped, as any operand looser than the operator
            [either(t, A, ['function', identity]), '($0,$1,$2)=>$0||(($3)=>$3)', [[[1, 2, 3], 'ok', 1]]],
            // a definition before a definition, whose own readers keep it
            [{ statements: [['define', t, ['+', A, 1]], ['define', u, choice(T, T, B)]], exit: ['yield', [['array', [['ref', u], ['ref', u]]]]] },
                '($0,$1,$2)=>{const $3=$0+1||$1;return [$3,$3];}', []],
            // a definition read anywhere else keeps its name: in the other
            // operand, after the choice, and by a function that captures it
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(T, T, ['array', [T]])]] }, '($0,$1,$2)=>{const $3=$0+1;return $3||[$3];}', [[[-1, 2, 3], 'ok']]],
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(T, ['+', T, B], T)]] }, '($0,$1,$2)=>{const $3=$0+1;return $3&&$3+$1;}', [[[1, 2, 3], 'ok', 4], [[-1, 2, 3], 'ok', 0]]],
            [{ statements: [['define', t, ['+', A, 1]], ['define', u, choice(T, T, B)]], exit: ['yield', [['+', ['ref', u], T]]] },
                '($0,$1,$2)=>{const $3=$0+1;const $4=$3||$1;return $4+$3;}', [[[1, 2, 3], 'ok', 4], [[-1, 2, 3], 'ok', 2]]],
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(T, T, ['function', { ...identity, parameters: [], captures: [{ binding: k, value: T }], body: { statements: [], exit: ['return', target, ['ref', k]] } }])]] },
                '($0,$1,$2)=>{const $3=$0+1;return $3||(()=>$3);}', [[[1, 2, 3], 'ok', 2]]],
            // a choice that is no operator, and one on another name, which is that name's
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(T, B, C)]] }, '($0,$1,$2)=>{const $3=$0+1;return $3?$1:$2;}', []],
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(B, B, C)]] }, '($0,$1,$2)=>{const $3=$0+1;return $1||$2;}', []],
            // a function keeps the name its definition gives it
            [either(t, ['function', identity], B), '($0,$1,$2)=>{const $3=($4)=>$4;return $3||$1;}', []],
            [both(t, [',', [['function', identity]]], B), '($0,$1,$2)=>{const $3=(($4)=>$4);return $3&&$1;}', [[[1, 2, 3], 'ok', 2]]],
            // a mutable slot, and a definition a statement that defines nothing follows
            [{ statements: [['slot', t, A, false]], exit: ['yield', [choice(T, T, B)]] }, '($0,$1,$2)=>{let $3=$0;return $3||$1;}', []],
            [{ statements: [['define', t, ['+', A, 1]], ['slot', u, choice(T, T, B), false]], exit: ['yield', [['ref', u]]] }, '($0,$1,$2)=>{const $3=$0+1;let $4=$3||$1;return $4;}', []],
            // what a block throws folds as what it answers does
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['throw', choice(T, T, B)] }, '($0,$1,$2)=>{throw $0+1||$1;}', [[[1, 2, 3], 'error'], [[-1, 2, 3], 'error']]],
            // `??` takes the right operand for `null` and `undefined` alone
            [coalesce(t, A, B), '($0,$1,$2)=>$0??$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 0], [[null, 2, 3], 'ok', 2]]],
            [coalesce(t, undefined, B), '($0,$1,$2)=>undefined??$1', [[[1, 2, 3], 'ok', 2]]],
            [either(t, A, B), '($0,$1,$2)=>$0||$1', [[[0, 2, 3], 'ok', 2]]],
            [coalesce(t, A, failing), '($0,$1,$2)=>$0??null.x', [[[0, 2, 3], 'ok', 0], [[null, 2, 3], 'error']]],
            [coalesce(t, undefined, failing), '($0,$1,$2)=>undefined??null.x', [[[1, 2, 3], 'error']]],
            [coalesce(u, nc(t, A, B), C), '($0,$1,$2)=>$0??$1??$2', [[[null, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [coalesce(t, A, nc(u, B, C)), '($0,$1,$2)=>$0??($1??$2)', [[[null, 2, 3], 'ok', 2]]],
            // and stands bare beside neither `||` nor `&&`, on either side
            [either(u, nc(t, A, B), C), '($0,$1,$2)=>($0??$1)||$2', [[[null, 0, 3], 'ok', 3], [[1, 0, 3], 'ok', 1]]],
            [both(u, nc(t, A, B), C), '($0,$1,$2)=>($0??$1)&&$2', [[[null, 0, 3], 'ok', 0], [[1, 0, 3], 'ok', 3]]],
            [either(t, A, nc(u, B, C)), '($0,$1,$2)=>$0||($1??$2)', [[[0, 2, 3], 'ok', 2]]],
            [both(t, A, nc(u, B, C)), '($0,$1,$2)=>$0&&($1??$2)', [[[1, 2, 3], 'ok', 2]]],
            [coalesce(u, or(t, A, B), C), '($0,$1,$2)=>($0||$1)??$2', [[[0, 0, 3], 'ok', 0], [[1, 0, 3], 'ok', 1]]],
            [coalesce(u, and(t, A, B), C), '($0,$1,$2)=>($0&&$1)??$2', [[[1, 2, 3], 'ok', 2], [[null, 2, 3], 'ok', 3]]],
            [coalesce(t, A, or(u, B, C)), '($0,$1,$2)=>$0??($1||$2)', [[[null, 0, 3], 'ok', 3]]],
            [coalesce(t, A, and(u, B, C)), '($0,$1,$2)=>$0??($1&&$2)', [[[null, 2, 3], 'ok', 3]]],
            // a conditional's test takes it as it stands, and so does an
            // arm; its own operands bind as `|` does
            [yielding(choice(nc(t, A, B), 1, 2)), '($0,$1,$2)=>$0??$1?1:2', [[[null, 0, 3], 'ok', 2], [[1, 0, 3], 'ok', 1]]],
            [yielding(['?:', nc(t, A, B), 1, 2]), '($0,$1,$2)=>$0??$1?1:2', []],
            [yielding(choice(A, nc(t, B, C), 4)), '($0,$1,$2)=>$0?$1??$2:4', []],
            [coalesce(t, choice(A, B, C), 4), '($0,$1,$2)=>($0?$1:$2)??4', []],
            [coalesce(t, ['|', A, B], ['|', B, C]), '($0,$1,$2)=>$0|$1??$1|$2', [[[1, 2, 4], 'ok', 3]]],
            [yielding(['|', nc(t, A, B), C]), '($0,$1,$2)=>($0??$1)|$2', [[[null, 2, 4], 'ok', 6]]],
            [yielding(['+', 1, nc(t, A, B)]), '($0,$1,$2)=>1+($0??$1)', []],
            [coalesce(t, A, ['function', identity]), '($0,$1,$2)=>$0??(($3)=>$3)', []],
            // a `??` on a definition read anywhere else keeps the name
            [{ statements: [['define', t, ['+', A, 1]]], exit: ['yield', [choice(absent(T), ['array', [T]], T)]] }, '($0,$1,$2)=>{const $3=$0+1;return $3??[$3];}', []],
            // A choice on a name needs no definition and is its operator
            // too, so an operator comes back as itself whatever stood to
            // its left.
            [yielding(choice(A, A, B)), '($0,$1,$2)=>$0||$1', [[[1, 2, 3], 'ok', 1], [[0, 2, 3], 'ok', 2]]],
            [yielding(choice(A, B, A)), '($0,$1,$2)=>$0&&$1', [[[1, 2, 3], 'ok', 2], [[0, 2, 3], 'ok', 0]]],
            [yielding(choice(absent(A), B, A)), '($0,$1,$2)=>$0??$1', [[[0, 2, 3], 'ok', 0], [[null, 2, 3], 'ok', 2]]],
            [yielding(choice(A, A, choice(B, B, C))), '($0,$1,$2)=>$0||($1||$2)', [[[0, 0, 3], 'ok', 3]]],
            [yielding(choice(absent(A), choice(B, C, B), A)), '($0,$1,$2)=>$0??($1&&$2)', []],
            [yielding(['+', choice(A, A, B), choice(absent(A), B, A)]), '($0,$1,$2)=>($0||$1)+($0??$1)', [[[0, 2, 3], 'ok', 2]]],
            // The same value is the same name: two expressions that are
            // alike are evaluated twice, a demand is a call, and a test
            // that is not the one `??` is lowered to is its own.
            [yielding(choice(['()', A, []], ['()', A, []], B)), '($0,$1,$2)=>$0()?$0():$1', []],
            [{ statements: [['memo', { binding: t, valueSlot: u, doneSlot: x, initializer: yielding(A) }]], exit: ['yield', [choice(['demand', t], ['demand', t], B)]] },
                '($0,$1,$2)=>{const $3=(()=>{let $4,$5=false;return()=>{if(!$5){$4=$0;$5=true;}return $4;};})();return $3()?$3():$1;}', []],
            [yielding(choice(choice(['===', A, undefined], true, ['===', A, null]), B, A)), '($0,$1,$2)=>($0===undefined?true:$0===null)?$1:$0', []],
            [yielding(choice(choice(['===', A, null], true, ['===', A, 0]), B, A)), '($0,$1,$2)=>($0===null?true:$0===0)?$1:$0', []],
            [yielding(choice(choice(['===', A, null], true, ['===', B, undefined]), C, A)), '($0,$1,$2)=>($0===null?true:$1===undefined)?$2:$0', []],
            [yielding(choice(choice(['===', A, null], false, ['===', A, undefined]), B, A)), '($0,$1,$2)=>($0===null?false:$0===undefined)?$1:$0', []],
            [yielding(choice(choice(['===', ['()', A, []], null], true, ['===', A, undefined]), B, A)), '($0,$1,$2)=>($0()===null?true:$0===undefined)?$1:$0', []],
            [yielding(choice(choice(['!==', A, null], true, ['===', A, undefined]), B, A)), '($0,$1,$2)=>($0!==null?true:$0===undefined)?$1:$0', []],
            [yielding(choice(choice(['===', A, null], true, A), B, A)), '($0,$1,$2)=>($0===null?true:$0)?$1:$0', []],
            [yielding(choice(absent(A), B, C)), '($0,$1,$2)=>($0===null?true:$0===undefined)?$1:$2', []],
            [yielding(choice(['if', ['===', A, null], yielding(true), squaring(x, B)], B, A)), '($0,$1,$2)=>($0===null?true:(()=>{const $3=$1+1;return $3*$3;})())?$1:$0', []],
            [yielding(choice(['!', A], B, A)), '($0,$1,$2)=>!$0?$1:$0', []],
            // The choice need not be the whole of the next value, only what
            // it evaluates first: past a name, a leaf or a built-in, where
            // nothing happens, the definition is evaluated where it stood.
            [after(['array', [TB]]), '($0,$1,$2)=>[$0()||$1]', []],
            [after(['array', [1, C, ['block', yielding(TB)]]]), '($0,$1,$2)=>[1,$2,$0()||$1]', []],
            [after(['array', [['array', [choice(absent(T), B, T)]]]]), '($0,$1,$2)=>[[$0()??$1]]', []],
            [after(['()', B, [TB]]), '($0,$1,$2)=>$1($0()||$1)', []],
            [after(['()', ['Object.is'], [1, TB, ['()', C, []]]]), '($0,$1,$2)=>Object.is(1,$0()||$1,$2())', []],
            [after(['()', TB, [C]]), '($0,$1,$2)=>($0()||$1)($2)', []],
            [after(['+', TB, ['()', C, []]]), '($0,$1,$2)=>($0()||$1)+$2()', []],
            [after(['+', B, TB]), '($0,$1,$2)=>$1+($0()||$1)', []],
            [after(['!', TB]), '($0,$1,$2)=>!($0()||$1)', []],
            [after(['.', TB, 'x']), '($0,$1,$2)=>($0()||$1).x', []],
            [after(['?:', TB, 1, 2]), '($0,$1,$2)=>$0()||$1?1:2', []],
            [after(choice(['!', TB], 1, 2)), '($0,$1,$2)=>!($0()||$1)?1:2', []],
            [after([',', [TB, C]]), '($0,$1,$2)=>($0()||$1,$2)', []],
            [after(['array', [['object', [[':', 'k', 1], [':', 'j', TB]]]]]), '($0,$1,$2)=>[{"k":1,"j":$0()||$1}]', []],
            [after(['array', [['block', squaring(x, B)], TB]]), '($0,$1,$2)=>{const $3=$0();return [(()=>{const $4=$1+1;return $4*$4;})(),$3||$1];}', []],
            [{ statements: [['define', t, ['()', A, []]], ['define', u, ['array', [TB]]]], exit: ['yield', [['array', [['ref', u], ['ref', u]]]]] },
                '($0,$1,$2)=>{const $3=[$0()||$1];return [$3,$3];}', []],
            [after(['array', [choice(T, T, ['block', squaring(x, B)])]]), '($0,$1,$2)=>[$0()||(()=>{const $3=$1+1;return $3*$3;})()]', []],
            // Anything that happens before the choice keeps the definition
            // where it is: a call, a member read, a spread, a conditional's
            // arm, a computed key, and a value with nothing to evaluate.
            [after(['array', [['()', C, []], TB]]), '($0,$1,$2)=>{const $3=$0();return [$2(),$3||$1];}', []],
            [after(['array', [['...', C], TB]]), '($0,$1,$2)=>{const $3=$0();return [...$2,$3||$1];}', []],
            [after(['()', B, [['...', C], TB]]), '($0,$1,$2)=>{const $3=$0();return $1(...$2,$3||$1);}', []],
            [after(['()', ['.', C, 'x'], [TB]]), '($0,$1,$2)=>{const $3=$0();return (0,$2.x)($3||$1);}', []],
            [after(['.', C, 'x', ['|()', [TB]]]), '($0,$1,$2)=>{const $3=$0();return $2.x($3||$1);}', []],
            [after(['+', ['.', C, 'x'], TB]), '($0,$1,$2)=>{const $3=$0();return $2.x+($3||$1);}', []],
            [after(['?:', C, TB, 1]), '($0,$1,$2)=>{const $3=$0();return $2?$3||$1:1;}', []],
            [after(['array', [choice(C, C, TB)]]), '($0,$1,$2)=>{const $3=$0();return [$2||($3||$1)];}', []],
            [after(['array', [['object', [['...', C], [':', 'k', TB]]]]]), '($0,$1,$2)=>{const $3=$0();return [{...$2,"k":$3||$1}];}', []],
            [after(['array', [['object', [[':', C, 1], [':', 'k', TB]]]]]), '($0,$1,$2)=>{const $3=$0();return [{[$2]:1,"k":$3||$1}];}', []],
            [after(['array', [['object', [[':', 'j', C]]], TB]]), '($0,$1,$2)=>{const $3=$0();return [{"j":$2},$3||$1];}', []],
            [after(['array', [[',', []], TB]]), '($0,$1,$2)=>{const $3=$0();return [(undefined),$3||$1];}', []],
            [after(['array', [['array', []], TB]]), '($0,$1,$2)=>{const $3=$0();return [[],$3||$1];}', []],
            [after(['array', [['in', 'k', B], TB]]), '($0,$1,$2)=>{const $3=$0();return ["k" in $1,$3||$1];}', []],
            // what a block throws is evaluated as what it answers is
            [{ statements: [['define', t, ['()', A, []]]], exit: ['throw', ['array', [TB]]] }, '($0,$1,$2)=>{throw [$0()||$1];}', [[[1, 2, 3], 'error']]],
            [{ statements: [['define', t, ['()', A, []]]], exit: ['throw', choice(T, T, ['block', squaring(x, B)])] }, '($0,$1,$2)=>{throw $0()||(()=>{const $3=$1+1;return $3*$3;})();}', []],
            // The other operand a block with a statement: as what the
            // function answers it is the `if` statement, which reads the
            // definition by name; as an operand it is a function called in
            // place, as it is for the conditional.
            [either(t, ['+', A, 1], ['block', squaring(x, B)]), '($0,$1,$2)=>{const $3=$0+1;if($3){return $3;}else{const $4=$1+1;return $4*$4;}}', [[[1, 2, 3], 'ok', 2], [[-1, 2, 3], 'ok', 9]]],
            [both(t, ['+', A, 1], ['block', squaring(x, B)]), '($0,$1,$2)=>{const $3=$0+1;if($3){const $4=$1+1;return $4*$4;}return $3;}', [[[1, 2, 3], 'ok', 9], [[-1, 2, 3], 'ok', 0]]],
            [yielding(['array', [or(t, A, ['block', squaring(x, B)])]]), '($0,$1,$2)=>[$0||(()=>{const $3=$1+1;return $3*$3;})()]', []],
            [{ statements: [['define', t, A], ['define', u, choice(T, T, ['block', squaring(x, B)])]], exit: ['yield', [['array', [['ref', u], ['ref', u]]]]] },
                '($0,$1,$2)=>{const $3=$0||(()=>{const $4=$1+1;return $4*$4;})();return [$3,$3];}', []],
            // A statement's block yields to nothing: its definition stays,
            // with whatever evaluating it does.
            [{ statements: [['block', either(t, ['()', A, []], B)]], exit: ['yield', [9]] }, '($0,$1,$2)=>{{const $3=$0();}return 9;}', [[[1, 2, 3], 'error']]],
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
        assertEq(expression(['function', { ...identity, body: either(t, ['ref', x], 1) }]), '($0)=>{return $0||1;}')
        /** @type {Block} */
        const top = either(t, ['array', []], 1)
        assertEq(stringify(top), 'export default []||1;')
        assertEq(stringify(top, 'expression'), '[]||1')
        assertEq(stringify(top, 'factory'), 'export default()=>{return []||1;};')
        assertEq(untagged(renderModule({ statements: [['define', t, ['array', []]], ['define', u, choice(T, T, 1)]], exit: ['yield', [['object', [[':', 'default', ['ref', u]], [':', 'a', ['ref', u]]]]]] })),
            'const $0=[]||1;export const a=$0;export default $0;')
        assertEq(expression(['block', { statements: [['memo', { binding: a, valueSlot: b, doneSlot: c, initializer: top }]], exit: ['yield', [['demand', a]]] }]),
            '(()=>{const $0=(()=>{let $1,$2=false;return()=>{if(!$2){$1=[]||1;$2=true;}return $1;};})();return $0();})()')
        // Neither a chain nor an operand inside an operand uses the host stack.
        /** @type {number} */
        const count = 20_000
        /** @type {Block} */
        const chain = {
            statements: [['define', id(0), 0], ...generate(count - 1, index => /** @type {const} */ (['define', id(index + 1), choice(['ref', id(index)], ['ref', id(index)], index + 1)]))],
            exit: ['yield', [choice(['ref', id(count - 1)], ['ref', id(count - 1)], count)]],
        }
        assertEq(stringify(chain, 'expression'), generate(count + 1, index => `${index}`).join('||'))
        /** @type {Value} */
        let nested = count
        for (let index = count - 1; index >= 0; index -= 1) { nested = and(id(index), index, nested) }
        assertEq(expression(nested), `${generate(count, index => `${index}&&`).join('(')}${count}${')'.repeat(count - 1)}`)
        /** @type {Block} */
        const coalesced = {
            statements: [['define', id(0), 0], ...generate(count - 1, index => /** @type {const} */ (['define', id(index + 1), choice(absent(named(index)), index + 1, named(index))]))],
            exit: ['yield', [choice(absent(named(count - 1)), count, named(count - 1))]],
        }
        assertEq(stringify(coalesced, 'expression'), generate(count + 1, index => `${index}`).join('??'))
        // nor does a nest of choices on a name
        /** @type {Value} */
        let names = 1
        for (let index = 0; index < count; index += 1) { names = choice(absent(A), names, A) }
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
