// Fixture source: `fjs/nanvm/fast/immutable_joins/module.f.js`; regenerate with `npm run gen`.

use nanvm_lib::vm::unstable::f64_any;
use nanvm_lib::vm::{
    Any, Function, Nullish, Object, StaticAny, StaticFunction, StaticObject, StaticString, String,
    ToAny, ToArray, ToObject, Values,
};

const fn ascii(text: &'static str) -> StaticString {
    // SAFETY: this generated program declares one descriptor for each literal value.
    unsafe { nanvm_lib::vm::ascii(text) }
}

#[rustfmt::skip]
#[allow(clippy::if_same_then_else)]
pub fn module() -> Result<Any, Any> {
    static LITERAL_0: StaticString = ascii("parameterizedJoin");
    static LITERAL_1: StaticString = ascii("($0,$1,$2)=>{const $3=($4)=>$2($4+5);if($0){if($1){return 42;}return $3(3);}return $3(0);}");
    static LITERAL_2: StaticString = ascii("($1)=>$0($1+5)");
    static LITERAL_3: StaticString = ascii("nested");
    static LITERAL_4: StaticString = ascii("($0,$1,$2,$3)=>{const $4=($5)=>$3($5);if($0){const $6=$2();const $7=$6.a;if($6.b){return $6.c;}return $4($7);}return $4($1);}");
    static LITERAL_5: StaticString = ascii("($1)=>$0($1)");
    static LITERAL_6: StaticString = ascii("a");
    static LITERAL_7: StaticString = ascii("b");
    static LITERAL_8: StaticString = ascii("c");
    static LITERAL_9: StaticString = ascii("graph");
    static LITERAL_10: StaticString = ascii("($0,$1,$2)=>{const $3=$0;const $4=$1;const $5=$2;const $6=($7)=>$5($7+5);if($3){if($4){return 42;}return $6(3);}return $6(0);}");
    static LITERAL_11: StaticString = ascii("($0,$1,$2,$3)=>{const $4=$0;const $5=$1;const $6=$2;const $7=$3;const $8=($9)=>$7($9);if($4){const $10=$6();const $11=$10.a;const $12=$11;if($10.b){return $10.c;}return $8($11);}return $8($5);}");
    static LITERAL_12: StaticString = ascii("($0,$1)=>{const $2=$0;const $3=$1;let $4=$2;let $5=$3;let $6=undefined;L0:while(true){const $7=$4;const $8=$5;if($7>0){const $9=$7-1;const $10=$8+1;$4=$9;$5=$10;continue L0;}else{const $11=$8;$6=$11;break L0;}}const $12=$6;return $12;}");
    static LITERAL_13: StaticString = ascii("tailSum");
    static LITERAL_14: StaticString = ascii("operation");
    static LITERAL_15: StaticString = ascii("($0)=>{const $1=[$0];return [$1,$1,()=>$1];}");
    static LITERAL_16: StaticString = ascii("()=>$0");
    static LITERAL_17: StaticString = ascii("factoryNormal");
    static LITERAL_18: StaticString = ascii("()=>{return {\"a\":3,\"b\":false,\"c\":77};}");
    static LITERAL_19: StaticString = ascii("factoryEarly");
    static LITERAL_20: StaticString = ascii("()=>{return {\"a\":3,\"b\":true,\"c\":77};}");
    static LITERAL_21: StaticString = ascii("failing");
    static LITERAL_22: StaticString = ascii("()=>{throw \"selected callback\";}");
    static LITERAL_23: StaticString = ascii("selected callback");
    Ok([(String::from_static(&LITERAL_0), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
        let _b2404: Any = Function::function_with_text({ fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _frame = Function::frame(_self);
            Any::call_slice(_frame.item(0), &[(Any::argument(_args, 0) + f64_any(0x4014000000000000))?])
        } fjs_0 }, 1, [Any::argument(_args, 2)], Some(String::from_static(&LITERAL_2))).to_any();
        if Any::to_boolean(&Any::argument(_args, 0)) {
            if Any::to_boolean(&Any::argument(_args, 1)) { return Ok(f64_any(0x4045000000000000)); }
            return Any::call_slice(_b2404.clone(), &[f64_any(0x4008000000000000)]);
        }
        Any::call_slice(_b2404.clone(), &[f64_any(0x0)])
    } fjs_0 }, length: 3, text: Some(&LITERAL_1) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_3), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
        let _b2408: Any = Function::function_with_text({ fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _frame = Function::frame(_self);
            Any::call_slice(_frame.item(0), &[Any::argument(_args, 0)])
        } fjs_0 }, 1, [Any::argument(_args, 3)], Some(String::from_static(&LITERAL_5))).to_any();
        if Any::to_boolean(&Any::argument(_args, 0)) {
            let _b4: Any = (Any::call_slice(Any::argument(_args, 2), &[]))?;
            let _b5: Any = (Any::dot(_b4.clone(), String::from_static(&LITERAL_6).to_any()).end())?;
            if Any::to_boolean(&(Any::dot(_b4.clone(), String::from_static(&LITERAL_7).to_any()).end())?) { return Any::dot(_b4.clone(), String::from_static(&LITERAL_8).to_any()).end(); }
            return Any::call_slice(_b2408.clone(), &[_b5.clone()]);
        }
        Any::call_slice(_b2408.clone(), &[Any::argument(_args, 1)])
    } fjs_0 }, length: 4, text: Some(&LITERAL_4) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_9), {
        static FUNCTION_8: StaticFunction = StaticFunction { code: { fn fjs_8(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _b553: Any = Any::argument(_args, 0);
            let _b554: Any = Any::argument(_args, 1);
            let _b555: Any = Any::argument(_args, 2);
            let _b2413: Any = Function::function_with_text({ fn fjs_8(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
                let _frame = Function::frame(_self);
                Any::call_slice(_frame.item(0), &[(Any::argument(_args, 0) + f64_any(0x4014000000000000))?])
            } fjs_8 }, 1, [_b555.clone()], Some(String::from_static(&LITERAL_2))).to_any();
            if Any::to_boolean(&_b553) {
                if Any::to_boolean(&_b554) { return Ok(f64_any(0x4045000000000000)); }
                return Any::call_slice(_b2413.clone(), &[f64_any(0x4008000000000000)]);
            }
            Any::call_slice(_b2413.clone(), &[f64_any(0x0)])
        } fjs_8 }, length: 3, text: Some(&LITERAL_10) };
        let _b8: Any = Function::from_static(&FUNCTION_8).to_any();
        static FUNCTION_22: StaticFunction = StaticFunction { code: { fn fjs_22(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _b1463: Any = Any::argument(_args, 0);
            let _b1464: Any = Any::argument(_args, 1);
            let _b1465: Any = Any::argument(_args, 2);
            let _b1466: Any = Any::argument(_args, 3);
            let _b2417: Any = Function::function_with_text({ fn fjs_22(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
                let _frame = Function::frame(_self);
                Any::call_slice(_frame.item(0), &[Any::argument(_args, 0)])
            } fjs_22 }, 1, [_b1466.clone()], Some(String::from_static(&LITERAL_5))).to_any();
            if Any::to_boolean(&_b1463) {
                let _b11: Any = (Any::call_slice(_b1465.clone(), &[]))?;
                let _b12: Any = (Any::dot(_b11.clone(), String::from_static(&LITERAL_6).to_any()).end())?;
                let _b2278: Any = _b12.clone();
                if Any::to_boolean(&(Any::dot(_b11.clone(), String::from_static(&LITERAL_7).to_any()).end())?) { return Any::dot(_b11.clone(), String::from_static(&LITERAL_8).to_any()).end(); }
                return Any::call_slice(_b2417.clone(), &[_b12.clone()]);
            }
            Any::call_slice(_b2417.clone(), &[_b1464.clone()])
        } fjs_22 }, length: 4, text: Some(&LITERAL_11) };
        let _b22: Any = Function::from_static(&FUNCTION_22).to_any();
        static FUNCTION_31: StaticFunction = StaticFunction { code: { fn fjs_31(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _b2422: Any = Any::argument(_args, 0);
            let _b2423: Any = Any::argument(_args, 1);
            let mut _b2424: Any = _b2422.clone();
            let mut _b2425: Any = _b2423.clone();
            let mut _b2426: Any = Nullish::Undefined.to_any();
            '_loop31: loop {
                let _b2048: Any = _b2424.clone();
                let _b2049: Any = _b2425.clone();
                if Any::to_boolean(&(Any::gt(_b2048.clone(), f64_any(0x0)))?) {
                    let _b2427: Any = (_b2048.clone() - f64_any(0x3ff0000000000000))?;
                    let _b2428: Any = (_b2049.clone() + f64_any(0x3ff0000000000000))?;
                    _b2424 = _b2427.clone();
                    _b2425 = _b2428.clone();
                    continue '_loop31;
                } else {
                    let _b2429: Any = _b2049.clone();
                    _b2426 = _b2429.clone();
                    break '_loop31;
                }
            }
            let _b2067: Any = _b2426.clone();
            Ok(_b2067)
        } fjs_31 }, length: 2, text: Some(&LITERAL_12) };
        let _b31: Any = Function::from_static(&FUNCTION_31).to_any();
        { static VALUE: StaticObject = StaticObject(&[(&LITERAL_0, StaticAny::Function(&FUNCTION_8)), (&LITERAL_3, StaticAny::Function(&FUNCTION_22)), (&LITERAL_13, StaticAny::Function(&FUNCTION_31))]); Object::from_static(&VALUE).to_any() }
    }), (String::from_static(&LITERAL_14), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
        let _b1: Any = [Any::argument(_args, 0)].to_array().to_any();
        Ok([_b1.clone(), _b1.clone(), Function::function_with_text({ fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> {
            let _frame = Function::frame(_self);
            Ok(_frame.item(0))
        } fjs_0 }, 0, [_b1.clone()], Some(String::from_static(&LITERAL_16))).to_any()].to_array().to_any())
    } fjs_0 }, length: 1, text: Some(&LITERAL_15) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_17), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> { Ok([(String::from_static(&LITERAL_6), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_7), false.to_any()), (String::from_static(&LITERAL_8), f64_any(0x4053400000000000))].to_object().to_any()) } fjs_0 }, length: 0, text: Some(&LITERAL_18) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_19), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> { Ok([(String::from_static(&LITERAL_6), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_7), true.to_any()), (String::from_static(&LITERAL_8), f64_any(0x4053400000000000))].to_object().to_any()) } fjs_0 }, length: 0, text: Some(&LITERAL_20) }; Function::from_static(&VALUE).to_any() }), (String::from_static(&LITERAL_21), { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_0(_self: &Function, _args: Values<'_>) -> Result<Any, Any> { Err(String::from_static(&LITERAL_23).to_any()) } fjs_0 }, length: 0, text: Some(&LITERAL_22) }; Function::from_static(&VALUE).to_any() })].to_object().to_any())
}
