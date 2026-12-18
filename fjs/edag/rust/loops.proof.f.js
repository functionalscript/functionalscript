/**
 * Proofs for loops in EDAG admission through common FAST preparation and Rust
 * spelling.
 *
 * The common converter recognizes `r => COND ? self(NEXT) : r` as a
 * normalized loop. Preparation supplies its state binding and test
 * region; Rust spells those as a `while`, preserving each condition
 * evaluation, required round value and state transition. The function
 * reads `_self` only for captures when recursion has become a loop.
 *
 * @import { Exp } from '../types.ts'
 */

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import {
    _call as call,
    _counting as counting,
    _loop as loop,
    _nodeExpr as nodeExpr,
    _printed as printed,
    _scope as scope,
    _scoped as scoped,
    _twice as twice,
    _usedBy as usedBy,
} from './proof.f.js'

export const proof = {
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
}
