/**
 * Prepared FAST fixes evaluation regions and transfers before Rust spelling.
 * These fixtures use that public IR directly, including source-free loops.
 * @import { Value, Block, Function as PreparedFunction } from '../../js/ast/prepare/types.ts'
 * @import { BindingId, LoopTarget, Step } from '../../js/ast/types.ts'
 * @import { Options, Printer, Scope, Uses } from './types.ts'
 */

import { assert, assertEq, assertError, assertStructurallySame } from '../../asserts/module.f.js'
import { mapOk, unwrap } from '../../types/result/module.f.js'
import { fromTagged, toText, untagged } from '../../text/marked/module.f.js'
import { unmarkedWords } from '../../edag/rust/unmarked/module.f.js'
import { bindingTagged, braced, op1Rust, plainPrinter, scope as scopeParts, scopeTagged as scopePartsTagged, useLines, useLinesTagged, usesOf, valueTagged } from './module.f.js'
import { generate } from '../../types/array/module.f.js'
import { knownStrings } from '../../nanvm/known_strings/module.f.js'
import { toJson } from '../../media/json/module.f.js'

/**
 * A scope as one run of lines, its statics first, as a function holds them.
 *
 * @type {(scope: Printer['scope']) => Printer['scope']}
 */
const whole = scope => (...args) => mapOk((/** @type {Scope} */ s) => ({ ...s, lines: [...s.statics, ...s.lines] }))(scope(...args))
const scope = whole(scopeParts)
const scopeTagged = whole(scopePartsTagged)

/** @type {Options} */
const options = { runtime: 'runtime', text: fn => `function${fn.target.index}` }
/** @type {(v: Value) => string} */
const text = v => untagged(unwrap(valueTagged(v, options))[0])
/** @type {(values: readonly Value[]) => Block} */
const yielding = values => ({ statements: [], exit: ['yield', values] })
/** @type {BindingId} */
const x = 0
/** @type {BindingId} */
const y = 1
/** @type {BindingId} */
const rest = 2
/** @type {PreparedFunction} */
const fn = { target: { kind: 'function', index: 0 }, parameters: [x], rest, self: y, captures: [], body: { statements: [], exit: ['return', { kind: 'function', index: 0 }, ['array', [['ref', x], ['ref', y], ['ref', rest]]]] } }

/** A closure returning its captures in order. Its captures are numbered from `first`. @type {(values: readonly Value[], first?: number) => Value} */
const captureReader = (values, first = 0x100) => {
    const captures = values.map((value, index) => ({ binding: first + index, value }))
    return ['function', {
        ...fn, parameters: [], rest: null, self: null, captures,
        body: yielding([['array', captures.map(({ binding }) => ['ref', binding])]]),
    }]
}

/** Statements with a throw that ends a block of them, spelled `return Any::throw(..);`. @type {(condition: Value, value: number) => Block} */
const throwing = (condition, value) => ({ statements: [['if', condition, { statements: [], exit: ['throw', value] }, yielding([])]], exit: ['yield', [2]] })

/** `count` locals that each hold a number, numbered from `first`. @type {(first: BindingId, count: number) => Block['statements']} */
const numbers = (first, count) => generate(count, i => ['define', first + i, i])

/** @type {(statements: Block['statements'], end: Value) => string} */
const print = (statements, end) => {
    /** @type {Block} */
    const body = { statements, exit: ['yield', [end]] }
    const plain = unwrap(scope(body, options))
    const tagged = unwrap(scopeTagged(body, options))
    assertStructurallySame(plain.lines, tagged.lines.map(untagged))
    assertStructurallySame(plain.uses, tagged.uses)
    return plain.lines.join('\n')
}

/**
 * A function of the parameter `x` that runs `statements` and returns `end`, naming itself where `self` is given.
 *
 * @type {(statements: Block['statements'], end: Value, self?: BindingId | null) => string}
 */
const inFunction = (statements, end, self = null) =>
    print([], ['function', { ...fn, rest: null, self, body: { statements, exit: ['return', fn.target, end] } }])

/** Whether code outside the literal descriptors spells a string literal. @type {(lines: readonly string[]) => boolean} */
const quoted = lines => lines.filter(line => !line.startsWith('static LITERAL_')).join('').includes('\"')

/** @type {(statements: Block['statements']) => Block} */
const arm = statements => ({ statements, exit: ['yield', []] })

const ownedSnapshot = /** @type {const} */ ('let _b11: Any = _b10.clone();')

/** @type {(input: Value, yes?: Value, spread?: Value) => Value} */
const pattern = (input, yes = input, spread = input) =>
    ['if', ['instanceof', input, 'Array'], yielding([yes]), yielding([['array', [['...', spread]]]])]

export const proof = {
    linkedScope: () => {
        const captured = /** @type {const} */ ({ id: 'Object.is', local: 'builtin_object_is', direct: false })
        /** @type {Options} */
        const linked = { ...options, tuple: true, links: [captured, { id: 'Number.isNaN', local: 'builtin_number_is_nan', direct: true }] }
        /** @type {Value} */
        const closure = ['function', { ...fn, body: yielding([['Object.is']]) }]
        const body = yielding([['array', [closure, ['Number.isNaN']]]])
        const source = unwrap(scope(body, linked)).lines.join('\n')
        assert(source.includes('builtin_number_is_nan()') && source.includes('builtin_object_is.clone()'), source)
        assert(source.includes('_frame.item(0).to_any()') && !source.includes('runtime.clone()'), source)
        assert(source.endsWith('builtin_number_is_nan(),)'), source)
        const test = /** @type {const} */ (['===', ['Object.is'], null])
        const inspect = unwrap(scope(yielding([['array', [test, ['function', { ...fn, body: yielding([test]) }]]]]), linked)).lines.join('\n')
        assert(inspect.includes('strict_eq(builtin_object_is.view(),') && inspect.includes('strict_eq(_frame.item(0),'), inspect)
        const onlyLinked = unwrap(scope(body, { ...linked, runtime: null })).lines.join('\n')
        assert(onlyLinked.includes('let _frame = _self.frame();') && onlyLinked.includes('_frame.item(0).to_any()'), onlyLinked)
        // A function carries, once, what it reads and what the functions it makes read; the module reads its own local.
        /** @type {Value} */
        const outer = ['function', { ...fn, target: { kind: 'function', index: 1 }, body: yielding([['array', [closure, ['Object.is']]]]) }]
        const nested = unwrap(scope(yielding([['array', [outer, ['Object.is']]]]), { ...linked, runtime: null })).lines.join('\n')
        assert(nested.includes('fjs_0 }, 1, [_frame.item(0).to_any()], ') && nested.includes('.to_any(), _frame.item(0).to_any()].to_array()'), nested)
        assert(nested.includes('fjs_1 }, 1, [builtin_object_is.clone()], ') && nested.endsWith('.to_any(), builtin_object_is.clone(),)'), nested)
    },
    knownStringDescriptors: () => {
        const rust = print([], ['array', [...Object.keys(knownStrings), 'constructor']])
        for (const [value, name] of Object.entries(knownStrings)) {
            assert(rust.includes(`use nanvm_lib::vm::known_strings::${name} as LITERAL_`), value)
            assert(!rust.includes(`*b"${value}"`), value)
        }
        assert(rust.includes('*b"constructor"'))
    },
    /**
     * ASCII literals import the checked constructor directly. Bigint and
     * UTF-16 literals use wrappers for their unsafe constructors.
     */
    descriptorWrappers: () => {
        assertStructurallySame(useLines({ vm: ['StaticBigInt', 'StaticString', 'ascii', 'bigint', 'utf16', 'Function'], unstable: [] }), [
            'use nanvm_lib::sign::Sign;',
            'use nanvm_lib::vm::{Any, Function, StaticBigInt, StaticString, ascii};',
            '',
            "const fn bigint(sign: Sign, words: &'static [u64]) -> StaticBigInt {",
            '    // SAFETY: this generated program declares one constant for each literal value.',
            '    unsafe { nanvm_lib::vm::bigint(sign, words) }',
            '}',
            '',
            "const fn utf16(units: &'static [u16]) -> StaticString {",
            '    // SAFETY: this generated program declares one constant for each literal value.',
            '    unsafe { nanvm_lib::vm::utf16(units) }',
            '}',
        ])
        assertStructurallySame(useLines({ vm: ['String'], unstable: [] }), ['use nanvm_lib::vm::{Any, String};'])
    },
    plainFragments: () => {
        /** @type {Value} */
        const v = ['array', ['\u0001\u0002', '\ud800', 2n ** 64n, true, 1, ['ref', x]]]
        const external = /** @type {const} */ ([{ binding: x, text: 'supplied()' }])
        const [text, uses] = unwrap(valueTagged(v, options, external))
        assertStructurallySame(unwrap(plainPrinter.value(v, options, external)), [untagged(text), uses])
        const [decl, imports] = unwrap(bindingTagged('value', v, options, external))
        assertStructurallySame(unwrap(plainPrinter.binding('value', v, options, external)), [untagged(decl), imports])
    },
    groupedClosures: () => {
        const group = [x, y]
        /** @type {(peer: BindingId, read?: readonly Value[]) => Value} */
        const member = (peer, read = []) => ['function', { ...fn, target: { ...fn.target, member: peer === y ? 0 : 1 }, group, parameters: [], rest: null, self: null,
            captures: [{ binding: rest, value: ['ref', rest] }, { binding: peer, value: ['ref', peer] }],
            body: yielding([['array', [['ref', peer], ['ref', rest], ...read]]]),
        }]
        /** @type {(slot: Value) => Block['statements']} */
        const declarations = slot => [['define', rest, slot], ['define', x, member(y)], ['define', y, member(x)]]
        const constant = print(declarations(42), ['ref', x])
        assert(constant.includes('[Function::from_static(&FUNCTION_1).to_any(), f64_any(0x4045000000000000)]'))
        assert(constant.includes('[Function::from_static(&FUNCTION_0).to_any(), f64_any(0x4045000000000000)]'))
        assertEq(constant.split(': StaticFunction =').length, 3)
        assert(constant.includes('fn fjs_0_0(') && constant.includes('fn fjs_0_1('))
        assert(!constant.includes('frame:') && !constant.includes('_self.frame()'))
        assert(!constant.includes('function_group(') && !constant.includes('group_member('))
        // outside a scope there is no static to declare: the group is built by call
        const [bare, bareUses] = unwrap(valueTagged(['block', { statements: declarations(42), exit: ['yield', [['ref', x]]] }],
            { ...options, runtime: null }))
        assert(untagged(bare).includes('Function::function_group([_b2.clone()]'))
        assert(usesOf(bareUses).vm.includes('GroupEntry'))
        // one member reads a linked built-in: the frame the group shares carries it
        const linked = unwrap(scope({ statements: [['define', rest, 42], ['define', x, member(y, [['Object.is']])], ['define', y, member(x)]], exit: ['yield', [['ref', x]]] },
            { ...options, runtime: null, links: [{ id: 'Object.is', local: 'builtin_object_is', direct: false }] }))
        assert(linked.lines.join('\n').includes('builtin_object_is.clone()], [GroupEntry'))
        assert(linked.lines.join('\n').includes('_frame.item(0).to_any(), _frame.item(1).to_any()].to_array()'))
        // Only the second member needs the runtime. Both must agree on the linked slot after it.
        const both = unwrap(scope({
            statements: [['define', rest, 42], ['define', x, member(y, [['Object.is']])], ['define', y, member(x, [['Boolean', 1]])]],
            exit: ['yield', [['ref', x]]],
        }, { ...options, links: [{ id: 'Object.is', local: 'builtin_object_is', direct: false }] })).lines.join('\n')
        assert(both.includes('runtime.clone(), builtin_object_is.clone()], [GroupEntry'), both)
        assert(both.includes('_frame.item(2).to_any()') && both.includes('_frame.item(1).dot_index('), both)
        const dynamic = print(declarations(['+', 1]), ['ref', y])
        assertEq(dynamic.split('Function::function_group(').length, 2)
        assert(!dynamic.includes('runtime.clone()'), dynamic)
        assert(dynamic.includes('_self.group_member(1).to_any()'))
        assert(dynamic.includes('_frame.item(0).to_any()'))
        assert(dynamic.includes('_group_b0.group_member(0)') && dynamic.includes('_group_b0.group_member(1)'))
    },
    compactCaptures: () => {
        const ref = /** @type {const} */ (['ref', x])
        const read = captureReader([ref, 1, ref])
        const result = print([['define', x, ['+', 1]]], ['object', [[':', 'f', ['block', {
            statements: [['define', y, read]], exit: ['yield', [['ref', y]]],
        }]]]])
        assert(result.includes('[_b0, f64_any('), result)
        assert(result.includes('[_frame.item(0).to_any(), _frame.item(1).to_any(), _frame.item(0).to_any()]'), result)
        const last = print([['define', x, ['+', 1]]], read)
        assert(last.includes('[_b0, f64_any('), last)
        const shared = print([['define', x, ['+', 1]], ['define', y, read]], ['array', [['ref', y], ref]])
        assert(shared.includes('[_b0.clone(), f64_any('), shared)
        const external = unwrap(scope(yielding([read]), options, [
            { binding: x, text: 'make()' },
            { binding: x, text: 'shadowed', view: 'shadowed.view()' },
        ])).lines.join('\n')
        assertEq(external.split('make()').length, 3)
        const mutable = print([['slot', x, 1, true]], read)
        assertEq(mutable.split('_b0.clone()').length, 3)
    },
    nativeOwnership: () => {
        /** @type {Block['statements']} */
        const aliases = [['define', x, ['+', 1]], ['define', y, ['ref', x]]]
        const inspected = print([...aliases, ['define', rest, ['if', ['ref', y], yielding([['ref', x]]), yielding([null])]]], ['ref', rest])
        assert(inspected.includes('if _b0.view().to_boolean() { _b0.clone() }'))
        const once = print([...aliases, ['define', rest, ['array', [['ref', y]]]]], ['ref', rest])
        assert(!once.includes('let _b1:'))
        assert(once.includes('[_b0].to_array()'))
        const closure = print([...aliases, ['define', rest, ['function', { ...fn, captures: [{ binding: 9, value: ['ref', y] }] }]]], ['ref', rest])
        assert(closure.includes('[_b0]'), closure)
        const chain = print([...aliases, ['define', rest, ['ref', y]]], ['ref', rest])
        assert(!chain.includes('let _b2:'))
        const mixed = print([...aliases, ['define', rest, ['array', [0, ['ref', x]]]]], ['ref', rest])
        assert(mixed.includes(', _b0].to_array()'))
        const twice = print([...aliases, ['define', rest, ['array', [['ref', y], ['ref', x]]]]], ['ref', rest])
        assert(twice.includes('[_b0.clone(), _b0.clone()]'))
        const later = print([...aliases, ['define', rest, ['array', [['ref', y]]]]], ['ref', x])
        assert(later.includes('[_b0.clone()]'))
        const slot = print([['slot', x, 1, true], ['define', y, ['ref', x]], ['write', x, 2]], ['ref', y])
        assert(slot.includes('let _b1: Any = _b0.clone();'))
        const memo = print([['define', x, ['+', 1]], ['memo', { binding: y, valueSlot: 3, doneSlot: 4, initializer: yielding([['ref', x]]) }], ['define', rest, ['array', [['ref', x]]]]], ['demand', y])
        assert(memo.includes('[_b0.clone()]'))
        const call = print([...aliases, ['define', rest, ['()', ['ref', y], []]]], ['ref', rest])
        assert(call.includes('_b0.view().call_args('))
        const borrowed = print(aliases, ['()', ['ref', x], [['ref', y], ['ref', x]]])
        assert(borrowed.includes('_b0.view().call_args(Values::new(&[_b0.view(), _b0.view()]))'), borrowed)
        const updated = print([['slot', x, 1, true]], ['()', ['ref', x], [
            ['ref', x], ['block', { statements: [['write', x, 2]], exit: ['yield', [['ref', x]]] }],
        ]])
        assert(updated.includes('_b0.clone().view().call_args(Values::new(&[_b0.clone().view(), ({'), updated)
    },
    immutableOperands: () => {
        const local = /** @type {const} */ (['ref', y])
        const computed = /** @type {const} */ (['()', ['ref', x], []])
        const code = inFunction([['define', y, computed]], ['array', [
            ['()', local, [local, computed]],
            ['.', local, 'slice', ['|()', [computed]]],
            ['===', local, computed],
        ]])
        assert(code.includes('_b1.view().call_args(Values::new(&[_b1.view(), '), code)
        assert(code.includes('_b1.view().known_dot(&member_functions::SLICE)'), code)
        assert(code.includes('strict_eq(_b1.view(), '), code)
        assert(!code.includes('_b1.clone()'), code)
    },
    /**
     * A call only reads its callee and its arguments. A slot of the frame or
     * of the arguments is lent to it, whatever a later operand does, and what
     * the function keeps is still read as a value. A binding that is no slot
     * has nothing to lend.
     */
    aCallBorrowsTheSlotsItReads: () => {
        const captured = 9
        /** @type {(body: Value) => string} */
        const called = body => print([['define', y, ['+', 1]]], ['function', {
            ...fn, self: null, rest: null, captures: [{ binding: captured, value: ['ref', y] }], body: yielding([body]),
        }])
        const fixed = called(['()', ['ref', captured], [['ref', x], ['+', ['ref', x]], ['ref', captured]]])
        assert(fixed.includes('_frame.item(0).call_args(Values::new(&[Any::view_argument(_args, 0), Any::view_argument(_args, 0).to_number()'), fixed)
        assert(!fixed.includes('Any::argument(_args, 0)') && fixed.includes(', _frame.item(0)]))'), fixed)
        const spread = called(['()', ['ref', captured], [['...', ['ref', x]]]])
        assert(spread.includes('_frame.item(0).call('), spread)
        const kept = called(['array', [['ref', captured], ['ref', x]]])
        assert(kept.includes('[_frame.item(0).to_any(), Any::argument(_args, 0)]'), kept)
        const itself = print([], ['function', { ...fn, rest: null, body: yielding([['()', ['ref', y], [1]]]) }])
        assert(itself.includes('Function::from_static(_descriptor).to_any().view().call_args(Values::new(&[f64_any('), itself)
        assert(text(['()', 1, []]).endsWith(').view().call_args(Values::new(&[]))'))
    },
    // A function's `length` is the count it names where it names one, for
    // a function that captures nothing and for one that captures: a
    // parameter past it is read by its index, as every parameter is.
    namedLength: () => {
        const captured = 9
        /** @type {PreparedFunction} */
        const late = { ...fn, parameters: [x, rest], rest: null, self: null, body: yielding([['array', [['ref', x], ['ref', rest]]]]) }
        for (const [value, length] of /** @type {readonly (readonly [PreparedFunction, number])[]} */ ([[late, 2], [{ ...late, length: 1 }, 1], [{ ...late, length: 0 }, 0]])) {
            const constant = print([], ['function', value])
            assert(constant.includes('[Any::argument(_args, 0), Any::argument(_args, 1)]') && constant.includes(`}, length: ${length}, text: `), constant)
            const closure = print([['define', y, ['+', 1]]], ['function', { ...value, captures: [{ binding: captured, value: ['ref', y] }], body: yielding([['array', [['ref', captured], ['ref', rest]]]]) }])
            assert(closure.includes('[_frame.item(0).to_any(), Any::argument(_args, 1)]') && closure.includes(`} fjs_0 }, ${length}, [`), closure)
        }
    },
    // A rest array is the arguments after the parameters, the ones past
    // the `length` included.
    restAfterParameters: () => {
        /** @type {BindingId} */
        const second = 9
        /** @type {PreparedFunction} */
        const all = { ...fn, parameters: [x, second], self: null, body: yielding([['array', [['ref', x], ['ref', second], ['ref', rest]]]]) }
        for (const [value, length] of /** @type {readonly (readonly [PreparedFunction, number])[]} */ ([[{ ...all, length: 1 }, 1], [all, 2]])) {
            const constant = print([], ['function', value])
            assert(constant.includes('Any::rest(_args, 2)') && constant.includes(`}, length: ${length}, text: `), constant)
        }
    },
    /**
     * A member access only reads its receiver, and its chain holds the
     * receiver until it ends. An unclassified reference needs a snapshot
     * when the key or a later step could write it.
     */
    aMemberAccessBorrowsItsReceiver: () => {
        /** @type {Value} */
        const local = ['ref', x]
        assertEq(text(['.', local, 'a']), '_b0.view().dot_key(string_any("a")).end()')
        assertEq(text(['.', local, ['Number', ['ref', y]]]), '_b0.view().dot_key(Any::number(_b1.clone())).end()')
        assertEq(text(['?.', local, 'a']), '_b0.view().option_dot_key(|| string_any("a")).end()')
        assertEq(text(['memberPresent', local, 'a']), '_b0.view().member_present_key(string_any("a"), runtime.view())')
        /** @type {Value} */
        const made = ['+', 1]
        assert(text(['.', local, ['Number', made]]).startsWith('_b0.clone().view().dot_key(Any::number('))
        assert(text(['memberPresent', local, ['Number', made]]).startsWith('_b0.clone().view().member_present_key(Any::number('))
        assert(text(['.', local, 'a', ['|()', []]]).startsWith('_b0.clone().view().dot_key(string_any("a")).end_call(runtime.view(), '))
        const slots = print([['define', y, ['+', 1]]], ['function', {
            ...fn, self: null, rest: null, captures: [{ binding: 9, value: ['ref', y] }],
            body: yielding([['array', [['.', ['ref', 9], 'a', ['|()', []]], ['.', ['ref', x], ['Number', made]]]]]),
        }])
        // A property of a slot read by itself is seen where the slot holds it, and copied where it is kept.
        assert(slots.includes('_frame.item(0).dot_index(') && slots.includes('Any::view_argument(_args, 0).dot(Index::Number(') && slots.includes('.number_value()'), slots)
    },
    /**
     * `===` and `!==` only read their operands, so both are borrowed. A slot
     * is lent, whatever the right operand does. An unclassified reference
     * is copied when the right operand still has to be computed.
     * As the condition of an `if`, a comparison is `Any`'s own `eq` or `ne`:
     * a Rust `bool`, with no `Any` made of it.
     */
    aComparisonBorrowsItsOperands: () => {
        /** @type {Value} */
        const local = ['ref', x]
        /** @type {Value} */
        const made = ['+', 1]
        const one = /** @type {const} */ ('f64_any(0x3ff0000000000000)')
        assertEq(text(['===', local, 1]), `strict_eq(_b0.view(), ${one}.view())`)
        assertEq(text(['!==', local, ['ref', y]]), 'strict_ne(_b0.view(), _b1.view())')
        assertEq(text(['===', ['+', local, 1], local]), `strict_eq((_b0.clone() + ${one}).view(), _b0.view())`)
        assertEq(text(['===', local, made]), `strict_eq(_b0.clone().view(), Any::unary_plus(${one}).view())`)
        assertEq(text(['if', ['===', local, null], yielding([1]), yielding([null])]),
            `if _b0.view().strict_eq(Nullish::Null.to_any().view()) { ${one} } else { Nullish::Null.to_any() }`)
        // A value-only region around the comparison makes no `Any` of it either.
        assertEq(text(['if', ['block', yielding([['!==', local, made]])], yielding([1]), yielding([null])]),
            `if _b0.clone().view().strict_ne(Any::unary_plus(${one}).view()) { ${one} } else { Nullish::Null.to_any() }`)
        const statement = print([['if', ['!==', local, ['ref', y]], { statements: [], exit: ['return', fn.target, 7] }, yielding([])]], 0)
        assert(statement.includes('if _b0.view().strict_ne(_b1.view()) { return '), statement)
        const slots = print([['define', y, made]], ['function', {
            ...fn, self: null, rest: null, captures: [{ binding: 9, value: ['ref', y] }],
            body: yielding([['if', ['===', ['ref', 9], ['ref', x]], yielding([['!==', ['ref', x], made]]), yielding([null])]]),
        }])
        assert(slots.includes('if _frame.item(0).strict_eq(Any::view_argument(_args, 0)) { strict_ne(Any::view_argument(_args, 0), Any::unary_plus('))
    },
    /**
     * An inspection only reads its operand: a condition, `typeof`, `!` and
     * `instanceof`. A slot of the frame or of the arguments is lent to it. A
     * binding that is no slot has nothing to lend.
     */
    anInspectionBorrowsTheSlotItReads: () => {
        /** @type {BindingId} */
        const captured = 9
        /** @type {(body: Value, self?: BindingId | null) => string} */
        const inspected = (body, self = null) => print([['define', y, ['+', 1]]], ['function', {
            ...fn, self, rest: null, captures: [{ binding: captured, value: ['ref', y] }], body: yielding([body]),
        }])
        const read = inspected(['array', [['typeof', ['ref', x]], ['!', ['ref', captured]], ['instanceof', ['ref', x], 'Array'],
            ['if', ['ref', captured], yielding([1]), yielding([null])]]])
        assert(read.includes('[Any::view_argument(_args, 0).typeof_(), core::ops::Not::not(_frame.item(0)), '
            + 'Any::view_argument(_args, 0).instanceof_(Constructor::Array), if _frame.item(0).to_boolean() { '), read)
        const itself = inspected(['typeof', ['ref', y]], y)
        assert(itself.includes('_self.keep().to_any().view().typeof_()'), itself)
    },
    nativeStrings: () => {
        const body = yielding([['array', ['hi', 'hi', ['function', fn]]]])
        const output = unwrap(scopeTagged(body, { ...options, text: () => 'hi' }))
        const lines = output.lines.map(untagged)
        assertEq(lines[0], 'static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b"hi"; ascii(&UNITS) };')
        assertEq(lines.join('\n').split('StaticAny::string(&LITERAL_0)').length, 3)
        assert(lines.join('\n').includes('text: Some(&LITERAL_0)'))
        assert(output.uses.vm.includes('StaticFunction'))
        assert(output.uses.vm.includes('StaticString'))
        assertEq(useLines(output.uses).join('\n').includes('null'), false)
    },
    /**
     * A scope given the literals of an earlier one reads those by their
     * statics, declares only its own, numbered after them, and answers
     * all of them for the next.
     */
    sharedLiterals: () => {
        const first = unwrap(scopeParts(yielding([['array', ['a', 1n]]]), options))
        assertStructurallySame(first.statics.map(line => line.split(':')[0]), ['static LITERAL_0', 'static LITERAL_1'])
        const second = unwrap(scopeParts(yielding([['array', ['b', 'a', 1n]]]), { ...options, known: first.literals }))
        assertStructurallySame(second.statics, ['static LITERAL_2: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };'])
        assertStructurallySame(second.lines, ['{ static VALUE: StaticArray<3> = StaticArray::new([StaticAny::string(&LITERAL_2), StaticAny::string(&LITERAL_0), StaticAny::bigint(&LITERAL_1)]); Array::from_static(&VALUE).to_any() }'])
        // Nothing of its own: nothing declared, and the same literals on.
        const third = unwrap(scopeParts(yielding(['b']), { ...options, known: second.literals }))
        assertStructurallySame(third.statics, [])
        assertStructurallySame(third.lines, ['String::from_static(&LITERAL_2).to_any()'])
        // An earlier scope with no literal leaves the numbering to the next.
        const none = unwrap(scopeParts(yielding([1]), options))
        assertStructurallySame(none.statics, [])
        assertStructurallySame(unwrap(scopeParts(yielding(['a']), { ...options, known: none.literals })).statics, ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };'])
        // A bare value declares nothing, whatever it is given.
        assertEq(untagged(unwrap(valueTagged('a', { ...options, known: first.literals }))[0]), 'string_any("a")')
    },
    /**
     * A scope declares its string and bigint literals, and a callable's
     * text, as statics, apart from its lines, for a caller to place. A bare
     * value, which has nowhere to declare a static, builds its literals by
     * call and passes a callable's text as a `&str`.
     */
    bareLiterals: () => {
        /** @type {Value} */
        const v = ['array', [['object', [[':', 'a', 'a']]], '\ud800', 5n, -(2n ** 64n), ['function', { ...fn, parameters: [], rest: null, self: null, body: yielding(['a']) }]]]
        const plain = unwrap(scope(yielding([v]), options))
        const tagged = unwrap(scopeTagged(yielding([v]), options))
        assertStructurallySame(plain.lines, tagged.lines.map(untagged))
        const parts = unwrap(scopeParts(yielding([v]), options))
        assertStructurallySame([...parts.statics, ...parts.lines], plain.lines)
        assertStructurallySame(parts.statics, [
            'static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };',
            'static LITERAL_1: StaticString = { static UNITS: [u16; 1] = [55296]; utf16(&UNITS) };',
            'static LITERAL_2: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000005]; bigint(Sign::Positive, &WORDS) };',
            'static LITERAL_3: StaticBigInt = { static WORDS: [u64; 2] = [0x0000000000000000, 0x0000000000000001]; bigint(Sign::Negative, &WORDS) };',
            'static LITERAL_4: StaticString = { static UNITS: [u8; 9] = *b"function0"; ascii(&UNITS) };',
        ])
        assertEq(parts.lines.length, 1)
        assertEq(text(v), "[[(string_key(\"a\"), string_any(\"a\"))].to_object().to_any(), string_any_utf16(&[55296]), bigint_any(5), bigint_any_words(true, &[0x0000000000000000, 0x0000000000000001]), Function::static_function({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { string_any(\"a\") } fjs_0 }, 0, [], Some(\"function0\")).to_any()].to_array().to_any()")
    },
    /**
     * A wrapped `use` fills each line to 99 columns, or a single line to 100:
     * the last name's comma is the trailing one, which rustfmt adds after
     * the name has fitted.
     */
    useLastLine: () => {
        const long = 'a'.repeat(90)
        assertStructurallySame(useLines({ vm: [], unstable: [long, 'bcd'] }).slice(0, 3), [
            'use nanvm_lib::vm::unstable::{',
            `    ${long}, bcd,`,
            '};',
        ])
        assertStructurallySame(useLines({ vm: [], unstable: ['A'.repeat(90), long, 'bcd'] }).slice(1, 4), [
            `    ${'A'.repeat(90)},`,
            `    ${long},`,
            '    bcd,',
        ])
        assertEq(`    ${long}, bcd,`.length, 100)
        assertStructurallySame(useLines({ vm: [], unstable: [long, 'bcd', 'e'] }).slice(0, 4), [
            'use nanvm_lib::vm::unstable::{',
            `    ${long},`,
            '    bcd, e,',
            '};',
        ])
    },
    nativeFunctions: () => {
        /** @type {(v: Value) => Value} */
        const arrow = v => ['function', { ...fn, body: yielding([v]) }]
        /** @type {readonly Value[]} */
        const reads = [
            ['Object.is'], ['structEq'], ['Boolean', 1], ['memberPresent', 1, 'x'], ['tryFold', 0, 1, 2, 3],
            ['.', 1, 'a', ['|.', 'b', ['|()', []]]],
        ]
        for (const value of reads) {
            const rust = print([], arrow(arrow(value)))
            assert(!rust.includes('StaticFunction'))
            assert(rust.includes('[runtime.clone()]'))
            assert(rust.includes('[_frame.item(0).to_any()]'))
        }
        const membership = print([], arrow(['in', 'x', ['ref', x]]))
        assert(membership.includes('StaticFunction'))
        assert(membership.includes('Any::view_argument(_args, 0).in_(&String::from_static('))
        assert(!membership.includes('runtime') && !membership.includes('*b"in"'))
        const simple = arrow(['.', 1, 'x'])
        const nested = print([], arrow(simple))
        assertEq(nested.split('Function::from_static(&VALUE)').length, 2)
        assert(nested.includes('Function::function_with_text'))
        const core = unwrap(scopeTagged(yielding([arrow(['Math.floor'])]), { ...options, runtime: null }))
        assert(core.uses.vm.includes('StaticFunction'))
    },
    nativeFunctionCaptures: () => {
        /** @type {Block['statements']} */
        const defs = [['define', x, captureReader([])], ['define', y, ['ref', x]], ['define', rest, captureReader([['ref', y]], 0x110)]]
        const rust = print(defs, captureReader([['ref', rest], ['ref', y]], 0x120))
        assert(rust.includes('[Function::from_static(&FUNCTION_0).to_any()]'))
        assert(rust.includes('[Function::from_static(&FUNCTION_2).to_any(), Function::from_static(&FUNCTION_0).to_any()]'))
        assert(!rust.includes('frame:') && !rust.includes('_self.frame()'))
        const mixed = print(defs, captureReader([['ref', x], 1], 0x120))
        assert(mixed.includes('[Function::from_static(&FUNCTION_0).to_any(), f64_any(0x3ff0000000000000)]'))
        const dynamic = print(defs, captureReader([['ref', x], ['+', 1]], 0x120))
        assert(dynamic.includes('Function::function_with_text'))
        assert(dynamic.includes('[_frame.item(0).to_any(), _frame.item(1).to_any()]'))
    },
    nativePrimitiveCaptures: () => {
        /** @type {Block['statements']} */
        const defs = [['define', x, undefined], ['define', y, ['ref', x]]]
        const big = /** @type {const} */ (0x1_0000_0000_0000_0002n)
        const rust = print(defs, captureReader(['very long string', big, ['ref', y], -0, 'very long string', big, null, true], 0x120))
        const string = /** @type {const} */ ('String::from_static(&LITERAL_1).to_any()')
        const bigint = /** @type {const} */ ('BigInt::from_static(&LITERAL_2).to_any()')
        const expected = /** @type {const} */ ([
            string, bigint, 'Nullish::Undefined.to_any()', 'f64_any(0x8000000000000000)',
            string, bigint, 'Nullish::Null.to_any()', 'true.to_any()',
        ])
        assert(rust.includes(`[${expected.join(', ')}]`))
    },
    nativeFunctionSelf: () => {
        /** @type {Value} */
        const self = ['function', { ...fn, rest: null, body: yielding([['ref', y]]) }]
        const named = print([['define', x, self]], ['ref', x])
        assert(named.includes('let _descriptor = &FUNCTION_0;'))
        const anonymous = print([], self)
        assert(anonymous.includes('let _descriptor = &VALUE;'))
        const siblings = print([], ['array', [self, self]])
        assert(siblings.includes('let _descriptor = &ITEM_0;') && siblings.includes('let _descriptor = &ITEM_1;'))
        assertEq(siblings.split('Function::from_static(_descriptor).to_any()').length, 3)
        assert(text(self).includes('_self.keep().to_any()'))
    },
    nativeObjectCaptures: () => {
        /** @type {Block['statements']} */
        const defs = [['define', x, ['object', [[':', 'f', 1]]]], ['define', y, ['ref', x]]]
        /** @type {(value: Value) => Value} */
        const wrapper = value => ['function', { ...fn, captures: [{ binding: rest, value: ['ref', y] }], body: yielding([value]) }]
        const own = print(defs, wrapper(['.', ['ref', rest], 'f', ['|()', []]]))
        assert(own.includes('Object::from_static(&OBJECT_0).to_any().view().dot_index('))
        assert(own.includes('.end_call_native_with('))
        const terminal = print(defs, wrapper(['.', ['ref', rest], 'f', ['|!()', []]]))
        assert(terminal.includes('.end_call_native_with('))
        const guarded = print(defs, wrapper(['.', ['ref', rest], 'f', ['|?.()', []]]))
        assert(!guarded.includes('.end_call_native_with('))
        const runtimeArg = print(defs, wrapper(['.', ['ref', rest], 'f', ['|()', [['Boolean', 1]]]]))
        assert(runtimeArg.includes('Function::function_with_text'))
        const missing = print(defs, wrapper(['.', ['ref', rest], 'missing', ['|()', []]]))
        assert(missing.includes('Function::function_with_text'))
        assert(missing.includes('.end_call_with(_frame.item(1)'))
    },
    nativeKeys: () => {
        const output = unwrap(scopeTagged(yielding([['object', [[':', 'default', 'default']]]]), options))
        const lines = output.lines.map(untagged)
        assertEq(lines.filter(line => line.endsWith(';')).length, 1)
        assert(lines[1].includes('(&LITERAL_0, StaticAny::string(&LITERAL_0))'))
        /** @type {readonly Value[]} */
        const values = [
            ['.', ['object', []], 'a', ['|.', 'b']],
            ['?.', ['object', []], '\ud800'], ['memberPresent', ['object', []], 'a'],
            ['Boolean', 1], ['tryFold', 0, 1, 2, 3], ['in', 'b', ['object', []]], ['slice'], ['refMap'], ['structEq'], ['Object.is'],
        ]
        const printed = unwrap(scopeTagged(yielding([['array', values]]), options))
        assert(printed.uses.unstable.includes('static_read_keys'))
        assert(printed.uses.vm.includes('Index'))
        const rust = printed.lines.map(untagged).join('\n')
        assert(!rust.includes('string_any') && !rust.includes('LITERAL_undefined'))
        assert(rust.includes('static LITERAL_2: StaticString = { static UNITS: [u16; 1] = [55296]; utf16(&UNITS) };'))
        assert(rust.includes('Index::String(&LITERAL_0)).dot_index(|| Index::String(&LITERAL_1))'))
        assert(rust.includes('|| Index::String(&LITERAL_2)'))
        assert(rust.includes('.member_present_index('))
        const core = unwrap(scopeTagged(yielding([['Math.abs']]), { ...options, runtime: null }))
        assert(core.lines.join('').includes('StaticString'))
        // A string literal is spelled only in a descriptor, never built when the module runs.
        assert(rust.includes('StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };'))
        assert(!quoted(printed.lines.map(untagged)) && !quoted(core.lines.map(untagged)))
    },
    numericIndices: () => {
        const read = (/** @type {number | string} */ key) => print([], ['.', null, key])
        assertEq(read(0), 'Nullish::Null.to_any().view().dot_index(Index::Element(0)).end()')
        assertEq(read(-0), read(0))
        assertEq(print([], ['.', null, ['Number', -0]]), read(0))
        assert(read('-0').includes('*b"-0"'))
        assert(print([], -0).includes('f64_any(0x8000000000000000)'))
        assert(read(0xffff_ffff).includes('Index::Element(4294967295)'))
        for (const n of [0x1_0000_0000, -7.8, -1, 1.5, 1e-7, NaN, Infinity, -Infinity]) {
            assertEq(read(n), read(String(n)))
        }
        const shared = print([], ['array', [['.', null, ['Number', -7.8]], ['.', null, '-7.8'], '-7.8']])
        assertEq(shared.split('*b"-7.8"').length, 2)
        assertEq(shared.split('Index::String(&LITERAL_0)').length, 3)
        assert(shared.includes('String::from_static(&LITERAL_0).to_any()'))
        const computed = /** @type {const} */ (['Number', 1n])
        const key = 'Index::Number(BigInt::from_static(&LITERAL_0).to_any().view().number_value())'
        const optional = print([], ['?.', null, computed, ['|.', computed]])
        assert(optional.includes(`Nullish::Null.to_any().view().option_dot_index(|| ${key}).dot_index(|| ${key}).end()`), optional)
        assert(print([], ['memberPresent', null, computed]).includes(`Nullish::Null.to_any().view().member_present_index(${key}, runtime.view())`))
    },
    nativePrimitiveObjects: () => {
        /** @type {Value} */
        const object = ['object', [[':', 'x', 0], [':', '2', true], [':', '1', false], [':', 'x', undefined]]]
        const output = unwrap(scopeTagged(yielding([object]), options))
        assert(output.lines.map(untagged).join('\n').includes('StaticObject::new([(&LITERAL_2, StaticAny::boolean(false)), (&LITERAL_1, StaticAny::boolean(true)), (&LITERAL_0, StaticAny::nullish(Nullish::Undefined))])'))
        /** @type {readonly Value[]} */
        const dynamic = [['object', [[':', ['ref', x], 1]]], ['object', [['...', ['ref', x]]]], ['object', [[':', 'x', ['ref', x]]]]]
        for (const value of dynamic) {
            assert(!unwrap(scopeTagged(yielding([value]), options)).uses.vm.includes('StaticObject'))
        }
    },
    nativeFunctionProperties: () => {
        /** @type {Block['statements']} */
        const defs = [['define', x, ['function', fn]], ['define', y, ['ref', x]]]
        /** @type {Value} */
        const table = ['object', [[':', 'f', ['ref', x]], [':', 'alias', ['ref', y]], [':', 'count', 1]]]
        const rust = print(defs, table)
        assert(rust.includes('StaticObject::new(['))
        assertEq(rust.split('StaticAny::function(&FUNCTION_0)').length, 3)
        const mixed = print(defs, ['object', [[':', 'f', ['ref', x]], [':', 'value', ['array', []]]]])
        assert(mixed.includes('StaticAny::array(&ITEM_0)'))
    },
    nativePrimitiveArrays: () => {
        /** @type {Value} */
        const items = ['array', [null, undefined, false, -0, 'x', 2n]]
        const body = yielding([['array', [items, ['array', []], ['array', []], ['function', { ...fn, body: yielding([items]) }]]]])
        const output = unwrap(scopeTagged(body, options))
        const rust = output.lines.map(untagged).join('\n')
        assertEq(rust.split(': StaticArray').length - 1, 4)
        assert(rust.includes('StaticArray::new([StaticAny::nullish(Nullish::Null), StaticAny::nullish(Nullish::Undefined), StaticAny::boolean(false), StaticAny::number(f64::from_bits(0x8000000000000000)), StaticAny::string(&LITERAL_0), StaticAny::bigint(&LITERAL_1)])'))
        assertEq(rust.split('= StaticArray::new([]);').length - 1, 2)
        assert(output.uses.vm.includes('StaticAny'))
        // a bare value has no static to declare
        assert(!usesOf(unwrap(valueTagged(['block', body], options))[1]).vm.includes('StaticArray'))
    },
    nativeInlineFunctions: () => {
        const body = yielding([['ref', x]])
        /** @type {(parameters: readonly BindingId[]) => Value} */
        const reader = parameters => ['function', { ...fn, self: null, rest: null, parameters, body }]
        const rust = print([], ['array', [reader([x, y]), reader([y, x])]])
        assert(rust.includes('StaticArray::new([StaticAny::function(&ITEM_0), StaticAny::function(&ITEM_1)])'))
        assert(rust.includes('Any::argument(_args, 0)') && rust.includes('Any::argument(_args, 1)'))
        const dynamic = print([], ['object', [[':', 'f', ['function', { ...fn, body: yielding([['Boolean', 1]]) }]]]])
        assert(dynamic.includes('Function::function_with_text') && dynamic.includes('.to_object()'))
    },
    nativeInlineContainers: () => {
        /** @type {Value} */
        const child = ['object', []]
        const pair = print([], ['array', [child, child]])
        assert(pair.includes('StaticArray::new([StaticAny::object(&ITEM_0), StaticAny::object(&ITEM_1)])'))
        const dynamic = print([], ['object', [[':', 'x', ['()', ['ref', x], []]], [':', 'x', child]]])
        assert(dynamic.includes('.call_args(Values::new(') && dynamic.includes('.to_object()'))
        /** @type {Value} */
        let deep = 1
        for (let i = 0; i < 2048; i += 1) { deep = ['array', [deep]] }
        const rust = print([], deep)
        assertEq(rust.split(': StaticArray').length - 1, 2048)
        assert(!rust.includes('.to_array()'))
    },
    nativeNamedArrays: () => {
        /** @type {Block['statements']} */
        const defs = [['define', x, ['array', [1]]], ['define', y, ['ref', x]]]
        const nested = print(defs, ['array', [['ref', x], ['ref', y]]])
        assert(nested.includes('static ARRAY_0: StaticArray'))
        assert(nested.includes('StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)])'))
        const record = print(defs, ['object', [[':', 'items', ['ref', y]]]])
        assert(record.includes('StaticObject::new([(&LITERAL_0, StaticAny::array(&ARRAY_0))])'))
        const read = print(defs, ['function', { ...fn, captures: [{ binding: rest, value: ['ref', y] }], body: yielding([['ref', rest]]) }])
        assert(read.includes('Array::from_static(&ARRAY_0).to_any()'))
    },
    nativeRepeatedArraySites: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 0 })
        /** @type {Value} */
        const array = ['array', []]
        /** @type {Block} */
        const loopBody = { statements: [['define', rest, array]], exit: ['break', target] }
        /** @type {Block} */
        const body = {
            statements: [['while', { target, slot: x, initial: array, condition: array, body: loopBody, result: y, mutable: false }]],
            exit: ['loop', target, loopBody],
        }
        const rust = unwrap(scopeTagged(body, options)).lines.map(untagged).join('\n')
        assert(!rust.includes('StaticArray'))
        assertEq(rust.split('Array::default().to_any()').length - 1, 4)
    },
    nativeBigInts: () => {
        const wide = /** @type {const} */ (0x1_0000_0000_0000_0002n)
        const body = yielding([['array', [0n, -1n, wide, wide]]])
        const output = unwrap(scopeTagged(body, options))
        const lines = output.lines.map(untagged)
        assertEq(lines.filter(line => line.endsWith(';')).length, 3)
        assert(lines.some(line => line.includes('static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS)')))
        assert(lines.some(line => line.includes('static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Negative, &WORDS)')))
        assert(lines.some(line => line.includes('static WORDS: [u64; 2] = [0x0000000000000002, 0x0000000000000001]; bigint(Sign::Positive, &WORDS)')))
        assertEq(lines.join('\n').split('StaticAny::bigint(&LITERAL_2)').length, 3)
    },
    primitives: () => {
        for (const value of [undefined, null, true, false, 0, -0, 1, NaN, Infinity, -Infinity, '', 'a\ud800b', '\u{1f600}', 0n, -(2n ** 63n), 2n ** 64n]) {
            assert(text(value).length > 0)
        }
    },
    operators: () => {
        /** @type {readonly Value[]} */
        const values = [
            ['!', true], ['~', 0], ['-', 1], ['typeof', 1], ['Number', '1'], ['BigInt', '1'], ['String', 1], ['Boolean', 0],
            ['+', 1, 2], ['-', 1, 2], ['*', 1, 2], ['/', 1, 2], ['%', 1, 2], ['**', 1, 2],
            ['&', 1, 2], ['|', 1, 2], ['^', 1, 2], ['<<', 1, 2], ['>>', 1, 2], ['>>>', 1, 2],
            ['===', 1, 2], ['!==', 1, 2], ['<', 1, 2], ['<=', 1, 2], ['>', 1, 2], ['>=', 1, 2],
            ['?:', true, 1, 2], ['&&', true, 1], ['||', true, 1], ['??', true, 1],
            ['instanceof', ['array', []], 'Array'],
            ['in', 'x', ['object', []]],
        ]
        for (const value of values) {
            assertEq(text(value).includes('?'), false)
        }
        assertEq(text(['in', 'x', 1]), 'f64_any(0x3ff0000000000000).view().in_(&string_key("x"))')
        assertEq(valueTagged(['in', 'x', 1], { ...options, runtime: null })[0], 'ok')
        // a logical operator is its VM method, the right operand a thunk
        assertEq(text(['||', 0, 1]), 'Any::logical_or(f64_any(0x0), || f64_any(0x3ff0000000000000))')
        assert(text(['&&', 0, 1]).startsWith('Any::logical_and('))
        assert(text(['??', 0, 1]).startsWith('Any::nullish_coalescing('))
        assertEq(op1Rust['+']?.('v'), 'Any::unary_plus(v)')
        assertEq(op1Rust.throw?.('v'), 'Any::throw(v)')
    },
    logicalViews: () => {
        const arg = /** @type {const} */ (['ref', x])
        const local = /** @type {const} */ (['ref', 10])
        const nested = inFunction([
            ['define', 10, ['array', [arg]]],
            ['define', 11, ['||', ['&&', arg, ['block', yielding([['.', local, 0]])]], local]],
        ], ['===', ['ref', 11], arg])
        assert(nested.includes("let _b11: ViewAny<'_> = Any::view_argument(_args, 0).logical_and_view(|| _b10.view().dot(Index::Element(0))).logical_or_view(|| _b10.view());"), nested)
        assert(nested.includes('strict_eq(_b11, Any::view_argument(_args, 0))'), nested)
        const keep = inFunction([], ['||', arg, arg])
        assert(keep.includes('.logical_or_view(|| Any::view_argument(_args, 0)).to_any()'), keep)
        const literal = inFunction([['define', 10, ['&&', arg, null]]], ['!', local])
        assert(literal.includes('.logical_and_view(|| ViewAny::constant(StaticAny::nullish(Nullish::Null)))'), literal)
        const left = inFunction([], ['||', false, arg])
        assert(left.includes('ViewAny::constant(StaticAny::boolean(false)).logical_or_view('), left)
        const lazy = inFunction([], ['&&', arg, ['block', { statements: [], exit: ['throw', 1] }]])
        assert(lazy.includes('Any::view_argument(_args, 0).logical_and(|| Any::throw('), lazy)
        const computed = inFunction([['define', 10, ['||', arg, ['array', []]]]], local)
        assert(computed.includes('let _b10: Any = Any::view_argument(_args, 0).logical_or(|| '), computed)
        const constants = inFunction([['define', 10, ['&&', true, false]]], local)
        assert(constants.includes('let _b10: Any = Any::logical_and('), constants)
        const temporary = inFunction([], ['&&', ['array', []], arg])
        assert(temporary.includes('Any::logical_and('), temporary)
        // A right operand that writes the left slot needs the old value first.
        const changed = inFunction([['slot', 10, ['array', []], true]],
            ['||', local, ['block', { statements: [['write', 10, 1]], exit: ['yield', [local]] }]])
        assert(changed.includes('Any::logical_or(_b10.clone(), || {'), changed)
    },
    tryFoldRuntime: () => {
        /** @type {Value} */
        const fold = ['tryFold', ['ref', x], ['ref', y], ['ref', rest], 0]
        const [tagged, uses] = unwrap(valueTagged(fold, options))
        const marked = unwrap(fromTagged(tagged))
        assertEq(toText(marked),
            'call_try_fold([_b0.view(), _b1.view(), _b2.view(), f64_any(0x0).view()], runtime.view().dot_key(string_any("tryFold")).end().view())')
        const owned = inFunction([['define', 10, ['array', []]]],
            ['tryFold', ['ref', x], ['ref', x], ['ref', 10], ['()', ['ref', x], []]])
        assert(owned.includes('call_try_fold([Any::view_argument(_args, 0), Any::view_argument(_args, 0), _b10.view(), '), owned)
        const changed = inFunction([['slot', 10, ['array', []], true]],
            ['tryFold', ['ref', x], ['ref', x], ['ref', 10], ['block', { statements: [['write', 10, 1]], exit: ['yield', [0]] }]])
        assert(changed.includes('_b10.clone().view(), ({'), changed)
        assertStructurallySame(unwrap(plainPrinter.value(fold, options)), [toText(marked), uses])
        assertStructurallySame(valueTagged(fold, { ...options, runtime: null }),
            ['error', ['a tryFold operator with no runtime in scope', fold]])
    },
    /** Boolean dispatches through the shared body and retains its operand once. */
    booleanRuntime: () => {
        assertEq(text(['Boolean', 0]),
            '{ let (boolean_value, boolean_body) = (f64_any(0x0), runtime.view().dot_key(string_any("Boolean")).end()); boolean_body.view().call([boolean_value].to_array().to_any()) }')
        assertEq(text(['Boolean', ['()', ['ref', x], []]]),
            '{ let (boolean_value, boolean_body) = (_b0.view().call_args(Values::new(&[])), runtime.view().dot_key(string_any("Boolean")).end()); boolean_body.view().call([boolean_value].to_array().to_any()) }')
        assertStructurallySame(valueTagged(['Boolean', 0], { ...options, runtime: null }),
            ['error', ['a Boolean operator with no runtime in scope; the core may not use what it defines', ['Boolean', 0]]])
    },
    /** Inspection borrows the complete operand, including conversions and conditional expressions. */
    borrowedInspectionOperands: () => {
        const supplied = unwrap(valueTagged(['typeof', ['ref', x]], options, [{ binding: x, text: 'supplied()', uses: [['vm', 'ToAny']] }]))
        assertEq(untagged(supplied[0]), 'supplied().view().typeof_()')
        assertStructurallySame(supplied[1], [['vm', 'ToAny']])
        assertEq(text(['typeof', ['ref', x]]), '_b0.view().typeof_()')
        assertEq(text(['typeof', ['Number', null]]), 'Any::number(Nullish::Null.to_any()).view().typeof_()')
        assertEq(text(['typeof', ['if', true, yielding([1]), yielding([2])]]),
            '(if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { f64_any(0x4000000000000000) }).view().typeof_()')
        assertEq(text(['instanceof', ['Number', null], 'Array']),
            'Any::number(Nullish::Null.to_any()).view().instanceof_(Constructor::Array)')
    },
    /** Preserve both precedence and right association. A method call needs the whole receiver. */
    nestedOperators: () => {
        const a = /** @type {const} */ (['ref', x])
        const b = /** @type {const} */ (['ref', y])
        assertEq(text(['*', ['+', a, b], ['-', a, b]]),
            '(_b0.clone() + _b1.clone()) * (_b0.clone() - _b1.clone())')
        assertEq(text(['-', a, ['-', b, a]]), '_b0.clone() - (_b1.clone() - _b0.clone())')
        assertEq(text(['String', ['block', yielding([['+', a, b]])]]),
            '(_b0.clone() + _b1.clone()).to_string().to_any()')
        assertEq(text(['-', ['*', a, b]]), '<Any as core::ops::Neg>::neg(_b0.clone() * _b1.clone())')
        const sum = /** @type {const} */ (['+', a, b])
        assertEq(text(['typeof', ['block', yielding([sum])]]), '(_b0.clone() + _b1.clone()).view().typeof_()')
        assertEq(text(['()', sum, [sum]]),
            '(_b0.clone() + _b1.clone()).view().call_args(Values::new(&[(_b0.clone() + _b1.clone()).view()]))')
        assert(text(['+', ['Boolean', 1], b]).startsWith('({ let (boolean_value, boolean_body)'))
        assert(text(['+', ['tryFold', a, b, a, 1], b]).startsWith('call_try_fold('))
    },
    containers: () => {
        assertEq(text(['array', [0, -0]]), '[f64_any(0x0), f64_any(0x8000000000000000)].to_array().to_any()')
        assertEq(text([',', [true, false]]), '{ let _: Any = true.to_any(); false.to_any() }')
        /** @type {readonly Value[]} */
        const values = [
            ['array', []], ['array', [1, 2]], ['array', [1, ['...', ['array', [2]]]]],
            ['object', []], ['object', [[':', 'a', 1]]], ['object', [[':', 1, 2]]],
            ['object', [['...', ['object', []]], [':', 'a', 1]]],
            ['()', ['entry'], [['object', []], 'a']], ['()', ['entry'], [['...', ['array', [1]]]]],
            [',', []], [',', [1, 2, 3]],
        ]
        for (const value of values) {
            assert(text(value).length > 0)
        }
    },
    /** Key evaluation and conversion finish before the property value starts. */
    computedKeyOrder: () => {
        /** @type {Value} */
        const key = ['()', ['ref', x], []]
        /** @type {Value} */
        const value = ['()', ['ref', y], []]
        /** @type {Value} */
        const object = ['object', [[':', key, value]]]
        /** @type {string} */
        const converted = 'property_item((_b0.view().call_args(Values::new(&[]))).to_string(), _b1.view().call_args(Values::new(&[])))'
        assertEq(text(object), `spread_object([${converted}])`)
        assertStructurallySame(unwrap(scope(yielding([object]), options)).uses, {
            vm: ['Values'], unstable: ['property_item', 'spread_object'],
        })
    },
    /** Parentheses make conversion consume the entire conditional or block. */
    computedKeyGrouping: () => {
        /** @type {readonly Value[]} */
        const keys = [
            ['if', true, yielding([1]), yielding([2])],
            ['?:', false, 1, 2],
            ['block', { statements: [['define', x, 1]], exit: ['yield', [['ref', x]]] }],
            ['Number', ['ref', x]],
        ]
        for (const key of keys) {
            assertEq(text(['object', [[':', key, ['ref', y]]]]),
                `spread_object([property_item((${text(key)}).to_string(), _b1.clone())])`)
        }
    },
    /** Entry order, selected regions and established value references stay intact. */
    computedKeyRegionsAndIdentity: () => {
        /** @type {Value} */
        const object = ['object', [
            [':', ['ref', x], ['ref', y]], ['...', ['object', []]], [':', 1, ['ref', y]],
        ]]
        /** @type {string} */
        const expected = 'spread_object([property_item((_b0.clone()).to_string(), _b1.clone()), spread_entries(Object::default().to_any()), property_item((f64_any(0x3ff0000000000000)).to_string(), _b1.clone())])'
        assertEq(text(object), expected)
        assertEq(text(['if', true, yielding([object]), yielding([['object', []]])]),
            `if true.to_any().view().to_boolean() { ${expected} } else { Object::default().to_any() }`)
        assertEq(text(['object', [[':', 'plain', ['ref', y]]]]),
            '[(string_key("plain"), _b1.clone())].to_object().to_any()')
        const uses = unwrap(scope(yielding([object]), options)).uses
        assertEq(uses.unstable.includes('computed_item'), false)
        assertEq(uses.vm.includes('ToString'), false)
        assert(uses.unstable.includes('property_item'))
    },
    /** Each reached iterator is established before the next operand runs. */
    spreadExpansion: () => {
        /** @type {Value} */
        const later = ['()', ['ref', x], []]
        const values = /** @type {const} */ ([['...', null], later])
        /** @type {string} */
        const expanded = 'spread_array([spread_item(Nullish::Null.to_any()), value_item(_b0.view().call_args(Values::new(&[])))])'
        assertEq(text(['array', values]), expanded)
        // The callee is the first Rust call argument; expansion belongs to
        // the following argument array, before its later operand call.
        assertEq(text(['()', later, values]), `_b0.view().call_args(Values::new(&[])).view().call(${expanded})`)
        // Failure of the spread operand itself propagates before iterator
        // admission, which checks the operand at the item boundary.
        assertEq(text(['array', [['...', ['Number', null]], 1]]),
            'spread_array([spread_item(Any::number(Nullish::Null.to_any())), value_item(f64_any(0x3ff0000000000000))])')
        // Repeated references retain the established element identity; every
        // spread is established independently at its original list position.
        assertEq(text(['array', [['ref', x], ['...', ['ref', y]], ['ref', x], ['...', ['array', []]]]]),
            'spread_array([value_item(_b0.clone()), spread_item(_b1.clone()), value_item(_b0.clone()), spread_item(Array::default().to_any())])')
        const used = unwrap(valueTagged(['array', values], options))[1]
        assertStructurallySame(used.filter(([module, name]) => module === 'unstable' && name === 'spread_item'), [['unstable', 'spread_item']])
    },
    /** Selected chain argument thunks contain expansion; lookup stays outside. */
    selectedSpreadRegions: () => {
        const args = /** @type {const} */ ([['...', null], ['()', ['ref', x], []]])
        /** @type {string} */
        const items = 'spread_array([spread_item(Nullish::Null.to_any()), value_item(_b0.view().call_args(Values::new(&[])))])'
        assertEq(text(['.', ['()', ['ref', y], []], 'slice', ['|()', args]]),
            `_b1.view().call_args(Values::new(&[])).view().known_dot(&member_functions::SLICE).end_call(|| ${items})`)
        assertEq(text(['.', 'abc', 'slice', ['|?.()', args]]),
            `string_any("abc").view().known_dot(&member_functions::SLICE).option_call(|| ${items}).end()`)
        assertEq(text(['?.', null, 'slice', ['|()', args]]),
            `Nullish::Null.to_any().view().option_known_dot(&member_functions::SLICE).call(|| ${items}).end()`)
        assertEq(text(['?.()', undefined, args]),
            `Any::option_call(Nullish::Undefined.to_any(), || ${items}).end()`)
        assertEq(text(['?.', null, 'slice', ['|!()', args]]),
            `Nullish::Null.to_any().view().option_known_dot(&member_functions::SLICE).end_call(|| ${items})`)
    },
    borrowedMemberArguments: () => {
        const arg = /** @type {const} */ (['ref', x])
        const code = inFunction([], ['array', [
            ['.', arg, 'slice', ['|()', [arg, ['+', arg, 1]]]],
            ['?.', arg, 'includes', ['|?.()', [arg]]],
            ['.', arg, 'other', ['|()', [arg]]],
        ]])
        assert(code.includes('.end_call_with(|call| call(Values::new(&[Any::view_argument(_args, 0), ('), code)
        assert(code.includes('.option_call_with(|call| call(Values::new(&[Any::view_argument(_args, 0)])))'), code)
        assert(code.includes('.end_call_with(_frame.item('), code)
        assert(!code.includes('Any::argument('), code)
    },
    memberPresence: () => {
        assertEq(text(['memberPresent', ['array', []], 'at']), 'Array::default().to_any().view().known_member_present(&member_functions::AT)')
        assertEq(text(['memberPresent', ['array', []], 0]), 'Array::default().to_any().view().member_present_key(f64_any(0x0), runtime.view())')
        assertEq(text(['memberPresent', ['array', [1]], ['Number', '0']]), '[f64_any(0x3ff0000000000000)].to_array().to_any().view().member_present_key(Any::number(string_any("0")), runtime.view())')
        const chained = text(['?.', null, 'nested', ['|.', 'charCodeAt', ['|()', []]]])
        assert(chained.includes('.known_dot(&member_functions::CHAR_CODE_AT).call(|| []).end()'), chained)
        const captured = text(['function', { ...fn, rest: null, self: null, body: yielding([['memberPresent', ['array', []], 'at']]) }])
        assert(captured.includes('&member_functions::AT'))
        assert(!captured.includes('.member_present_key('))
        assertStructurallySame(valueTagged(['memberPresent', null, 'a'], { ...options, runtime: null }), ['error', ['a member presence query with no runtime in scope; the core may not use what it defines', ['memberPresent', null, 'a']]])
    },
    /**
     * An initializer of more statements than a part holds is cut into parts, closures that `module_part`
     * runs. A part holds at most 64 locals and returns those no statement of it takes. A static is an
     * item and stays outside; a statement that is no plain `define` stays in the initializer and ends the
     * part before it, and so does a `define` that spells a `return`; a lone `define` between two such
     * statements stays as it is.
     */
    aLongInitializerIsCutIntoParts: () => {
        const group = /** @type {const} */ ([x, y])
        /** @type {(peer: BindingId) => Value} */
        const member = peer => ['function', { ...fn, target: { ...fn.target, member: peer === y ? 0 : 1 }, group, parameters: [], rest: null, self: null,
            captures: [{ binding: rest, value: ['ref', rest] }, { binding: peer, value: ['ref', peer] }],
            body: yielding([['array', [['ref', peer], ['ref', rest]]]]),
        }]
        const [made, held, constant, alias, both, late, single, calm, thrower, leaving] = /** @type {const} */ ([16, 17, 18, 19, 20, 21, 22, 23, 24, 25])
        /** @type {(filler: number) => Block['statements']} */
        const statements = filler => [
            ['define', made, ['+', 1]],
            // takes `made`, which the part therefore does not return
            ['define', held, ['array', [['ref', made]]]],
            // a static with a name: an item, written before the part
            ['define', constant, ['array', [1, 2]]],
            // another name of `held`: it spells nothing and is in no part
            ['define', alias, ['ref', held]],
            ...numbers(100, filler),
            // takes `held` and a number, both locals of an earlier part
            ['define', both, ['array', [['ref', alias], ['ref', 100]]]],
            ['define', late, ['+', 2]],
            ['define', rest, ['+', 3]],
            // the members of a group share the group's local
            ['define', x, member(y)],
            ['define', y, member(x)],
            ['define', single, ['+', ['ref', late]]],
            ['block', yielding([])],
            ...numbers(200, 2),
            // an `if` that throws nowhere
            ['define', calm, ['block', { statements: [['if', ['ref', late], yielding([]), yielding([])]], exit: ['yield', [2]] }]],
            // the throw of a function leaves the function, which is not the part's
            ['define', thrower, ['function', { ...fn, parameters: [], rest: null, self: null, body: { ...throwing(true, 6), exit: ['return', fn.target, 2] } }]],
            // this one would leave the closure of a part: the `define` stays in the scope
            ['define', leaving, ['block', throwing(['ref', late], 7)]],
        ]
        /** @type {Value} */
        const end = ['array', [['ref', single], ['ref', both], ['ref', 201], ['ref', x]]]
        const [literal, ...lines] = print(statements(61), end).split('\n')
        // the text of the one function with a static, which the scope declares first
        assertEq(literal, 'static LITERAL_0: StaticString = { static UNITS: [u8; 9] = *b"function0"; ascii(&UNITS) };')
        const names = generate(61, i => `_b${100 + i}`).join(', ')
        // 64 locals: three before the numbers and the 61 numbers
        assertEq(lines[0].startsWith('static ARRAY_18: StaticArray<2> = '), true)
        assertEq(lines[1], `let (_b17, _b18, ${names},) = module_part(|| {`)
        assertEq(lines[2].startsWith('    let _b16: Any = '), true)
        assertEq(lines[3], '    let _b17: Any = [_b16].to_array().to_any();')
        assertEq(lines[4], '    let _b18: Any = Array::from_static(&ARRAY_18).to_any();')
        assertEq(lines[66], `    (_b17, _b18, ${names},)`)
        assertEq(lines[67], '});')
        // the next local opens the next part, which the group ends
        assertEq(lines[68], 'let (_b20, _b21, _b2,) = module_part(|| {')
        assertEq(lines[69], '    let _b20: Any = [_b17, _b100].to_array().to_any();')
        assertEq(lines[72], '    (_b20, _b21, _b2,)')
        assertEq(lines[73], '});')
        const rendered = lines.join('\n')
        const top = lines.filter(line => !line.startsWith(' '))
        assertEq(top.filter(line => line.startsWith('let _group_b0 = ')).length, 1)
        assertEq(top.filter(line => line.startsWith('let _b0: Any = _group_b0.group_member(0)')).length, 1)
        assertEq(top.filter(line => line.startsWith('let _b1: Any = _group_b0.group_member(1)')).length, 1)
        // one `define` is no part
        assertEq(top.filter(line => line.startsWith('let _b22: Any = ')).length, 1)
        assertEq(rendered.includes('let (_b200, _b201, _b23, _b24,) = module_part(|| {'), true)
        assertEq(rendered.split('module_part(|| {').length, 4)
        // the function's throw is in its static, an item before the part that loads it
        assertEq(rendered.indexOf('return Any::throw(f64_any(0x4018000000000000));') < rendered.indexOf('let (_b200, '), true)
        assertEq(top.filter(line => line === 'let _b25: Any = {').length, 1)
        assertEq(rendered.indexOf('return Any::throw(f64_any(0x401c000000000000));') > rendered.lastIndexOf('});'), true)
        assertEq(lines.at(-1), '[_b22.clone(), _b20.clone(), _b201.clone(), _b0.clone()].to_array().to_any()')
        assertEq(unwrap(scope({ statements: statements(61), exit: ['yield', [end]] }, options)).uses.unstable.includes('module_part'), true)
        // at most 64 statements: one function, as written
        const short = print(statements(40), end)
        assertEq(short.includes('module_part'), false)
        assertEq(short.split('\n').filter(line => line.startsWith('let _b')).length, 54)
    },
    regions: () => {
        assertEq(text(['block', yielding([1])]), text(1))
        assert(text(['if', true, yielding([1]), yielding([2])]).includes('else'))
        assertEq(text(['block', { statements: [], exit: ['throw', 1] }]), 'Any::throw(f64_any(0x3ff0000000000000))')
        assert(unwrap(scope({ statements: [], exit: ['throw', 1] }, options)).lines[0].startsWith('Any::throw('))
        const failing = /** @type {Block} */ ({ statements: [['define', x, 1]], exit: ['throw', 2] })
        assert(text(['block', failing]).includes('Any::throw('))
        assert(unwrap(scope({ statements: [['if', true, failing, yielding([])]], exit: ['yield', [0]] }, options)).lines.join('\n').includes('return Any::throw('))
        assert(text(['block', { statements: [], exit: ['return', fn.target, 1] }]).includes('return f64_any('))
        const conditional = /** @type {Value} */ (['if', true, yielding([1]), yielding([2])])
        assert(text(['+', conditional, 3]).startsWith('(if '))
        assert(text(['String', conditional]).startsWith('(if '))
        assert(text(['+', ['block', { statements: [['define', x, 1]], exit: ['yield', [['ref', x]]] }], 3]).startsWith('({'))
        assert(text(['+', [',', [1, 2]], 3]).startsWith('({'))
        assertEq(unwrap(scope({ statements: [], exit: ['return', fn.target, ['block', yielding([1])]] }, options)).lines[0], 'return f64_any(0x3ff0000000000000);')
        assertEq(unwrap(scope({ statements: [], exit: ['return', fn.target, ['block', { statements: [], exit: ['throw', 2] }]] }, options)).lines[0], 'Any::throw(f64_any(0x4000000000000000))')
        const body = { statements: /** @type {const} */ ([['define', x, 1], ['block', yielding([])], ['if', true, yielding([]), yielding([])]]), exit: /** @type {const} */ (['yield', [['ref', x]]]) }
        const plain = unwrap(scope(body, options))
        const marked = unwrap(scopeTagged(body, options))
        assertStructurallySame(plain.lines, marked.lines.map(untagged))
        assert(plain.lines.join('\n').includes('let _b0'))
        assert(unwrap(scope(yielding([['ref', y]]), options, [{ binding: y, text: 'other.clone()' }])).lines[0].includes('other.clone()'))
        assertStructurallySame(unwrap(scope(yielding([['ref', y]]), options, [{ binding: y, text: 'other.clone()', uses: [['vm', 'ToAny']] }])).uses.vm, ['ToAny'])
    },
    statementConditionalsOmitOnlyEmptyAlternates: () => {
        const condition = /** @type {const} */ (['()', ['ref', x], []])
        const yes = /** @type {const} */ ({ statements: [], exit: ['return', fn.target, 7] })
        const empty = yielding([])
        const absent = unwrap(scope({ statements: [['if', condition, yes, empty]], exit: ['yield', [0]] }, options)).lines.join('\n')
        assertEq(absent.includes(' else '), false)
        // Omitting the empty spelling must still evaluate the condition once.
        assertEq(absent.split('.call_args(Values::new(').length - 1, 1)
        assert(absent.includes('_b0.view().call_args(Values::new(&[])).view().to_boolean()'))
        assert(absent.includes('return f64_any(0x401c000000000000);'))
        const required = unwrap(scope({ statements: [['if', condition, yes, { statements: [], exit: ['throw', 3] }]], exit: ['yield', [0]] }, options)).lines.join('\n')
        assert(required.includes(' else '))
        assert(required.includes('return Any::throw(f64_any(0x4008000000000000));'))
        // A value conditional always keeps its alternate, including undefined.
        assert(text(['if', condition, yielding([1]), yielding([undefined])]).includes(' else '))
    },
    names: () => {
        assertEq(text(['ref', x]), '_b0.clone()')
        assertEq(untagged(unwrap(valueTagged(['ref', x], options, [{ binding: x, text: 'external.clone()' }]))[0]), 'external.clone()')
        assertEq(unwrap(valueTagged(['ref', x], options, [{ binding: x, text: 'external.clone()', uses: [['vm', 'ToAny']] }]))[1].length, 1)
        assertEq(text(['demand', x]), '_b0()')
        assert(text(['function', fn]).includes('Function::static_function'))
        assert(!text(['function', { ...fn, rest: null, self: null }]).includes('runtime.clone()'))
        const capture = { binding: 9, value: /** @type {Value} */ (['array', []]) }
        assert(text(['function', { ...fn, captures: [capture] }]).includes('[Array::default()'))
        assert(untagged(unwrap(valueTagged(['function', { ...fn, parameters: [], rest: null, self: null, body: yielding([1]) }], { ...options, runtime: null }))[0]).includes(', [], Some('))
        assert(untagged(unwrap(bindingTagged('named', 1, options))[0]).startsWith('let named: Any'))
    },
    identityNames: () => {
        // a binding is its number, so no two share a name; one that is no
        // safe index is named by its place
        const first = 0
        const second = 1
        const invalidDebug = -1
        /** @type {Block} */
        const b = {
            statements: [['define', first, ['+', 1]], ['define', second, ['+', 2]], ['define', invalidDebug, ['+', 3]]],
            exit: ['yield', [['array', [['ref', first], ['ref', second], ['ref', invalidDebug]]]]],
        }
        const lines = unwrap(scope(b, options)).lines
        assert(lines[0].includes('let _b0:'))
        assert(lines[1].includes('let _b1:'))
        assert(lines[2].includes('let _bv2:'))
        assert(lines[3].includes('[_b0.clone(), _b1.clone(), _bv2.clone()]'))
        /** @type {LoopTarget} */
        const outer = { kind: 'loop', index: 0 }
        /** @type {LoopTarget} */
        const inner = { kind: 'loop', index: 0 }
        /** @type {Block} */
        const control = {
            statements: [['loop', outer, {
                statements: [['loop', inner, {
                    statements: [['if', false, { statements: [], exit: ['break', outer] }, { statements: [], exit: ['break', inner] }]],
                    exit: ['yield', []],
                }]],
                exit: ['break', outer],
            }]],
            exit: ['yield', [1]],
        }
        const code = unwrap(scope(control, options)).lines.join('\n')
        assert(code.includes("'_loop0: loop"))
        assert(code.includes("'_loop0_1: loop"))
        assert(code.includes("break '_loop0;"))
        assert(code.includes("break '_loop0_1;"))
    },
    terminalLoopsHaveNoNormalTail: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 3 })
        /** @type {Block} */
        const body = {
            statements: [['define', x, 1]],
            exit: ['loop', target, { statements: [], exit: ['continue', target] }],
        }
        const plain = unwrap(scope(body, options))
        assertStructurallySame(plain.lines, [
            'let _b0: Any = f64_any(0x3ff0000000000000);',
            "'_loop3: loop { continue '_loop3; }",
        ])
        assertStructurallySame(plain.lines, unwrap(scopeTagged(body, options)).lines.map(untagged))
        assertStructurallySame(plain.uses, { vm: [], unstable: ['f64_any'] })
        assertEq(text(['block', { statements: [], exit: body.exit }]),
            "{ '_loop3: loop { continue '_loop3; } }")
    },
    /**
     * A statement that stores a local whole takes it where nothing else reads
     * it and the statements before it, in the same list, declare it: the
     * temporary a loop's slot starts from or is written from, and the slot a
     * result is read out of. A local read twice, and one declared outside the
     * list, are copied, and so is a module local.
     */
    aStatementTakesTheLocalOnlyItReads: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const counting = /** @type {const} */ ({ kind: 'loop', index: 2 })
        const [made, state, result, snapshot, next, twice, out, start, counter, last] = /** @type {const} */ ([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
        /** @type {Block} */
        const body = {
            statements: [
                ['define', made, ['+', 1]],
                ['slot', state, ['ref', made], true],
                ['slot', result, undefined, true],
                ['loop', loop, {
                    statements: [
                        ['define', snapshot, ['ref', state]],
                        ['define', next, ['+', ['ref', snapshot], 1]],
                        ['define', twice, ['-', ['ref', snapshot]]],
                        ['if', ['===', ['ref', snapshot], 1],
                            { statements: [['write', result, ['ref', snapshot]]], exit: ['break', loop] }, yielding([])],
                        ['write', state, ['ref', next]],
                        ['write', result, ['ref', twice]],
                        ['write', state, ['ref', twice]],
                    ],
                    exit: ['continue', loop],
                }],
                ['define', out, ['ref', result]],
                ['define', start, ['+', 1]],
                ['while', { target: counting, slot: counter, initial: ['ref', start], condition: false, body: yielding([]), result: last, mutable: false }],
            ],
            exit: ['return', fn.target, ['array', [['ref', out], ['ref', last]]]],
        }
        const code = print([], ['function', { ...fn, parameters: [], rest: null, self: null, body }])
        for (const taken of ['let mut _b4: Any = _b3;', '_b4 = _b7;', 'let _b9: Any = _b5;', 'let _b11: Any = _b10;']) {
            assert(code.includes(taken), code)
        }
        for (const copied of ['let _b6: Any = _b4.clone();', '_b5 = _b6.clone();', '_b5 = _b8.clone();', '_b4 = _b8.clone();']) {
            assert(code.includes(copied), code)
        }
        const module = print([['define', made, ['+', 1]], ['slot', state, ['ref', made], false]], ['ref', state])
        assert(module.includes('let _b4: Any = _b3.clone();'), module)
    },
    /**
     * A property read by itself of a slot, of a local, or of another such read
     * is seen where the receiver holds it: the local that names it is a view,
     * which counts no reference. A view is lent to what looks at it and copied
     * where it is kept. A call makes a value of its own, and so does a
     * comparison.
     */
    aReadSeenWhereItLivesIsBoundAsAView: () => {
        const [a, b, c, d] = /** @type {const} */ ([10, 11, 12, 13])
        const code = inFunction([
            ['define', a, ['.', ['ref', x], 'a']],
            ['define', b, ['.', ['.', ['ref', a], 'b'], 'c']],
            ['define', c, ['.', ['ref', x], 'f', ['|()', []]]],
            ['define', d, ['===', ['ref', a], ['.', ['ref', b], 'd']]],
        ], ['array', [['ref', a], ['ref', b], ['ref', c], ['ref', d]]])
        for (const line of [
            "let _b10: ViewAny<'_> = Any::view_argument(_args, 0).dot(Index::String(&LITERAL_1));",
            "let _b11: ViewAny<'_> = _b10.dot(Index::String(&LITERAL_2)).dot(Index::String(&LITERAL_3));",
            'let _b12: Any = Any::view_argument(_args, 0).dot_index(Index::String(&LITERAL_4)).end_call_with(',
            'let _b13: Any = strict_eq(_b10, _b11.dot(Index::String(&LITERAL_5)));',
            '[_b10.to_any(), _b11.to_any(), _b12, _b13].to_array().to_any()',
        ]) {
            assert(code.includes(line), code)
        }
    },
    /**
     * A loop variable is a view where every value written to it is one that
     * outlives the loop: a slot, or a property of the variable itself. The
     * walk of a list then counts nothing per round, and the value it leaves
     * is copied where it is kept. A `while` leaves its variable as a view as
     * well. A module's own loop keeps its values: the module moves its locals.
     */
    aLoopVariableIsAViewWhereEveryWriteIsOne: () => {
        const [at, found, here, next, last] = /** @type {const} */ ([10, 11, 12, 13, 14])
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const walk = inFunction([
            ['slot', at, ['ref', x], true],
            ['slot', found, undefined, true],
            ['loop', loop, {
                statements: [
                    ['define', here, ['ref', at]],
                    ['if', ['===', ['ref', here], null],
                        { statements: [['write', found, ['.', ['ref', here], 'value']]], exit: ['break', loop] }, yielding([])],
                    ['define', next, ['.', ['ref', here], 'next']],
                    ['write', at, ['ref', next]],
                ],
                exit: ['continue', loop],
            }],
        ], ['ref', found])
        for (const line of [
            "let mut _b10: ViewAny<'_> = Any::view_argument(_args, 0);",
            'let mut _b11: Any = Nullish::Undefined.to_any();',
            "let _b12: ViewAny<'_> = _b10;",
            '_b11 = _b12.dot(Index::String(&LITERAL_1)).to_any();',
            "let _b13: ViewAny<'_> = _b12.dot(Index::String(&LITERAL_2));",
            '_b10 = _b13;',
        ]) {
            assert(walk.includes(line), walk)
        }
        /** @type {(initial: Value) => Block['statements']} */
        const whileWalk = initial => [['while', {
            target: loop, slot: at, initial, condition: ['!==', ['ref', at], null], result: last, mutable: true,
            body: { statements: [['define', next, ['.', ['ref', at], 'next']], ['write', at, ['ref', next]]], exit: ['yield', []] },
        }]]
        const whole = inFunction(whileWalk(['ref', x]), ['.', ['ref', last], 'value'])
        for (const line of [
            "let mut _b10: ViewAny<'_> = Any::view_argument(_args, 0);",
            "'_loop1: while _b10.strict_ne(Nullish::Null.to_any().view()) {",
            "let _b13: ViewAny<'_> = _b10.dot(Index::String(&LITERAL_1));",
            "let _b14: ViewAny<'_> = _b10;",
            '_b14.dot(Index::String(&LITERAL_2)).to_any()',
        ]) {
            assert(whole.includes(line), whole)
        }
        const module = print([['define', here, ['array', [1]]], ...whileWalk(['ref', here])], ['ref', last])
        assert(module.includes('let mut _b10: Any = _b12.clone();') && module.includes('let _b14: Any = _b10;'), module)
        assert(!module.includes('ViewAny'), module)
    },
    /**
     * A variable keeps values of its own where one write is no view that
     * outlives it: a value with no slot behind it, a view of a variable that
     * keeps its own values, and what one round of the loop declares — a
     * local, another variable, or a value a `define` took from the local that
     * made it. A variable one round declares is a view by the same rule.
     */
    aVariableKeepsItsValuesWhereAWriteIsNoView: () => {
        const [a, b, c, e, f, g, h] = /** @type {const} */ ([10, 11, 12, 14, 15, 16, 17])
        /** @type {BindingId} */
        const self = 20
        const named = inFunction([['slot', a, ['ref', self], true], ['write', a, ['ref', x]]], ['ref', a], self)
        assert(named.includes('let mut _b10: Any = Function::from_static(_descriptor).to_any();') && named.includes('_b10 = Any::argument(_args, 0);'), named)
        const chained = inFunction([
            ['slot', b, ['+', 1], true],
            ['slot', a, ['ref', b], true],
            ['write', a, ['ref', b]],
            ['write', b, ['ref', x]],
        ], ['array', [['ref', a], ['ref', b]]])
        assert(chained.includes('let mut _b10: Any = _b11.clone();') && chained.includes('_b10 = _b11.clone();'), chained)
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const round = inFunction([
            ['slot', a, ['ref', x], true],
            ['slot', e, ['ref', x], true],
            ['slot', f, ['ref', x], true],
            ['loop', loop, {
                statements: [
                    ['slot', b, ['.', ['ref', x], 'p'], false],
                    ['write', a, ['ref', b]],
                    ['write', a, ['ref', b]],
                    ['slot', c, ['ref', x], true],
                    ['write', e, ['ref', c]],
                    ['write', c, ['ref', x]],
                    ['define', g, ['.', ['ref', x], 'q', ['|()', []]]],
                    ['define', h, ['ref', g]],
                    ['write', f, ['ref', h]],
                    ['write', f, ['ref', h]],
                ],
                exit: ['break', loop],
            }],
        ], ['array', [['ref', a], ['ref', e], ['ref', f]]])
        for (const line of [
            'let mut _b10: Any = Any::argument(_args, 0);',
            'let mut _b14: Any = Any::argument(_args, 0);',
            'let mut _b15: Any = Any::argument(_args, 0);',
            'let _b11: Any = Any::view_argument(_args, 0).dot(Index::String(&LITERAL_1)).to_any();',
            '_b10 = _b11.clone();',
            "let mut _b12: ViewAny<'_> = Any::view_argument(_args, 0);",
            '_b14 = _b12.to_any();',
            '_b12 = Any::view_argument(_args, 0);',
            'let _b17: Any = _b16;',
            '_b15 = _b17.clone();',
        ]) {
            assert(round.includes(line), round)
        }
    },
    terminalLoopsRetainLexicalTransfers: () => {
        /** @type {LoopTarget} */
        const outer = { kind: 'loop', index: 0 }
        /** @type {LoopTarget} */
        const inner = { kind: 'loop', index: 0 }
        /** @type {Block} */
        const body = {
            statements: [],
            exit: ['loop', outer, {
                statements: [
                    ['define', x, 1],
                    ['loop', inner, {
                        statements: [['if', false,
                            { statements: [], exit: ['continue', outer] },
                            { statements: [], exit: ['break', inner] },
                        ]],
                        exit: ['yield', []],
                    }],
                ],
                exit: ['return', fn.target, ['ref', x]],
            }],
        }
        const code = unwrap(scope(body, options)).lines.join('\n')
        assert(code.startsWith("'_loop0: loop {"))
        assert(code.includes("'_loop0_1: loop {"))
        assert(code.includes("continue '_loop0;"))
        assert(code.includes("break '_loop0_1;"))
        assert(code.includes('return _b0;'))
        const throws = unwrap(scope({ statements: [], exit: ['loop', outer, { statements: [], exit: ['throw', 2] }] }, options))
        assertEq(throws.lines.join('\n'), "'_loop0: loop { return Any::throw(f64_any(0x4000000000000000)); }")
    },
    memoAndSlots: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 0 })
        /** @type {Block} */
        const body = {
            statements: [
                ['slot', x, 0, true],
                ['memo', { binding: y, valueSlot: 3, doneSlot: 4, initializer: yielding([['array', []]]) }],
                ['loop', loop, {
                    statements: [['if', ['<', ['ref', x], 2], { statements: [['write', x, ['+', ['ref', x], 1]]], exit: ['continue', loop] }, { statements: [], exit: ['break', loop] }]],
                    exit: ['yield', []],
                }],
            ],
            exit: ['yield', [['array', [['demand', y], ['demand', y], ['ref', x], ['?:', true, ['demand', y], false], ['?:', true, ['block', yielding([['demand', y]])], false]]]]],
        }
        const rendered = unwrap(scope(body, options)).lines.join('\n')
        assert(rendered.includes('RefCell::new'))
        assert(rendered.includes(': &dyn Fn() -> Any = &|| -> Any'))
        assert(rendered.includes('continue'))
        assert(rendered.includes('break'))
    },
    scalarWhile: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        for (const mutable of [false, true]) {
            /** @type {Block} */
            const body = {
                statements: [['while', { target, slot: x, initial: 0, condition: false, body: yielding([]), result: y, mutable }]],
                exit: ['yield', [['ref', y]]],
            }
            assert(unwrap(scope(body, options)).lines.join('\n').includes('while'))
        }
    },
    borrowedOperands: () => {
        const parameter = /** @type {const} */ (['ref', x])
        const code = inFunction([], ['array', [
            ['-', parameter, 1], ['<', parameter, 2], ['.', parameter, ['Number', parameter]],
            ['Number', parameter], ['BigInt', parameter], ['String', parameter], ['~', parameter],
        ]])
        assert(!code.includes('Any::argument('), code)
        assert(code.includes('Index::Number(Any::view_argument(_args, 0).number_value())'), code)
        assert(code.includes('Any::view_argument(_args, 0) - '), code)
        assert(code.includes('.bitwise_not()'), code)
        const supplied = unwrap(scope(yielding([['-', parameter, 1]]), options, [{ binding: x, text: 'supplied()' }]))
        assert(supplied.lines.join(' ').includes('supplied()'), supplied)
        const shared = unwrap(scope(yielding([['array', [['===', parameter, null], parameter]]]), options,
            [{ binding: x, text: 'shared.clone()', view: 'shared.view()' }])).lines.join(' ')
        assert(shared.includes('strict_eq(shared.view(),') && shared.includes(', shared.clone()]'), shared)
        // The last read of the snapshot precedes the write.
        /** @type {Block['statements']} */
        const reads = [
            ['slot', 10, ['+', 1], true],
            ['define', 14, ['!', ['ref', 10]]],
            ['define', 11, ['ref', 10]],
            ['define', 12, ['-', ['ref', 11], 1]],
            ['define', 13, ['*', ['ref', 11], 2]],
            ['write', 10, ['ref', 12]],
        ]
        const safe = inFunction(reads, ['ref', 13])
        assert(safe.includes("let _b11: ViewAny<'_> = _b10.view();"), safe)
        const live = inFunction(reads, ['ref', 11])
        assert(live.includes('let _b11: Any = _b10.clone();'), live)
    },
    lastUses: () => {
        const local = /** @type {const} */ (['ref', 10])
        const start = /** @type {const} */ (['define', 10, ['array', [['ref', x]]]])
        const inspect = /** @type {const} */ (['define', 11, ['()', ['ref', x], [['!==', local, null]]]])
        const returned = inFunction([start, inspect], local)
        assert(returned.includes('_b10.view()') && !returned.includes('_b10.clone()'), returned)
        const nested = inFunction([start, inspect], ['object', [[':', 'a', ['array', [local]]]]])
        assert(nested.includes('[_b10].to_array()'), nested)
        const captured = inFunction([start, ['define', 11, captureReader([local])]], ['ref', 11])
        assert(captured.includes('[_b10]'), captured)
        const spread = inFunction([start], ['object', [['...', ['array', [['...', local]]]]]])
        assert(spread.includes('spread_item_view(_b10.view())'), spread)
        const repeated = inFunction([start], ['array', [local, local]])
        assert(repeated.includes('[_b10.clone(), _b10.clone()]'), repeated)
        const live = inFunction([start, ['define', 11, ['.', local, 0]]], ['array', [local, ['ref', 11]]])
        assert(live.includes('[_b10.clone(), _b11.to_any()]'), live)
        const later = inFunction([start, ['define', 11, captureReader([local])]], local)
        assert(later.includes('[_b10.clone()]'), later)
        const target = /** @type {const} */ ({ kind: 'loop', index: 2 })
        const loop = inFunction([start, ['loop', target, {
            statements: [['define', 11, ['array', [local]]]], exit: ['continue', target],
        }]], 0)
        assert(loop.includes('[_b10.clone()]'), loop)
    },
    destructuring: () => {
        const arg = /** @type {const} */ (['ref', x])
        const different = inFunction([['define', 12, ['if', ['instanceof', arg, 'Array'], yielding([arg]), yielding([0])]]], ['ref', 12])
        assert(!different.includes('destructure('))
        const inline = inFunction([], ['.', pattern(arg), 0])
        assert(inline.includes('destructure(Any::view_argument(_args, 0)).view().dot(Index::Element(0)).to_any()'), inline)
        const spreads = inFunction([], ['object', [['...', arg], [':', 'items', ['array', [['...', arg]]]]]])
        assert(spreads.includes('spread_item_view(Any::view_argument(_args, 0))'), spreads)
        assert(spreads.includes('spread_entries_view(Any::view_argument(_args, 0))'), spreads)
        for (const items of /** @type {const} */ ([[], [0], [arg], [['...', arg], arg]])) {
            const otherArm = yielding([['array', items]])
            const result = inFunction([['define', 12, ['if', ['instanceof', arg, 'Array'], yielding([arg]), otherArm]]], ['ref', 12])
            assert(!result.includes('destructure('), result)
        }
        const direct = inFunction([['define', 12, pattern(arg)]], ['ref', 12])
        assert(direct.includes('destructure(Any::view_argument(_args, 0))'), direct)
        assert(direct.includes('_b12.to_any()'), direct)
        const local = inFunction([['define', 10, ['array', [arg]]], ['define', 12, pattern(['ref', 10])]], ['.', ['ref', 12], 0])
        assert(local.includes('destructure(_b10.view())'), local)
        const other = /** @type {const} */ (['ref', 10])
        const inlineLocal = inFunction([['define', 10, ['array', [arg]]]], ['.', pattern(other), 0])
        assert(inlineLocal.includes('destructure(_b10.view()).view().dot('), inlineLocal)
        const mutable = inFunction([['slot', 10, ['array', [arg]], true]], ['.', pattern(other), 0])
        assert(!mutable.includes('destructure('), mutable)
        const snapshot = inFunction([['slot', 10, ['array', [arg]], true]], ['array', [
            ['...', other], ['block', { statements: [['write', 10, ['array', []]]], exit: ['yield', [arg]] }],
        ]])
        assert(snapshot.includes('spread_item(_b10.clone())'), snapshot)
        const finalRead = inFunction([['slot', 10, 0, true], ['write', 10, 1], ['define', 11, other]], ['ref', 11])
        assert(!finalRead.includes('destructure('), finalRead)
        for (const value of [pattern(1), pattern(arg, other), pattern(arg, arg, other),
            pattern(arg, arg, 1), pattern(arg, ['block', { statements: [['define', 15, 1]], exit: ['yield', [arg]] }])]) {
            assert(!inFunction([['define', 10, ['array', [arg]]], ['define', 12, value]], ['ref', 12]).includes('destructure('))
        }
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        /** @type {(arm: Block, extra?: Block['statements']) => string} */
        const render = (arm, extra = []) => inFunction([
            ['slot', 10, ['array', []], true],
            ['loop', target, { statements: [
                ['define', 11, other], ['define', 12, pattern(['ref', 11])],
                ...extra, ['if', arg, arm, { statements: [], exit: ['break', target] }],
            ], exit: ['yield', []] }],
        ], 0)
        const write = /** @type {const} */ (['write', 10, ['array', [arg]]])
        const again = /** @type {const} */ ({ statements: [write], exit: ['continue', target] })
        const safe = render({ statements: [['if', arg, again, yielding([])]], exit: ['yield', []] })
        assert(safe.includes("let _b11: ViewAny<'_> = _b10.view();"), safe)
        assert(safe.includes('destructure(_b11)'), safe)
        const read = /** @type {const} */ (['define', 13, ['.', ['ref', 12], 0]])
        assert(render({ statements: [write, read], exit: ['continue', target] }).includes(ownedSnapshot))
        assert(render({ statements: [write], exit: ['yield', []] }).includes(ownedSnapshot))
        assert(render(again, [write, read]).includes(ownedSnapshot))
    },
    terminalWrites: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const nested = /** @type {const} */ ({ kind: 'loop', index: 2 })
        const again = /** @type {const} */ (['continue', loop])
        const write = /** @type {const} */ (['write', 10, ['array', [['ref', x]]]])
        const read = /** @type {const} */ (['define', 13, ['array', [['ref', 12]]]])
        /** @type {(other: Block) => string} */
        const code = other => inFunction([
            ['slot', 10, ['array', []], true],
            ['loop', loop, { statements: [
                ['define', 11, ['ref', 10]],
                ['define', 12, ['.', ['ref', 11], 0]],
                ['if', ['ref', x], { statements: [read, write], exit: again }, other],
            ], exit: ['yield', []] }],
        ], 0)
        const safe = code({ statements: [write], exit: again })
        assert(safe.includes("let _b11: ViewAny<'_> = _b10.view();"), safe)
        assert(safe.includes('_b11.dot(Index::Element(0))'), safe)
        const later = /** @type {const} */ (['define', 14, ['array', [['ref', 12]]]])
        assert(code({ statements: [write, later], exit: again }).includes(ownedSnapshot))
        assert(code({ statements: [['loop', nested, { statements: [write], exit: ['continue', nested] }], later], exit: again }).includes(ownedSnapshot))
        assert(code({ statements: [write], exit: ['yield', []] }).includes(ownedSnapshot))
    },
    consecutiveWrites: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        /** @type {(value: Value) => string} */
        const code = value => inFunction([
            ['slot', 10, ['array', []], true],
            ['slot', 14, ['array', []], true],
            ['loop', loop, { statements: [
                ['define', 11, ['ref', 10]],
                ['define', 12, ['.', ['ref', 11], 0]],
                ['define', 13, ['array', [['ref', 12]]]],
                ['define', 15, ['||', ['ref', 12], ['ref', x]]],
                ['if', ['ref', x], {
                    statements: [['write', 10, ['array', []]], ['write', 14, value]],
                    exit: ['continue', loop],
                }, { statements: [], exit: ['break', loop] }],
            ], exit: ['yield', []] }],
        ], ['ref', 14])
        const safe = code(['ref', 13])
        assert(safe.includes("let _b11: ViewAny<'_> = _b10.view();"), safe)
        // Reading an alias after the first store needs the old owner.
        assert(code(['ref', 12]).includes(ownedSnapshot))
        assert(code(['ref', 15]).includes(ownedSnapshot))
        assert(code(['ref', 11]).includes(ownedSnapshot))
        assert(code(['array', [['ref', 12]]]).includes(ownedSnapshot))
    },
    distinctTerminalSlots: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const ids = generate(32, i => 10 + i)
        // The last assignment still reads slot 10 through two aliases.
        // It must not prevent borrowing the other independent slots.
        const code = inFunction([
            ...ids.map(id => /** @type {const} */ (['slot', id, ['array', []], true])),
            ['loop', loop, { statements: [
                ...ids.map(id => /** @type {const} */ (['define', id + 100, ['ref', id]])),
                ['define', 200, ['array', ids.map(id => /** @type {const} */ (['ref', id + 100]))]],
                ['define', 201, ['ref', 110]],
                ['if', ['ref', x], {
                    statements: ids.map(id => /** @type {const} */ (['write', id, ['ref', id === 41 ? 201 : 200]])),
                    exit: ['continue', loop],
                }, { statements: [], exit: ['break', loop] }],
            ], exit: ['yield', []] }],
        ], 0)
        assert(code.includes('let _b110: Any = _b10.clone();'), code)
        for (const id of ids.slice(1)) {
            assert(code.includes(`let _b${id + 100}: ViewAny<'_> = _b${id}.view();`), code)
        }
    },
    sharedTerminalWrites: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const ids = generate(64, i => i + 20)
        const writes = /** @type {Block} */ ({ statements: [['write', 10, 0]], exit: ['continue', loop] })
        const code = inFunction([
            ['slot', 10, ['array', []], true],
            ['slot', 11, ['array', []], true],
            ['loop', loop, { statements: [
                ...ids.map(id => /** @type {const} */ (['define', id, ['ref', 10]])),
                ['define', 12, ['ref', 11]],
                ['define', 13, ['array', [...ids.map(id => /** @type {const} */ (['ref', id])), ['ref', 12]]]],
                ['write', 11, 1],
                ['if', ['ref', x], writes, { statements: [['if', ['ref', x], writes, writes]], exit: ['yield', []] }],
            ], exit: ['yield', []] }],
        ], 0)
        assertEq(code.split('= _b10.view();').length, ids.length + 1)
        assert(code.includes('let _b12: Any = _b11.clone();'), code)
    },
    nestedTerminalWrites: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const depth = /** @type {const} */ (64)
        const write = /** @type {Block} */ ({ statements: [['write', 10, 0]], exit: ['continue', loop] })
        /** @type {Block} */
        let body = write
        for (let i = 0; i < depth; i += 1) {
            const id = 11 + 2 * i
            body = arm([
                ['define', id, ['ref', 10]],
                ['define', id + 1, ['array', [['ref', id]]]],
                ['if', ['ref', x], i === 1 ? write : yielding([]), body],
            ])
        }
        const code = inFunction([['slot', 10, ['array', []], true], ['loop', loop, body]], 0)
        // Only the innermost snapshot excludes the write in its sibling.
        assert(code.includes(ownedSnapshot), code)
        assertEq(code.split('= _b10.view();').length, depth)
    },
    nestedContinueSuffix: () => {
        const loop = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const code = inFunction([
            ['slot', 10, ['array', []], true],
            ['loop', loop, arm([
                ['define', 13, ['ref', 10]],
                ['define', 14, ['array', [['ref', 13]]]],
                ['if', ['ref', x], {
                    statements: [
                        ['define', 11, ['ref', 10]],
                        ['define', 12, ['array', [['ref', 11]]]],
                        ['write', 10, ['ref', 12]],
                    ], exit: ['continue', loop],
                }, yielding([])],
                ['define', 15, ['array', [['ref', 14]]]],
            ])],
        ], 0)
        // The write ends an arm of the outer snapshot, but is local to the inner one.
        assert(code.includes("let _b13: ViewAny<'_> = _b10.view();"), code)
        assert(code.includes(ownedSnapshot), code)
    },
    sharedSnapshotScan: () => {
        const many = inFunction([
            ['slot', 10, ['array', []], true],
            ...generate(256, i => /** @type {const} */ ([
                ['define', 11 + 2 * i, ['ref', 10]],
                ['define', 12 + 2 * i, ['-', ['ref', 11 + 2 * i]]],
            ])).flat(),
        ], 0)
        assertEq(many.split('= _b10.view();').length, 257)
        // A later path cannot count a read of an earlier snapshot after a write.
        const mixed = inFunction([
            ['slot', 10, ['array', []], true],
            ['define', 11, ['ref', 10]],
            ['define', 12, ['ref', 10]],
            ['write', 10, 1],
            ['define', 13, ['ref', 10]],
            ['define', 14, ['+', ['ref', 11], ['ref', 13]]],
        ], 0)
        assert(mixed.includes(ownedSnapshot), mixed)
        assert(mixed.includes("let _b13: ViewAny<'_> = _b10.view();"), mixed)
    },
    branchSnapshots: () => {
        const read = /** @type {const} */ (['ref', 11])
        const callee = /** @type {const} */ (['ref', x])
        const call = /** @type {const} */ (['()', callee, [read, ['()', callee, []]]])
        /** @type {Block['statements']} */
        const start = [['slot', 10, ['array', []], true], ['define', 14, ['!', ['ref', 10]]], ['define', 11, ['ref', 10]]]
        /** @type {(yes: Block, no: Block, end?: Value) => string} */
        const render = (yes, no, end = 0) => inFunction([...start, ['if', callee, yes, no]], end)
        const first = arm([
            ['define', 15, ['if', callee, yielding([1]), yielding([2])]],
            ['define', 12, ['object', [[':', 'result', call]]]],
            ['write', 10, 1],
        ])
        const second = arm([['if', callee, arm([['define', 13, ['()', callee, [read]]], ['write', 10, 2]]), yielding([])]])
        const safe = render(first, second)
        assert(safe.includes("let _b11: ViewAny<'_> = _b10.view();"), safe)
        assert(safe.includes('Values::new(&[_b11, '), safe)
        assert(!safe.includes('_b11.clone()'), safe)
        assert(render(first, arm([['write', 10, 2], ['define', 13, call]])).includes(ownedSnapshot))
        assert(render(first, second, read).includes(ownedSnapshot))
        assert(render(first, arm([['define', 13, ['block', { statements: [['write', 10, 2]], exit: ['yield', [call]] }]]])).includes(ownedSnapshot))
    },
    loopOwnership: () => {
        const target = /** @type {const} */ ({ kind: 'loop', index: 1 })
        const slot = /** @type {const} */ (['ref', x])
        const snapshot = /** @type {const} */ (['ref', y])
        /** @type {(value: Value, condition?: Value) => string} */
        const rendered = (value, condition = ['===', ['typeof', snapshot], 'function']) => print([['while', {
            target, slot: x, initial: false, mutable: true, result: 3,
            condition: ['block', { statements: [['define', y, slot]], exit: ['yield', [condition]] }],
            body: { statements: [['define', 4, slot], ['define', rest, value], ['write', x, ['ref', rest]]], exit: ['yield', []] },
        }]], ['ref', 3])
        const current = /** @type {const} */ (['ref', 4])
        for (const value of /** @type {readonly Value[]} */ ([
            ['()', current, []], ['()', current, [1]], ['-', current], ['+', current, 1], ['-', 1, current], ['+', current, current],
        ])) { assert(!rendered(value).includes('.clone()'), value) }
        // Retain the snapshot across a call or when storing both values.
        for (const value of /** @type {readonly Value[]} */ ([
            ['()', current, [current]], ['array', [current, current]], ['+', current, ['()', current, []]],
        ])) { assert(rendered(value).includes('.clone()'), value) }
        for (const value of /** @type {readonly Value[]} */ ([1, ['-', 1]])) {
            assert(rendered(value).includes('.clone()'), value)
        }
        assert(rendered(['-', current], true).includes('.clone()'))
        for (const guard of /** @type {readonly Value[]} */ ([
            ['!', snapshot], ['<', 1, snapshot], ['===', ['!', snapshot], 'function'],
        ])) { assert(rendered(['-', current], guard).includes('.clone()'), guard) }
        const property = rendered(['-', current], ['!==', ['.', snapshot, 0], 0])
        assert(property.includes('while _b0.view().dot(Index::Element(0)).strict_ne('), property)
        const computed = rendered(['-', current], ['!==', ['.', snapshot, ['Number', snapshot]], 0])
        assert(computed.includes('.clone()'), computed)
        const body = inFunction([['while', {
            target, slot: 10, initial: ['array', []], mutable: true, result: 13,
            condition: ['ref', x],
            body: arm([['define', 11, ['ref', 10]], ['define', 12, ['.', ['ref', 11], 0]], ['write', 10, ['array', [['ref', 12]]]]]),
        }]], ['ref', 13])
        assert(body.includes("let _b11: ViewAny<'_> = _b10.view();"), body)
        const throwingGuard = /** @type {const} */ (['block', { statements: [], exit: ['throw', false] }])
        const guarded = print([['while', {
            target, slot: x, initial: false, mutable: false, result: y, condition: throwingGuard, body: yielding([]),
        }]], ['ref', y])
        assert(guarded.includes('Any::throw(false.to_any())'))
        assert(rendered(['-', current], ['!==', ['typeof', snapshot], 'string']).includes('.typeof_()'))
        assert(!rendered(['-', current], ['===', snapshot, 'function']).includes('.clone()'))
    },
    chains: () => {
        /** @type {readonly Value[]} */
        const values = [
            ['.', ['object', []], 'a'], ['.', ['array', []], 0], ['.', ['array', []], ['Number', '0']],
            ['?.', null, 'a'], ['?.()', undefined, []],
            ['.', ['array', []], 'slice', ['|()', [0]]],
            ['?.', ['array', []], 'slice', ['|?.()', [0], ['|.', 'a', ['|!()', []]]]],
            ['?.()', undefined, [], ['|()', [], ['|.', ['Number', 0]]]],
        ]
        for (const value of values) { assert(text(value).includes('.end')) }
    },
    structuralEquality: () => {
        assert(text(['structEq']).includes('_self.frame().view(0).call_args(_args)'))
        assertEq(valueTagged(['structEq'], { ...options, runtime: null })[0], 'error')
    },
    // The empty reference map is NaNVM's own: a new native map wherever
    // the node is established, under the helper's text, with a runtime in
    // scope or with none.
    referenceMap: () => {
        const written = text(['refMap'])
        assert(written.startsWith('ref_map(Some("(()=>{const $0=($1,$2)=>{const $3=new WeakMap();'), written)
        assert(written.endsWith('return $0;})()"))'), written)
        assertEq(untagged(unwrap(valueTagged(['refMap'], { ...options, runtime: null }))[0]), written)
    },
    helpers: () => {
        for (const tag of /** @type {const} */ (['entry', 'hasEntry', 'slice', 'Object.is', 'Number.isInteger', 'Math.trunc', 'Math.floor', 'Math.abs', 'Math.sqrt', 'Math.ceil', 'Math.imul', 'Math.max', 'Math.min'])) { assert(text([tag]).length > 0) }
        const native = unwrap(valueTagged(['Object.entries'], { ...options, runtime: null }))
        assert(untagged(native[0]).includes('Any::entries'))
        const chars = unwrap(valueTagged(['String.fromCharCode'], { ...options, runtime: null }))
        assert(untagged(chars[0]).includes('String::from_char_code(_args)'))
        const trunc = unwrap(valueTagged(['Math.trunc'], { ...options, runtime: null }))
        assertEq(untagged(trunc[0]), "Function::static_function({ fn math_trunc(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().trunc().to_any() } math_trunc }, 1, [], Some(\"function trunc() { [native code] }\")).to_any()")
        const floor = unwrap(valueTagged(['Math.floor'], { ...options, runtime: null }))
        assertEq(untagged(floor[0]), "Function::static_function({ fn math_floor(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().floor().to_any() } math_floor }, 1, [], Some(\"function floor() { [native code] }\")).to_any()")
        const abs = unwrap(valueTagged(['Math.abs'], { ...options, runtime: null }))
        assertEq(untagged(abs[0]), "Function::static_function({ fn math_abs(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().abs().to_any() } math_abs }, 1, [], Some(\"function abs() { [native code] }\")).to_any()")
        const sqrt = unwrap(valueTagged(['Math.sqrt'], { ...options, runtime: null }))
        assertEq(untagged(sqrt[0]), "Function::static_function({ fn math_sqrt(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().sqrt().to_any() } math_sqrt }, 1, [], Some(\"function sqrt() { [native code] }\")).to_any()")
        const ceil = unwrap(valueTagged(['Math.ceil'], { ...options, runtime: null }))
        assertEq(untagged(ceil[0]), "Function::static_function({ fn math_ceil(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().ceil().to_any() } math_ceil }, 1, [], Some(\"function ceil() { [native code] }\")).to_any()")
        const imul = unwrap(valueTagged(['Math.imul'], { ...options, runtime: null }))
        assertEq(untagged(imul[0]), "Function::static_function({ fn math_imul(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).to_number().imul(Any::view_argument(_args, 1).to_number()).to_any() } math_imul }, 2, [], Some(\"function imul() { [native code] }\")).to_any()")
        const max = unwrap(valueTagged(['Math.max'], { ...options, runtime: null }))
        assertEq(untagged(max[0]), "Function::static_function({ fn math_max(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { _args.iter().fold(Number::from(f64::NEG_INFINITY), |current, value| current.max(value.to_number())).to_any() } math_max }, 2, [], Some(\"function max() { [native code] }\")).to_any()")
        const min = unwrap(valueTagged(['Math.min'], { ...options, runtime: null }))
        assertEq(untagged(min[0]), "Function::static_function({ fn math_min(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { _args.iter().fold(Number::from(f64::INFINITY), |current, value| current.min(value.to_number())).to_any() } math_min }, 2, [], Some(\"function min() { [native code] }\")).to_any()")
    },
    layout: () => {
        assertEq(braced(['v']), '{ v }')
        assert(braced(['let v = 1;', 'v']).includes('\n'))
        const uses = { vm: ['ToAny', 'Array', 'Function'], unstable: ['f64_any'] }
        assertStructurallySame(useLines(uses), useLinesTagged(uses).map(untagged))
        assert(useLines({ vm: ['Function'], unstable: [] }).length > 0)
        const long = generate(30, i => `LongName${i}`)
        assert(useLines({ vm: [...long, 'Function'], unstable: ['single'] }).length > 3)
    },
    /**
     * A block that declares its static is parenthesized as an operand: a
     * module's literal container, and a function of static captures.
     */
    inlineStaticOperand: () => {
        /** @type {PreparedFunction} */
        const constant = { ...fn, parameters: [], rest: null, self: null, body: { statements: [], exit: ['return', fn.target, 1] } }
        /** @type {(v: Value) => string} */
        const line = v => unwrap(scopeParts(yielding([v]), options)).lines.join('\n')
        assertEq(line(['+', ['array', [1]], 1]),
            '({ static VALUE: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]); Array::from_static(&VALUE).to_any() }) + f64_any(0x3ff0000000000000)')
        assertEq(line(['+', ['function', constant], 1]),
            "({ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }) + f64_any(0x3ff0000000000000)")
        assertEq(line(['+', 1, 2]), 'f64_any(0x3ff0000000000000) + f64_any(0x4000000000000000)')
    },
    /** Import the names reported by a file that holds several scopes. */
    imports: () => {
        assertStructurallySame(plainPrinter.imports({ vm: [], unstable: [] }), [])
        assertStructurallySame(plainPrinter.imports({ vm: [], unstable: ['f64_any'] }), ['use nanvm_lib::vm::unstable::f64_any;'])
        assertStructurallySame(plainPrinter.imports({ vm: ['ToAny', 'ascii', 'StaticString'], unstable: [] }), [
            'use nanvm_lib::vm::{StaticString, ToAny, ascii};',
        ])
        // The safe ASCII constructor can also be imported on its own.
        assertEq(plainPrinter.imports({ vm: ['ascii'], unstable: [] })[0], 'use nanvm_lib::vm::ascii;')
    },
    usesOf: () => {
        assertStructurallySame(usesOf([['vm', 'ToAny'], ['unstable', 'f64_any'], ['vm', 'Array'], ['vm', 'ToAny']]), { vm: ['Array', 'ToAny'], unstable: ['f64_any'] })
    },
    useLines: () => {
        assertStructurallySame(useLines({ vm: ['Function'], unstable: [] }), ['use nanvm_lib::vm::{Any, Function};'])
        assertStructurallySame(useLines({ vm: ['ToAny', 'Array', 'Function'], unstable: ['f64_any'] }), [
            'use nanvm_lib::vm::unstable::f64_any;',
            'use nanvm_lib::vm::{Any, Array, Function, ToAny};',
        ])
        assertStructurallySame(useLines({ vm: ['Any', 'Function'], unstable: ['f64_any', 'strict_eq'] }), [
            'use nanvm_lib::vm::unstable::{f64_any, strict_eq};',
            'use nanvm_lib::vm::{Any, Function};',
        ])
        // past rustfmt's 100 columns the braced names wrap as it wraps them:
        // on lines of their own, filled to the width
        // the boundary rustfmt draws: a braced `use` of 99 columns wraps,
        // one of 98 stays, and a continuation line reaches 99 at most
        assertStructurallySame(useLines({ vm: ['Function'], unstable: ['bigint_any', 'f64_any', 'static_read', 'strict_eq', 'string_any', 'string_key'] }), [
            'use nanvm_lib::vm::unstable::{',
            '    bigint_any, f64_any, static_read, strict_eq, string_any, string_key,',
            '};',
            'use nanvm_lib::vm::{Any, Function};',
        ])
        assertStructurallySame(useLines({ vm: ['Function'], unstable: ['bigint_any', 'f64_any', 'static_read', 'strict_eq', 'string_any', 'string_ke'] }), [
            'use nanvm_lib::vm::unstable::{bigint_any, f64_any, static_read, strict_eq, string_any, string_ke};',
            'use nanvm_lib::vm::{Any, Function};',
        ])
        const long = 'b'.repeat(87)
        assertStructurallySame(useLines({ vm: ['Function'], unstable: ['aaaa', long, 'cc'] }), ['use nanvm_lib::vm::unstable::{', `    aaaa, ${long},`, '    cc,', '};', 'use nanvm_lib::vm::{Any, Function};'])
        assertStructurallySame(useLines({ vm: ['Function'], unstable: ['aaaa', `${long}bb`, 'cc'] }), ['use nanvm_lib::vm::unstable::{', '    aaaa,', `    ${long}bb, cc,`, '};', 'use nanvm_lib::vm::{Any, Function};'])
        assertStructurallySame(useLines({ vm: ['Function'], unstable: ['f64_any', 'spread_array', 'spread_call', 'spread_item', 'string_any', 'string_key', 'value_item'] }), [
            'use nanvm_lib::vm::unstable::{',
            '    f64_any, spread_array, spread_call, spread_item, string_any, string_key, value_item,',
            '};',
            'use nanvm_lib::vm::{Any, Function};',
        ])
        assertStructurallySame(useLines({ vm: ['Function'], unstable: generate(11, i => `helper_number_${i}`) }), [
            'use nanvm_lib::vm::unstable::{',
            '    helper_number_0, helper_number_1, helper_number_2, helper_number_3, helper_number_4,',
            '    helper_number_5, helper_number_6, helper_number_7, helper_number_8, helper_number_9,',
            '    helper_number_10,',
            '};',
            'use nanvm_lib::vm::{Any, Function};',
        ])
    },
    // The `use` of each statement is a keyword, whether the names fit one
    // line, wrap, or are a single name, and the text is `useLines`'s.
    useLinesTagged: () => {
        /** @type {readonly (readonly [Uses, number])[]} */
        const cases = [
            [{ vm: ['Function'], unstable: [] }, 1],
            [{ vm: ['Function'], unstable: ['f64_any'] }, 2],
            [{ vm: ['Function', 'ToAny'], unstable: ['f64_any', 'strict_eq'] }, 2],
            [{ vm: ['Function'], unstable: generate(11, i => `helper_number_${i}`) }, 2],
        ]
        for (const [uses, statements] of cases) {
            const marked = unwrap(fromTagged(useLinesTagged(uses).join('\n')))
            assertEq(toJson(marked.filter(([, kind]) => kind === 'keyword').map(([text]) => text)), toJson(generate(statements, () => 'use')))
            assertEq(toText(marked), useLines(uses).join('\n'))
            assertEq(toJson(unmarkedWords(marked)), '[]')
        }
    },
    deepInputs: () => {
        /** @type {Value} */
        let unary = 1
        /** @type {Value} */
        let binary = 1
        /** @type {Value} */
        let regions = 1
        /** @type {Value} */
        let required = 1
        /** @type {Step<Value> | undefined} */
        let continuation = undefined
        for (let index = 0; index < 20_000; index += 1) {
            unary = ['-', unary]
            binary = ['+', 1, binary]
            regions = ['block', yielding([regions])]
            required = ['block', { statements: [['define', index + 10, index]], exit: ['yield', [required]] }]
            continuation = continuation === undefined ? ['|.', 'x'] : ['|.', 'x', continuation]
        }
        // Prepared input is already admitted; target traversal has no host
        // recursion bound for expression trees, regions or continuation lists.
        for (const value of [unary, binary, required, /** @type {Value} */ (['?.', null, 'root', continuation])]) {
            assert(text(value).length > 20_000)
        }
        assertEq(text(regions), text(1))
    },
    throw: {
        // A value or a statement no case names is refused, not spelled as
        // `undefined`.
        unknownPrimitive: () => valueTagged(/** @type {never} */ ({}), options),
        unknownStatement: () => scope({ statements: [/** @type {never} */ (['bogus'])], exit: ['yield', []] }, options),
        // Source preparation alone makes a `for…of` statement; one that
        // strays here has no Rust spelling.
        forOfStatement: () => scope({ statements: [['for-of', { target: { kind: 'loop', index: 0 }, item: x, source: ['array', []], body: yielding([]) }]], exit: ['yield', []] }, options),
        unsupportedStaticWithoutRuntime: () => unwrap(valueTagged(['Object.is'], { ...options, runtime: null })),
        memberWithoutRuntime: () => unwrap(valueTagged(['.', ['array', []], 'userMethod', ['|()', []]], { ...options, runtime: null })),
    },
}
