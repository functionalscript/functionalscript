/**
 * @import { Exp, Group } from '../../../edag/types.ts'
 * @import { RuntimeUses } from '../../../edag/rust/types.ts'
 */
import { assert, assertEq, assertError, assertOk } from '../../../asserts/module.f.js'
import { fromTagged, toText } from '../../../text/marked/module.f.js'
import { occurrences } from '../../../types/string/module.f.js'
import { knownStrings } from '../../../nanvm/known_strings/module.f.js'
import { entry } from '../../../types/object/entry/module.f.js'
import runtime from '../../../js/runtime/gen.edag.js'
import { bundled, bundledWith, bundleOf, memberModules, generateRuntime, generateRuntimeTagged, toRustMarkedOver, toRustOver } from './module.f.js'
import { toRust, toRustMarked } from '../module.f.js'
import { plainPrinter, taggedPrinter } from '../../../rust/serializer/module.f.js'

/** A function node: its length, slots and body. @type {(length: number, slots: readonly Exp[], body: Exp) => Exp} */
const fn = (length, slots, body) => ['=>', length, slots, body]

/** An object literal node. @type {(entries: readonly (readonly [string, Exp])[]) => Exp} */
const object = entries => ['{}', entries.map(([key, value]) => [':', key, value])]

/** `id => entry(table, id)`, the runtime's `static` over a table. @type {(table: Exp) => Exp} */
const over = table => fn(1, [table], ['()', ['entry'], [['frame', 0], ['arg', 0]]])

/** A runtime module: its `statics` table, and the `runtime` export, by default `static` over the table. @type {(statics: Exp, value?: Exp) => Exp} */
const module = (statics, value = object([['static', over(statics)]])) => ['{}', [[':', 'statics', statics], [':', 'runtime', value]]]

/** The refusal of a module, as text. @type {(root: Exp) => string} */
const refusal = root => assertError(generateRuntime(root))

/** The value item alone, after the header and the `use` lines. @type {(rust: string) => string} */
const item = rust => rust.slice(rust.indexOf('/// The runtime as a value'))

/** Required initializers appear in the order the export object evaluates them. @type {(rust: string, fragments: readonly string[]) => void} */
const inOrder = (rust, fragments) => {
    const positions = fragments.map(fragment => rust.indexOf(fragment))
    assert(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[Number(index - 1)])))
}

/**
 * The static that declares the string literal `text`, exactly once in the item.
 * @type {(rust: string, text: string) => string}
 */
const literal = (rust, text) => {
    const shared = entry(knownStrings, text)
    if (shared !== undefined) {
        const alias = `known_strings::${shared} as `
        assertEq(occurrences(alias)(rust), 1)
        return rust.split(alias)[1].split(';')[0]
    }
    const declaration = `: StaticString = { static UNITS: [u8; ${text.length}] = *b"${text}"; ascii(&UNITS) };`
    assertEq(occurrences(declaration)(rust), 1)
    const before = rust.slice(0, rust.indexOf(declaration))
    return before.slice(before.lastIndexOf('LITERAL_'))
}

/** The string literal `text` as a property index. @type {(rust: string, text: string) => string} */
const propertyIndex = (rust, text) => `Index::String(&${literal(rust, text)})`

/** The string literal `text` as the key of a static object's entry. @type {(rust: string, text: string) => string} */
const staticKey = (rust, text) => `(&${literal(rust, text)}, `

/** @type {(table: Exp) => Exp} */
const dot = table => fn(2, [table], ['()', ['entry'], [['frame', 0], ['arg', 1]]])
/** @type {(root: Exp, uses: Partial<RuntimeUses>) => string} */
const prunedRust = (root, uses) => item(assertOk(generateRuntime(root, false, { statics: [], members: [], operators: [], ...uses })))
/** @type {(text: string, present: readonly string[], absent: readonly string[]) => void} */
const holds = (text, present, absent) => {
    /** @type {(name: string) => boolean} */
    const has = name => {
        const shared = entry(knownStrings, name)
        return text.includes(shared === undefined ? `*b"${name}"` : `known_strings::${shared} as `)
    }
    assert(present.every(has) && absent.every(name => !has(name)), text)
}

export const proof = {
    groupedBuiltIns: () => {
        /** @type {Group} */
        const group = ['group', [], [[0, ['self', 1]], [0, ['self', 0]]]]
        const statics = object([['Object.first', ['fn', group, 0]], ['Object.second', ['fn', group, 1]]])
        const rust = assertOk(generateRuntime(module(statics)))
        assert(rust.includes('*b"function first() { [native code] }"'))
        assert(rust.includes('*b"function second() { [native code] }"'))
        const duplicate = object([['Object.first', ['fn', group, 0]], ['Object.again', ['fn', group, 0]]])
        assert(refusal(module(duplicate)).includes('a function two built-ins name'))
    },
    unusedStaticsPreserveThrows: () => {
        /** @type {readonly (readonly [number, string])[]} */
        const cases = [[123, '0x405ec00000000000'], [7, '0x401c000000000000']]
        for (const [value, bits] of cases) {
            /** @type {Exp} */
            const statics = [',', [['throw', value], object([])]]
            const rust = assertOk(generateRuntime(module(statics, object([]))))
            inOrder(rust, [`Any::throw(f64_any(${bits}))`, '\n    _b'])
        }
    },
    unusedStaticsKeepNestedAndImportedInitializers: () => {
        const body = fn(0, [], 7)
        /** @type {Exp} */
        const imported = [',', [['.', null, 'imported'], object([['f', body]])]]
        /** @type {Exp} */
        const entry = [',', [['.', null, 'entry'], ['.', imported, 'f']]]
        /** @type {Exp} */
        const statics = [',', [['.', null, 'outer'], [',', [['.', null, 'inner'], object([['Object.f', entry]])]]]]
        const rust = assertOk(generateRuntime(module(statics, object([]))))
        inOrder(rust, [propertyIndex(rust, 'outer'), propertyIndex(rust, 'inner'), propertyIndex(rust, 'entry'), propertyIndex(rust, 'imported'), '\n    _b'])
        assert(rust.includes('*b"function f() { [native code] }"'))
    },
    exportInitializationKeepsRawOrder: () => {
        /** @type {Exp} */
        const runtimeFirst = [',', [['throw', 7], object([])]]
        /** @type {Exp} */
        const staticsSecond = [',', [['throw', 123], object([])]]
        /** @type {Exp} */
        const source = [',', [['.', null, 'module'], object([['runtime', runtimeFirst], ['statics', staticsSecond]])]]
        const rust = assertOk(generateRuntime(source))
        inOrder(rust, [propertyIndex(rust, 'module'), 'Any::throw(f64_any(0x401c000000000000))', 'Any::throw(f64_any(0x405ec00000000000))', '\n    _b'])
    },
    duplicateExportsKeepEarlierInitializationAndLastMetadata: () => {
        /** @type {Exp} */
        const earlierStatics = [',', [['throw', 7], 1]]
        /** @type {Exp} */
        const earlierRuntime = [',', [['throw', 123], true]]
        const statics = object([['Object.last', fn(0, [], 2)]])
        const source = object([['statics', earlierStatics], ['runtime', earlierRuntime], ['statics', statics], ['runtime', object([['last', 3]])]])
        const rust = assertOk(generateRuntime(source))
        inOrder(rust, ['Any::throw(f64_any(0x401c000000000000))', 'Any::throw(f64_any(0x405ec00000000000))', '\n    _b'])
        assert(rust.includes('*b"function last() { [native code] }"'))
    },
    sharedInitializersAndNativeFunctionIdentity: () => {
        const body = fn(0, [], 7)
        /** @type {Exp} */
        const statics = [',', [['.', null, 'once'], object([['Object.f', body]])]]
        /** @type {Exp} */
        const value = ['[]', [statics, body, body]]
        const rust = assertOk(generateRuntime(module(statics, value)))
        assertEq(occurrences(propertyIndex(rust, 'once'))(rust), 1)
        assertEq(occurrences('*b"function f() { [native code] }"')(rust), 1)
        assertEq(occurrences(staticKey(rust, 'Object.f'))(rust), 1)
        assert(!rust.includes('*b"()=>7"'))
    },
    initializationPrefixesRemainBeforeTheRuntimeValue: () => {
        const first = /** @type {Exp} */ (['.', null, 'first'])
        const second = /** @type {Exp} */ (['.', null, 'second'])
        const source = /** @type {Exp} */ ([',', [first, [',', [second, module(object([]), object([]))]]]])
        const rust = assertOk(generateRuntime(source))
        const firstAt = rust.indexOf(propertyIndex(rust, 'first'))
        const secondAt = rust.indexOf(propertyIndex(rust, 'second'))
        const resultAt = rust.indexOf('\n    _b')
        assert(firstAt >= 0 && secondAt > firstAt && resultAt > secondAt)
        assert(refusal([',', []]).startsWith('the runtime module is no object of exports: '))
    },
    metadataFollowsSequencedImportsWithoutDroppingTheirWork: () => {
        const body = fn(0, [], 7)
        const imported = /** @type {Exp} */ ([',', [['.', null, 'imported'], object([['f', body]])]])
        const statics = /** @type {Exp} */ ([',', [['.', null, 'table'], object([['Object.f', ['.', imported, 'f']]])]])
        const rust = assertOk(generateRuntime(module(statics)))
        assert(rust.includes('*b"function f() { [native code] }"'))
        assert(rust.includes(propertyIndex(rust, 'imported')) && rust.includes(propertyIndex(rust, 'table')))
        const direct = /** @type {Exp} */ ([',', [['.', null, 'direct'], body]])
        const directRust = assertOk(generateRuntime(module(object([['Object.f', direct]]))))
        assert(directRust.includes('*b"function f() { [native code] }"') && directRust.includes(propertyIndex(directRust, 'direct')))
        const native = /** @type {Exp} */ ([',', [['.', null, 'native'], ['Object.entries']]])
        const nativeRust = assertOk(generateRuntime(module(object([['Object.entries', native]]))))
        assert(nativeRust.includes('Any::entries(') && nativeRust.includes(propertyIndex(nativeRust, 'native')))
        assertEq(refusal(module(object([['Object.f', [',', []]]]))), 'a built-in that is no function: Object.f')
    },
    nativeRuntime: () => {
        const graph = module(object([['Object.x', fn(0, [], 1)]]))
        const rust = assertOk(generateRuntime(graph))
        assertEq(rust, toText(assertOk(fromTagged(assertOk(generateRuntimeTagged(graph))))))
        assert(rust.includes('pub fn runtime() -> Any'))
        assert(rust.includes('StaticFunction = StaticFunction'))
        assert(rust.includes('StaticAny::function(&ITEM_0)'))
    },
    // Each typed helper is bound once, and all consumers capture the same
    // callable. Printing this same source without substitutions is the reference.
    memberModules: () => {
        const graph = object([['typedMembers', object([['string_test', fn(1, [], ['arg', 0])]])]])
        const [[name, body]] = assertOk(memberModules(graph))
        assertEq(name, 'string_test')
        assert(body.includes('Function::from_static'))
        assertEq(assertOk(memberModules(object([]))).length, 0)
        assertEq(assertError(memberModules(object([['typedMembers', 0]]))), 'typedMembers must be an object literal')
    },
    stockArrayBodies: () => {
        const graph = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        const stock = assertOk(generateRuntime(graph, true))
        const common = assertOk(generateRuntime(graph))
        for (const [name, uses] of /** @type {const} */ ([['array_map_body', 3], ['array_reduce_body', 1], ['array_reduce_right_body', 1], ['try_fold_body', 1]])) {
            assertEq(occurrences(`nanvm_lib::vm::unstable::${name}()`)(stock), 1)
            assertEq(occurrences(`${name}.clone()`)(stock), uses)
            assert(!common.includes(name))
        }
        for (const text of ['($2)=>$0($1,$2)', '($2,...$3)=>$0($1,$2,...$3)', 'function keys() { [native code] }', 'function values() { [native code] }']) {
            assert(occurrences(text)(stock) > 0)
            assertEq(occurrences(text)(stock), occurrences(text)(common))
        }
        const missing = module(object([]), object([]))
        assertEq(assertOk(generateRuntime(missing, true)), assertOk(generateRuntime(missing)))
        for (const registration of [null, object([])]) {
            const empty = object([['runtime', object([])], ['statics', object([])], ['arrayBodies', registration]])
            assertEq(assertError(generateRuntime(empty, true)), 'missing typed array body: map')
        }
        const incomplete = object([['runtime', object([])], ['statics', object([])], ['arrayBodies', object([['map', fn(2, [], 1)]])]])
        assertEq(assertError(generateRuntime(incomplete, true)), 'missing typed array body: reduce')
        for (const invalid of /** @type {readonly Exp[]} */ ([7, ['[]', []]])) {
            const malformed = object([['runtime', object([])], ['statics', object([])], ['arrayBodies', object([['map', invalid]])]])
            assertEq(assertError(generateRuntime(malformed, true)), 'expected a typed array function or factory call: map')
        }
    },
    /**
     * The repository's runtime, from its compiled EDAG: one item, the
     * value, under the generated header and the `use` lines it spells.
     * Every static body carries the NativeFunction text of its id;
     * `Object.entries` is the closure over `Any::entries` under its own; a
     * member body keeps its own text, as every other function does; the
     * intrinsics `found` and `codePointAt` call ask no runtime; and the
     * value holds the lookup and operator functions. No static is read and no member called:
     * the module has no runtime in scope, and the printer would refuse
     * either.
     */
    runtime: () => {
        const graph = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        const rust = assertOk(generateRuntime(graph))
        for (const line of [
            '// @generated by `npm run gen` from `fjs/js/runtime/module.f.js`. Do not edit: change the runtime and regenerate.',
            '#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn runtime() -> Any {',
            '*b"function is() { [native code] }"',
            '*b"function isNaN() { [native code] }"',
            '*b"function isInteger() { [native code] }"',
            '*b"function fround() { [native code] }"',
            "Function::function_with_text({ fn object_entries(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::entries(Any::argument(_args, 0)) } object_entries }, 1, [], Some(",
            '*b"function entries() { [native code] }"',
            '*b"($0)=>$0===0&&1/$0<0"',
            `&member_functions::SLICE).end_call_with(|call| call(Values::new(&[Any::view_argument(_args, 1), Any::view_argument(_args, 2)])))`,
            `&member_functions::CHAR_CODE_AT).end_call_with(|call| call(Values::new(&[Any::view_argument(_args, 1)])))`,
            '*b"Object.is"',
            '*b"Math.fround"',
            'known_strings::STARTS_WITH as ',
            'known_strings::STATIC as ',
            'known_strings::DOT as ',
            '*b"Boolean"',
            '*b"($0)=>!!$0"',
        ]) {
            assert(rust.includes(line), line)
        }
        assert(!rust.includes('function startsWith()') && !rust.includes('function codePointAt()') && !rust.includes('*b"member"'))
        assert(!rust.includes('static_read') && !rust.includes('end_call(&'))
        assertEq(occurrences('pub fn ')(rust), 1)
        assertEq(rust, toText(assertOk(fromTagged(assertOk(generateRuntimeTagged(graph))))))
    },
    /**
     * A runtime pruned to what a program uses: the operators it spells,
     * `static` over the ids it reads, a static body still under the
     * NativeFunction text of its id, and `dot` over the names the `member`
     * table holds, absent where the program calls none of them. A property
     * that is no function is selected as any other. Without a `member`
     * table that is an object literal, `dot` stays as it is for any name.
     * A `runtime` export that is no object literal is printed whole.
     */
    pruned: () => {
        const statics = object([['Object.a', fn(0, [], 1)], ['Object.b', fn(0, [], 2)]])
        const member = object([['x', fn(1, [], 3)], ['y', fn(1, [], 4)]])
        /** @type {(table: Exp) => Exp} */
        const value = table => object([['Boolean', fn(1, [], ['!', ['!', ['arg', 0]]])], ['in', fn(2, [], true)], ['static', over(statics)], ['dot', dot(table)], ['Number', 7]])
        /** @type {(table: Exp | undefined) => Exp} */
        const graph = table => ['{}', [...(table === undefined ? [] : [/** @type {const} */ ([':', 'member', table])]), [':', 'statics', statics], [':', 'runtime', value(table ?? member)]]]
        const all = /** @type {const} */ (['Boolean', 'in', 'static', 'dot', 'Number', 'Object.a', 'Object.b', 'x', 'y'])
        /** @type {(present: readonly string[]) => readonly string[]} */
        const rest = present => all.filter(name => !present.includes(name))
        /** @type {(root: Exp, uses: Partial<RuntimeUses>, present: readonly string[]) => string} */
        const check = (root, uses, present) => {
            const text = prunedRust(root, uses)
            holds(text, present, rest(present))
            return text
        }
        const whole = graph(member)
        assert(check(whole, {}, []).endsWith('{\n    { static VALUE: StaticObject<0> = StaticObject::new([]); Object::from_static(&VALUE).to_any() }\n}\n'))
        const read = check(whole, { operators: ['Boolean'], statics: ['Object.b', 'Object.absent'] }, ['Boolean', 'static', 'Object.b'])
        assert(read.includes('*b"function b() { [native code] }"') && !read.includes('function a()'))
        check(whole, { operators: ['in'], members: ['x', 'toString'] }, ['in', 'dot', 'x'])
        check(whole, { members: ['toString'] }, [])
        // The table `dot` closes over is not known: any name may be its.
        check(graph(undefined), { members: ['toString'] }, ['dot', 'x', 'y'])
        check(['{}', [[':', 'member', 7], [':', 'statics', statics], [':', 'runtime', object([['dot', dot(7)]])]]], { members: ['toString'] }, ['dot'])
        const unshaped = module(statics, 7)
        assertEq(prunedRust(unshaped, { operators: ['Boolean'] }), item(assertOk(generateRuntime(unshaped))))
        // A typed array body is bound only where the pruned runtime reaches it.
        const stock = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        const mapped = assertOk(generateRuntime(stock, true, { statics: [], members: ['map'], operators: [] }))
        assert(mapped.includes('array_map_body()') && !mapped.includes('array_reduce_body') && !mapped.includes('known_strings::STATIC as '))
        const folded = assertOk(generateRuntime(stock, true, { statics: [], members: [], operators: ['tryFold'] }))
        assert(folded.includes('try_fold_body()') && !folded.includes('array_map_body()'))
        assert(!mapped.includes('try_fold_body()'))
        assert(mapped.length * 4 < assertOk(generateRuntime(stock, true)).length)
        // Each is bound exactly where the runtime's own scope reads it: `reduce`
        // and `reduceRight` are built one after the other, and one alone
        // does not bind the other.
        const bodies = /** @type {const} */ (['array_map_body', 'array_reduce_body', 'array_reduce_right_body'])
        for (const [name, body] of /** @type {const} */ ([['map', bodies[0]], ['reduce', bodies[1]], ['reduceRight', bodies[2]]])) {
            const text = assertOk(generateRuntime(stock, true, { statics: [], members: [name], operators: [] }))
            assert(bodies.every(b => text.includes(`let ${b}:`) === (b === body) && text.includes(`${b}.clone()`) === (b === body)), name)
        }
    },
    /**
     * The runtime pruned to what it is asked for, as the scope a function
     * puts ahead of its own: the literals it declares are the ones a later
     * scope reads, and a runtime that is refused is the refusal.
     */
    bundleOf: () => {
        const of = bundleOf(plainPrinter)(/** @type {Exp} */ (/** @type {unknown} */ (runtime)), true)
        const { scope, supplied } = assertOk(of({ statics: [], members: ['map'], operators: [] }))
        assertEq(supplied.map(([, name]) => name).join(), 'array_map_body')
        assert(scope.statics.some(line => line.includes('known_strings::MAP as ')), scope.statics)
        assert(scope.lines.length > 0)
        assertEq(assertOk(of({ statics: [], members: [], operators: [] })).supplied.length, 0)
        assertEq(`${assertError(bundleOf(plainPrinter)(7)({ statics: [], members: [], operators: [] }))[0]}`, 'the runtime module is no object of exports')
    },
    linkedStatic: () => {
        const stock = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        for (const id of /** @type {const} */ (['Object.keys', 'Object.values'])) {
            assert(assertOk(bundled(stock, true)([id])).includes('let array_map_body: Any = nanvm_lib::vm::unstable::array_map_body();'))
        }
        const compile = bundled(stock)
        const rust = assertOk(compile(['=>', 1, [], ['()', ['Number.isNaN'], [['arg', 0]]]]))
        assert(rust.includes('fn builtin_number_is_nan()') && rust.includes('Function::from_static(&VALUE)'), rust)
        assert(!rust.includes('static_read') && !rust.includes('let runtime:') && !rust.includes('_self.frame()'), rust)
        const invalid = module(object([['Number.isNaN', fn(0, [], ['Object.is'])]]))
        assertEq(assertError(bundled(invalid)(['Number.isNaN']))[0], 'a static function read with no runtime in scope; the core may not use what it defines')
        assertEq(assertError(bundled(module(object([])))(['Number.isNaN']))[0], 'the runtime has no static function')
    },
    /**
     * A module with its runtime in one function: the stock runtime pruned
     * to what the module uses, built under the name the module's scope
     * reads, each literal of the two declared once. A module that needs no
     * runtime is the module alone, and a runtime that is refused is the
     * refusal of a module that needs one.
     */
    bundled: () => {
        const stock = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        /** @type {Exp} */
        const graph = ['[]', [['.', 'ab', 'concat', ['|()', [['[]', ['ab']]]]], ['Boolean', 'x'], ['()', ['Object.is'], [1, 1]], 'concat']]
        const rust = assertOk(bundled(stock, true)(graph))
        assertEq(rust, toText(assertOk(fromTagged(assertOk(bundledWith(taggedPrinter)(stock, true)(graph))))))
        for (const line of [
            'pub fn module() -> Any {',
            'let (runtime, builtin_object_is) = {',
            '"function is() { [native code] }"',
            'builtin_object_is.clone()',
            `&member_functions::CONCAT).end_call_with(`,
            `runtime.view().dot_index(${propertyIndex(rust, 'Boolean')}).end()`,
        ]) {
            assert(rust.includes(line), line)
        }
        assert(!rust.includes('*b"Math.fround"') && !rust.includes('*b"tryFold"') && !rust.includes('array_map_body'))
        assert(assertOk(bundled(stock, true)(['.', ['[]', []], 'map', ['|()', [['[]', [['=>', 1, [], ['arg', 0]]]]]]])).includes('&member_functions::MAP'))
        assertEq(assertOk(bundled(stock)(['[]', [1]])), assertOk(toRust(['[]', [1]])))
        assertEq(`${assertError(bundled(7)(graph))[0]}`, 'the runtime module is no object of exports')
        assertOk(bundled(7)(['[]', [1]]))
    },
    /**
     * The writers over a runtime: each module with the runtime it uses,
     * as text and as marked text, a refusal reported against the output;
     * and with no runtime, the module alone.
     */
    writers: () => {
        const stock = /** @type {Exp} */ (/** @type {unknown} */ (runtime))
        /** @type {Exp} */
        const graph = ['()', ['Object.is'], [1, 1]]
        const rust = assertOk(toRustOver(stock)(graph))
        assertEq(rust, assertOk(bundled(stock, true)(graph)))
        assertEq(toText(assertOk(toRustMarkedOver(stock)(graph))), rust)
        assertEq(assertError(toRustOver(7)(graph)), 'no Rust spelling for this module: the runtime module is no object of exports: 7')
        // with no runtime a module is written alone, and refused where it reads a built-in
        assertEq(assertOk(toRustOver(undefined)(1)), assertOk(toRust(1)))
        assertEq(toText(assertOk(toRustMarkedOver(undefined)(1))), toText(assertOk(toRustMarked(1))))
        assertEq(assertError(toRustOver(undefined)(graph)), 'no Rust spelling for this module: no runtime for a module that reads a built-in: bundle one')
    },
    /**
     * A small module, whole: a helper a static body captures and calls
     * twice, which keeps it a function, the body a closure in the table
     * under the NativeFunction text of its id, the helper under its
     * body's, and `static` over the table, in one `runtime` item.
     */
    small: () => {
        const helper = fn(1, [], ['+', ['arg', 0], 1])
        const inc = fn(1, [helper, 2, ['undefined'], 's'], ['[]', [['()', ['frame', 0], [['arg', 0]]], ['()', ['frame', 0], [1]], ['frame', 1], ['frame', 2], ['frame', 3], ['self']]])
        assertEq(assertOk(generateRuntime(module(object([['Object.inc', inc]])))), "// @generated by `npm run gen` from `fjs/js/runtime/module.f.js`. Do not edit: change the runtime and regenerate.\n\nuse nanvm_lib::vm::unstable::f64_any;\nuse nanvm_lib::vm::{\n    Any, Function, Nullish, Object, StaticAny, StaticFunction, StaticObject, StaticString, String,\n    ToAny, ToArray, Values, ViewFunction, ascii,\n};\n\n/// The runtime as a value: the `runtime` export of `fjs/js/runtime`, its `static`, `dot`, `in` and `Boolean`\n/// functions, the first two over the tables they close over, as the ordinary backend prints any module — every\n/// static body a closure carrying the NativeFunction text of its id, `Object.entries` the built-in\n/// itself. A compiled module that uses a built-in carries it, pruned to what the module uses\n/// (`fjs/js/runtime/README.md`).\n#[rustfmt::skip]\n#[allow(clippy::if_same_then_else, clippy::cloned_ref_to_slice_refs)]\npub fn runtime() -> Any {\n    static LITERAL_0: StaticString = { static UNITS: [u8; 10] = *b\"($0)=>$0+1\"; ascii(&UNITS) };\n    static LITERAL_1: StaticString = { static UNITS: [u8; 32] = *b\"function inc() { [native code] }\"; ascii(&UNITS) };\n    static LITERAL_2: StaticString = { static UNITS: [u8; 1] = *b\"s\"; ascii(&UNITS) };\n    static LITERAL_3: StaticString = { static UNITS: [u8; 10] = *b\"Object.inc\"; ascii(&UNITS) };\n    use nanvm_lib::vm::known_strings::STATIC as LITERAL_4;\n    static LITERAL_5: StaticString = { static UNITS: [u8; 135] = *b\"($1)=>{const $2=($3,$4)=>{const $5=Object.getOwnPropertyDescriptor($3,$4);return $5?.enumerable?$5.value:undefined;};return $2($0,$1);}\"; ascii(&UNITS) };\n    static LITERAL_6: StaticString = { static UNITS: [u8; 100] = *b\"($0,$1)=>{const $2=Object.getOwnPropertyDescriptor($0,$1);return $2?.enumerable?$2.value:undefined;}\"; ascii(&UNITS) };\n    static FUNCTION_2: StaticFunction = StaticFunction { code: { fn fjs_2(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0) + f64_any(0x3ff0000000000000).view() } fjs_2 }, length: 1, text: Some(&LITERAL_0) };\n    let _b2: Any = Function::from_static(&FUNCTION_2).to_any();\n    static FUNCTION_14: StaticFunction = StaticFunction { code: { fn fjs_14(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _descriptor = &FUNCTION_14;\n        [Function::from_static(&FUNCTION_2).to_any().view().call_args(Values::new(&[Any::view_argument(_args, 0)])), Function::from_static(&FUNCTION_2).to_any().view().call_args(Values::new(&[f64_any(0x3ff0000000000000).view()])), f64_any(0x4000000000000000), Nullish::Undefined.to_any(), String::from_static(&LITERAL_2).to_any(), Function::from_static(_descriptor).to_any()].to_array().to_any()\n    } fjs_14 }, length: 1, text: Some(&LITERAL_1) };\n    let _b14: Any = Function::from_static(&FUNCTION_14).to_any();\n    static OBJECT_15: StaticObject<1> = StaticObject::new([(&LITERAL_3, StaticAny::function(&FUNCTION_14))]);\n    let _b15: Any = Object::from_static(&OBJECT_15).to_any();\n    static OBJECT_21: StaticObject<1> = { static ITEM_0: StaticFunction = StaticFunction { code: { fn fjs_20(_self: ViewFunction<'_>, _args: Values<'_>) -> Any {\n        let _b16: Any = Function::function_with_text({ fn entry(_self: ViewFunction<'_>, _args: Values<'_>) -> Any { Any::view_argument(_args, 0).entry(Any::view_argument(_args, 1)).to_any() } entry }, 2, [], Some(String::from_static(&LITERAL_6))).to_any();\n        _b16.view().call_args(Values::new(&[Object::from_static(&OBJECT_15).to_any().view(), Any::view_argument(_args, 0)]))\n    } fjs_20 }, length: 1, text: Some(&LITERAL_5) }; StaticObject::new([(&LITERAL_4, StaticAny::function(&ITEM_0))]) };\n    let _b21: Any = Object::from_static(&OBJECT_21).to_any();\n    _b21\n}\n")
    },
    /**
     * The `runtime` export is printed whatever it holds: the empty object,
     * a `dot` beside `static`, which keeps its body's text. A built-in is
     * found through an import's read of its export object, `{ f }.f`, and
     * a module-level value a body captures that is no function — data the
     * runtime holds — is printed as the ordinary backend prints it. An
     * export beside the two, `member`, is the module's own.
     */
    shape: () => {
        const one = fn(0, [], 1)
        const none = assertOk(generateRuntime(module(object([]), object([]))))
        assert(item(none).includes('pub fn runtime() -> Any {\n'))
        assert(none.endsWith('    static OBJECT_1: StaticObject<0> = StaticObject::new([]);\n    let _b1: Any = Object::from_static(&OBJECT_1).to_any();\n    _b1\n}\n'))
        const withDot = assertOk(generateRuntime(module(object([]), object([['dot', fn(2, [], ['undefined'])]]))))
        assert(withDot.includes(`${staticKey(withDot, 'dot')}StaticAny::function(`) && withDot.includes('*b"($0,$1)=>undefined"') && !withDot.includes('known_strings::STATIC as '))
        const imported = assertOk(generateRuntime(module(object([['Object.f', ['.', object([['f', one]]), 'f']]]))))
        assert(imported.includes('*b"function f() { [native code] }"'))
        const data = assertOk(generateRuntime(module(object([['Object.f', fn(0, [['[]', [1, 2]]], ['frame', 0])]]))))
        assert(data.includes('StaticArray::new([StaticAny::number(f64::from_bits(0x3ff0000000000000)), StaticAny::number(f64::from_bits(0x4000000000000000))])'))
        const table = object([['Object.f', one]])
        const beside = assertOk(generateRuntime(['{}', [[':', 'member', object([['x', one]])], [':', 'statics', table], [':', 'runtime', object([['static', over(table)]])]]]))
        assert(beside.includes('*b"function f() { [native code] }"') && !beside.includes('"x"'))
    },
    /**
     * The core may not use what it defines: a body calling a member
     * function, or reading a static function the runtime defines, is
     * refused by the backend, naming the step or the static, since the
     * module has no runtime in scope — where the native static
     * `Object.entries`, which the table lists as itself, is the closure
     * over `Any::entries`, and an intrinsic's call step asks no runtime.
     */
    core: () => {
        const member = module(object([['Object.f', fn(1, [], ['.', ['arg', 0], 'slice', ['|()', [1]]])]]))
        assert(assertOk(generateRuntime(member)).includes('&member_functions::SLICE'))
        const guarded = module(object([['Object.f', fn(1, [], ['?.', ['arg', 0], 'slice', ['|?.()', [1]]])]]))
        assert(assertOk(generateRuntime(guarded)).includes('&member_functions::SLICE'))
        const nested = module(object([['Object.f', fn(0, [], fn(1, [], ['.', ['arg', 0], 'slice', ['|()', [1]]]))]]))
        assert(assertOk(generateRuntime(nested)).includes('&member_functions::SLICE'))
        assertEq(refusal(module(object([['Object.f', fn(0, [], ['Number.isNaN'])]]))), 'a static function read with no runtime in scope; the core may not use what it defines: Number.isNaN')
        assertEq(refusal(module(object([['Object.f', fn(0, [['Object.is']], ['frame', 0])]]))), 'a static function read with no runtime in scope; the core may not use what it defines: Object.is')
        const listed = assertOk(generateRuntime(module(object([['Object.entries', ['Object.entries']]]))))
        assert(listed.includes('Any::entries('))
        const read = assertOk(generateRuntime(module(object([['Object.f', fn(0, [['Object.entries']], ['frame', 0])]]))))
        assert(read.includes('Any::entries('))
        const slice = assertOk(generateRuntime(module(object([['Object.f', fn(1, [['slice']], ['()', ['frame', 0], [['arg', 0], 1]])]]))))
        assert(slice.includes('&member_functions::SLICE).end_call_with('))
    },
    /**
     * Refused before the backend sees the module: a module that is no
     * object of exports, one without the `runtime` export or without a
     * `statics` export that is an object literal, an entry that is no
     * function, a body under a path every executor binds natively, and one
     * function two ids name, which JavaScript keeps apart and which could
     * carry only one text.
     */
    refusals: () => {
        assert(refusal(['[]', []]).startsWith('the runtime module is no object of exports: '))
        assert(refusal(['{}', [['...', object([])]]]).startsWith('the runtime module is no object of exports: '))
        assert(refusal(['{}', [[':', 1, object([])]]]).startsWith('the runtime module is no object of exports: '))
        assert(refusal(['{}', []]).startsWith('no `runtime` export: '))
        assert(refusal(['{}', [[':', 'statics', object([])]]]).startsWith('no `runtime` export: '))
        assert(refusal(['{}', [[':', 'runtime', object([])]]]).startsWith('no `statics` export of an object literal: '))
        assertEq(refusal(module(1)), 'no `statics` export of an object literal: 1')
        assert(refusal(module(['{}', [['...', object([])]]])).startsWith('no `statics` export of an object literal: '))
        assert(refusal(module(['{}', [[':', 1, fn(0, [], 1)]]])).startsWith('no `statics` export of an object literal: '))
        assertEq(refusal(module(object([['Object.x', 1]]))), 'a built-in that is no function: Object.x')
        assertEq(refusal(module(object([['Object.x', ['.', object([['y', 1]]), 'x']]]))), 'a built-in that is no function: Object.x')
        assertEq(refusal(module(object([['Object.x', ['.', ['[]', []], 'x']]]))), 'a built-in that is no function: Object.x')
        assertEq(refusal(module(object([['Object.is', ['Object.is']]]))), 'a built-in that is no function: Object.is')
        assertEq(refusal(module(object([['Object.entries', fn(1, [], 1)]]))), 'a body for a static every executor binds natively: Object.entries')
        const shared = fn(0, [], 1)
        assertEq(refusal(module(object([['Number.isNaN', shared], ['Global.isNaN', shared]]))), 'a function two built-ins name; JavaScript keeps them apart: Global.isNaN')
        // a property written twice keeps its last value, as the EDAG means
        // it, and is one built-in
        assert(assertOk(generateRuntime(module(object([['Object.g', fn(0, [], 1)], ['Object.g', fn(0, [], 7)]])))).includes('f64_any(0x401c000000000000)'))
    },
}
