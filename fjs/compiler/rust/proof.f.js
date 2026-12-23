/**
 * Proofs for the `.rs` output branch of `fjs compile`.
 *
 * @import { Exp } from '../../edag/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertNotNullish as assertDefined, assertStructurallySame } from '../../asserts/module.f.js'
import { analysis } from '../../edag/analysis/module.f.js'
import { memo } from '../../edag/host/memo/module.f.js'
import { toEdag } from '../../edag/host/module.f.js'
import { bothUses, bundleBindings, bundleWith, generate, moduleDeclaration, itemTagged, itemWith, toRust, toRustMarked } from './module.f.js'
import { plainPrinter } from '../../rust/serializer/module.f.js'
import { toText, untagged } from '../../text/marked/module.f.js'
import { unmarkedWords, wordsOf } from '../../edag/rust/unmarked/module.f.js'
import { unwrap } from '../../types/result/module.f.js'
import { runtimeGraph } from '../embedded_runtime/module.f.js'
import { bundleOf, toRustOver } from './runtime/module.f.js'
import { unresolved } from '../edag/module.f.js'
import { parse } from '../transpiler/module.f.js'
import { _rustOf, demo } from './demo.f.js'
import { examples } from '../examples/module.f.js'
import { htmlToString } from '../../media/html/module.f.js'
import { toJson } from '../../media/json/module.f.js'

/** The shared examples the Rust output refuses: the two the front end does, and the imports it has no file set for. */
const refusedByRust = ['An import', 'A named import and a call', 'A module imported twice', 'A cyclic import', 'Hex escape', 'Non-breaking space', 'Non-ASCII identifier', 'Parse error']

/** The writer over the linked runtime, built once for every example. */
const toRustWithRuntime = toRustOver(runtimeGraph)

export const proof = {
    linkedBindings: () => {
        const rust = assertOk(toRustWithRuntime(['Number.isNaN']))
        assert(rust.includes('fn builtin_number_is_nan() -> Any {'))
        assert(rust.includes('\n    builtin_number_is_nan()\n') && !rust.includes('let runtime: Any'))
        const of = bundleOf(plainPrinter)(runtimeGraph)
        const bound = assertOk(of({ statics: ['Object.is'], members: [], operators: [] }))
        assert(bundleBindings(plainPrinter, 'rt', bound).join('\n').includes('let (rt, builtin_object_is) = {'))
        const members = assertOk(of({ statics: [], members: [], operators: [] }))
        assert(bundleBindings(plainPrinter, 'rt', members).join('\n').includes('let rt: Any = {'))
    },
    nativeStrings: () => {
        const value = /** @type {const} */ ('x\ud800')
        const graph = /** @type {Exp} */ (['[]', [value, ['=>', 0, [], value], '']])
        const rust = assertOk(toRust(graph))
        assertEq(rust, toText(assertOk(toRustMarked(graph))))
        assertEq(rust.split('static UNITS: [u16; 2] = [120, 55296]; utf16(&UNITS)').length, 2)
        assert(rust.includes('StaticAny::string(&LITERAL_0)'))
        assert(rust.includes('String::from_static(&LITERAL_0)'))
        assert(rust.includes('use nanvm_lib::vm::known_strings::EMPTY as LITERAL_'))
        assert(rust.includes('pub fn module()'))
    },
    deferredLoweringIsDisplayed: () => {
        for (const source of ['export default 1==1;', 'export default (a,x)=>a==x;', 'export default ()=>{return 1;const unused=2==2;};']) {
            const result = _rustOf(source)
            assert(result[0] === 'error')
            assertEq(result[1], '== AST-to-FAST conversion is not implemented')
            const html = htmlToString(demo.view(source))
            assert(html.includes('== AST-to-FAST conversion is not implemented'), html)
            assert(html.includes('data-result="error"'), html)
            assert(!html.includes('<svg'), html)
        }
    },
    /**
     * A module's scope as one named item, with the names it
     * spells, which `generate` prints as `module` and the static runtime
     * as `runtime`, giving its built-ins their texts.
     */
    itemTagged: () => {
        const given = /** @type {Exp} */ (['=>', 1, [], ['arg', 0]])
        const { lines, uses } = unwrap(itemTagged('runtime', e => e === given ? 'function id() { [native code] }' : undefined, null)(['{}', [[':', 'id', given]]]))
        assertEq(lines.map(untagged).join('\n'), "#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn runtime() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 2] = *b\"id\"; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 31] = *b\"function id() { [native code] }\"; ascii(&UNITS) };\n    { static VALUE: StaticObject<1> = { static ITEM_0: StaticFunction = StaticFunction { code: { fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::argument(_args, 0) } fjs_1 }, length: 1, text: Some(&LITERAL_1) }; StaticObject::new([(&LITERAL_0, StaticAny::function(&ITEM_0))]) }; Object::from_static(&VALUE).to_any() }\n}")
        assertEq(uses.vm.join(), "Object,StaticAny,StaticFunction,StaticObject,StaticString,ToAny,Values,ViewFunction,ascii")
        assertEq(uses.unstable.join(), '')
        // a module takes no parameter, and one that reaches a built-in —
        // a static read, a member call — is refused without its runtime
        assertEq(unwrap(itemTagged('module', undefined, 'runtime')(1)).lines.map(untagged).join('\n'), '#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    f64_any(0x3ff0000000000000)\n}')
        assertEq(assertError(itemTagged('module', undefined, 'runtime')(['Object.is']))[0], 'no runtime for a module that reads a built-in: bundle one')
    },
    /** A generated module index declares a sibling Rust file. */
    moduleDeclaration: () => {
        assertEq(moduleDeclaration('at'), 'pub mod at;')
    },
    bothUses: () => {
        assertStructurallySame(bothUses({ vm: ['b', 'a'], unstable: ['x'] }, { vm: ['c', 'a'], unstable: [] }), { vm: ['a', 'b', 'c'], unstable: ['x'] })
    },
    /**
     * A module that carries its runtime: the runtime value is built first,
     * under the parameter's name, which the module's scope reads, and the
     * parameter itself is unread. The module's scope declares no literal
     * the runtime's declared, and the item spells the names of both.
     */
    bundle: () => {
        const bundle = bundleWith(plainPrinter)
        const item = itemWith(plainPrinter)
        /** @type {Exp} */
        const given = ['=>', 0, [], 'a']
        const runtime = unwrap(bundle(undefined, [[given, 'provided', 'make()']])(['{}', [[':', 'k', given], [':', 'a', 'a']]]))
        const { lines, uses } = unwrap(item('module', undefined, 'runtime', [], runtime)(['[]', ['a', 'k', ['Object.is']]]))
        assertEq(lines.join('\n'), '#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\n#[allow(unused_variables)]\npub fn module() -> Any {\n    let provided: Any = make();\n    static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"k"; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };\n    let runtime: Any = {\n        [(String::from_static(&LITERAL_0), provided.clone()), (String::from_static(&LITERAL_1), String::from_static(&LITERAL_1).to_any())].to_object().to_any()\n    };\n    use nanvm_lib::vm::known_strings::STATIC as LITERAL_2;\n    static LITERAL_3: StaticString = { static UNITS: [u8; 9] = *b"Object.is"; ascii(&UNITS) };\n    [String::from_static(&LITERAL_1).to_any(), String::from_static(&LITERAL_0).to_any(), static_read_keys(runtime.view(), String::from_static(&LITERAL_2), String::from_static(&LITERAL_3))].to_array().to_any()\n}')
        assertStructurallySame(uses, { vm: ['StaticString', 'String', 'ToAny', 'ToArray', 'ToObject', 'ascii'], unstable: ['static_read_keys'] })
        // A body may not read the runtime it builds, and says so; one with no bundle builds none.
        const none = unwrap(bundle(undefined, [])(['{}', []]))
        const unread = unwrap(item('module', undefined, 'runtime', [], none)(['[]', [1]])).lines
        assertEq(unread.slice(0, 4).join('\n'), '#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\n#[allow(unused_variables)]\npub fn module() -> Any {')
        assert(!unwrap(item('module', undefined, 'runtime')(['[]', [1]])).lines.includes('#[allow(unused_variables)]'))
    },
    suppliedValueIdentity: () => {
        const first = /** @type {Exp} */ (['=>', 0, [], 7])
        const other = /** @type {Exp} */ (['=>', 0, [], 7])
        const value = /** @type {Exp} */ (['[]', [first, first, other]])
        const result = assertOk(itemTagged('module', undefined, null, [[first, 'provided', 'make_value()']])(value))
        const rust = result.lines.map(untagged).join('\n')
        assert(rust.includes('let provided: Any = make_value();'))
        assert(rust.includes('[provided.clone(), provided.clone(), { static VALUE: StaticFunction = StaticFunction {'))
        assert(rust.includes('*b"()=>7"'))
    },
    structuralRefusals: () => {
        for (const length of [-0, -1, 0.5, NaN, Infinity]) {
            const graph = /** @type {Exp} */ (['=>', length, [], 1])
            const error = `no Rust spelling for this module: invalid function length: =>,${length},,1`
            assertEq(assertError(toRust(graph)), error)
            assertEq(assertError(toRustMarked(graph)), error)
        }
        /** @type {Exp} */
        const shared = ['[]', []]
        // a node of two scopes is written in each
        const result = assertOk(toRust(['[]', [shared, ['=>', 0, [], shared]]]))
        assert(result.includes("static ITEM_0: StaticArray<0> = StaticArray::new([]); static ITEM_1: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Array::default().to_any() } fjs_2 }"), result)
    },
    throw: {
        invalidLength: [-0, -1, 0.5, NaN, Infinity].map(length => () => generate(['=>', length, [], 1])),
        invalidBindingThroughGenerate: () => generate(['=>', 1, [], ['arg', 16]]),
        overLimitLengthThroughGenerate: () => generate(['=>', 17, [], 1]),
    },
    /**
     * A whole module whose sharing is implicit — two references to the same
     * array by identity, as two `cref`s to one `const` lower — gets exactly
     * one temporary, cloned at each reference, and picks only the
     * `nanvm_lib::vm` names and the one `unstable` helper its own body
     * needs.
     */
    generate: () => {
        /** @type {Exp} */
        const base = ['[]', [1, 2]]
        /** @type {Exp} */
        const root = ['[]', [base, base]]
        assertEq(generate(root), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{Any, Array, StaticAny, StaticArray, ToAny};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static ARRAY_0: StaticArray<2> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000)), StaticAny::number(f64::from_bits(0x4000000000000000))]);\n    let _b0: Any = Array::from_static(&ARRAY_0).to_any();\n    { static VALUE: StaticArray<2> = StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)]); Array::from_static(&VALUE).to_any() }\n}\n')
    },
    /**
     * Property access on an object literal declares each distinct string
     * once as a static of the module and loads it as a key or a value, with
     * the `nanvm_lib::vm` names the statics spell and the `ToObject` import
     * the object needs. The read returns the module's value.
     */
    generatePropertyAccess: () => {
        /** @type {Exp} */
        const root = ['.', ['{}', [[':', 'a', 'x']]], 'a']
        assertEq(generate(root), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{Any, Index, Object, StaticAny, StaticObject, StaticString, ToAny, ascii};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"x"; ascii(&UNITS) };\n    ({ static VALUE: StaticObject<1> = StaticObject::new([(&LITERAL_0, StaticAny::string(&LITERAL_1))]); Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end()\n}\n')
    },
    /**
     * A two-level chain completes the inner read before attempting
     * the outer property read. An inner throw stops the chain.
     */
    generatePropertyChain: () => {
        /** @type {Exp} */
        const root = ['.', ['.', ['{}', [[':', 'a', ['{}', [[':', 'b', 1]]]]]], 'a'], 'b']
        assertEq(generate(root), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{Any, Index, Object, StaticAny, StaticObject, StaticString, ToAny, ascii};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 1] = *b"a"; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 1] = *b"b"; ascii(&UNITS) };\n    ({ static VALUE: StaticObject<1> = { static ITEM_0: StaticObject<1> = StaticObject::new([(&LITERAL_1, StaticAny::number(f64::from_bits(0x3ff0000000000000)))]); StaticObject::new([(&LITERAL_0, StaticAny::object(&ITEM_0))]) }; Object::from_static(&VALUE).to_any() }).view().dot_index(Index::String(&LITERAL_0)).end().view().dot_index(Index::String(&LITERAL_1)).end()\n}\n')
    },
    /** A constant default export needs no bindings, one literal, one import. */
    generateConstant: () => {
        assertEq(generate(null), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{Any, Nullish, ToAny};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    Nullish::Null.to_any()\n}\n')
    },
    /** A bigint literal is a static of the module, its sign and words, loaded as a `BigInt`: the module imports the names that spells, and nothing from `unstable`. */
    generateBigint: () => {
        assertEq(generate(-5n), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::sign::Sign;\nuse nanvm_lib::vm::{Any, BigInt, StaticBigInt, ToAny};\n\nconst fn bigint(sign: Sign, words: &\'static [u64]) -> StaticBigInt {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::bigint(sign, words) }\n}\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000005]; bigint(Sign::Negative, &WORDS) };\n    BigInt::from_static(&LITERAL_0).to_any()\n}\n')
    },
    /** A bigint past `i64` is the same static with more words, and the same imports. */
    generateWideBigint: () => {
        assertEq(generate(2n ** 64n), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::sign::Sign;\nuse nanvm_lib::vm::{Any, BigInt, StaticBigInt, ToAny};\n\nconst fn bigint(sign: Sign, words: &\'static [u64]) -> StaticBigInt {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::bigint(sign, words) }\n}\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 2] = [0x0000000000000000, 0x0000000000000001]; bigint(Sign::Positive, &WORDS) };\n    BigInt::from_static(&LITERAL_0).to_any()\n}\n')
    },
    /**
     * A module with an unreached `const` — `const unused = [1]; export
     * default 42;` — links to a `,` root (`fjs/compiler/edag/module.f.js`'s
     * `resolve` anchors what the export does not reach rather than dropping
     * it): the unused `const` is still established in a required prepared
     * binding, and the export's value is the module's.
     */
    generateComma: () => {
        assertEq(generate([',', [['[]', [1]], 42]]), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{Any, Array, StaticAny, StaticArray, ToAny};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static ARRAY_72: StaticArray<1> = StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000))]);\n    let _b72: Any = Array::from_static(&ARRAY_72).to_any();\n    f64_any(0x4045000000000000)\n}\n')
    },
    /** An interpreted function value compiles without the corpus's helper. */
    undefinedFunctionValue: () => {
        const code = assertOk(analysis(['=>', 0, [], ['undefined']]))
        const value = toEdag(assertOk(memo(code)({ args: [] })))
        assertEq(assertOk(toRust(value)), "// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{\n    Any, Function, Nullish, StaticFunction, StaticString, ToAny, Values, ViewFunction, ascii,\n};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 13] = *b\"()=>undefined\"; ascii(&UNITS) };\n    { static VALUE: StaticFunction = StaticFunction { code: { fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Nullish::Undefined.to_any() } fjs_1 }, length: 0, text: Some(&LITERAL_0) }; Function::from_static(&VALUE).to_any() }\n}\n")
    },
    /**
     * A module holds the compiled function in a descriptor: `const f = (...a) => a[0]; export default f(41);`,
     * the callee established before its arguments, and the call returning
     * its value directly.
     */
    generateFunctionCall: () => {
        /** @type {Exp} */
        const root = ['()', ['=>', 0, [], ['.', ['rest'], 0]], [41]]
        assertEq(generate(root), "// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{\n    Any, Function, Index, StaticFunction, StaticString, ToAny, Values, ViewFunction, ascii,\n};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 14] = *b\"(...$0)=>$0[0]\"; ascii(&UNITS) };\n    static FUNCTION_2: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _b92: Any = Any::rest(_args, 0).to_any();\n        _b92.view().dot(Index::Element(0)).to_any()\n    } fjs_2 }, length: 0, text: Some(&LITERAL_0) };\n    let _b2: Any = Function::from_static(&FUNCTION_2).to_any();\n    _b2.view().call_args(Values::new(&[f64_any(0x4044800000000000).view()]))\n}\n")
    },
    /**
     * A function whose body binds a temporary of its own — `const f =
     * (...a) => { const first = a[0]; return [first, first]; }; export
     * default f(1);` — is a closure over a block, one line under another
     * inside the callee binding. Prepared identities give the body its own
     * binding names.
     */
    generateFunctionScope: () => {
        /** @type {Exp} */
        const first = ['.', ['rest'], 0]
        assertEq(generate(['()', ['=>', 0, [], ['[]', [first, first]]], [1]]), "// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{\n    Any, Function, Index, StaticFunction, StaticString, ToAny, ToArray, Values, ViewAny,\n    ViewFunction, ascii,\n};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 41] = *b\"(...$0)=>{const $1=$0[0];return [$1,$1];}\"; ascii(&UNITS) };\n    static FUNCTION_3: StaticFunction = StaticFunction { code: { fn fjs_3(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _b132: Any = Any::rest(_args, 0).to_any();\n        let _b1: ViewAny<'_> = _b132.view().dot(Index::Element(0));\n        [_b1.to_any(), _b1.to_any()].to_array().to_any()\n    } fjs_3 }, length: 0, text: Some(&LITERAL_0) };\n    let _b3: Any = Function::from_static(&FUNCTION_3).to_any();\n    _b3.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()]))\n}\n")
    },
    /**
     * One function called twice is one shared node — `const f`, referenced
     * twice — bound once and cloned at each call, so the two calls share
     * an identity as they do in JavaScript; each call's arguments and its
     * value, referenced once, are moved.
     */
    generateSharedFunction: () => {
        /** @type {Exp} */
        const f = ['=>', 0, [], ['rest']]
        assertEq(generate(['[]', [['()', f, [1]], ['()', f, [2]]]]), "// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{\n    Any, Function, StaticFunction, StaticString, ToAny, ToArray, Values, ViewFunction, ascii,\n};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 11] = *b\"(...$0)=>$0\"; ascii(&UNITS) };\n    static FUNCTION_1: StaticFunction = StaticFunction { code: { fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _b58: Any = Any::rest(_args, 0).to_any();\n        _b58\n    } fjs_1 }, length: 0, text: Some(&LITERAL_0) };\n    let _b1: Any = Function::from_static(&FUNCTION_1).to_any();\n    [_b1.view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()])), _b1.view().call_args(Values::new(&[f64_any(0x4000000000000000).view()]))].to_array().to_any()\n}\n")
    },
    /**
     * A string literal spelling a marker — the name of a helper, an
     * import, the function binding — is data: the module imports nothing
     * for it, since the literal carries only text.
     */
    generateStringSpellingMarkers: () => {
        assertEq(generate(['[]', ['static_function(', 'Array::default', 'f64_any(']]), '// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::vm::{Any, Array, StaticAny, StaticArray, StaticString, ToAny, ascii};\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 16] = *b"static_function("; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 14] = *b"Array::default"; ascii(&UNITS) };\n    static LITERAL_2: StaticString = { static UNITS: [u8; 8] = *b"f64_any("; ascii(&UNITS) };\n    { static VALUE: StaticArray<3> = StaticArray::new([StaticAny::string(&LITERAL_0), StaticAny::string(&LITERAL_1), StaticAny::string(&LITERAL_2)]); Array::from_static(&VALUE).to_any() }\n}\n')
    },
    toRust: {
        lengthLimit: () => {
            for (const graph of /** @type {readonly Exp[]} */ ([
                ['=>', 17, [], 1],
                ['=>', 2 ** 32, [], 1],
                ['=>', 0, [], ['=>', 17, [], 1]],
                ['=>', 0, [['=>', 17, [], 1]], ['frame', 0]],
                ['?:', true, 1, ['=>', 17, [], 1]],
                ['{}', [[':', 'f', ['=>', 17, [], 1]]]],
            ])) { assertEq(toRust(graph)[0], 'error') }
            for (const body of /** @type {readonly Exp[]} */ ([1, ['arg', 15], ['rest']])) {
                assertEq(toRust(['=>', 16, [], body])[0], 'ok')
            }
        },
        refusedParameterBindings: () => {
            assertStructurallySame(toRust(['=>', 1, [], ['arg', 16]]),
                ['error', 'no Rust spelling for this module: invalid argument index or scope: =>,1,,arg,16'])
            for (const index of [-0, -1, 0.5, NaN, Infinity]) {
                assertEq(toRust(['=>', 1, [], ['arg', index]])[0], 'error')
            }
            for (const e of /** @type {readonly Exp[]} */ ([
                // The module is no call: it has no argument and no rest.
                ['arg', 0], ['rest'],
                ['=>', 1, [], ['args']],
                // The retired complete list is refused at arity 0 too, where
                // `['rest']` is the complete supplied array.
                ['=>', 0, [], ['args']],
                ['=>', 1, [], ['?:', true, 0, ['arg', 16]]],
                ['=>', 2, [], ['=>', 0, [], ['arg', 16]]],
                ['=>', 1, [], ['=>', 2, [['arg', 16]], ['arg', 0]]],
            ])) { assertEq(toRust(e)[0], 'error') }
        },
        /**
         * An argument past the function's `length` is read as any other,
         * `undefined` where the call passed fewer: no rest array is formed
         * to read it from, and the `length` the function reports is still
         * the one its node names.
         */
        argumentsPastLength: () => {
            const result = assertOk(toRust(['=>', 1, [], ['arg', 1]]))
            assert(result.includes("{ fn fjs_1(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::argument(_args, 1) } fjs_1 }, length: 1, text: Some(&LITERAL_0) }"), result)
            assert(result.includes('static LITERAL_0: StaticString = { static UNITS: [u8; 21] = *b"($0,$1=undefined)=>$1"; ascii(&UNITS) };'), result)
            assert(!result.includes('Any::rest('), result)
            for (const e of /** @type {readonly Exp[]} */ ([
                ['=>', 0, [], ['arg', 0]],
                ['=>', 1, [], ['?:', true, 0, ['arg', 1]]],
                // A nested body's index belongs to that function, not its parent.
                ['=>', 2, [], ['=>', 0, [], ['arg', 1]]],
                // A nested frame belongs to the parent, not the new function.
                ['=>', 1, [], ['=>', 2, [['arg', 1]], ['arg', 0]]],
            ])) { assertEq(toRust(e)[0], 'ok') }
        },
        fixedAndCapturedBindings: () => {
            for (const e of /** @type {readonly Exp[]} */ ([
                ['=>', 1, [], ['arg', 0]],
                ['=>', 16, [], ['arg', 15]],
                ['=>', 2, [], ['=>', 0, [['arg', 1], ['rest']], ['frame', 1]]],
            ])) { assertEq(toRust(e)[0], 'ok') }
        },
        ok: () => {
            const result = toRust(null)
            assertEq(result[0], 'ok')
            assert(result[1].includes('pub fn module() -> Any {'), result)
        },
        /**
         * A node the module scope refuses — here, an unlinked import
         * argument — is a `Result` error against the output, not a
         * thrown exception a compiler caller has to catch.
         */
        refused: () => {
            const result = toRust(['args'])
            assertEq(result[0], 'error')
            assert(typeof result[1] === 'string' && result[1].length > 0, result)
        },
        /**
         * `false && (1n / 0n)`: canonical conditional lowering keeps the
         * throwing operation inside the unselected branch, so the
         * module answers `false` where a by-value spelling would have
         * thrown. The node comes in directly, as every other node this
         * route is proven on does; the same four from source, through the
         * whole of `fjs compile`, are `nanvm/harness/fixtures/lazy.mjs`,
         * run against `nanvm-lib`.
         */
        lazyOperator: () => {
            assertStructurallySame(toRust(['&&', false, ['/', 1n, 0n]]), ['ok','// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::sign::Sign;\nuse nanvm_lib::vm::{Any, BigInt, StaticBigInt, ToAny};\n\nconst fn bigint(sign: Sign, words: &\'static [u64]) -> StaticBigInt {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::bigint(sign, words) }\n}\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };\n    static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };\n    Any::logical_and(false.to_any(), || BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any())\n}\n'])
            assertEq(toRust(['||', true, ['/', 1n, 0n]])[0], 'ok')
            assertEq(toRust(['??', 1, ['/', 1n, 0n]])[0], 'ok')
        },
        /**
         * `?:` with a throwing unselected arm becomes a Rust `if`: only
         * the selected arm is evaluated, and each arm supplies its value.
         */
        conditional: () => {
            assertStructurallySame(toRust(['?:', true, 1, ['/', 1n, 0n]]), ['ok','// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::sign::Sign;\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{Any, BigInt, StaticBigInt, ToAny};\n\nconst fn bigint(sign: Sign, words: &\'static [u64]) -> StaticBigInt {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::bigint(sign, words) }\n}\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };\n    static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };\n    if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else { BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any() }\n}\n'])
        },
        /**
         * A `const` reached eagerly once and lazily once — `const c = [];
         * export default [c, a && c]` — is a temporary before the root,
         * established there as JavaScript establishes a `const` at its
         * declaration, and the selected branch clones it.
         */
        sharedThroughLazyOperand: () => {
            /** @type {Exp} */
            const c = ['[]', []]
            const result = toRust(['[]', [c, ['&&', false, c]]])
            assertEq(result[0], 'ok')
            assert(result[1].includes('    static ARRAY_0: StaticArray<0> = StaticArray::new([]);\n    let _b0: Any = Array::from_static(&ARRAY_0).to_any();\n    [_b0.clone(), ViewAny::constant(StaticAny::boolean(false)).logical_and_view(|| _b0.view()).to_any()].to_array().to_any()'), result)
        },
        /**
         * Preparation owns lazy sharing. A value used within one arm binds
         * in that arm; sharing across lazy regions uses a memoized binding
         * when identity requires it. Neither form initializes the value
         * before a selected path demands it. Pure operation values may be
         * repeated under independent guards without changing their result.
         */
        sharedOnlyThroughLazyOperands: () => {
            /** @type {Exp} */
            const boom = ['/', 1n, 0n]
            const owned = toRust(['?:', true, 1, ['[]', [boom, boom]]])
            assertEq(owned[0], 'ok')
            assert(owned[1].includes('    if true.to_any().view().to_boolean() { f64_any(0x3ff0000000000000) } else {\n        let _b0: Any = BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any();\n        [_b0.clone(), _b0.clone()].to_array().to_any()\n    }'), owned)
            assertStructurallySame(
                toRust(['[]', [['&&', true, boom], ['&&', false, boom]]]),
                ['ok','// @generated by `fjs compile`. Do not edit: recompile the source module instead.\n\nuse nanvm_lib::sign::Sign;\nuse nanvm_lib::vm::{Any, BigInt, StaticBigInt, ToAny, ToArray};\n\nconst fn bigint(sign: Sign, words: &\'static [u64]) -> StaticBigInt {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::bigint(sign, words) }\n}\n\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn module() -> Any {\n    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x0000000000000001]; bigint(Sign::Positive, &WORDS) };\n    static LITERAL_1: StaticBigInt = { static WORDS: [u64; 0] = []; bigint(Sign::Positive, &WORDS) };\n    [Any::logical_and(true.to_any(), || BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any()), Any::logical_and(false.to_any(), || BigInt::from_static(&LITERAL_0).to_any() / BigInt::from_static(&LITERAL_1).to_any())].to_array().to_any()\n}\n'])
            /** @type {Exp} */
            const c = ['[]', [1]]
            assertEq(toRust(['[]', [['&&', true, c], ['&&', false, c]]])[0], "ok")
            /** @type {Exp} */
            const empty = ['[]', []]
            assertEq(toRust(['[]', [['&&', true, empty], ['&&', false, empty]]])[0], 'ok')
            assertEq(toRust(['=>', 0, [], ['?:', true, ['rest'], ['rest']]])[0], 'ok')
        },
        /**
         * Module imports must be linked before Rust output. Function-local
         * rest is bound by its invocation and remains valid.
         */
        refusedArgsInModuleScope: () => {
            assertEq(toRust(['args'])[0], 'error')
            assertEq(toRust(['[]', [['args']]])[0], 'error')
            assertEq(toRust(['=>', 0, [], ['rest']])[0], 'ok')
        },
        /**
         * A frame slot too: a module has none, a function body has its own.
         * The refusal is the analysis's, before anything is printed.
         */
        refusedFrameInModuleScope: () => {
            assertStructurallySame(toRust(['frame', 0]),
                ['error', 'no Rust spelling for this module: invalid frame slot index or scope: frame,0'])
            assertEq(toRust(['=>', 0, [['[]', []]], ['frame', 0]])[0], 'ok')
        },
        /**
         * A property read on a nullish base compiles: the `.rs` output is a
         * program, and the throw is the VM's when it runs, reported by the
         * harness as `RunError::Thrown` — `nanvm/harness/fixtures/nullish.mjs`.
         */
        nullishBase: () => {
            assertEq(toRust(['.', null, 'a'])[0], 'ok')
        },
        /**
         * A string no Rust `&str` can hold, one with a lone surrogate, is
         * spelled by its code units in a static and imports the names that spells.
         */
        loneSurrogate: () => {
            const result = toRust('\ud800')
            assertEq(result[0], 'ok')
            const text = /** @type {string} */ (result[1])
            assert(text.includes('    static LITERAL_0: StaticString = { static UNITS: [u16; 1] = [55296]; utf16(&UNITS) };\n    String::from_static(&LITERAL_0).to_any()'), text)
            assert(text.includes('use nanvm_lib::vm::{Any, StaticString, String, ToAny};\n\nconst fn utf16(units: &\'static [u16]) -> StaticString {\n    // SAFETY: this generated program declares one constant for each literal value.\n    unsafe { nanvm_lib::vm::utf16(units) }\n}'), text)
        },
        /**
         * A bigint no `i64` can hold is written as its sign and words, where
         * it was once refused against the output.
         */
        wideBigint: () => {
            const result = toRust(2n ** 63n)
            assertEq(result[0], 'ok')
            assert(result[1].includes('    static LITERAL_0: StaticBigInt = { static WORDS: [u64; 1] = [0x8000000000000000]; bigint(Sign::Positive, &WORDS) };\n    BigInt::from_static(&LITERAL_0).to_any()'), result)
        },
    },
    /**
     * **Every shared example is proved to behave as its name says.** The
     * list is the compiler's regression table: a program the parser refuses,
     * or an import the Rust output has no file set for, is shown as a refusal,
     * and the rest compile to a module. A name that stops being true fails
     * here rather than on a page.
     */
    demo: {
        examples: () => {
            /** @type {(name: string) => Result<string, string>} */
            const rustOf = name => {
                const result = _rustOf(assertDefined(examples.find(([n]) => n === name))[1])
                return result[0] === 'ok' ? ['ok', toText(result[1])] : result
            }
            for (const [name] of examples) {
                assertEq(rustOf(name)[0], refusedByRust.includes(name) ? 'error' : 'ok')
            }
            assert(rustOf('Sharing: a const used twice')[1].includes('StaticArray::new([StaticAny::array(&ARRAY_0), StaticAny::array(&ARRAY_0)])'), 'sharing uses one static')
            const conversion = rustOf('Number conversion')[1]
            assert(conversion.includes('static LITERAL_1: StaticString = { static UNITS: [u8; 4] = *b"0x10"; ascii(&UNITS) };') && conversion.includes('Any::number(String::from_static(&LITERAL_1).to_any())'), 'the conversion is `Any::number`')
            assert(rustOf('An import')[1].includes('args'), 'the import is refused for reading its arguments')
            assertEq(rustOf('Hex escape')[1], 'unexpected token')
        },
        // What the printer says it wrote, and nothing else: the marked text is
        // the plain text, and every run is a word, a literal or a comment of
        // the kinds below, in the places Rust spells them.
        marked: () => {
            for (const [name, source] of examples) {
                const result = _rustOf(source)
                if (result[0] === 'error') { continue }
                const text = toText(result[1])
                assertEq(text, unwrap(toRustWithRuntime(unresolved(unwrap(parse('')(source))).edag)), name)
                // and the converse: nothing the printer marks is left plain, which
                // an allowed-list of forms cannot see, since a mark that goes
                // missing changes no text
                assertEq(toJson(unmarkedWords(result[1])), '[]', name)
                // and every other word is a name: the printer's data is all inside
                // string literals, so what stays plain is punctuation and blanks
                assertEq(toJson(result[1].flatMap(([run, kind]) => kind === undefined ? wordsOf(run) : [])), '[]', name)
                for (const [run, kind] of result[1]) {
                    if (kind === 'identifier') { assert(![...run].some(c => c === '$' || c === ':'), `${name}: ${run}`); assert(!'0123456789'.includes(run[0]), `${name}: ${run}`) }
                    if (kind === 'keyword') { assert(['use', 'as', 'pub', 'const', 'fn', 'static', 'unsafe', 'let', 'mut', 'loop', 'while', 'if', 'else', 'break', 'continue'].includes(run), `${name}: ${run}`) }
                    if (kind === 'literal') { assert(['true', 'false'].includes(run), `${name}: ${run}`) }
                    if (kind === 'string') { assert((run.startsWith('"') || run.startsWith('b"')) && run.endsWith('"'), `${name}: ${run}`) }
                    if (kind === 'number') { assert(run.startsWith('0x') ? [...run.slice(2)].every(c => '0123456789abcdef'.includes(c)) : [...run].every(c => '-0123456789'.includes(c)), `${name}: ${run}`) }
                }
            }
            const overview = unwrap(_rustOf(assertDefined(examples.find(([n]) => n === 'Overview'))[1]))
            assertStructurallySame(overview.slice(0, 3), [['// @generated by `fjs compile`. Do not edit: recompile the source module instead.', 'comment'], ['\n\n'], ['use', 'keyword']])
            const primitives = unwrap(_rustOf(assertDefined(examples.find(([n]) => n === 'Primitives'))[1]))
            assert(primitives.some(([run, kind]) => run === '0x3ff0000000000000' && kind === 'number'), 'a number')
            assert(primitives.some(([run, kind]) => run === 'b"hi"' && kind === 'string'), 'a string')
            assert(primitives.some(([run, kind]) => run === 'true' && kind === 'literal'), 'a literal')
            assert(primitives.some(([run, kind]) => run === 'pub' && kind === 'keyword'), 'pub')
            // the names: crate, module and helper names, the generic parameter, the temporary
            assertEq(toJson(primitives.filter(([, kind]) => kind === 'identifier').map(([run]) => run).slice(0, 8)),
                '["nanvm_lib","sign","Sign","nanvm_lib","vm","Any","Nullish","Object"]')
            // the skeleton: `use`, a descriptor wrapper's `const fn`, and the comments, in the places Rust spells them
            assertEq(toJson(primitives.filter(([, kind]) => kind === 'keyword').map(([run]) => run).slice(0, 5)), '["use","use","const","fn","static"]')
            assert(primitives.some(([run, kind]) => run === 'unsafe' && kind === 'keyword'), 'unsafe')
            assertStructurallySame(primitives.filter(([, kind]) => kind === 'comment').slice(0, 2), [
                ['// @generated by `fjs compile`. Do not edit: recompile the source module instead.', 'comment'],
                ['// SAFETY: this generated program declares one constant for each literal value.', 'comment'],
            ])
        },
        view: () => {
            const shown = htmlToString(demo.view(demo.init))
            assert(shown.includes('<p data-caption="">Rust module:</p><div data-code="" data-code-block=""><pre>'), shown)
            assert(shown.includes('aria-label="Copy Rust module"'), shown)
            const refused = htmlToString(demo.view('export default {bad'))
            assert(refused.includes('Refused:</p><pre data-result="error">'), refused)
        },
    },
}
