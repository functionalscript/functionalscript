/**
 * Proofs for EDAG admission through common FAST preparation and Rust spelling.
 *
 * `expExpr` returns a `Result` rather than throwing (see the
 * module's own doc comment for why), so every case here reads it through
 * {@link printed}/{@link printedWith}, which `unwrap` back to a throwing
 * convenience — the ordinary FunctionalScript panic `fjs/AGENTS.md` §1.5
 * describes, exactly what the `throw` cases below need.
 *
 * @import { Exp, Group, Property, Spread } from '../types.ts'
 * @import { Printed, Scope, Uses } from './types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { mapOk, ok, unwrap } from '../../types/result/module.f.js'
import { bindingLine, bindingPrinted, expExpr, expExprTagged, needsRuntime, printedExpWith, readsArgs, runtimeUses, runtimeUsesOf, scopeTagged as scopePartsTagged, scopeWith } from './module.f.js'
import { plainPrinter } from '../../rust/serializer/module.f.js'
import { fromTagged, untagged } from '../../text/marked/module.f.js'
import { unmarkedWords } from './unmarked/module.f.js'
import { toJson } from '../../media/json/module.f.js'

/** A fragment with no externally supplied bindings and no runtime. */
const nodeExpr = expExpr([])

/**
 * A scope as one run of lines, its statics first, as a function holds them.
 *
 * @type {(scope: ReturnType<typeof scopeWith>) => ReturnType<typeof scopeWith>}
 */
const whole = scope => (...args) => mapOk((/** @type {Scope} */ s) => ({ ...s, lines: [...s.statics, ...s.lines] }))(scope(...args))

const plainScope = whole(scopeWith(plainPrinter))
const scopeTagged = whole(scopePartsTagged)

/** Plain Rust for a graph scope. @type {(root: Exp, runtime?: string | null) => Result<Scope, readonly unknown[]>} */
const scope = (root, runtime = null) => plainScope(root, undefined, runtime)

/**
 * That the printer marked every word it marks: the tagged text has no plain
 * keyword, `true`, `false` or number left. A missing mark changes no text,
 * so no comparison of the text sees it; this is what does, for every case
 * the helpers below print.
 *
 * @type {(tagged: string) => void}
 */
const complete = tagged => assertEq(toJson(unmarkedWords(unwrap(fromTagged(tagged)))), '[]', tagged)

/** A node as a value in a scope whose runtime value is `runtime`, a compiled module's. @type {(e: Exp) => string} */
const printed = e => {
    complete(unwrap(expExprTagged([], 'runtime')(e)))
    return unwrap(expExpr([], 'runtime')(e))
}

/** A node as a value in a scope with no runtime, the runtime module's own. @type {(e: Exp) => Result<string, readonly unknown[]>} */
const printedWithout = e => nodeExpr(e)

/** The lines of a scope over `e`: what a compiled module's body holds. @type {(e: Exp) => readonly string[]} */
const scoped = e => {
    complete(unwrap(scopeTagged(e, undefined, 'runtime')).lines.join('\n'))
    return unwrap(scope(e, 'runtime')).lines
}

/** The names a scope over `e` spells. @type {(e: Exp) => Uses} */
const usedBy = e => unwrap(scope(e, 'runtime')).uses

/** `self(NEXT)`. @type {(next: Exp) => Exp} */
const call = next => ['()', ['self'], [next]]

/** `r => COND ? STEP : r`. @type {(condition: Exp, step: Exp) => Exp} */
const loop = (condition, step) => ['=>', 1, [], ['?:', condition, step, ['arg', 0]]]

/** `r => r < 10 ? self(r + 1) : r`, the loop. @type {Exp} */
const counting = loop(['<', ['arg', 0], 10], call(['+', ['arg', 0], 1]))

/** {@link counting} called twice, which keeps it a function. @type {Exp} */
const twice = ['[]', [['()', counting, [0]], ['()', counting, [1]]]]

/** @type {(shared: readonly (readonly [Exp, string])[]) => (e: Exp) => string} */
const printedWith = shared => e => {
    complete(unwrap(expExprTagged(shared, 'runtime')(e)))
    return unwrap(expExpr(shared, 'runtime')(e))
}

/**
 * The refusal reason `nodeExpr` reports for `e`, read straight off the
 * `Result` rather than through {@link printed}'s `unwrap` — the specific
 * reason is exactly what a `throw` leaf's plain throw/no-throw check cannot
 * pin (`fjs/emergent_testing/todo/throw-payload-assertions.md`), but there is
 * no panic to catch here in the first place: `nodeExpr` never throws, so the
 * reason is already a plain value to assert on, not a payload to recover.
 *
 * @type {(e: Exp) => readonly unknown[]}
 */
const refusalReason = e => {
    const result = nodeExpr(e)
    assert(result[0] === 'error', result)
    return result[1]
}

export const proof = {
    linkedClosures: () => {
        /** @type {Exp} */
        const root = ['=>', 0, [], ['[]', [['=>', 0, [], ['Object.is']], ['=>', 0, [], ['[]', [['Object.is'], ['Number.isNaN']]]]]]]
        const scope = unwrap(plainScope(root, undefined, 'runtime', [], undefined, [
            { id: 'Object.is', local: 'builtin_object_is', direct: false },
            { id: 'Number.isNaN', local: 'builtin_number_is_nan', direct: true },
        ]))
        const source = scope.lines.join('\n')
        assert(source.includes('builtin_object_is.clone()'), source)
        assert(source.includes('_frame.item(0)'), source)
        assert(source.includes('builtin_number_is_nan()'), source)
        assert(!source.includes('static_read'), source)
        /** @type {Group} */
        const group = ['group', [], [[0, ['[]', [['self', 1], ['Object.is']]]], [0, ['self', 0]]]]
        const grouped = unwrap(plainScope(['fn', group, 0], undefined, 'runtime', [], undefined, [
            { id: 'Object.is', local: 'builtin_object_is', direct: false },
        ])).lines.join('\n')
        assert(grouped.includes('Function::function_group(') && grouped.includes('builtin_object_is.clone()'), grouped)
        assert(grouped.includes('_frame.item(0)'), grouped)
    },
    groupMemberTextAndBinding: () => {
        /** @type {Group} */
        const group = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        /** @type {Exp} */
        const first = ['fn', group, 0]
        const { statics, lines } = unwrap(scopeTagged(first, node => node === first ? 'first' : undefined))
        const rust = [...statics, ...lines].map(untagged).join('\n')
        assert(rust.includes('static LITERAL_0: StaticString = { static UNITS: [u8; 5] = *b"first"; ascii(&UNITS) };') && rust.includes('length: 0, text: Some(&LITERAL_0) };'))
        assert(rust.includes('static LITERAL_1: StaticString = { static UNITS: [u8; 6] = *b"()=>$0"; ascii(&UNITS) };') && rust.includes('length: 0, text: Some(&LITERAL_1) };'))
        assert(printed(first).includes('_self.group_member(1)'))
        const bad = nodeExpr(['fn', ['group', [], [[0, ['self', 2]], [0, ['self', 0]]]], 0])
        assertEq(bad[0], 'error')
    },
    /** Boolean is a runtime body, including inside a captured function. */
    booleanRuntime: () => {
        assertStructurallySame(scoped(['Boolean', 0]), [
            
            'static LITERAL_0: StaticString = { static UNITS: [u8; 7] = *b"Boolean"; ascii(&UNITS) };',
            '{ let (boolean_value, boolean_body) = (f64_any(0x0), runtime.view().dot_index(Index::String(&LITERAL_0)).end()); boolean_body.view().call([boolean_value].to_array().to_any()) }',
        ])
        assertStructurallySame(printedWithout(['Boolean', 0]),
            ['error', ['a Boolean operator with no runtime in scope; the core may not use what it defines', ['Boolean', 0]]])
        const captured = scoped(['=>', 1, [], ['Boolean', ['arg', 0]]]).join('\n')
        assert(captured.includes('_frame.view(0).dot_index(Index::String(&LITERAL_1))'))
        assert(captured.includes('[runtime.clone()]'))
    },
    // A non-tail call still reads the closure's `self_` as a Function.
    self: () => {
        /** @type {Exp} */
        const loop = ['=>', 0, [], ['!', ['()', ['self'], []]]]
        assertStructurallySame(usedBy(loop), { vm: ['Function', 'StaticFunction', 'StaticString', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: [] })
        assertStructurallySame(scoped(loop), ["static LITERAL_0: StaticString = { static UNITS: [u8; 30] = *b\"(function $0(){return !$0();})\"; ascii(&UNITS) };","static FUNCTION_3: StaticFunction = StaticFunction { code: { fn fjs_3(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _descriptor = &FUNCTION_3;","    core::ops::Not::not(Function::from_static(_descriptor).to_any().view().call_args(Values::new(&[])).view())","} fjs_3 }, length: 0, text: Some(&LITERAL_0) };","let _b3: Any = Function::from_static(&FUNCTION_3).to_any();","_b3"])
    },
    /**
     * The common converter recognizes `r => COND ? self(NEXT) : r` as a
     * normalized loop. Preparation supplies its state binding and test
     * region; Rust spells those as a `while`, preserving each condition
     * evaluation, required round value and state transition. The function
     * reads `_self` only for captures when recursion has become a loop.
     */
    loops: {
        trampoline: () => {
            const state = /** @type {const} */ (['arg', 0])
            const code = scoped(loop(['===', ['typeof', state], 'function'], call(['()', state, []]))).join('\n')
            assert(code.includes('.typeof_()'))
            assert(code.includes('.call_args(Values::new('))
            assert(!code.includes('.clone()'))
        },
        counting: () => {
            assertStructurallySame(scoped(counting), ["static LITERAL_0: StaticString = { static UNITS: [u8; 104] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<10;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b359: Any = Any::argument(_args, 0);","    '_loop8: while ({","        let _b360: Any = _b359.clone();","        Any::lt(_b360.clone(), f64_any(0x4024000000000000))","    }).view().to_boolean() { _b359 = _b359 + f64_any(0x3ff0000000000000); }","    let _b356: Any = _b359;","    _b356","} fjs_8 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            assertStructurallySame(usedBy(counting), { vm: ['Function', 'StaticFunction', 'StaticString', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: ['f64_any'] })
            // the same closure where it stands as an expression
            assertEq(printed(counting).split('\n')[2], "    '_loop8: while ({")
        },
        // the asserts are the round's discarded temporaries, the next
        // value being the variable, no assignment — and no `mut`, which
        // `rustc` would warn of; the condition's own temporaries precede
        // the test, a comma's included
        asserts: () => {
            assertStructurallySame(scoped(loop(true, [',', [['+', 1, 2], ['[]', [['arg', 0]]], call(['arg', 0])]])), ["static LITERAL_0: StaticString = { static UNITS: [u8; 116] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return true;})()){const $3=$1;const $4=1+2;const $5=[$3];$1=$1;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_9(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _b472: Any = Any::argument(_args, 0);","    '_loop9: while ({","        let _b473: ViewAny<'_> = _b472.view();","        true.to_any()","    }).view().to_boolean() {","        let _b406: ViewAny<'_> = _b472.view();","        let _b468: Any = f64_any(0x3ff0000000000000) + f64_any(0x4000000000000000);","        let _b469: Any = [_b406.to_any()].to_array().to_any();","    }","    let _b407: Any = _b472;","    _b407","} fjs_9 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            assertStructurallySame(scoped(loop([',', [['+', 1, 2], true]], call(1))), ["static LITERAL_0: StaticString = { static UNITS: [u8; 113] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;const $3=1+2;return true;})()){const $4=$1;const $5=1;$1=$5;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_6(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b285: Any = Any::argument(_args, 0);","    '_loop6: while ({","        let _b286: Any = _b285.clone();","        let _b282: Any = f64_any(0x3ff0000000000000) + f64_any(0x4000000000000000);","        true.to_any()","    }).view().to_boolean() {","        let _b259: Any = _b285.clone();","        let _b287: Any = f64_any(0x3ff0000000000000);","        _b285 = _b287;","    }","    let _b260: Any = _b285;","    _b260","} fjs_6 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
        },
        // a throw while computing the next value interrupts the loop
        // at the same point as the original recursive call
        throwing: () => {
            assertStructurallySame(scoped(loop(true, call(['throw', 1]))), ["static LITERAL_0: StaticString = { static UNITS: [u8; 117] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return true;})()){const $3=$1;const $4=(()=>{throw 1;})();$1=$4;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_5(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b218: Any = Any::argument(_args, 0);","    '_loop5: while ({","        let _b219: Any = _b218.clone();","        true.to_any()","    }).view().to_boolean() {","        let _b214: Any = _b218.clone();","        let _b220: Any = Any::throw(f64_any(0x3ff0000000000000));","        _b218 = _b220;","    }","    let _b215: Any = _b218;","    _b215","} fjs_5 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
        },
        // a frame read is the one read of `self_`; the argument read twice
        // is one temporary of the round, as any shared atom is; an argument
        // past the length is read as any argument is, by a function of that
        // length, and the round after one that passes none reads `undefined`
        reads: () => {
            const late = scoped(['=>', 1, [], ['?:', ['arg', 1], call(['arg', 1]), ['arg', 0]]]).join('\n')
            assert(late.includes('Any::view_argument(_args, 1);'))
            assert(late.includes('length: 1,'))
            assert(late.includes('($0,$1=undefined)=>'))
            assert(late.includes('const $10=undefined;$4=$9;$5=$10;continue L0;'))
            assertStructurallySame(scoped(['=>', 1, [1, 2], ['?:', ['frame', 0], call(['frame', 1]), ['arg', 0]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 99] = *b\"($2)=>{let $3=$2;while((()=>{const $4=$3;return $0;})()){const $5=$3;const $6=$1;$3=$6;}return $3;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_6(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b277: ViewAny<'_> = Any::view_argument(_args, 0);","    '_loop6: while ({","        let _b278: ViewAny<'_> = _b277;","        f64_any(0x3ff0000000000000)","    }).view().to_boolean() {","        let _b259: ViewAny<'_> = _b277;","        let _b279: ViewAny<'_> = ViewAny::constant(StaticAny::number(f64::from_bits(0x4000000000000000)));","        _b277 = _b279;","    }","    let _b260: ViewAny<'_> = _b277;","    _b260.to_any()","} fjs_6 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            /** @type {Exp} */
            const a = ['arg', 0]
            assertStructurallySame(scoped(['=>', 1, [], ['?:', ['<', a, 10], call(['+', a, a]), a]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 105] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<10;})()){const $3=$1;const $4=$3+$3;$1=$4;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_6(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b263: Any = Any::argument(_args, 0);","    '_loop6: while ({","        let _b264: Any = _b263.clone();","        Any::lt(_b264.clone(), f64_any(0x4024000000000000))","    }).view().to_boolean() {","        let _b259: Any = _b263.clone();","        let _b265: Any = _b259.clone() + _b259.clone();","        _b263 = _b265;","    }","    let _b260: Any = _b263;","    _b260","} fjs_6 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
        },
        // the recognizer is asked of the function's own table: a slot the
        // body shares, across the function's own boundary, is the body's
        // own node there, and a comma around the body holding the `?:`
        // alone is the loop's body
        table: () => {
            /** @type {Exp} */
            const s = ['[]', [1]]
            assertEq(scope(['=>', 1, [s], ['?:', s, call(1), ['arg', 0]]])[0], 'ok')
            // a fragment the analysis refuses has no table
            assertEq(scope(['=>', 0.5, [], 1])[0], 'error')
            assertEq(nodeExpr(['=>', 0.5, [], 1])[0], 'error')
            assertEq(scoped(['=>', 1, [], [',', [['?:', true, call(1), ['arg', 0]]]]])[2], '    let mut _b218: Any = Any::argument(_args, 0);')
        },
        /**
         * A loop function called once is a loop where its call stood, with no
         * function made. One used more often keeps its boundary.
         */
        calls: {
            // Called once, the loop is the scope's own, entered with the
            // argument. Called twice, the callee contains the prepared loop
            // and the scope answers its calls.
            root: () => {
                assertStructurallySame(scoped(['()', counting, [0]]), ["let mut _b366: Any = f64_any(0x0);","'_loop8: while ({","    let _b367: Any = _b366.clone();","    Any::lt(_b367.clone(), f64_any(0x4024000000000000))","}).view().to_boolean() { _b366 = _b366 + f64_any(0x3ff0000000000000); }","let _b365: Any = _b366;","_b365"])
                assertStructurallySame(usedBy(['()', counting, [0]]), {"vm":[],"unstable":["f64_any"]})
                assertStructurallySame(scoped(twice), ["static LITERAL_0: StaticString = { static UNITS: [u8; 104] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<10;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;}\"; ascii(&UNITS) };","static FUNCTION_8: StaticFunction = StaticFunction { code: { fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b386: Any = Any::argument(_args, 0);","    '_loop8: while ({","        let _b387: Any = _b386.clone();","        Any::lt(_b387.clone(), f64_any(0x4024000000000000))","    }).view().to_boolean() { _b386 = _b386 + f64_any(0x3ff0000000000000); }","    let _b383: Any = _b386;","    _b383","} fjs_8 }, length: 1, text: Some(&LITERAL_0) };","let _b8: Any = Function::from_static(&FUNCTION_8).to_any();","[_b8.view().call_args(Values::new(&[f64_any(0x0).view()])), _b8.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))].to_array().to_any()"])
                assertStructurallySame(usedBy(twice), {"vm":["Function","StaticFunction","StaticString","ToAny","ToArray","Values","ViewFunction","ascii"],"unstable":["f64_any"]})
            },
            // a temporary referenced twice, cloned as any is: the result of
            // the loop, which stands once; and a function called twice in a
            // thunk's block, bound there
            referenced: () => {
                /** @type {Exp} */
                const c = ['()', counting, [0]]
                assertEq(scoped(['[]', [c, c]]).at(-1), "[_b9.clone(), _b9.clone()].to_array().to_any()")
                assertStructurallySame(scoped(['&&', true, twice]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 104] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<10;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;}\"; ascii(&UNITS) };","Any::logical_and(true.to_any(), || {","    static FUNCTION_8: StaticFunction = StaticFunction { code: { fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","        let mut _b395: Any = Any::argument(_args, 0);","        '_loop8: while ({","            let _b396: Any = _b395.clone();","            Any::lt(_b396.clone(), f64_any(0x4024000000000000))","        }).view().to_boolean() { _b395 = _b395 + f64_any(0x3ff0000000000000); }","        let _b392: Any = _b395;","        _b392","    } fjs_8 }, length: 1, text: Some(&LITERAL_0) };","    let _b8: Any = Function::from_static(&FUNCTION_8).to_any();","    [_b8.view().call_args(Values::new(&[f64_any(0x0).view()])), _b8.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))].to_array().to_any()","})"])
            },
            // a slot of a function called twice is a temporary of the scope
            // around, an atom too, bound once as a frame is built once, and
            // cloned at every read; a primitive slot is read as its literal;
            // a slot shared with the scope is the one temporary. Called
            // once, the loop reads those temporaries where it stands.
            slots: () => {
                /** @type {(held: Exp) => Exp} */
                const both = held => ['[]', [['()', held, [1]], ['()', held, [2]]]]
                /** @type {Exp} */
                const slotted = ['=>', 1, [['[]', []], 5], ['?:', ['frame', 0], call(['frame', 1]), ['arg', 0]]]
                assertStructurallySame(scoped(both(slotted)), ["static LITERAL_0: StaticString = { static UNITS: [u8; 99] = *b\"($2)=>{let $3=$2;while((()=>{const $4=$3;return $0;})()){const $5=$3;const $6=$1;$3=$6;}return $3;}\"; ascii(&UNITS) };","static ARRAY_0: StaticArray<0> = StaticArray::new([]);","let _b0: Any = Array::from_static(&ARRAY_0).to_any();","static FUNCTION_7: StaticFunction = StaticFunction { code: { fn fjs_7(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b348: ViewAny<'_> = Any::view_argument(_args, 0);","    '_loop7: while ({","        let _b349: ViewAny<'_> = _b348;","        Array::from_static(&ARRAY_0).to_any()","    }).view().to_boolean() {","        let _b330: ViewAny<'_> = _b348;","        let _b350: ViewAny<'_> = ViewAny::constant(StaticAny::number(f64::from_bits(0x4014000000000000)));","        _b348 = _b350;","    }","    let _b331: ViewAny<'_> = _b348;","    _b331.to_any()","} fjs_7 }, length: 1, text: Some(&LITERAL_0) };","let _b7: Any = Function::from_static(&FUNCTION_7).to_any();","[_b7.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()])), _b7.view().call_args(Values::new(&[f64_any(0x4000000000000000).view()]))].to_array().to_any()"])
                assertStructurallySame(scoped(['()', slotted, [1]]), ["static ARRAY_0: StaticArray<0> = StaticArray::new([]);","let _b0: Any = Array::from_static(&ARRAY_0).to_any();","let mut _b316: Any = f64_any(0x3ff0000000000000);","'_loop7: while ({","    let _b317: Any = _b316.clone();","    _b0.clone()","}).view().to_boolean() {","    let _b314: Any = _b316.clone();","    let _b318: Any = f64_any(0x4014000000000000);","    _b316 = _b318;","}","let _b315: Any = _b316;","_b315"])
                /** @type {Exp} */
                const shared = ['+', 1, 2]
                assertStructurallySame(scoped(['[]', [shared, both(['=>', 1, [shared], ['?:', ['frame', 0], call(['frame', 0]), ['arg', 0]]])]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 99] = *b\"($1)=>{let $2=$1;while((()=>{const $3=$2;return $0;})()){const $4=$2;const $5=$0;$2=$5;}return $2;}\"; ascii(&UNITS) };","let _b0: Any = f64_any(0x3ff0000000000000) + f64_any(0x4000000000000000);","let _b7: Any = Function::function_with_text({ fn fjs_7(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _frame = _self.frame();","    let mut _b355: ViewAny<'_> = Any::view_argument(_args, 0);","    '_loop7: while ({","        let _b356: ViewAny<'_> = _b355;","        _frame.item(0)","    }).view().to_boolean() {","        let _b338: ViewAny<'_> = _b355;","        let _b357: ViewAny<'_> = _frame.view(0);","        _b355 = _b357;","    }","    let _b339: ViewAny<'_> = _b355;","    _b339.to_any()","} fjs_7 }, 1, [_b0.clone()], Some(String::from_static(&LITERAL_0))).to_any();","[_b0.clone(), [_b7.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()])), _b7.view().call_args(Values::new(&[f64_any(0x4000000000000000).view()]))].to_array().to_any()].to_array().to_any()"])
            },
            // A helper its function calls once is a loop of that function:
            // no closure is made, and the argument the helper captured is
            // read where it stands. At the exit it is the function's own
            // loop; as an operand it is a block holding the loop. Called
            // twice, the helper stays and captures the argument in its
            // frame.
            body: () => {
                /** @type {Exp} */
                const loops = ['=>', 1, [['arg', 0]], ['?:', ['<', ['arg', 0], ['frame', 0]], call(['+', ['arg', 0], 1]), ['arg', 0]]]
                /** @type {Exp} */
                const helper = ['()', loops, [0]]
                assertStructurallySame(scoped(['=>', 1, [], helper]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 103] = *b\"($0)=>{let $1=0;while((()=>{const $2=$1;return $2<$0;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_12(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b556: Any = f64_any(0x0);","    '_loop10: while ({","        let _b557: Any = _b556.clone();","        Any::lt(_b557.clone(), Any::argument(_args, 0))","    }).view().to_boolean() { _b556 = _b556 + f64_any(0x3ff0000000000000); }","    let _b482: Any = _b556;","    _b482","} fjs_12 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
                assertStructurallySame(scoped(['=>', 1, [], ['[]', [helper]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 113] = *b\"($0)=>[(()=>{let $1=0;while((()=>{const $2=$1;return $2<$0;})()){const $3=$1;const $4=$3+1;$1=$4;}return $1;})()]\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_13(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { [{","    let mut _b615: Any = f64_any(0x0);","    '_loop10: while ({","        let _b616: Any = _b615.clone();","        Any::lt(_b616.clone(), Any::argument(_args, 0))","    }).view().to_boolean() { _b615 = _b615 + f64_any(0x3ff0000000000000); }","    let _b493: Any = _b615;","    _b493","}].to_array().to_any() } fjs_13 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
                assertStructurallySame(scoped(['=>', 1, [], ['[]', [helper, ['()', loops, [1]]]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 143] = *b\"($0)=>{const $1=($2)=>{let $3=$2;while((()=>{const $4=$3;return $4<$0;})()){const $5=$3;const $6=$5+1;$3=$6;}return $3;};return [$1(0),$1(1)];}\"; ascii(&UNITS) };","static LITERAL_1: StaticString = { static UNITS: [u8; 104] = *b\"($1)=>{let $2=$1;while((()=>{const $3=$2;return $3<$0;})()){const $4=$2;const $5=$4+1;$2=$5;}return $2;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_14(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _b10: Any = Function::function_with_text({ fn fjs_10(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","        let _frame = _self.frame();","        let mut _b678: Any = Any::argument(_args, 0);","        '_loop10: while ({","            let _b679: Any = _b678.clone();","            Any::lt(_b679.clone(), _frame.item(0))","        }).view().to_boolean() { _b678 = _b678 + f64_any(0x3ff0000000000000); }","        let _b504: Any = _b678;","        _b504","    } fjs_10 }, 1, [Any::argument(_args, 0)], Some(String::from_static(&LITERAL_1))).to_any();","    [_b10.view().call_args(Values::new(&[f64_any(0x0).view()])), _b10.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))].to_array().to_any()","} fjs_14 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            },
            // A function a function captures and calls once is its body in
            // that function, which answers with the text it had.
            captured: () => {
                assertStructurallySame(scoped(['=>', 1, [['=>', 1, [], ['+', ['arg', 0], 1]]], ['()', ['frame', 0], [['arg', 0]]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 12] = *b\"($1)=>$0($1)\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_6(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::argument(_args, 0) + f64_any(0x3ff0000000000000) } fjs_6 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            },
            // An inner loop reads the outer round's current value where it
            // stands; prepared identities keep their bindings distinct.
            nested: () => {
                /** @type {Exp} */
                const inner = ['=>', 1, [['arg', 0]], ['?:', ['<', ['arg', 0], ['+', ['frame', 0], 1]], call(['+', ['arg', 0], 1]), ['arg', 0]]]
                assertStructurallySame(scoped(['()', loop(['<', ['arg', 0], 10], call(['()', inner, [['arg', 0]]])), [0]]), ["let mut _b1122: Any = f64_any(0x0);","'_loop20: while ({","    let _b1123: Any = _b1122.clone();","    Any::lt(_b1123.clone(), f64_any(0x4024000000000000))","}).view().to_boolean() {","    let _b1120: Any = _b1122.clone();","    let _b1127: Any = {","        let mut _b1124: Any = _b1120.clone();","        '_loop14: while ({","            let _b1125: Any = _b1124.clone();","            Any::lt(_b1125.clone(), _b1120.clone() + f64_any(0x3ff0000000000000))","        }).view().to_boolean() { _b1124 = _b1124 + f64_any(0x3ff0000000000000); }","        let _b797: Any = _b1124;","        _b797","    };","    _b1122 = _b1127;","}","let _b1121: Any = _b1122;","_b1121"])
                // and in the round of a loop held as a value
                assertStructurallySame(scoped(loop(['<', ['arg', 0], 10], call(['()', inner, [['arg', 0]]]))), ["static LITERAL_0: StaticString = { static UNITS: [u8; 208] = *b\"($0)=>{let $1=$0;while((()=>{const $2=$1;return $2<10;})()){const $3=$1;const $4=(()=>{let $5=$3;while((()=>{const $6=$5;return $6<$3+1;})()){const $7=$5;const $8=$7+1;$5=$8;}return $5;})();$1=$4;}return $1;}\"; ascii(&UNITS) };","{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_20(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let mut _b1103: Any = Any::argument(_args, 0);","    '_loop20: while ({","        let _b1104: Any = _b1103.clone();","        Any::lt(_b1104.clone(), f64_any(0x4024000000000000))","    }).view().to_boolean() {","        let _b1099: Any = _b1103.clone();","        let _b1108: Any = {","            let mut _b1105: Any = _b1099.clone();","            '_loop14: while ({","                let _b1106: Any = _b1105.clone();","                Any::lt(_b1106.clone(), _b1099.clone() + f64_any(0x3ff0000000000000))","            }).view().to_boolean() { _b1105 = _b1105 + f64_any(0x3ff0000000000000); }","            let _b782: Any = _b1105;","            _b782","        };","        _b1103 = _b1108;","    }","    let _b1100: Any = _b1103;","    _b1100","} fjs_20 }, length: 1, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
            },
            // A function that reads an argument past its one parameter is
            // no loop over that parameter, and stays a function where it
            // is called. A transition to the current value needs no
            // assignment or mut.
            arguments: () => {
                assert(scoped(['()', ['=>', 1, [], ['?:', ['arg', 1], call(['arg', 1]), ['arg', 0]]], [1]]).some(line => line.includes('StaticFunction {')))
                assertStructurallySame(scoped(['()', loop(true, [',', [['+', 1, 2], call(['arg', 0])]]), [1]]), ["let _b402: Any = f64_any(0x3ff0000000000000);","'_loop7: while ({","    let _b403: ViewAny<'_> = _b402.view();","    true.to_any()","}).view().to_boolean() {","    let _b314: ViewAny<'_> = _b402.view();","    let _b401: Any = f64_any(0x3ff0000000000000) + f64_any(0x4000000000000000);","}","let _b315: Any = _b402;","_b315"])
            },
            // A function that stays one is constructed the same way whatever
            // keeps it: another argument count, a spread, a second use, a
            // rest parameter, and a guarded position for its calls. One
            // called once with its own arguments is no function in any
            // position.
            closure: () => {
                /** @type {Exp} */
                const held = counting
                /** @type {(found: boolean, cases: readonly Exp[]) => void} */
                const functions = (found, cases) => {
                    for (const e of cases) { assertEq(scoped(e).some(line => line.includes('StaticFunction {')), found, e) }
                }
                functions(true, [
                    ['()', counting, [1, 2]],
                    ['()', counting, []],
                    ['()', counting, [['...', ['[]', []]]]],
                    ['[]', [held, ['()', held, [1]]]],
                    ['()', ['=>', 1, [], ['?:', ['rest'], call(1), ['arg', 0]]], [1]],
                    ['&&', true, twice],
                    [',', [twice, 1]],
                ])
                functions(false, [
                    ['()', ['=>', 1, [], ['arg', 0]], [1]],
                    ['&&', true, ['()', counting, [1]]],
                    [',', [['()', counting, [1]], 1]],
                ])
                const emitted = printed(twice)
                assert(emitted.includes('Function::static_function(') && emitted.includes('.call_args(Values::new('))
            },
        },
        /**
         * General tail loops keep shared containers inside the iteration,
         * once per invocation. The established scalar template keeps its
         * spelling, including shared operations in the test and round.
         * Missing, extra and spread arguments use that same loop.
         * Rest gets fresh invocation state; established call-result reads stay calls.
         */
        recursion: () => {
            /** @type {Exp} */
            const empty = ['=>', 0, [], ['()', ['self'], []]]
            assertStructurallySame(usedBy(empty), { vm: ['Function', 'StaticFunction', 'StaticString', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: [] })
            assertStructurallySame(scoped(empty), ["static LITERAL_0: StaticString = { static UNITS: [u8; 34] = *b\"()=>{L0:while(true){continue L0;}}\"; ascii(&UNITS) };","static FUNCTION_2: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { '_loop2: loop { continue '_loop2; } } fjs_2 }, length: 0, text: Some(&LITERAL_0) };","let _b2: Any = Function::from_static(&FUNCTION_2).to_any();","_b2"])
            /** @type {Exp} */
            const minted = ['[]', [['arg', 0]]]
            assertStructurallySame(scoped(loop(['.', minted, 0], call(['.', minted, 'length']))), ["static LITERAL_0: StaticString = { static UNITS: [u8; 192] = *b\"($0)=>{const $1=$0;let $2=$1;let $3=undefined;L0:while(true){const $4=$2;const $5=[$4];if($5[0]){const $6=$5.length;$2=$6;continue L0;}else{const $7=$4;$3=$7;break L0;}}const $8=$3;return $8;}\"; ascii(&UNITS) };","use nanvm_lib::vm::known_strings::LENGTH as LITERAL_1;","static FUNCTION_8: StaticFunction = StaticFunction { code: { fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _b397: ViewAny<'_> = Any::view_argument(_args, 0);","    let mut _b398: Any = _b397.to_any();","    let mut _b399: Any = Nullish::Undefined.to_any();","    '_loop8: loop {","        let _b337: Any = _b398.clone();","        let _b1: Any = [_b337.clone()].to_array().to_any();","        if _b1.view().dot(Index::Element(0)).to_boolean() {","            let _b400: ViewAny<'_> = _b1.view().dot(Index::String(&LITERAL_1));","            _b398 = _b400.to_any();","            continue '_loop8;","        } else {","            let _b401: ViewAny<'_> = _b337.view();","            _b399 = _b401.to_any();","            break '_loop8;","        }","    }","    let _b356: Any = _b399;","    _b356","} fjs_8 }, length: 1, text: Some(&LITERAL_0) };","let _b8: Any = Function::from_static(&FUNCTION_8).to_any();","_b8"])
            /** @type {Exp} */
            const n = ['+', ['arg', 0], 1]
            assertStructurallySame(scoped(loop(['<', n, 10], call(n))).slice(2, 8), ["    let mut _b310: Any = Any::argument(_args, 0);","    '_loop7: while ({","        let _b311: Any = _b310.clone();","        Any::lt(_b311.clone() + f64_any(0x3ff0000000000000), f64_any(0x4024000000000000))","    }).view().to_boolean() { _b310 = _b310 + f64_any(0x3ff0000000000000); }","    let _b307: Any = _b310;"])
            /** @type {Exp} */
            const c = call(1)
            // A required prefix, arbitrary base and unconditional tail
            // are terminal regions even outside the old scalar template.
            /** @type {readonly Exp[]} */
            const general = [
                ['=>', 1, [], [',', [['+', 1, 2], ['?:', true, c, ['arg', 0]]]]],
                ['=>', 1, [], ['?:', true, c, 1]],
                ['=>', 1, [], c],
                ['=>', 2, [], ['?:', true, c, ['arg', 0]]],
                loop(true, ['()', ['self'], [1, 2]]),
                loop(true, ['()', ['self'], [['...', ['[]', []]]]]),
                loop(['rest'], c),
            ]
            for (const e of general) {
                const lines = scoped(e)
                assert(lines.some(line => line.endsWith('loop {') || line.includes(': while ')), e)
                assert(!lines.some(line => line.includes('_self.keep()')), e)
            }
            /** @type {readonly Exp[]} */
            const recursive = [
                // A call already evaluated into a shared binding is
                // a result read rather than a terminal evaluation.
                loop(true, [',', [c, c]]),
            ]
            for (const e of recursive) {
                const lines = scoped(e)
                assert(!lines.some(line => line.endsWith('loop {')), e)
                assert(lines.some(line => line.includes('Function::from_static(_descriptor).to_any().view().call_args(')), e)
            }
            /** @type {readonly Exp[]} */
            const otherCalls = [
                ['=>', 1, [], 1],
                loop(true, ['()', ['arg', 0], [1]]),
                loop(true, ['()', 1, [1]]),
            ]
            for (const e of otherCalls) { assert(!scoped(e).some(line => line.endsWith('loop {')), e) }
            // Scalar loops still retain the function owner for surviving
            // self reads in a condition, argument value or closure capture.
            /** @type {readonly Exp[]} */
            const survivingSelf = [
                loop(['()', ['self'], [1]], c),
                loop(true, call(['self'])),
                loop(true, call(['=>', 0, [['self']], 1])),
            ]
            for (const e of survivingSelf) {
                const lines = scoped(e)
                assert(lines.some(line => line.includes(': while ')), e)
                assert(lines.some(line => line.includes('Function::from_static(_descriptor)')), e)
            }
        },
    },
    /**
     * Every name a scope's text spells is reported, recorded where the
     * printer spells it, and only those: a string literal spelling a name
     * is data, and `Any` and a function's bound are no scope's to report.
     */
    uses: {
        literal: () => {
            assertStructurallySame(usedBy(['typeof', 'Nullish::Null.to_any()']), { vm: ['StaticString', 'String', 'ToAny', 'ascii'], unstable: [] })
        },
        primitives: () => {
            assertStructurallySame(usedBy(['[]', [null, true, 1, 'a', '\ud800', 2n, 2n ** 64n]]), { vm: ['Array', 'Nullish', 'StaticAny', 'StaticArray', 'StaticBigInt', 'StaticString', 'ToAny', 'ascii', 'bigint', 'utf16'], unstable: [] })
        },
        containers: () => {
            assertStructurallySame(usedBy(['[]', [['[]', []], ['{}', []], ['undefined']]]), { vm: ['Array', 'Nullish', 'StaticAny', 'StaticArray', 'StaticObject', 'ToAny'], unstable: [] })
            assertStructurallySame(usedBy(['{}', [[':', 'a', 1], [':', '\ud800', 2]]]), { vm: ['Object', 'StaticAny', 'StaticObject', 'StaticString', 'ToAny', 'ascii', 'utf16'], unstable: [] })
        },
        spreads: () => {
            assertStructurallySame(usedBy(['[]', [1, ['...', ['args']]]]), {
                vm: ['ToAny'],
                unstable: ['f64_any', 'spread_array', 'spread_item', 'value_item'],
            })
            assertStructurallySame(usedBy(['()', ['args'], [['...', ['args']]]]), {"vm":["ToAny"],"unstable":["spread_array","spread_item"]})
            assertStructurallySame(usedBy(['{}', [[':', 'a', 1], ['...', ['args']]]]), {
                vm: ['StaticString', 'String', 'ToAny', 'ascii'],
                unstable: ['f64_any', 'property_item', 'spread_entries', 'spread_object'],
            })
        },
        operators: () => {
            assertStructurallySame(usedBy(['===', ['String', 1], ['!==', 1, 2]]), {
                vm: ['ToAny'],
                unstable: ['f64_any', 'strict_eq', 'strict_ne'],
            })
            assertStructurallySame(usedBy(['.', ['undefined'], 0]), { vm: ['Index', 'Nullish', 'ToAny'], unstable: [] })
        },
        functions: () => {
            assertStructurallySame(usedBy(['=>', 0, [], 'a']), { vm: ['Function', 'StaticFunction', 'StaticString', 'String', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: [] })
            assertStructurallySame(usedBy(['=>', 0, [], ['undefined']]), { vm: ['Function', 'Nullish', 'StaticFunction', 'StaticString', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: [] })
            assertStructurallySame(usedBy(['=>', 0, [1], ['frame', 0]]), { vm: ['Function', 'StaticFunction', 'StaticString', 'ToAny', 'Values', 'ViewFunction', 'ascii'], unstable: ['f64_any'] })
            assertStructurallySame(usedBy(['=>', 1, [], ['[]', [['arg', 0], ['rest']]]]), { vm: ['Function', 'StaticFunction', 'StaticString', 'ToAny', 'ToArray', 'Values', 'ViewFunction', 'ascii'], unstable: [] })
        },
    },
    // Each kind the printer says it marks, where it spells one.
    markedKinds: () => {
        /** @type {(e: Exp) => unknown} */
        const runs = e => unwrap(fromTagged(unwrap(expExprTagged([])(e)))).filter(([, kind]) => kind !== undefined)
        assertStructurallySame(runs(true), [['true', 'literal']])
        assertStructurallySame(runs(1), [['0x3ff0000000000000', 'number']])
        assertStructurallySame(runs('a'), [['"a"', 'string']])
        assertStructurallySame(runs(2n), [['2', 'number']])
        // a bigint past `i64`: the sign is a literal, each word a number
        assertStructurallySame(runs(2n ** 63n), [['false', 'literal'], ['0x8000000000000000', 'number']])
        assertStructurallySame(runs(-(2n ** 64n)), [['true', 'literal'], ['0x0000000000000000', 'number'], ['0x0000000000000001', 'number']])
        // a string no `&str` holds: each unit a number
        assertStructurallySame(runs('\ud800'), [['55296', 'number']])
        // a discarded operand is bound by a `let`
        assertStructurallySame(runs([',', [1, 2]]), [['let', 'keyword'], ['0x3ff0000000000000', 'number'], ['0x4000000000000000', 'number']])
        // a literal's unit count, an index read, a function's length and a
        // constant's item count are numbers too
        assertStructurallySame(unwrap(fromTagged(unwrap(scopeTagged(['=>', 1, [], ['arg', 0]])).lines.join('\n'))).filter(([, kind]) => kind === 'number'), [['8', 'number'], ['0', 'number'], ['1', 'number']])
        assertEq(toJson(unwrap(fromTagged(unwrap(scopeTagged(['=>', 0, [['[]', [1]]], ['frame', 0]])).lines.join('\n'))).filter(([, kind]) => kind === 'number').map(([text]) => text)), '["6","1","0x3ff0000000000000","0"]')
    },
    fixedAndRest: () => {
        const text = scoped(['=>', 3, [], ['[]', [['arg', 0], ['arg', 2], ['rest']]]]).join('\n')
        assert(text.includes('Any::argument(_args, 0)'))
        assert(text.includes('Any::argument(_args, 2)'))
        assert(text.includes('Any::rest(_args, 3).to_any()'))
        assert(text.includes('*b"($0,$1,$2,...$3)=>[$0,$2,$3]"') && text.includes('}, length: 3, text: Some(&LITERAL_0) };'))
    },
    /**
     * Common preparation supplies a scope over the caller's names.
     * An external binding is read directly, while an unbound nested operation
     * propagates failure where it executes.
     */
    preparedScopes: () => {
        /** @type {Exp} */
        const inner = ['*', 2, 3]
        const scope = scopeWith(plainPrinter)
        assertStructurallySame(unwrap(scope(['+', inner, 1])).lines, ["(f64_any(0x4000000000000000) * f64_any(0x4008000000000000)) + f64_any(0x3ff0000000000000)"])
        assertStructurallySame(unwrap(scope(['+', inner, 1], undefined, null, [[inner, 'x.clone()']])).lines, [
            'x.clone() + f64_any(0x3ff0000000000000)',
        ])
    },
    /**
     * A native scope prints a literal container, and a function of static
     * captures, as a block that declares its static. As the left operand of
     * an operator or the receiver of a method the block is parenthesized:
     * at the head of a statement Rust reads a bare block as a statement of
     * its own. A value outside a scope is built by calls.
     */
    inlineStaticOperand: () => {
        const scope = scopeWith(plainPrinter)
        /** @type {(root: Exp) => string} */
        const line = root => unwrap(scope(root)).lines.join('\n')
        assertEq(line(['+', ['[]', [1]], 1]),
            '({ static VALUE: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]); Array::from_static(&VALUE).to_any() }) + f64_any(0x3ff0000000000000)')
        assertEq(line(['+', ['{}', []], 1]),
            '({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }) + f64_any(0x3ff0000000000000)')
        assertEq(line(['+', ['=>', 0, [], 1], 1]),
            "({ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }) + f64_any(0x3ff0000000000000)")
        assertEq(line(['String', ['[]', [1]]]),
            '({ static VALUE: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]); Array::from_static(&VALUE).to_any() }).to_string().to_any()')
        assertEq(printed(['+', ['[]', [1]], 1]), '[f64_any(0x3ff0000000000000)].to_array().to_any() + f64_any(0x3ff0000000000000)')
    },
    /** Every primitive kind, as {@link printed} prints it standalone. */
    primitives: () => {
        assertEq(printed(null), 'Nullish::Null.to_any()')
        assertEq(printed(true), 'true.to_any()')
        assertEq(printed(false), 'false.to_any()')
        assertEq(printed(-0.3), 'f64_any(0xbfd3333333333333)')
        assertEq(printed('a'), 'string_any("a")')
        assertEq(printed(-1n), 'bigint_any(-1)')
        assertEq(printed(0n), 'bigint_any(0)')
        assertEq(printed(['undefined']), 'Nullish::Undefined.to_any()')
    },
    containers: () => {
        assertEq(printed(['[]', []]), 'Array::default().to_any()')
        assertEq(printed(['[]', [null]]), '[Nullish::Null.to_any()].to_array().to_any()')
        assertEq(printed(['{}', []]), 'Object::default().to_any()')
        assertEq(
            printed(['{}', [[':', 'k', null]]]),
            '[(string_key("k"), Nullish::Null.to_any())].to_object().to_any()')
    },
    /** Every operation node this printer knows, straight from the EDAG. */
    operations: () => {
        // the constructor is the `Constructor` variant it names, never an
        // operand: a string operand would print as `string_any("Array")`
        assertEq(printed(['instanceof', ['[]', []], 'Array']), 'Array::default().to_any().view().instanceof_(Constructor::Array)')
        assertEq(printed(['instanceof', 'Array', 'Array']), 'string_any("Array").view().instanceof_(Constructor::Array)')
        assertStructurallySame(usedBy(['instanceof', 'x', 'Array']), { vm: ['Constructor', 'StaticString', 'String', 'ToAny', 'ascii'], unstable: [] })
        assertEq(printed(['-', 1]), "<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000))")
        assertEq(printed(['+', 1]), 'Any::unary_plus(f64_any(0x3ff0000000000000))')
        assertEq(
            printed(['?:', true, 1, 2]),
            "if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { f64_any(0x4000000000000000) }")
        assertEq(printed(['=>', 0, [], ['undefined']]), "Function::static_function({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Nullish::Undefined.to_any() } fjs_1 }, 0, [], Some(\"()=>undefined\")).to_any()")
        assertEq(printed(['*', 1, 2]), 'f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000)')
    },
    /**
     * A caller's text for a function node, in place of the writer's, where
     * it gives one — the static runtime's built-ins — and the writer's
     * where it gives none, nested functions included.
     */
    givenText: () => {
        const given = /** @type {Exp} */ (['=>', 0, [], 1])
        /** @type {(root: Exp, text?: (e: Exp) => string | undefined) => string} */
        const whole = (root, text = undefined) => {
            const { statics, lines } = unwrap(scopeTagged(root, text))
            return [...statics, ...lines].map(untagged).join('\n')
        }
        const text = whole(['[]', [given, ['=>', 0, [], ['=>', 0, [], 2]]]], e => e === given ? 'function f() { [native code] }' : undefined)
        assert(text.includes('*b"function f() { [native code] }"'))
        assert(text.includes('*b"()=>()=>2"') && text.includes('*b"()=>2"'))
        assert(!whole(['[]', [given]]).includes('native code'))
    },
    /**
     * The `entry` helper as a value: the static function every function
     * is, its body `Any::entry` of its two fixed arguments, under the text
     * the writer gives the helper.
     */
    entry: () => {
        assertEq(printed(['entry']), "Function::static_function({ fn entry(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::entry(Any::argument(_args, 0), Any::argument(_args, 1)) } entry }, 2, [], Some(\"($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}\")).to_any()")
        assertEq(printed(['()', ['entry'], [1, 2]]), "{\n    let _b0: Any = Function::static_function({ fn entry(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::entry(Any::argument(_args, 0), Any::argument(_args, 1)) } entry }, 2, [], Some(\"($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}\")).to_any();\n    _b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view(), f64_any(0x4000000000000000).view()]))\n}")
        // `hasEntry` the same, its `bool` made an `Any`
        assertEq(printed(['hasEntry']), "Function::static_function({ fn has_entry(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::has_entry(Any::argument(_args, 0), Any::argument(_args, 1)).to_any() } has_entry }, 2, [], Some(\"($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable===true;}\")).to_any()")
        // the empty reference map is NaNVM's own native map, a value as
        // `entry` is, needing no runtime
        assert(printed(['refMap']).startsWith('ref_map(Some("(()=>{const $0=($1,$2)=>{'))
        assertEq(needsRuntime(['refMap']), false)
        assertEq(needsRuntime(['structEq']), true)
        // an intrinsic: the closure answering the member call of the name
        // on its first argument with the rest, the library's call step
        assertEq(printed(['charCodeAt']), "Function::static_function({ fn char_code_at(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::known_dot(Any::argument(_args, 0), &member_functions::CHAR_CODE_AT).end_call(|| [Any::argument(_args, 1)]) } char_code_at }, 2, [], Some(\"($0,$1)=>$0.charCodeAt($1)\")).to_any()")
        assertEq(printed(['slice']), "Function::static_function({ fn slice(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::known_dot(Any::argument(_args, 0), &member_functions::SLICE).end_call(|| [Any::argument(_args, 1), Any::argument(_args, 2)]) } slice }, 3, [], Some(\"($0,$1,$2)=>$0.slice($1,$2)\")).to_any()")
    },
    /**
     * A shared operation established inside a lazy region — read eagerly
     * there, in a condition, and again as an arm of that condition — is a
     * temporary of the region's block, bound once before the condition
     * as the `const` it lowers from is, and the arm answers it by name;
     * a region nested in that one reads the same binding and binds nothing
     * again. At the scope's own level the same shape binds the same way.
     * A body's early return leaves this shape: everything after the
     * return is one arm, and a `const` after it is established inside.
     */
    sharedInRegion: () => {
        /** @type {Exp} */
        const x = ['-', 5, 2]
        assertStructurallySame(scoped(['?:', true, ['?:', ['<', x, 1], x, 2], 3]), ["if true.to_any().view().to_boolean() {","    let _b0: Any = f64_any(0x4014000000000000) - f64_any(0x4000000000000000);","    if Any::lt(_b0.clone(), f64_any(0x3ff0000000000000)).view().to_boolean() { _b0.clone() } else { f64_any(0x4000000000000000) }","} else { f64_any(0x4008000000000000) }"])
        /** @type {Exp} */
        const y = ['-', 7, 1]
        assertStructurallySame(scoped(['?:', true, ['?:', ['<', y, 1], ['?:', ['>', y, 0], y, 4], 2], 3]), ["if true.to_any().view().to_boolean() {","    let _b0: Any = f64_any(0x401c000000000000) - f64_any(0x3ff0000000000000);","    if Any::lt(_b0.clone(), f64_any(0x3ff0000000000000)).view().to_boolean() { if Any::gt(_b0.clone(), f64_any(0x0)).view().to_boolean() { _b0.clone() } else { f64_any(0x4010000000000000) } } else { f64_any(0x4000000000000000) }","} else { f64_any(0x4008000000000000) }"])
        /** @type {Exp} */
        const z = ['-', 9, 1]
        assertStructurallySame(scoped(['?:', ['<', z, 1], z, 2]), ["let _b0: Any = f64_any(0x4022000000000000) - f64_any(0x3ff0000000000000);","if Any::lt(_b0.clone(), f64_any(0x3ff0000000000000)).view().to_boolean() { _b0.clone() } else { f64_any(0x4000000000000000) }"])
    },
    /**
     * A static function as a value — `Object.is` — is read from the
     * runtime value by its path, `static_read(runtime.view(), "Object.is")`,
     * the one closure the value holds, so every read is the same
     * function. Shared reads use a single temporary.
     */
    objectIs: () => {
        assertEq(printed(['Object.is']), "static_read(runtime.view(), \"Object.is\")")
        assertStructurallySame(scoped(['()', ['Object.is'], [1, 2]]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;','static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };','let _b0: Any = static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1));','_b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view(), f64_any(0x4000000000000000).view()]))'])
        /** @type {Exp} */
        const is = ['Object.is']
        assertStructurallySame(scoped(['[]', [is, is]]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;','static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };','let _b0: Any = static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1));','[_b0.clone(), _b0.clone()].to_array().to_any()'])
        assertStructurallySame(usedBy(['()', ['Object.is'], [1, 2]]), { vm: ['StaticString', 'String', 'Values', 'ascii'], unstable: ['f64_any', 'static_read_keys'] })
        assertStructurallySame(scoped(['Object.is']), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;', 'static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };', 'static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1))'])
        // a function reading a static holds the runtime in its frame, one
        // slot after its own, and reads the static through it
        assertStructurallySame(scoped(['=>', 0, [], ['Object.is']]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 13] = *b\"()=>Object.is\"; ascii(&UNITS) };","use nanvm_lib::vm::known_strings::STATIC as LITERAL_1;","static LITERAL_2: StaticString = { static UNITS: [u8; 9] = *b\"Object.is\"; ascii(&UNITS) };","Function::function_with_text({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _frame = _self.frame();","    static_read_keys(_frame.view(0), String::from_static(&LITERAL_1), String::from_static(&LITERAL_2))","} fjs_1 }, 0, [runtime.clone()], Some(String::from_static(&LITERAL_0))).to_any()"])
        assertStructurallySame(scoped(['&&', true, ['Object.is']]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;', 'static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };', 'Any::logical_and(true.to_any(), || static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1)))'])
        // a thunk's answer is the static's read where the scope binds
        // nothing, or binds other temporaries; a shared static bound before
        // the thunk is read once, and the thunk answers the temporary
        assertStructurallySame(scoped(['&&', ['Object.is'], ['&&', true, ['Number.isNaN']]]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;', 'static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };', 'static LITERAL_2: StaticString = { static UNITS: [u8; 12] = *b"Number.isNaN"; ascii(&UNITS) };', 'Any::logical_and(static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1)), || Any::logical_and(true.to_any(), || static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_2))))'])
        assertStructurallySame(scoped(['&&', is, ['&&', true, is]]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;','static LITERAL_1: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };','let _b0: Any = static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1));','Any::logical_and(_b0.clone(), || Any::logical_and(true.to_any(), || _b0.clone()))'])
        // with no runtime in scope, the runtime module's own, a static is
        // refused, and a member call with it: the core may not use what it
        // defines. The one native static the core lists as itself,
        // `Object.entries`, is the closure over `Any::entries`, under the
        // built-in's text.
        assertStructurallySame(printedWithout(['Object.is']), ['error', ['a static function read with no runtime in scope; the core may not use what it defines', 'Object.is']])
        assertStructurallySame(printedWithout(['.', ['{}', []], 'b', ['|()', []]]), ['error', ['a member call with no runtime in scope; the core may not use what it defines', ['|()', []]]])
        assertStructurallySame(printedWithout(['Object.entries']), ok("Function::static_function({ fn object_entries(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::entries(Any::argument(_args, 0)) } object_entries }, 1, [], Some(\"function entries() { [native code] }\")).to_any()"))
        // every static is its accessor, named as Rust spells the name
        assertEq(printed(['Number.isSafeInteger']), "static_read(runtime.view(), \"Number.isSafeInteger\")")
        assertStructurallySame(scoped(['()', ['Number.isInteger'], [1]]), ['use nanvm_lib::vm::known_strings::STATIC as LITERAL_0;','static LITERAL_1: StaticString = { static UNITS: [u8; 16] = *b"Number.isInteger"; ascii(&UNITS) };','let _b0: Any = static_read_keys(runtime.view(), String::from_static(&LITERAL_0), String::from_static(&LITERAL_1));','_b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))'])
    },
    /** A module scope and each nested body construct their own functions. */
    undefinedFunction: () => {
        assertStructurallySame(scoped(['=>', 0, [], ['undefined']]), [
            'static LITERAL_0: StaticString = { static UNITS: [u8; 13] = *b"()=>undefined"; ascii(&UNITS) };',
            "{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Nullish::Undefined.to_any() } fjs_1 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }",
        ])
        assertStructurallySame(scoped(['=>', 0, [], ['=>', 0, [], ['undefined']]]), [
            'static LITERAL_0: StaticString = { static UNITS: [u8; 17] = *b"()=>()=>undefined"; ascii(&UNITS) };',
            'static LITERAL_1: StaticString = { static UNITS: [u8; 13] = *b"()=>undefined"; ascii(&UNITS) };',
            "{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Function::function_with_text({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Nullish::Undefined.to_any() } fjs_1 }, 0, [], Some(String::from_static(&LITERAL_1))).to_any() } fjs_2 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }",
        ])
    },
    /**
     * Canonical conditional regions become Rust `if` expressions.
     * Only the selected region evaluates its nested operations,
     * including those inside returned containers.
     */
    lazy: () => {
        assertEq(
            printed(['&&', false, 1]),
            "Any::logical_and(false.to_any(), || f64_any(0x3ff0000000000000))")
        assertEq(
            printed(['||', true, 1]),
            "Any::logical_or(true.to_any(), || f64_any(0x3ff0000000000000))")
        assertEq(
            printed(['??', null, 1]),
            "Any::nullish_coalescing(Nullish::Null.to_any(), || f64_any(0x3ff0000000000000))")
        // `false && (1n / 0n)`: the throwing operation stays inside the
        // unselected branch, whether the statement is bare or propagating.
        assertEq(
            printed(['&&', false, ['/', 1n, 0n]]),
            "Any::logical_and(false.to_any(), || bigint_any(1) / bigint_any(0))")
        // The right operand is a thunk the method establishes only where
        // the left operand does not decide the result.
        assertStructurallySame(
            scoped(['&&', false, ['/', 1n, 0n]]),
            ["static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };","static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };","Any::logical_and(false.to_any(), || BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any())"])
        // Nested expressions propagate failure only inside their branch,
        // whether that branch returns an operation or a container.
        const nestedRegion = '(f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000)) * f64_any(0x4008000000000000)'
        assertEq(
            printed(['&&', false, ['*', ['*', 1, 2], 3]]),
            `Any::logical_and(false.to_any(), || ${nestedRegion})`)
        assertStructurallySame(
            scoped(['&&', false, ['*', ['*', 1, 2], 3]]),
            ["Any::logical_and(false.to_any(), || (f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000)) * f64_any(0x4008000000000000))"])
        const arrayRegion = '[bigint_any(1) / bigint_any(0)].to_array().to_any()'
        assertEq(
            printed(['&&', false, ['[]', [['/', 1n, 0n]]]]),
            `Any::logical_and(false.to_any(), || ${arrayRegion})`)
        assertStructurallySame(
            scoped(['&&', false, ['[]', [['/', 1n, 0n]]]]),
            ["static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };","static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };","Any::logical_and(false.to_any(), || [BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any()].to_array().to_any())"])
        // A `.` read is an operation too, and a container is a value.
        assertStructurallySame(
            scoped(['||', true, ['.', ['{}', []], 'a']]),
            ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','Any::logical_or(true.to_any(), || ({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end())'])
        assertEq(
            printed(['||', true, ['[]', [['-', 1]]]]),
            "Any::logical_or(true.to_any(), || [<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000))].to_array().to_any())")
        // Each conditional arm keeps its own scope, including
        // another conditional nested inside that arm.
        assertStructurallySame(
            scoped(['?:', true, 1, ['/', 1n, 0n]]),
            ["static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };","static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };","if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any() }"])
        // A throw panics in the selected arm or at the root.
        assertStructurallySame(
            scoped(['?:', true, 1, ['throw', 2]]),
            ["if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { Any::throw(f64_any(0x4000000000000000)) }"])
        // The thrown value is evaluated before constructing the failure.
        assertStructurallySame(scoped(['throw', ['[]', [1]]]), ['Any::throw({ static VALUE: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]); Array::from_static(&VALUE).to_any() })'])
        assertEq(
            printed(['?:', ['&&', true, false], ['||', false, 1], 2]),
            "if Any::logical_and(true.to_any(), || false.to_any()).view().to_boolean() { Any::logical_or(false.to_any(), || f64_any(0x3ff0000000000000)) } else { f64_any(0x4000000000000000) }")
        assertStructurallySame(
            scoped(['?:', ['&&', true, false], ['||', false, ['[]', [['-', 1]]]], 2]),
            ["if Any::logical_and(true.to_any(), || false.to_any()).view().to_boolean() { Any::logical_or(false.to_any(), || [<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000))].to_array().to_any()) } else { f64_any(0x4000000000000000) }"])
        // The first operand is eager, and composed where its rendering
        // would otherwise re-associate — exactly as an eager operator's.
        assertEq(
            printed(['&&', ['*', 1, 2], 3]),
            "Any::logical_and(f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000), || f64_any(0x4008000000000000))")
        assertStructurallySame(
            scoped(['&&', ['*', 1, 2], 3]),
            ["Any::logical_and(f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000), || f64_any(0x4008000000000000))"])
    },
    /** A composed operand keeps its parentheses; an atomic one does not. */
    nesting: () => {
        assertEq(
            printed(['*', 1, ['*', 2, 3]]),
            "f64_any(0x3ff0000000000000) * (f64_any(0x4000000000000000) * f64_any(0x4008000000000000))")
        assertEq(printed(['-', ['undefined']]), "<Any as core::ops::Neg>::neg(Nullish::Undefined.to_any())")
    },
    /**
     * Property access — new relative to the operator-test printer, whose
     * corpus has no receivers to index.
     */
    dot: () => {
        assertEq(
            printed(['.', ['{}', [[':', 'a', 1]]], 'a']),
            '[(string_key("a"), f64_any(0x3ff0000000000000))].to_object().to_any().view().dot_key(string_any("a")).end()')
        // Atomic as an operand: the call binds tighter than any infix
        // operator, so no parentheses are needed around it.
        assertEq(
            printed(['-', ['.', ['{}', []], 'b']]),
            "<Any as core::ops::Neg>::neg(Object::default().to_any().view().dot_key(string_any(\"b\")).end())")
    },
    /**
     * `Any::dot` reads an array, a string, a boolean, a number, and
     * a bigint receiver correctly — a `length` among what it reads, which
     * `Any::entry`, the helper's read, never answers — so a base this
     * printer can prove is one of
     * these prints the call rather than refusing it: `[1].length`, `"ab"[0]`,
     * `true.x` (`undefined`, since a boolean has no own properties at all)
     * are accepted, per `spec/README.md`'s Property Access.
     */
    dotOnNonObjectLiteral: () => {
        assertEq(
            printed(['.', ['[]', [1]], 'length']),
            '[f64_any(0x3ff0000000000000)].to_array().to_any().view().dot_key(string_any("length")).end()')
        assertEq(
            printed(['.', 'ab', '0']),
            'string_any("ab").view().dot_key(string_any("0")).end()')
        assertEq(
            printed(['.', true, 'x']),
            'true.to_any().view().dot_key(string_any("x")).end()')
        assertEq(
            printed(['.', 5, 'x']),
            'f64_any(0x4014000000000000).view().dot_key(string_any("x")).end()')
        assertEq(
            printed(['.', 5n, 'x']),
            'bigint_any(5).view().dot_key(string_any("x")).end()')
    },
    /** A literal `number` index prints the same way a numeric primitive does elsewhere in this file. */
    numericIndex: () => {
        assertEq(
            printed(['.', ['{}', []], 0]),
            'Object::default().to_any().view().dot_key(f64_any(0x0)).end()')
    },
    /**
     * A read on a nullish base prints as any read does: what it answers is
     * the VM's, a throw when the module runs, as JavaScript throws — the
     * `.rs` output writes a program and predicts nothing of it, where the
     * data outputs evaluate the module and report the throw as theirs.
     */
    nullishBase: () => {
        assertEq(printed(['.', null, 'a']), 'Nullish::Null.to_any().view().dot_key(string_any("a")).end()')
        assertEq(
            printed(['.', ['.', ['{}', []], 'missing'], 'x']),
            "Object::default().to_any().view().dot_key(string_any(\"missing\")).end().view().dot_key(string_any(\"x\")).end()")
        // A function's `length` is a number, and a read on a number is
        // `undefined`: `f.length.x` prints, as the VM answers it.
        assertEq(
            printed(['.', ['.', ['=>', 0, [], 1], 'length'], 'x']),
            "Function::static_function({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, 0, [], Some(\"()=>1\")).to_any().view().dot_key(string_any(\"length\")).end().view().dot_key(string_any(\"x\")).end()")
    },
    /**
     * `,` — new relative to the operator-test printer, whose corpus has no
     * anchored, unreached roots. Every operand is established, in the order
     * `fjs/compiler/edag/module.f.js`'s `resolve` puts them in (imports, then
     * unreached `const`s, then the export), and the last one's value is the
     * whole node's.
     */
    comma: () => {
        assertEq(printed([',', [1, 2]]), "{\n    let _b34: Any = f64_any(0x3ff0000000000000);\n    f64_any(0x4000000000000000)\n}")
        assertEq(
            printed([',', [1, 2, 3]]),
            "{\n    let _b34: Any = f64_any(0x3ff0000000000000);\n    let _b35: Any = f64_any(0x4000000000000000);\n    f64_any(0x4008000000000000)\n}")
        // Atomic as an operand, the same as `.`: a brace-delimited block
        // needs no parentheses wherever it stands.
        assertEq(
            printed(['-', [',', [1, 2]]]),
            "<Any as core::ops::Neg>::neg({\n    let _b70: Any = f64_any(0x3ff0000000000000);\n    f64_any(0x4000000000000000)\n})")
    },
    /** A shared node prints once and clones at every later reference. */
    sharing: () => {
        /** @type {Exp} */
        const base = ['[]', []]
        const shared = /** @type {readonly (readonly [Exp, string])[]} */ ([[base, 'x.clone()']])
        assertEq(printedWith(shared)(base), 'x.clone()')
        assertEq(printedWith(shared)(['[]', [base]]), '[x.clone()].to_array().to_any()')
        // In a lazy position too: the binding is established before the
        // root, as a `const` is at its declaration, and the thunk clones it
        // — a shared operation included, which is its binding there, not
        // the operation.
        assertEq(
            printedWith(shared)(['??', null, base]),
            "Any::nullish_coalescing(Nullish::Null.to_any(), || x.clone())")
        /** @type {Exp} */
        const op = ['*', 1, 2]
        assertEq(
            printedWith([[op, 'y.clone()']])(['??', null, op]),
            "Any::nullish_coalescing(Nullish::Null.to_any(), || y.clone())")
        // A bound operation is its name as an operand too, atomic as
        // written, where the operation would be composed.
        assertEq(printedWith([[op, 'y.clone()']])(['-', op]), "<Any as core::ops::Neg>::neg(y.clone())")
        assertEq(printed(['-', op]), "<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000))")
        // A node inside a lazy operand is a temporary of the thunk's block
        // in the bare mode too, over the bindings around it.
        assertEq(
            printedWith(shared)(['??', null, ['[]', [base, ['-', base]]]]),
            "Any::nullish_coalescing(Nullish::Null.to_any(), || [x.clone(), <Any as core::ops::Neg>::neg(x.clone())].to_array().to_any())")
        // A node reached eagerly and lazily prints where it stands in the
        // bare mode, in the thunk too — a comma as its block expression.
        /** @type {Exp} */
        const comma = [',', [1, 2]]
        assertEq(
            printed(['[]', [comma, ['&&', true, comma]]]),
            "{\n    let _b0: Any = {\n        let _b108: Any = f64_any(0x3ff0000000000000);\n        f64_any(0x4000000000000000)\n    };\n    [_b0.clone(), Any::logical_and(true.to_any(), || _b0.clone())].to_array().to_any()\n}")
    },
    /**
     * The lines of a prepared scope preserve shared identity, lazy evaluation
     * and abrupt completion. The root supplies the enclosing function's
     * value. Preparation supplies required and memoized declarations.
     */
    scope: {
        /** A shared atom is a temporary, cloned at each reference. */
        statements: () => {
            /** @type {Exp} */
            const x = ['[]', []]
            assertStructurallySame(scoped(['[]', [x, x]]), ['static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','{ static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }'])
        },
        operationRoot: () => {
            assertStructurallySame(
                scoped(['.', ['{}', []], 'a']),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };', '({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end()'])
        },
        /**
         * Unshared values remain expressions, including nested containers
         * and operations; shared values receive explicit prepared bindings.
         */
        temporaries: () => {
            assertStructurallySame(
                scoped(['[]', [['*', 1, 2], ['{}', [[':', 'k', ['[]', [1]]]]], ['[]', []], ['undefined'], null]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"k"; ascii(&UNITS) };','[f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000), { static VALUE: StaticObject<1> = { static ITEM_0: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]); StaticObject::new([(&LITERAL_0, StaticAny::array(&ITEM_0))]) }; Object::from_static(&VALUE).to_any() }, { static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }, Nullish::Undefined.to_any(), Nullish::Null.to_any()].to_array().to_any()'])
        },
        /**
         * Nested operations preserve their grouping. A literal root and an
         * operation root both return a value directly.
         */
        operations: () => {
            assertStructurallySame(scoped(['*', 1, 2]), ['f64_any(0x3ff0000000000000) * f64_any(0x4000000000000000)'])
            assertStructurallySame(scoped(['*', 1, ['*', 2, 3]]), ["f64_any(0x3ff0000000000000) * (f64_any(0x4000000000000000) * f64_any(0x4008000000000000))"])
            assertStructurallySame(scoped(['-', ['undefined']]), ["<Any as core::ops::Neg>::neg(Nullish::Undefined.to_any())"])
            assertStructurallySame(scoped(['.', ['.', ['{}', [[':', 'a', ['{}', []]]]], 'a'], 'b']), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };','({ static VALUE: StaticObject<1> = { static ITEM_0: StaticObject<0> = StaticObject::new([]); StaticObject::new([(&LITERAL_0, StaticAny::object(&ITEM_0))]) }; Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end().view().dot_index(Index::String(&LITERAL_1)).end()'])
            assertStructurallySame(scoped(['[]', [['()', ['args'], [1]]]]), ["let _b0: Any = args.clone().to_any();","[_b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))].to_array().to_any()"])
            assertStructurallySame(scoped(1), ['f64_any(0x3ff0000000000000)'])
        },
        /**
         * A comma root establishes its preceding operands in required
         * prepared bindings, then answers its last operand directly.
         */
        commaRoot: () => {
            assertStructurallySame(scoped([',', [['-', 1], ['[]', []], 2]]), ['let _b114: Any = <Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000));','static ARRAY_115: StaticArray<0> = StaticArray::new([]);','let _b115: Any = Array::from_static(&ARRAY_115).to_any();','f64_any(0x4000000000000000)'])
            assertStructurallySame(scoped([',', [['-', 1], ['*', 2, 3]]]), ["let _b112: Any = <Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000));","f64_any(0x4000000000000000) * f64_any(0x4008000000000000)"])
            // A last operand shared with a discarded one is a temporary,
            // and the comma answers its name.
            /** @type {Exp} */
            const c = ['[]', []]
            assertStructurallySame(scoped([',', [['[]', [c]], c]]), ['static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','static ARRAY_112: StaticArray<1> = StaticArray::new([StaticAny::array(&ARRAY_0)]);','let _b112: Any = Array::from_static(&ARRAY_112).to_any();','_b0.clone()'])
        },
        /**
         * A comma below the root becomes an expression block, establishing
         * its discarded operands before producing its last value.
         */
        commaTemporary: () => {
            assertStructurallySame(scoped(['.', [',', [['-', 1], ['{}', [[':', 'a', 1]]]]], 'a']), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','({','    let _b152: Any = <Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000));','    { static VALUE: StaticObject<1> = StaticObject::new([(&LITERAL_0, StaticAny::number(f64::from_bits(0x3ff0000000000000)))]); Object::from_static(&VALUE).to_any() }','}).view().dot_index(Index::String(&LITERAL_0)).end()'])
        },
        sharedOnlyThroughLazyOperands: () => {
            /** @type {Exp} */
            const c = ['[]', [1]]
            // two thunks reach it, and neither may bind it for the other
            assert(scoped(['[]', [['&&', true, c], ['&&', false, c]]]).some(line => line.includes('RefCell')))
            // it is the thunk, twice
            assert(scoped(['?:', true, c, c]).some(line => line.includes('RefCell')))
            // and one thunk reaches it only through its own lazy operands
            assert(scoped(['?:', true, 1, ['[]', [['&&', 1, c], ['&&', 2, c]]]]).some(line => line.includes('RefCell')))
        },
        /**
         * A shared node one thunk's root reaches eagerly, and nothing
         * outside that thunk reaches at all, binds in the thunk's block:
         * established exactly when the program establishes it, once. It
         * is the shape a `const` inside an arm lowers to, the arm's call
         * inlined — `true ? 1 : (() => { const c = [1]; return [c, c];
         * })()` — and nests as arms nest.
         */
        sharedOwnedByAThunk: () => {
            /** @type {Exp} */
            const c = ['[]', [1]]
            assertStructurallySame(scoped(['?:', true, 1, ['[]', [c, c]]]), ['if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else {','    static ARRAY_0: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]);','    let _b0: Any = Array::from_static(&ARRAY_0).to_any();','    { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }','}'])
            /** @type {Exp} */
            const d = ['[]', [2]]
            assertStructurallySame(scoped(['?:', true, 1, ['&&', 2, ['[]', [d, d]]]]), ['if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { Any::logical_and(f64_any(0x4000000000000000), || {','    static ARRAY_0: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x4000000000000000))]);','    let _b0: Any = Array::from_static(&ARRAY_0).to_any();','    { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }','}) }'])
            // one the scope's root reaches eagerly as well is the scope's
            // temporary, as ever
            assertStructurallySame(scoped(['[]', [c, ['?:', true, 1, ['[]', [c, c]]]]]), ['static ARRAY_0: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','[_b0.clone(), if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() } }].to_array().to_any()'])
        },
        /**
         * Invocation inputs are already established, so lazy references
         * clone them directly. A container shared within one selected arm
         * is bound inside that arm and retains one identity there.
         */
        sharedAtomOnlyThroughLazyOperands: () => {
            /** @type {Exp} */
            const args = ['args']
            assertStructurallySame(scoped(['?:', true, args, args]), ["if true.to_any().view().to_boolean() { args.clone().to_any() } else { args.clone().to_any() }"])
            assertStructurallySame(scoped(['?:', true, ['[]', [args]], ['[]', [args]]]), ["if true.to_any().view().to_boolean() { [args.clone().to_any()].to_array().to_any() } else { [args.clone().to_any()].to_array().to_any() }"])
            assertStructurallySame(scoped(['||', ['&&', true, args], args]), ["Any::logical_or(Any::logical_and(true.to_any(), || args.clone().to_any()), || args.clone().to_any())"])
            /** @type {Exp} */
            const c = ['[]', []]
            assertStructurallySame(scoped(['?:', true, 1, ['[]', [c, c]]]), ['if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else {','    static ARRAY_0: StaticArray<0> = StaticArray::new([]);','    let _b0: Any = Array::from_static(&ARRAY_0).to_any();','    { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }','}'])
        },
        /**
         * An eager reach establishes the shared lazy operation once. Its
         * later guarded use reads that prepared binding; the operation's
         * own argument still remains lazy.
         */
        sharedLazyOperation: () => {
            /** @type {Exp} */
            const x = ['||', 1n, ['/', 1n, 0n]]
            assertStructurallySame(scoped([',', [x, ['&&', true, x]]]), ["static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };","static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };","let _b1: Any = Any::logical_or(BigInt::from_static(&LITERAL_0).to_any(), || BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any());","Any::logical_and(true.to_any(), || _b1.clone())"])
        },
        /** An empty sequence supplies undefined, including when nested. */
        emptyComma: () => {
            assertStructurallySame(scoped([',', []]), ['Nullish::Undefined.to_any()'])
            assertEq(scope(['[]', [[',', []]]])[0], "ok")
        },
    },
    /**
     * Functions: a `=>` node — the corpus's `() => undefined` aside — is a
     * closure, its body a scope of its
     * own; `['args']` is the closure's parameter as a value; a call is
     * `Any::call` over two values, an operation in either mode.
     */
    functions: {
        lengthLimit: () => {
            assertEq(printed(['=>', 16, [], 1]),
                "Function::static_function({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, 16, [], Some(\"($0,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)=>1\")).to_any()")
            for (const length of [17, 2 ** 32, Number.MAX_SAFE_INTEGER, 1e30]) {
                assertStructurallySame(nodeExpr(['=>', length, [], 1]),
                    ['error', ['a function length above 16', ['=>', length, [], 1]]])
            }
        },
        args: () => {
            assertEq(printed(['args']), 'args.clone().to_any()')
        },
        call: () => {
            /** @type {Exp} */
            const e = ['()', ['args'], [1]]
            assertEq(printed(e), "{\n    let _b0: Any = args.clone().to_any();\n    _b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))\n}")
            assertStructurallySame(scoped(e), ["let _b0: Any = args.clone().to_any();","_b0.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))"])
            // The arguments are a list by position, so a first item that
            // spells a tag is a string, eager or in a thunk.
            assertEq(
                printed(['()', ['args'], [',', 'args']]),
                "{\n    let _b0: Any = args.clone().to_any();\n    _b0.view().call_args(Values::new(&[string_any(\",\").view(), string_any(\"args\").view()]))\n}")
            assertStructurallySame(scoped(['?.()', ['undefined'], [',', 'args']]), ["use nanvm_lib::vm::known_strings::COMMA as LITERAL_0;","static LITERAL_1: StaticString = { static UNITS: [u8; 4] = *b\"args\"; ascii(&UNITS) };","Any::option_call(Nullish::Undefined.to_any(), || [String::from_static(&LITERAL_0).to_any(), String::from_static(&LITERAL_1).to_any()].to_array().to_any()).end()"])
        },
        /**
         * A body that reads its arguments names the parameter; one that
         * never does leaves it `_args`, unused. The last argument is the
         * function's text, `tryFunctionText`'s.
         */
        closure: () => {
            assertEq(
                printed(['=>', 0, [], ['rest']]),
                "Function::static_function({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n    let _b52: Any = Any::rest(_args, 0).to_any();\n    _b52.clone()\n} fjs_1 }, 0, [], Some(\"(...$0)=>$0\")).to_any()")
            assertEq(
                printed(['=>', 0, [], 1]),
                "Function::static_function({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, 0, [], Some(\"()=>1\")).to_any()")
        },
        /** A nested function's `args` are its own: the outer body reads none. */
        nested: () => {
            assertEq(
                printed(['=>', 0, [], ['=>', 0, [], ['rest']]]),
                "Function::static_function({ fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Function::static_function({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n    let _b54: Any = Any::rest(_args, 0).to_any();\n    _b54.clone()\n} fjs_1 }, 0, [], Some(\"(...$0)=>$0\")).to_any() } fjs_2 }, 0, [], Some(\"()=>(...$0)=>$0\")).to_any()")
        },
        /** A body whose root is an operation returns its value directly. */
        operationBody: () => {
            assertEq(
                printed(['=>', 0, [], ['.', ['rest'], 0]]),
                "Function::static_function({ fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n    let _b89: Any = Any::rest(_args, 0).to_any();\n    _b89.view().dot_key(f64_any(0x0)).end()\n} fjs_2 }, 0, [], Some(\"(...$0)=>$0[0]\")).to_any()")
        },
        /**
         * A body's temporaries are the body's own: bound in the closure,
         * named by its prepared binding identity, its block one line under another — a shared
         * read cloned at each reference, two reads each moved.
         */
        sharingInside: () => {
            /** @type {Exp} */
            const first = ['.', ['rest'], 0]
            assertEq(
                printed(['=>', 0, [], ['[]', [first, first]]]),
                "Function::static_function({ fn fjs_3(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n    let _b128: Any = Any::rest(_args, 0).to_any();\n    let _b1: Any = _b128.view().dot_key(f64_any(0x0)).end();\n    [_b1.clone(), _b1.clone()].to_array().to_any()\n} fjs_3 }, 0, [], Some(\"(...$0)=>{const $1=$0[0];return [$1,$1];}\")).to_any()")
            assertStructurallySame(
                scoped(['=>', 0, [], ['[]', [['.', ['rest'], 0], ['.', ['rest'], 1]]]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 22] = *b"(...$0)=>[$0[0],$0[1]]"; ascii(&UNITS) };',"{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_5(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {",'    let _b212: Any = Any::rest(_args, 0).to_any();','    [_b212.view().dot(Index::Element(0)).to_any(), _b212.view().dot(Index::Element(1)).to_any()].to_array().to_any()',"} fjs_5 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
        },
        /**
         * A frame is the third argument of `Function::static_function`: its items
         * values of the scope around the function, collected as the
         * `Array` it takes — an empty one `Array::default()`, as `null`
         * is — and `['frame', i]` in the body is slot `i` of that array,
         * indexed through `self_`, which the closure then names. A slot
         * read twice is one temporary, as any shared atom is.
         */
        frame: () => {
            assertEq(
                printed(['=>', 0, [1], ['frame', 0]]),
                "Function::static_function({ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n    let _frame = _self.frame();\n    _frame.item(0)\n} fjs_1 }, 0, [f64_any(0x3ff0000000000000)], Some(\"()=>$0\")).to_any()")
            assertEq(
                printed(['=>', 0, [['[]', []], ['{}', []]], ['[]', [['frame', 1], ['frame', 0]]]]),
                "{\n    let _b0: Any = Array::default().to_any();\n    let _b1: Any = Object::default().to_any();\n    Function::static_function({ fn fjs_5(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _frame = _self.frame();\n        [_frame.item(1), _frame.item(0)].to_array().to_any()\n    } fjs_5 }, 0, [_b0.clone(), _b1.clone()], Some(\"()=>[$1,$0]\")).to_any()\n}")
            assertEq(
                printed(['=>', 0, [], 1]),
                "Function::static_function({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_0 }, 0, [], Some(\"()=>1\")).to_any()")
            // A frame's items are the scope's temporaries, moved where the
            // frame is their only reference and cloned where it is not.
            /** @type {Exp} */
            const read = ['.', ['{}', []], 'a']
            assertStructurallySame(
                scoped(['[]', [['=>', 0, [read], ['frame', 0]], read]]),
                ["static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b\"a\"; ascii(&UNITS) };","static LITERAL_1: StaticString = { static UNITS: [u8; 6] = *b\"()=>$0\"; ascii(&UNITS) };","let _b1: Any = ({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end();","[Function::function_with_text({ fn fjs_3(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {","    let _frame = _self.frame();","    _frame.item(0)","} fjs_3 }, 0, [_b1.clone()], Some(String::from_static(&LITERAL_1))).to_any(), _b1.clone()].to_array().to_any()"])
        },
        /**
         * A nested function captures through its parent: the inner frame
         * is built in the outer body, from the outer frame's slot — an
         * atom, written where the inner frame takes it, in the outer
         * closure's text and outside the inner one's, so its `self_` is the
         * outer's — and each body reads its own frame alone.
         */
        nestedFrame: () => {
            assertEq(
                printed(['=>', 0, [['[]', []]], ['=>', 0, [['frame', 0]], ['frame', 0]]]),
                "{\n    let _b0: Any = Array::default().to_any();\n    Function::static_function({ fn fjs_4(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _frame = _self.frame();\n        Function::static_function({ fn fjs_3(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n            let _frame = _self.frame();\n            _frame.item(0)\n        } fjs_3 }, 0, [_frame.item(0)], Some(\"()=>$0\")).to_any()\n    } fjs_4 }, 0, [_b0.clone()], Some(\"()=>()=>$0\")).to_any()\n}")
        },
        /**
         * A slot the frame does not have is refused, as the JavaScript
         * executors refuse it, rather than printed as an index that
         * panics: a read past the slots, of a function with none, or with
         * an index that is no canonical index. A nested body's reads are
         * checked against its own slots, not its parent's.
         */
        slotPastTheFrame: () => {
            for (const e of /** @type {readonly Exp[]} */ ([
                ['=>', 0, [1], ['frame', 1]],
                ['=>', 0, [], ['frame', 0]],
                ['=>', 0, [1], ['frame', -0]],
                ['=>', 0, [1], ['frame', -1]],
                ['=>', 0, [1, 2], ['=>', 0, [['frame', 1]], ['frame', 1]]],
            ])) { assertEq(refusalReason(e)[0], "invalid frame slot index or scope") }
            assertEq(nodeExpr(['=>', 0, [1, 2], ['=>', 0, [['frame', 1]], ['frame', 0]]])[0], 'ok')
        },
        /**
         * A slot is an operand of the scope around the function: one the
         * scope reaches elsewhere too is a temporary, bound once and cloned
         * into the frame.
         */
        sharedSlot: () => {
            /** @type {Exp} */
            const c = ['[]', [1]]
            assertStructurallySame(
                scoped(['[]', [['=>', 0, [c], 1], c]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 5] = *b"()=>1"; ascii(&UNITS) };','static ARRAY_0: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();',"{ static VALUE: StaticArray<2> = { static ITEM_0: StaticFunction = StaticFunction { code: { fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { f64_any(0x3ff0000000000000) } fjs_1 }, length: 0, text: Some(&LITERAL_0) }; StaticArray::new([StaticAny::function(&ITEM_0), StaticAny::array(&ARRAY_0)]) }; Array::from_static(&VALUE).to_any() }"])
        },
        /**
         * A scope needs the runtime value for a static, read from it, or a
         * member call, dispatched through it — after the `.` or `?.` a
         * chain opens with or a `|.` step, where a call step on a plain
         * value, the state a call or a `?.()` left, asks nothing of it. A
         * function's body counts: its closure holds the value in its frame.
         */
        /**
     * A scope given the literals of an earlier scope of its function reads
     * them by their statics and declares only its own.
     */
    knownLiterals: () => {
        const scope = scopeWith(plainPrinter)
        const first = unwrap(scope('a'))
        assertStructurallySame(first.statics, ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };'])
        const second = unwrap(scope(['[]', ['a', 'b']], undefined, null, [], first.literals))
        assertStructurallySame(second.statics, ['static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };'])
    },
    /**
         * What a graph asks of the runtime, by key: each static id, each
         * member name called or asked the presence of, each operator with
         * a body there, once and in the order reached, bodies included. A
         * read with no call names no member, and neither does a number.
         */
        /** Several graphs of one program ask together, each name once, in the order first reached. */
        runtimeUsesOf: () => {
            assertStructurallySame(runtimeUsesOf([]), { statics: [], members: [], operators: [] })
            assertStructurallySame(runtimeUsesOf([['Object.is'], ['Boolean', 0], ['[]', [['Math.trunc'], ['Object.is']]], ['Boolean', 1]]), { statics: ['Object.is', 'Math.trunc'], members: [], operators: ['Boolean'] })
        },
        /** An expression and a binding with the names they spell: what a file of them imports. */
        printedNames: () => {
            assertStructurallySame(unwrap(printedExpWith(plainPrinter)([])(['[]', [1]])), ['[f64_any(0x3ff0000000000000)].to_array().to_any()', [['unstable', 'f64_any'], ['vm', 'ToArray'], ['vm', 'ToAny']]])
            const [line, names] = unwrap(bindingPrinted([], 'value')(['[]', []]))
            assertEq(line, unwrap(bindingLine([], 'value')(['[]', []])))
            assertStructurallySame(names, [['vm', 'Array'], ['vm', 'ToAny']])
        },
        runtimeUses: () => {
            assertStructurallySame(runtimeUses(['tryFold', ['=>', 2, [], ['arg', 0]], ['=>', 1, [], ['arg', 0]], ['[]', []], 0]).operators, ['tryFold'])
            assertStructurallySame(runtimeUses(['[]', [1, 'a']]), { statics: [], members: [], operators: [] })
            assertStructurallySame(runtimeUses(['[]', [['Object.is'], ['Math.trunc'], ['=>', 0, [], ['Object.is']]]]), { statics: ['Object.is', 'Math.trunc'], members: [], operators: [] })
            assertStructurallySame(runtimeUses(['[]', [['in', 'x', ['{}', []]], ['Boolean', 0], ['structEq'], ['Boolean', 1]]]).operators, ['Boolean', 'structEq'])
            /** @type {Exp} */
            const object = ['{}', []]
            assertStructurallySame(runtimeUses(['[]', [
                ['memberPresent', object, 'at'],
                ['.', object, 'a'],
                ['.', object, 'b', ['|()', []]],
                ['?.', object, 'c', ['|.', 'd', ['|()', [], ['|()', []]]]],
                ['?.', object, 'f', ['|?.()', []]],
                ['?.()', object, []],
                ['.', object, 0, ['|()', []]],
                ['.', object, 'b', ['|()', []]],
            ]]).members, ['b', 'd', 'f'])
            // The call under a number is spelled with the runtime all the same.
            assertEq(needsRuntime(['.', object, 0, ['|()', []]]), true)
        },
        needsRuntime: () => {
            assertEq(needsRuntime(['tryFold', ['=>', 2, [], ['arg', 0]], ['=>', 1, [], ['arg', 0]], ['[]', []], 0]), true)
            assertEq(needsRuntime(['memberPresent', ['[]', []], 'at']), false)
            assertEq(needsRuntime(['=>', 0, [], ['memberPresent', ['[]', []], 'at']]), false)
            assertEq(needsRuntime(['Object.is']), true)
            assertEq(needsRuntime(['in', 'x', ['{}', []]]), false)
            assertEq(needsRuntime(['in', 'x', ['Object.is']]), true)
            assertEq(needsRuntime(['Boolean', 0]), true)
            assertEq(needsRuntime(['=>', 1, [], ['Boolean', ['arg', 0]]]), true)
            assertEq(needsRuntime(['[]', [1, ['Number.isNaN']]]), true)
            assertEq(needsRuntime(['=>', 0, [], ['Object.is']]), true)
            assertEq(needsRuntime(['.', ['{}', []], 'b', ['|()', []]]), true)
            assertEq(needsRuntime(['?.', ['{}', []], 'b', ['|?.()', []]]), true)
            assertEq(needsRuntime(['?.()', ['undefined'], [], ['|()', [], ['|.', 'd', ['|()', []]]]]), true)
            assertEq(needsRuntime(['.', ['{}', []], 'b']), false)
            assertEq(needsRuntime(['?.()', ['undefined'], [], ['|()', []]]), false)
            assertEq(needsRuntime(['()', ['=>', 0, [], ['[]', []]], []]), false)
            assertEq(needsRuntime(1), false)
        },
        /**
         * Every question asked of a graph walks it once per distinct node:
         * a sharing chain forty levels deep, each level reaching the one
         * before it twice, is answered as fast as its forty nodes and not
         * as the trillion paths through them.
         */
        walksSharedNodesOnce: () => {
            /** @type {(depth: number, node: Exp) => Exp} */
            const chain = (depth, node) => depth === 0 ? node : chain(depth - 1, ['[]', [node, node]])
            const deep = chain(40, ['[]', []])
            assertEq(readsArgs(deep), false)
            assertEq(readsArgs(chain(40, ['args'])), true)
        },
    },
    /**
     * The nodes a root establishes unconditionally: through every eager
     * position, and a lazy operation's first operand, never its others —
     * however a node is also reached lazily.
     */
    preparedRegions: () => {
        /** @type {Exp} */
        const c = ['[]', []]
        // Through an array item, an object value, a comma operand, an eager
        // operator's operands, a `.` base, and a lazy operation's first
        // operand.
        assertStructurallySame(scoped(['[]', [c]]), ['{ static VALUE: StaticArray<1> = { static ITEM_0: StaticArray<0> = StaticArray::new([]); StaticArray::new([StaticAny::array(&ITEM_0)]) }; Array::from_static(&VALUE).to_any() }'])
        assertStructurallySame(scoped(['{}', [[':', 'k', c]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"k"; ascii(&UNITS) };','{ static VALUE: StaticObject<1> = { static ITEM_0: StaticArray<0> = StaticArray::new([]); StaticObject::new([(&LITERAL_0, StaticAny::array(&ITEM_0))]) }; Object::from_static(&VALUE).to_any() }'])
        assertStructurallySame(scoped([',', [c, 1]]), ['static ARRAY_72: StaticArray<0> = StaticArray::new([]);','let _b72: Any = Array::from_static(&ARRAY_72).to_any();','f64_any(0x3ff0000000000000)'])
        assertStructurallySame(scoped(['*', 1, c]), ['f64_any(0x3ff0000000000000) * ({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() })'])
        assertStructurallySame(scoped(['.', c, 'length']), ['use nanvm_lib::vm::known_strings::LENGTH as LITERAL_0;','({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end()'])
        assertStructurallySame(scoped(['&&', c, 1]), ['Any::logical_and({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }, || f64_any(0x3ff0000000000000))'])
        assertStructurallySame(scoped(['?:', c, 1, 2]), ['if ({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }).view().to_boolean() { f64_any(0x3ff0000000000000) } else { f64_any(0x4000000000000000) }'])
        // Not through a function's body, established only when it is called.
        assertStructurallySame(scoped(['=>', 0, [], ['[]', [c]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 8] = *b"()=>[[]]"; ascii(&UNITS) };', "{ static VALUE: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { [Array::default().to_any()].to_array().to_any() } fjs_2 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }"])
        // Not through a lazy operand, at any depth below it.
        assertStructurallySame(scoped(['&&', true, c]), ['Any::logical_and(true.to_any(), || { static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() })'])
        assertStructurallySame(scoped(['||', true, c]), ['Any::logical_or(true.to_any(), || { static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() })'])
        assertStructurallySame(scoped(['??', true, c]), ['Any::nullish_coalescing(true.to_any(), || { static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() })'])
        assertStructurallySame(scoped(['?:', true, c, 2]), ['if true.to_any().view().to_boolean() { { static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() } } else { f64_any(0x4000000000000000) }'])
        assertStructurallySame(scoped(['?:', true, 1, ['[]', [c, c]]]), ['if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else {','    static ARRAY_0: StaticArray<0> = StaticArray::new([]);','    let _b0: Any = Array::from_static(&ARRAY_0).to_any();','    { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }','}'])
        // One eager reach is enough, wherever the lazy ones are.
        assertStructurallySame(scoped(['[]', [['&&', true, c], c]]), ['static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','[Any::logical_and(true.to_any(), || _b0.clone()), _b0.clone()].to_array().to_any()'])
        // A list whose first item spells a lazy tag is a list: both `c`s
        // are items, reached.
        assertStructurallySame(scoped(['[]', ['&&', c, ['&&', true, c]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b"&&"; ascii(&UNITS) };','static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','[String::from_static(&LITERAL_0).to_any(), _b0.clone(), Any::logical_and(true.to_any(), || _b0.clone())].to_array().to_any()'])
        // The root comes first, and a primitive root reaches nothing.
        assertStructurallySame(scoped(c), ['{ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }'])
        assertStructurallySame(scoped(1), ["f64_any(0x3ff0000000000000)"])
    },
    /**
     * A string with a lone surrogate, which no `&str` can hold, is spelled by
     * its code units, as a value, a key and an index alike; a paired one
     * stays a literal.
     */
    loneSurrogates: () => {
        assertEq(printed('a\ud800b'), 'string_any_utf16(&[97, 55296, 98])')
        assertEq(
            printed(['{}', [[':', '\udc00', 1]]]),
            '[(string_key_utf16(&[56320]), f64_any(0x3ff0000000000000))].to_object().to_any()')
        assertEq(
            printed(['.', ['{}', []], '\ud800']),
            'Object::default().to_any().view().dot_key(string_any_utf16(&[55296])).end()')
        assertEq(printed('\u{1F600}'), 'string_any("\u{1F600}")')
    },
    /** A bigint within `i64` is `bigint_any`, one past either end its sign and `u64` words. */
    bigints: () => {
        assertEq(printed(2n ** 63n - 1n), 'bigint_any(9223372036854775807)')
        assertEq(printed(-(2n ** 63n)), 'bigint_any(-9223372036854775808)')
        assertEq(printed(2n ** 63n), 'bigint_any_words(false, &[0x8000000000000000])')
        assertEq(printed(-(2n ** 63n) - 1n), 'bigint_any_words(true, &[0x8000000000000001])')
        assertEq(
            printed(123_456_789_012_345_678_901_234_567_890n),
            'bigint_any_words(false, &[0xc373e0ee4e3f0ad2, 0x000000018ee90ff6])')
        assertEq(printed(-(2n ** 64n)), 'bigint_any_words(true, &[0x0000000000000000, 0x0000000000000001])')
    },
    /**
     * A key that is not a string literal, `{ [k]: v }`: converted to a
     * string before its value is evaluated. Entries go through `spread_object`.
     * A throwing conversion prevents evaluation of the value.
     */
    computedKey: {
        operand: () => assertStructurallySame(
            scoped(['{}', [[':', ['undefined'], 1]]]),
            ['spread_object([property_item((Nullish::Undefined.to_any()).to_string(), f64_any(0x3ff0000000000000))])']),
        mixed: () => assertStructurallySame(
            scoped(['{}', [[':', 'a', 0], [':', 1, 2]]]),
            ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };', 'spread_object([property_item(String::from_static(&LITERAL_0), f64_any(0x0)), property_item((f64_any(0x3ff0000000000000)).to_string(), f64_any(0x4000000000000000))])']),
        spread: () => assertStructurallySame(
            scoped(['{}', [[':', 1, 2], ['...', ['{}', []]]]]),
            ['spread_object([property_item((f64_any(0x3ff0000000000000)).to_string(), f64_any(0x4000000000000000)), spread_entries({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() })])']),
        corpusScopes: () => {
            assert(scoped(['{}', [[':', ['undefined'], 1]]]).join('\n').includes('property_item((Nullish::Undefined.to_any()).to_string(), '))
            assert(scoped(['typeof', ['{}', [[':', 1, 2]]]]).join('\n').includes('property_item((f64_any(0x3ff0000000000000)).to_string(), '))
        },
        metadata: () => {
            assertStructurallySame(usedBy(['{}', [[':', ['undefined'], 1]]]), {
                vm: ['Nullish', 'ToAny'], unstable: ['f64_any', 'property_item', 'spread_object'],
            })
        },
    },
    /**
     * A numeric literal in `a[Number(…)]` can be precomputed. For a dynamic
     * operand, `Any::number_value` runs after the receiver and before the
     * access. Inside a region the cast and its operand are one thunk,
     * which the guard runs or skips.
     */
    computedIndex: {
        /** The key is an operation, so it is a binding of its own, then the cast. */
        dot: () => assertStructurallySame(
            scoped(['.', ['{}', []], ['Number', ['+', 1]]]),
            ['({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::Number(Any::number_value(Any::unary_plus(f64_any(0x3ff0000000000000))))).end()']),
        /** A numeric literal uses its precomputed index. */
        literalOperand: () => assertStructurallySame(
            scoped(['.', ['{}', []], ['Number', 1]]),
            ['({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::Element(1)).end()']),
        /** An inner read uses the same precomputed index. */
        dotOfDot: () => assertStructurallySame(
            scoped(['.', ['.', ['[]', []], ['Number', 1]], 'x']),
            ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"x"; ascii(&UNITS) };','({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }).view().dot_index(Index::Element(1)).end().view().dot_index(Index::String(&LITERAL_0)).end()']),
        /** Under `?.` the key is a thunk that casts, its operand inside it. */
        optionDot: () => assertStructurallySame(
            scoped(['?.', ['{}', []], ['Number', ['+', 1]]]),
            ['({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::Number(Any::number_value(Any::unary_plus(f64_any(0x3ff0000000000000))))).end()']),
        /** A value-only thunk can use the same precomputed index. */
        optionDotLiteral: () => assertStructurallySame(
            scoped(['?.', ['{}', []], ['Number', 1]]),
            ['({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::Element(1)).end()']),
        /** A `|.` step's key is lazy too. */
        step: () => assertStructurallySame(
            scoped(['?.', ['{}', []], 'a', ['|.', ['Number', ['+', 2]]]]),
            ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::String(&LITERAL_0)).dot_index(|| Index::Number(Any::number_value(Any::unary_plus(f64_any(0x4000000000000000))))).end()']),
    },
    /** Empty EDAG sequences retain the evaluator's undefined result. */
    emptySequence: () => assertEq(printed([',', []]), 'Nullish::Undefined.to_any()'),
    fragmentBoundary: () => {
        assertEq(printedWith([[['[]', []], 'unused']])(1), 'f64_any(0x3ff0000000000000)')
        // A supplied binding is the fragment's own occurrence of the node,
        // wherever a function body's occurrence of it comes in the walk.
        /** @type {Exp} */
        const x = ['[]', []]
        /** @type {(index: number) => string} */
        const made = index => `Function::static_function({ fn fjs_${index}(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Array::default().to_any() } fjs_${index} }, 0, [], Some("()=>[]")).to_any()`
        assertEq(printedWith([[x, 'shared_x']])(['[]', [['=>', 0, [], x], x]]), `[${made(1)}, shared_x].to_array().to_any()`)
        assertEq(printedWith([[x, 'shared_x']])(['[]', [x, ['=>', 0, [], x]]]), `[shared_x, ${made(2)}].to_array().to_any()`)
        assertEq(printed(['arg', 2]), 'args.argument(2)')
        assertEq(printed(['frame', 1]), 'Function::frame(self_).item(1)')
        assertEq(printed(['rest']), 'rest.clone().to_any()')
        assertEq(printed(['self']), 'self_.clone().to_any()')
        assertEq(unwrap(bindingLine([], 'value')(['[]', []])), 'let value: Any = Array::default().to_any();')
        const text = unwrap(scopeTagged(['=>', 0, [], 1], () => 'custom callable')).statics.map(untagged).join('\n')
        assert(text.includes('*b"custom callable"'))
    },
    /**
     * Chains (`fjs/edag/README.md`, Chains). In a bare expression,
     * a `.` node is `a.view().dot_key(key)`
     * and its exit — `.end()` with no continuation, the one spelling of
     * `a.b` — and `?.` and `?.()` open a region, `option_dot_key` and
     * `Any::option_call`, their key or arguments a thunk since a nullish
     * first operand skips them. Each step is the method the README's table
     * names for the state the chain is in, and a terminal step is
     * `.end_call(…)`: one expression, however long the chain.
     */
    chains: {
        /** `a.b(...c)`: `|()` with a receiver alone live is terminal. */
        methodCall: () => {
            assertEq(
                printed(['.', ['{}', []], 'b', ['|()', []]]),
                'Object::default().to_any().view().dot_key(string_any("b")).end_call(runtime.view(), || Array::default().to_any())')
        },
        /** `a.b?.(...c)`: `|?.()` opens a region the chain goes on inside, and `.end()` closes. */
        propertyOptionCall: () => {
            assertEq(
                printed(['.', ['{}', []], 'b', ['|?.()', []]]),
                'Object::default().to_any().view().dot_key(string_any("b")).option_call(runtime.view(), || Array::default().to_any()).end()')
        },
        /**
         * `a?.b`, `a?.[0]`, `a?.b.c`, `a?.b(...c)`, `a?.b?.(...c)` and
         * `(a?.b)(...c)`: every step `optionPropertyLambda` admits, the
         * key a thunk over its literal.
         */
        optionDot: () => {
            const open = 'Object::default().to_any().view().option_dot_key(|| string_any("b"))'
            const args = '|| Array::default().to_any()'
            assertEq(printed(['?.', ['{}', []], 'b']), `${open}.end()`)
            assertEq(
                printed(['?.', ['{}', []], 0]),
                'Object::default().to_any().view().option_dot_key(|| f64_any(0x0)).end()')
            assertEq(printed(['?.', ['{}', []], 'b', ['|.', 'c']]), `${open}.dot_key(|| string_any("c")).end()`)
            assertEq(printed(['?.', ['{}', []], 'b', ['|()', []]]), `${open}.call(runtime.view(), ${args}).end()`)
            assertEq(printed(['?.', ['{}', []], 'b', ['|?.()', []]]), `${open}.option_call(runtime.view(), ${args}).end()`)
            assertEq(printed(['?.', ['{}', []], 'b', ['|!()', []]]), `${open}.end_call(runtime.view(), ${args})`)
        },
        /**
         * `a?.(...c)`, `a?.(...c).d`, `a?.(...c)(...d)`, and the README's
         * `a?.b(...c).d(...e)`: the steps `optionLambda` admits, and a
         * chain through three states.
         */
        optionCall: () => {
            const open = 'Any::option_call(Nullish::Undefined.to_any(), || Array::default().to_any())'
            const args = '|| Array::default().to_any()'
            assertEq(printed(['?.()', ['undefined'], []]), `${open}.end()`)
            assertEq(printed(['?.()', ['undefined'], [], ['|.', 'd']]), `${open}.dot_key(|| string_any("d")).end()`)
            assertEq(printed(['?.()', ['undefined'], [], ['|()', []]]), `${open}.call(${args}).end()`)
            assertEq(
                printed(['?.', ['{}', []], 'b', ['|()', [], ['|.', 'd', ['|()', []]]]]),
                `Object::default().to_any().view().option_dot_key(|| string_any("b")).call(runtime.view(), ${args}).dot_key(|| string_any("d")).call(runtime.view(), ${args}).end()`)
        },
        /** Atomic as an operand: a method chain binds tighter than any infix operator. */
        operand: () => {
            assertEq(
                printed(['-', ['?.', ['{}', []], 'b']]),
                "<Any as core::ops::Neg>::neg(Object::default().to_any().view().option_dot_key(|| string_any(\"b\")).end())")
        },
        /** A `.` node with a continuation as a base: the outer read prints over the chain's own text. */
        opaqueBase: () => {
            assertEq(
                printed(['.', ['.', ['{}', []], 'y', ['|()', []]], 'z']),
                "Object::default().to_any().view().dot_key(string_any(\"y\")).end_call(runtime.view(), || Array::default().to_any()).view().dot_key(string_any(\"z\")).end()")
        },
        /**
         * A nullish base: `?.` and `?.()` guard it, `undefined` at run
         * time; a `.` with a continuation on one prints as a bare `.` does,
         * and throws when the module runs.
         */
        nullishBase: () => {
            assertEq(
                printed(['?.', null, 'a']),
                'Nullish::Null.to_any().view().option_dot_key(|| string_any("a")).end()')
            assertEq(
                printed(['?.()', ['undefined'], []]),
                'Any::option_call(Nullish::Undefined.to_any(), || Array::default().to_any()).end()')
            assertEq(
                printed(['.', null, 'a', ['|()', []]]),
                'Nullish::Null.to_any().view().dot_key(string_any("a")).end_call(runtime.view(), || Array::default().to_any())')
        },
        /**
         * Arguments are a lazy position: an operation inside them is the
         * thunk's own, bound inside the closure in either mode — a
         * continuation's, a `?.()` node's, and a nested step's alike — so
         * nothing the chain may skip is established before it.
         */
        lazyArguments: () => {
            const thunk = '|| [bigint_any(1) / bigint_any(0)].to_array().to_any()'
            assertEq(
                printed(['.', ['{}', []], 'b', ['|()', [['/', 1n, 0n]]]]),
                `Object::default().to_any().view().dot_key(string_any("b")).end_call(runtime.view(), ${thunk})`)
            assertStructurallySame(
                scoped(['.', ['{}', []], 'b', ['|()', [['/', 1n, 0n]]]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };','static LITERAL_1: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };','static LITERAL_2: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };','({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end_call(runtime.view(), || [BigInt::from_static(&LITERAL_1).to_any() / BigInt::from_static(&LITERAL_2).to_any()].to_array().to_any())'])
            assertStructurallySame(
                scoped(['?.()', ['undefined'], [['-', 1]]]),
                ["Any::option_call(Nullish::Undefined.to_any(), || [<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000))].to_array().to_any()).end()"])
            assertStructurallySame(
                scoped(['?.', ['{}', []], 'b', ['|.', 'c', ['|()', [['-', 1]]]]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };','static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"c"; ascii(&UNITS) };','({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::String(&LITERAL_0)).dot_index(|| Index::String(&LITERAL_1)).call(runtime.view(), || [<Any as core::ops::Neg>::neg(f64_any(0x3ff0000000000000))].to_array().to_any()).end()'])
        },
        /** An unshared chain remains nested. */
        temporary: () => {
            assertStructurallySame(
                scoped(['[]', [['?.', ['{}', []], 'a']]]),
                ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','[({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::String(&LITERAL_0)).end()].to_array().to_any()'])
        },
        /**
         * Lazy chain arguments use the common prepared memoized bindings
         * when sharing crosses argument regions. They retain one identity
         * without initializing before the chain guard demands them. An
         * eager reach instead establishes a required binding beforehand.
         */
        sharing: () => {
            /** @type {Exp} */
            const one = ['[]', [1]]
            assertStructurallySame(scoped(['?.()', ['undefined'], [one, one]]), ["let _b2 = std::cell::RefCell::new(None::<Any>);","let _b1: &dyn Fn() -> Any = &|| -> Any {","    if let Some(value) = _b2.borrow().as_ref() { return value.clone(); }","    let value: Any = { [f64_any(0x3ff0000000000000)].to_array().to_any() };","    *_b2.borrow_mut() = Some(value.clone());","    value","};","Any::option_call(Nullish::Undefined.to_any(), || [_b1(), _b1()].to_array().to_any()).end()"])
            assert(scoped(['[]', [['?.()', ['undefined'], [one]], ['?.()', ['undefined'], [one]]]]).some(line => line.includes('RefCell')))
            /** @type {Exp} */
            const c = ['[]', []]
            assertStructurallySame(scoped(['?.()', ['undefined'], [c, c]]), ["let _b2 = std::cell::RefCell::new(None::<Any>);","let _b1: &dyn Fn() -> Any = &|| -> Any {","    if let Some(value) = _b2.borrow().as_ref() { return value.clone(); }","    let value: Any = { Array::default().to_any() };","    *_b2.borrow_mut() = Some(value.clone());","    value","};","Any::option_call(Nullish::Undefined.to_any(), || [_b1(), _b1()].to_array().to_any()).end()"])
            assertStructurallySame(
                scoped(['[]', [c, ['?.()', ['undefined'], [c]]]]),
                ['static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','[_b0.clone(), Any::option_call(Nullish::Undefined.to_any(), || [_b0.clone()].to_array().to_any()).end()].to_array().to_any()'])
        },
        /**
         * The eager positions per tag: a `.` node's receiver and key, a
         * `?.` or `?.()` node's first operand; nothing inside a
         * continuation, at any depth, nor a `?.()` node's arguments.
         */
        preparedRegions: () => {
            /** @type {Exp} */
            const c = ['[]', []]
            assertStructurallySame(scoped(['.', c, 'a', ['|()', []]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end_call(runtime.view(), || Array::default().to_any())'])
            assertStructurallySame(scoped(['?.', c, 'a']), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','({ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::String(&LITERAL_0)).end()'])
            assertStructurallySame(scoped(['?.()', c, []]), ['static ARRAY_0: StaticArray<0> = StaticArray::new([]);','let _b0: Any = Array::from_static(&ARRAY_0).to_any();','Any::option_call(_b0.clone(), || Array::default().to_any()).end()'])
            assertStructurallySame(scoped(['.', ['{}', []], 'a', ['|()', [c]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end_call(runtime.view(), || [{ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }].to_array().to_any())'])
            assertStructurallySame(scoped(['?.()', ['undefined'], [c]]), ['Any::option_call(Nullish::Undefined.to_any(), || [{ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }].to_array().to_any()).end()'])
            assertStructurallySame(scoped(['?.', ['{}', []], 'a', ['|.', 'b', ['|()', [c]]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };','static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };','({ static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }).view().option_dot_index(|| Index::String(&LITERAL_0)).dot_index(|| Index::String(&LITERAL_1)).call(runtime.view(), || [{ static VALUE: StaticArray<0> = StaticArray::new([]); Array::from_static(&VALUE).to_any() }].to_array().to_any()).end()'])
        },
    },
    /**
     * A spread, in an array or a call's arguments, prints through the
     * `vm::unstable` helpers over `get_iterator`. Each `spread_item` establishes
     * its iterator before the next item. A throw stops the list there.
     */
    spread: {
        array: () => {
            assertEq(
                printed(['[]', [1, ['...', 'ab']]]),
                'spread_array([value_item(f64_any(0x3ff0000000000000)), spread_item(string_any("ab"))])')
            assertStructurallySame(scoped(['[]', [['[]', [['...', 'ab']]], 3]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b\"ab\"; ascii(&UNITS) };","[spread_array([spread_item(String::from_static(&LITERAL_0).to_any())]), f64_any(0x4008000000000000)].to_array().to_any()"])
        },
        call: () => {
            assertEq(
                printed(['()', ['args'], [0, ['...', 'ab']]]),
                "{\n    let _b0: Any = args.clone().to_any();\n    _b0.clone().view().call(spread_array([value_item(f64_any(0x0)), spread_item(string_any(\"ab\"))]))\n}")
        },
        /** A call step and an optional call each take a thunk returning `spread_array`'s value. */
        thunks: () => {
            assertStructurallySame(scoped(['.', ['args'], 'at', ['|()', [['...', 'ab']]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b\"ab\"; ascii(&UNITS) };","Any::known_dot(args.clone().to_any(), &member_functions::AT).end_call(|| spread_array([spread_item(String::from_static(&LITERAL_0).to_any())]))"])
            assertEq(
                printed(['?.()', ['undefined'], [['...', 'ab']]]),
                'Any::option_call(Nullish::Undefined.to_any(), || spread_array([spread_item(string_any("ab"))])).end()')
        },
        /** Without a spread, nothing changes: the array is a value and the call `Any::call`. */
        noSpread: () => {
            assertEq(printed(['[]', ['...']]), '[string_any("...")].to_array().to_any()')
            assertEq(
                printed(['()', ['args'], ['...']]),
                "{\n    let _b0: Any = args.clone().to_any();\n    _b0.view().call_args(Values::new(&[string_any(\"...\").view()]))\n}")
        },
        /**
         * An object's spread is `spread_entries` beside `property_item`s,
         * through `object_spread`, which never throws: the object stays a
         * value, nested in a corpus expression as any value is.
         */
        object: () => {
            assertEq(
                printed(['{}', [[':', 'a', 1], ['...', 'bc']]]),
                'spread_object([property_item(string_key("a"), f64_any(0x3ff0000000000000)), spread_entries(string_any("bc"))])')
            assertEq(printed(['{}', [[':', 'a', 1]]]), '[(string_key("a"), f64_any(0x3ff0000000000000))].to_object().to_any()')
        },
        /**
         * One pair object standing twice in a list reaches its operand twice:
         * a pair is no node, so its operand is counted per occurrence, a
         * temporary, and never moved twice — a spread in an array and in an
         * argument list's thunk, and a property in an object.
         */
        sharedPair: () => {
            /** @type {Exp} */
            const a = ['.', ['args'], 'a']
            /** @type {Spread} */
            const s = ['...', a]
            assertStructurallySame(scoped(['[]', [s, s]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b\"a\"; ascii(&UNITS) };","let _b1: Any = args.clone().to_any().view().dot_index(Index::String(&LITERAL_0)).end();","spread_array([spread_item(_b1.clone()), spread_item(_b1.clone())])"])
            // Member lookup is no barrier before the arguments' shared demand.
            assertStructurallySame(scoped(['.', ['args'], 'at', ['|()', [s, s]]]), [
                
                'static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };',
                'let _b2: Any = args.clone().to_any().view().dot_index(Index::String(&LITERAL_0)).end();',
                'Any::known_dot(args.clone().to_any(), &member_functions::AT).end_call(|| spread_array([spread_item(_b2.clone()), spread_item(_b2.clone())]))',
            ])
            /** @type {Property} */
            const p = [':', 'k', a]
            assertStructurallySame(scoped(['{}', [p, p]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b\"a\"; ascii(&UNITS) };","static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b\"k\"; ascii(&UNITS) };","let _b1: Any = args.clone().to_any().view().dot_index(Index::String(&LITERAL_0)).end();","[(String::from_static(&LITERAL_1), _b1.clone()), (String::from_static(&LITERAL_1), _b1.clone())].to_object().to_any()"])
        },
        /** A spread array nested in a corpus expression is an operation, as an operator is. */
        preparedScopes: () => {
            assertStructurallySame(scoped(['[]', [['[]', [['...', 'ab']]]]]), ["static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b\"ab\"; ascii(&UNITS) };","[spread_array([spread_item(String::from_static(&LITERAL_0).to_any())])].to_array().to_any()"])
            assertStructurallySame(scoped(['[]', [['[]', ['ab']]]]), ['static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b"ab"; ascii(&UNITS) };','{ static VALUE: StaticArray<1> = { static ITEM_0: StaticArray<1> = StaticArray::new([StaticAny::string(&LITERAL_0)]); StaticArray::new([StaticAny::array(&ITEM_0)]) }; Array::from_static(&VALUE).to_any() }'])
        },
    },
}
