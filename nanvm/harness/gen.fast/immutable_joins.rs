// Fixture source: `fjs/nanvm/fast/immutable_joins/module.f.js`; regenerate with `npm run gen`.

use nanvm_lib::vm::unstable::f64_any;
use nanvm_lib::vm::{
    Any, Function, Index, Nullish, Object, StaticAny, StaticFunction, StaticObject, StaticString,
    String, ToAny, ToArray, ToObject, Values, ViewAny, ViewFunction, ascii,
};

#[rustfmt::skip]
#[allow(clippy::if_same_then_else)]
pub fn module() -> Any {
    static LITERAL_0: StaticString = { static UNITS: [u8; 17] = *b"parameterizedJoin"; ascii(&UNITS) };
    static LITERAL_1: StaticString = { static UNITS: [u8; 90] = *b"($0,$1,$2)=>{const $3=($4)=>$2($4+5);if($0){if($1){return 42;}return $3(3);}return $3(0);}"; ascii(&UNITS) };
    static LITERAL_2: StaticString = { static UNITS: [u8; 14] = *b"($1)=>$0($1+5)"; ascii(&UNITS) };
    static LITERAL_3: StaticString = { static UNITS: [u8; 6] = *b"nested"; ascii(&UNITS) };
    static LITERAL_4: StaticString = { static UNITS: [u8; 125] = *b"($0,$1,$2,$3)=>{const $4=($5)=>$3($5);if($0){const $6=$2();const $7=$6.a;if($6.b){return $6.c;}return $4($7);}return $4($1);}"; ascii(&UNITS) };
    static LITERAL_5: StaticString = { static UNITS: [u8; 12] = *b"($1)=>$0($1)"; ascii(&UNITS) };
    static LITERAL_6: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };
    static LITERAL_7: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };
    static LITERAL_8: StaticString = { static UNITS: [u8; 1] = *b"c"; ascii(&UNITS) };
    static LITERAL_9: StaticString = { static UNITS: [u8; 5] = *b"graph"; ascii(&UNITS) };
    static LITERAL_10: StaticString = { static UNITS: [u8; 126] = *b"($0,$1,$2)=>{const $3=$0;const $4=$1;const $5=$2;const $6=($7)=>$5($7+5);if($3){if($4){return 42;}return $6(3);}return $6(0);}"; ascii(&UNITS) };
    static LITERAL_11: StaticString = { static UNITS: [u8; 193] = *b"($0,$1,$2,$3)=>{const $4=$0;const $5=$1;const $6=$2;const $7=$3;const $8=($9)=>$7($9);if($4){const $10=$6();const $11=$10.a;const $12=$11;if($10.b){return $10.c;}return $8($11);}return $8($5);}"; ascii(&UNITS) };
    static LITERAL_12: StaticString = { static UNITS: [u8; 235] = *b"($0,$1)=>{const $2=$0;const $3=$1;let $4=$2;let $5=$3;let $6=undefined;L0:while(true){const $7=$4;const $8=$5;if($7>0){const $9=$7-1;const $10=$8+1;$4=$9;$5=$10;continue L0;}else{const $11=$8;$6=$11;break L0;}}const $12=$6;return $12;}"; ascii(&UNITS) };
    static LITERAL_13: StaticString = { static UNITS: [u8; 7] = *b"tailSum"; ascii(&UNITS) };
    static LITERAL_14: StaticString = { static UNITS: [u8; 9] = *b"operation"; ascii(&UNITS) };
    static LITERAL_15: StaticString = { static UNITS: [u8; 44] = *b"($0)=>{const $1=[$0];return [$1,$1,()=>$1];}"; ascii(&UNITS) };
    static LITERAL_16: StaticString = { static UNITS: [u8; 6] = *b"()=>$0"; ascii(&UNITS) };
    static LITERAL_17: StaticString = { static UNITS: [u8; 13] = *b"factoryNormal"; ascii(&UNITS) };
    static LITERAL_18: StaticString = { static UNITS: [u8; 38] = *b"()=>{return {\"a\":3,\"b\":false,\"c\":77};}"; ascii(&UNITS) };
    static LITERAL_19: StaticString = { static UNITS: [u8; 12] = *b"factoryEarly"; ascii(&UNITS) };
    static LITERAL_20: StaticString = { static UNITS: [u8; 37] = *b"()=>{return {\"a\":3,\"b\":true,\"c\":77};}"; ascii(&UNITS) };
    static LITERAL_21: StaticString = { static UNITS: [u8; 7] = *b"failing"; ascii(&UNITS) };
    static LITERAL_22: StaticString = { static UNITS: [u8; 32] = *b"()=>{throw \"selected callback\";}"; ascii(&UNITS) };
    static LITERAL_23: StaticString = { static UNITS: [u8; 17] = *b"selected callback"; ascii(&UNITS) };
    [(String::from_static(&LITERAL_0), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
        let _b2404: Any = Function::function_with_text({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _frame = _self.frame();
            _frame.item(0).call_args(Values::new(&[(Any::view_argument(_args, 0) + f64_any(0x4014000000000000).view()).view()]))
        } fjs_0 }, 1, [Any::argument(_args, 2)], Some(String::from_static(&LITERAL_2))).to_any();
        if Any::view_argument(_args, 0).to_boolean() {
            if Any::view_argument(_args, 1).to_boolean() { return f64_any(0x4045000000000000); }
            return _b2404.view().call_args(Values::new(&[f64_any(0x4008000000000000).view()]));
        }
        _b2404.view().call_args(Values::new(&[f64_any(0x0).view()]))
    } fjs_0 }, length: 3, text: Some(&LITERAL_1) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_3), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
        let _b2408: Any = Function::function_with_text({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _frame = _self.frame();
            _frame.item(0).call_args(Values::new(&[Any::view_argument(_args, 0)]))
        } fjs_0 }, 1, [Any::argument(_args, 3)], Some(String::from_static(&LITERAL_5))).to_any();
        if Any::view_argument(_args, 0).to_boolean() {
            let _b4: Any = Any::view_argument(_args, 2).call_args(Values::new(&[]));
            let _b5: ViewAny<'_> = _b4.view().dot(Index::String(&LITERAL_6));
            if _b4.view().dot(Index::String(&LITERAL_7)).to_boolean() { return _b4.view().dot(Index::String(&LITERAL_8)).to_any(); }
            return _b2408.view().call_args(Values::new(&[_b5]));
        }
        _b2408.view().call_args(Values::new(&[Any::view_argument(_args, 1)]))
    } fjs_0 }, length: 4, text: Some(&LITERAL_4) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_9), {
        static FUNCTION_8: StaticFunction = StaticFunction { code: { fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _b553: ViewAny<'_> = Any::view_argument(_args, 0);
            let _b554: ViewAny<'_> = Any::view_argument(_args, 1);
            let _b555: ViewAny<'_> = Any::view_argument(_args, 2);
            let _b2413: Any = Function::function_with_text({ fn fjs_8(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
                let _frame = _self.frame();
                _frame.item(0).call_args(Values::new(&[(Any::view_argument(_args, 0) + f64_any(0x4014000000000000).view()).view()]))
            } fjs_8 }, 1, [_b555.to_any()], Some(String::from_static(&LITERAL_2))).to_any();
            if _b553.to_boolean() {
                if _b554.to_boolean() { return f64_any(0x4045000000000000); }
                return _b2413.view().call_args(Values::new(&[f64_any(0x4008000000000000).view()]));
            }
            _b2413.view().call_args(Values::new(&[f64_any(0x0).view()]))
        } fjs_8 }, length: 3, text: Some(&LITERAL_10) };
        let _b8: Any = Function::from_static(&FUNCTION_8).to_any();
        static FUNCTION_22: StaticFunction = StaticFunction { code: { fn fjs_22(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _b1463: ViewAny<'_> = Any::view_argument(_args, 0);
            let _b1464: ViewAny<'_> = Any::view_argument(_args, 1);
            let _b1465: ViewAny<'_> = Any::view_argument(_args, 2);
            let _b1466: ViewAny<'_> = Any::view_argument(_args, 3);
            let _b2417: Any = Function::function_with_text({ fn fjs_22(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
                let _frame = _self.frame();
                _frame.item(0).call_args(Values::new(&[Any::view_argument(_args, 0)]))
            } fjs_22 }, 1, [_b1466.to_any()], Some(String::from_static(&LITERAL_5))).to_any();
            if _b1463.to_boolean() {
                let _b11: Any = _b1465.call_args(Values::new(&[]));
                let _b12: ViewAny<'_> = _b11.view().dot(Index::String(&LITERAL_6));
                let _b2278: ViewAny<'_> = _b12;
                if _b11.view().dot(Index::String(&LITERAL_7)).to_boolean() { return _b11.view().dot(Index::String(&LITERAL_8)).to_any(); }
                return _b2417.view().call_args(Values::new(&[_b12]));
            }
            _b2417.view().call_args(Values::new(&[_b1464]))
        } fjs_22 }, length: 4, text: Some(&LITERAL_11) };
        let _b22: Any = Function::from_static(&FUNCTION_22).to_any();
        static FUNCTION_31: StaticFunction = StaticFunction { code: { fn fjs_31(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _b2422: ViewAny<'_> = Any::view_argument(_args, 0);
            let _b2423: ViewAny<'_> = Any::view_argument(_args, 1);
            let mut _b2424: Any = _b2422.to_any();
            let mut _b2425: Any = _b2423.to_any();
            let mut _b2426: Any = Nullish::Undefined.to_any();
            '_loop31: loop {
                let _b2048: Any = _b2424.clone();
                let _b2049: Any = _b2425.clone();
                if _b2048.view().gt(f64_any(0x0).view()).view().to_boolean() {
                    let _b2427: Any = _b2048.view() - f64_any(0x3ff0000000000000).view();
                    let _b2428: Any = _b2049.view() + f64_any(0x3ff0000000000000).view();
                    _b2424 = _b2427;
                    _b2425 = _b2428;
                    continue '_loop31;
                } else {
                    let _b2429: ViewAny<'_> = _b2049.view();
                    _b2426 = _b2429.to_any();
                    break '_loop31;
                }
            }
            let _b2067: Any = _b2426;
            _b2067
        } fjs_31 }, length: 2, text: Some(&LITERAL_12) };
        let _b31: Any = Function::from_static(&FUNCTION_31).to_any();
        { static VALUE: StaticObject<3> = StaticObject::new([(&LITERAL_0, StaticAny::function(&FUNCTION_8)), (&LITERAL_3, StaticAny::function(&FUNCTION_22)), (&LITERAL_13, StaticAny::function(&FUNCTION_31))]); Object::from_static(&VALUE).to_any() }
    }), (String::from_static(&LITERAL_14), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
        let _b1: Any = [Any::argument(_args, 0)].to_array().to_any();
        [_b1.clone(), _b1.clone(), Function::function_with_text({ fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {
            let _frame = _self.frame();
            _frame.item(0).to_any()
        } fjs_0 }, 0, [_b1.clone()], Some(String::from_static(&LITERAL_16))).to_any()].to_array().to_any()
    } fjs_0 }, length: 1, text: Some(&LITERAL_15) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_17), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { [(String::from_static(&LITERAL_6), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_7), false.to_any()), (String::from_static(&LITERAL_8), f64_any(0x4053400000000000))].to_object().to_any() } fjs_0 }, length: 0, text: Some(&LITERAL_18) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_19), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { [(String::from_static(&LITERAL_6), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_7), true.to_any()), (String::from_static(&LITERAL_8), f64_any(0x4053400000000000))].to_object().to_any() } fjs_0 }, length: 0, text: Some(&LITERAL_20) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_21), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::throw(String::from_static(&LITERAL_23).to_any()) } fjs_0 }, length: 0, text: Some(&LITERAL_22) }; Function::from_static(&VALUE).to_any() })].to_object().to_any()
}
