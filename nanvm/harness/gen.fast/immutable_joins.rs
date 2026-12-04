// Fixture source: `fjs/nanvm/fast/immutable_joins/module.f.js`; regenerate with `npm run gen`.

use nanvm_lib::vm::unstable::f64_any;
use nanvm_lib::vm::{
    Any, Array, IStaticFunction, Nullish, StaticString, String, ToAny, ToArray, ToObject, ascii,
};

#[rustfmt::skip]
#[allow(clippy::if_same_then_else)]
pub fn module<A: IStaticFunction>(_runtime: Any<A>) -> Result<Any<A>, Any<A>> {
    static LITERAL_POOL: u8 = 0;
    static LITERAL_0: StaticString = ascii("parameterizedJoin").in_pool(&LITERAL_POOL);
    static LITERAL_1: StaticString = ascii("nested").in_pool(&LITERAL_POOL);
    static LITERAL_2: StaticString = ascii("a").in_pool(&LITERAL_POOL);
    static LITERAL_3: StaticString = ascii("b").in_pool(&LITERAL_POOL);
    static LITERAL_4: StaticString = ascii("c").in_pool(&LITERAL_POOL);
    static LITERAL_5: StaticString = ascii("graphParameterizedJoin").in_pool(&LITERAL_POOL);
    static LITERAL_6: StaticString = ascii("graphNested").in_pool(&LITERAL_POOL);
    static LITERAL_7: StaticString = ascii("operation").in_pool(&LITERAL_POOL);
    static LITERAL_8: StaticString = ascii("factoryNormal").in_pool(&LITERAL_POOL);
    static LITERAL_9: StaticString = ascii("factoryEarly").in_pool(&LITERAL_POOL);
    static LITERAL_10: StaticString = ascii("failing").in_pool(&LITERAL_POOL);
    static LITERAL_11: StaticString = ascii("selected callback").in_pool(&LITERAL_POOL);
    static LITERAL_12: StaticString = ascii("graphTailSum").in_pool(&LITERAL_POOL);
    Ok([(String::from_static(&LITERAL_0), A::static_function(|_self, _args| {
        let _b761: Any<A> = A::static_function(|_self, _args| { Any::call(A::frame(_self)[0].clone(), [(_args.argument(0) + f64_any(0x4014000000000000))?].to_array().to_any()) }, 1, [_args.argument(2)].to_array(), Some("($1)=>$0($1+5)")).to_any();
        if Any::<A>::to_boolean(&_args.argument(0)) {
            if Any::<A>::to_boolean(&_args.argument(1)) { return Ok(f64_any(0x4045000000000000)); }
            return Any::call(_b761.clone(), [f64_any(0x4008000000000000)].to_array().to_any());
        }
        Any::call(_b761.clone(), [f64_any(0x0)].to_array().to_any())
    }, 3, Array::default(), Some("($0,$1,$2)=>{const $3=($4)=>$2($4+5);if($0){if($1){return 42;}return $3(3);}return $3(0);}")).to_any()), (String::from_static(&LITERAL_1), A::static_function(|_self, _args| {
        let _b765: Any<A> = A::static_function(|_self, _args| { Any::call(A::frame(_self)[0].clone(), [_args.argument(0)].to_array().to_any()) }, 1, [_args.argument(3)].to_array(), Some("($1)=>$0($1)")).to_any();
        if Any::<A>::to_boolean(&_args.argument(0)) {
            let _b4: Any<A> = (Any::call(_args.argument(2), Array::default().to_any()))?;
            let _b5: Any<A> = (Any::dot(_b4.clone(), String::from_static(&LITERAL_2).to_any()).end())?;
            if Any::<A>::to_boolean(&(Any::dot(_b4.clone(), String::from_static(&LITERAL_3).to_any()).end())?) { return Any::dot(_b4.clone(), String::from_static(&LITERAL_4).to_any()).end(); }
            return Any::call(_b765.clone(), [_b5.clone()].to_array().to_any());
        }
        Any::call(_b765.clone(), [_args.argument(1)].to_array().to_any())
    }, 4, Array::default(), Some("($0,$1,$2,$3)=>{const $4=($5)=>$3($5);if($0){const $6=$2();const $7=$6.a;if($6.b){return $6.c;}return $4($7);}return $4($1);}")).to_any()), (String::from_static(&LITERAL_5), {
        let _b8: Any<A> = A::static_function(|_self, _args| {
            let _b337: Any<A> = _args.argument(0);
            let _b338: Any<A> = _args.argument(1);
            let _b339: Any<A> = _args.argument(2);
            let _b770: Any<A> = A::static_function(|_self, _args| { Any::call(A::frame(_self)[0].clone(), [(_args.argument(0) + f64_any(0x4014000000000000))?].to_array().to_any()) }, 1, [_b339.clone()].to_array(), Some("($1)=>$0($1+5)")).to_any();
            if Any::<A>::to_boolean(&_b337) {
                if Any::<A>::to_boolean(&_b338) { return Ok(f64_any(0x4045000000000000)); }
                return Any::call(_b770.clone(), [f64_any(0x4008000000000000)].to_array().to_any());
            }
            Any::call(_b770.clone(), [f64_any(0x0)].to_array().to_any())
        }, 3, Array::default(), Some("($0,$1,$2)=>{const $3=$0;const $4=$1;const $5=$2;const $6=($7)=>$5($7+5);if($3){if($4){return 42;}return $6(3);}return $6(0);}")).to_any();
        _b8.clone()
    }), (String::from_static(&LITERAL_6), {
        let _b13: Any<A> = A::static_function(|_self, _args| {
            let _b612: Any<A> = _args.argument(0);
            let _b613: Any<A> = _args.argument(1);
            let _b614: Any<A> = _args.argument(2);
            let _b615: Any<A> = _args.argument(3);
            let _b774: Any<A> = A::static_function(|_self, _args| { Any::call(A::frame(_self)[0].clone(), [_args.argument(0)].to_array().to_any()) }, 1, [_b615.clone()].to_array(), Some("($1)=>$0($1)")).to_any();
            if Any::<A>::to_boolean(&_b612) {
                let _b2: Any<A> = (Any::call(_b614.clone(), Array::default().to_any()))?;
                let _b3: Any<A> = (Any::dot(_b2.clone(), String::from_static(&LITERAL_2).to_any()).end())?;
                let _b713: Any<A> = _b3.clone();
                if Any::<A>::to_boolean(&(Any::dot(_b2.clone(), String::from_static(&LITERAL_3).to_any()).end())?) { return Any::dot(_b2.clone(), String::from_static(&LITERAL_4).to_any()).end(); }
                return Any::call(_b774.clone(), [_b3.clone()].to_array().to_any());
            }
            Any::call(_b774.clone(), [_b613.clone()].to_array().to_any())
        }, 4, Array::default(), Some("($0,$1,$2,$3)=>{const $4=$0;const $5=$1;const $6=$2;const $7=$3;const $8=($9)=>$7($9);if($4){const $10=$6();const $11=$10.a;const $12=$11;if($10.b){return $10.c;}return $8($11);}return $8($5);}")).to_any();
        _b13.clone()
    }), (String::from_static(&LITERAL_7), A::static_function(|_self, _args| {
        let _b1: Any<A> = [_args.argument(0)].to_array().to_any();
        Ok([_b1.clone(), _b1.clone(), A::static_function(|_self, _args| { Ok(A::frame(_self)[0].clone()) }, 0, [_b1.clone()].to_array(), Some("()=>$0")).to_any()].to_array().to_any())
    }, 1, Array::default(), Some("($0)=>{const $1=[$0];return [$1,$1,()=>$1];}")).to_any()), (String::from_static(&LITERAL_8), A::static_function(|_self, _args| { Ok([(String::from_static(&LITERAL_2), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_3), false.to_any()), (String::from_static(&LITERAL_4), f64_any(0x4053400000000000))].to_object().to_any()) }, 0, Array::default(), Some("()=>{return {\"a\":3,\"b\":false,\"c\":77};}")).to_any()), (String::from_static(&LITERAL_9), A::static_function(|_self, _args| { Ok([(String::from_static(&LITERAL_2), f64_any(0x4008000000000000)), (String::from_static(&LITERAL_3), true.to_any()), (String::from_static(&LITERAL_4), f64_any(0x4053400000000000))].to_object().to_any()) }, 0, Array::default(), Some("()=>{return {\"a\":3,\"b\":true,\"c\":77};}")).to_any()), (String::from_static(&LITERAL_10), A::static_function(|_self, _args| { Err(String::from_static(&LITERAL_11).to_any()) }, 0, Array::default(), Some("()=>{throw \"selected callback\";}")).to_any()), (String::from_static(&LITERAL_12), {
        let _b8: Any<A> = A::static_function(|_self, _args| {
            let _b789: Any<A> = _args.argument(0);
            let _b790: Any<A> = _args.argument(1);
            let mut _b791: Any<A> = _b789.clone();
            let mut _b792: Any<A> = _b790.clone();
            let mut _b793: Any<A> = Nullish::Undefined.to_any();
            '_loop8: loop {
                let _b337: Any<A> = _b791.clone();
                let _b338: Any<A> = _b792.clone();
                if Any::<A>::to_boolean(&(Any::gt(_b337.clone(), f64_any(0x0)))?) {
                    let _b794: Any<A> = (_b337.clone() - f64_any(0x3ff0000000000000))?;
                    let _b795: Any<A> = (_b338.clone() + f64_any(0x3ff0000000000000))?;
                    _b791 = _b794.clone();
                    _b792 = _b795.clone();
                    continue '_loop8;
                } else {
                    let _b796: Any<A> = _b338.clone();
                    _b793 = _b796.clone();
                    break '_loop8;
                }
            }
            let _b356: Any<A> = _b793.clone();
            Ok(_b356.clone())
        }, 2, Array::default(), Some("($0,$1)=>{const $2=$0;const $3=$1;let $4=$2;let $5=$3;let $6=undefined;L0:while(true){const $7=$4;const $8=$5;if($7>0){const $9=$7-1;const $10=$8+1;$4=$9;$5=$10;continue L0;}else{const $11=$8;$6=$11;break L0;}}const $12=$6;return $12;}")).to_any();
        _b8.clone()
    })].to_object().to_any())
}
