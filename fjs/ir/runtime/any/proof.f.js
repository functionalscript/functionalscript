/**
 * Proofs of Any's IR module: the plain stage, the lifetime pass's owned
 * stage, the printed hooks, and that each L0 Any export shares its WASM
 * type with this module's export of that name
 * ([defined-hooks.md](../../../../doc/sasha-gil/ir/defined-hooks.md)).
 * The variants that know the IR heap import the Heap interface beside
 * `Ref`, and their hooks count a long string in it through the Heap; the
 * [host proof](./proof.mjs) runs them on both arenas.
 */

import { assert, assertEq, assertOk } from '../../../asserts/module.f.js'
import { functions, wat } from '../../../media/wasm/wat/module.f.js'
import { check, checkPlain } from '../../check/module.f.js'
import { l0, string } from '../../l0/module.f.js'
import { lifetime } from '../../lifetime/module.f.js'
import { call, definedBy, fn, let_, lit, make, u, unit } from '../../module.f.js'
import { print } from '../../print/module.f.js'
import { emit } from '../../wasm/module.f.js'
import { checked, checkedWithHeap, definesOf, heapDefines, heapModules, hostUnit, hostUnitAt, iface, irRefOf, module, withHeap } from './module.f.js'
import { readyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module. */
const readyWasm = readyOf(wasmChecked)

/** @type {(m: import('../../types.ts').Module) => string} */
const emittedWat = m => wat(emit(assertOk(readyWasm(m))))

/** The WAT of a module's function `name`, after the lifetime pass. @type {(m: import('../../types.ts').Module, name: string) => string} */
const watOf = (m, name) => {
    const ready = assertOk(readyWasm(m))
    const k = ready.module.functions.findIndex(([f]) => f === name)
    return functions(emit(ready))[Number(k)]
}

/** The functions of each variant, in their order. */
const names = 'isRef,dup,drop,kind,to_f64,from_f64,to_bool,from_bool,same,address,keep,take,forget,undefinedOf,nullOf,falseOf,trueOf'

/** {@link names} of a module that knows the IR heap: the parts of its hooks after them. */
const heapNames = names.replace('drop,kind', 'drop,dup_block,drop_block,drop_last,kind')

/**
 * The names of a module's functions that may fail, joined by commas.
 * @type {(m: import('../../types.ts').Module) => string}
 */
const failing = m => assertOk(checkPlain(m)).functions.flatMap(([k, { fails }]) => fails ? [k] : []).join()

export const proof = {
    // A variant whose IR heap holds more than strings: its nibbles tested by one mask where they agree on their other
    // bits, or one by one; its blocks' last drop gives up what they hold; identity by bits; its own functions, of the
    // box check that it takes; and both stages type it, release and debug.
    // Any's definition for a representation that lays out its static block itself differs from the stock one in
    // that block alone, and with none it is the stock definition itself
    staticBlock: () => {
        assert(definesOf() === heapDefines)
        const block = /** @type {const} */ ({ header: 8n, length: 4n, unit: 1n, most: 0xFFFFn })
        const [[name, def]] = definesOf(block).types
        const [[stockName, stockDef]] = heapDefines.types
        assertEq(name, stockName)
        assert(def.literal?.encoding?.block === block)
        assertEq(def.literal?.encoding?.staticTag, stockDef.literal?.encoding?.staticTag)
        assertEq(def.literal?.encoding?.shortTags.join(), stockDef.literal?.encoding?.shortTags.join())
        assert(def.shapes === stockDef.shapes)
        assertEq(def.literal?.member, stockDef.literal?.member)
    },
    // units are of one byte at a multiple of 8, of two at 4 past one, and at any other address of no string
    hostUnitAt: () => {
        for (const p of [8, 16, 0x7FFF_FFF8]) { assertEq(hostUnitAt(p), 1) }
        for (const p of [4, 12, 20, 0x7FFF_FFFC]) { assertEq(hostUnitAt(p), Number(hostUnit)) }
        for (const r of [1, 2, 3, 5, 6, 7]) { assertEq(hostUnitAt(0x1_0000 + r), null) }
    },
    heapHolds: () => {
        assertEq(print({ imports: [], functions: [['f', fn([['b', u(64)]], u(64), b => irRefOf([[9n, 4n], [11n, 6n]])(b))]], exports: [] }).includes('eq(and(b, 3659174697238528), 2533274790395904)'), true)
        assertEq(print({ imports: [], functions: [['f', fn([['b', u(64)]], u(64), b => irRefOf([[9n, 4n], [10n, 5n], [12n, 7n]])(b))]], exports: [] }).split('eq(and(b, 4222124650659840)').length, 4)
        // Nibbles that follow one another, as those of the whole IR heap, are bounded by the first and the last.
        assertEq(print({ imports: [], functions: [['f', fn([['b', u(64)]], u(64), b => irRefOf([[9n, 4n], [10n, 5n], [11n, 6n], [12n, 7n], [13n, 8n]])(b))]], exports: [] }).split('le(').length, 3)
        const { plain, checked: debug } = heapModules({
            pairs: [[9n, 4n], [11n, 6n]],
            released: (_, p) => call('self', 'gone', [p]),
            same: true,
            imports: [],
            functions: block => [['gone', fn([['p', u(64)]], unit, p => let_('checked', block(p), () => make([])))]],
            exports: ['gone'],
        })
        for (const m of [plain, debug]) {
            const owned = assertOk(lifetime(m))
            assertOk(check(owned))
            const text = print(owned)
            assert(text.includes('let released = gone('))
            assert(text.includes('eq(x, y)'))
            // a reference of the IR heap is never the same as one of the host's; two of the host's meet through `same_ref`
            assert(text.includes('Ref.same_ref(x, y)'))
            assertEq(m.exports.at(-1), 'gone')
        }
    },
    // A variant whose IR heap holds members of groups of functions: two references whose bits differ may still be one
    // where both are members of one group, and a member's address is its group's.
    memberHolds: () => {
        const { plain } = heapModules({
            pairs: [[9n, 4n]],
            released: () => make([]),
            same: true,
            members: true,
            imports: [],
            functions: () => [],
            exports: [],
        })
        const text = print(plain)
        assert(text.includes('member_same(x, y)'))
        assert(text.includes('member_address(x)'))
    },
    // The module defines Any with number among the copy variants, and imports only Ref.
    shape: () => {
        assertEq(module.imports.map(([k]) => k).join(), 'Ref')
        assertEq(definedBy(module), 'Any')
        const defines = module.defines
        assert(defines !== undefined)
        const [[name, def]] = defines.types
        assertEq(name, 'any')
        assertEq(def.copy?.join(), 'undefined,null,boolean,number')
        assertEq(`${def.kind} ${def.carrier} ${def.dup} ${def.drop}`, 'kind i64 dup drop')
        assertEq(`${def.literal?.module}.${def.literal?.member}`, 'String.make_string')
    },
    // The importer interface is L0's Any with number in copy, and the same string-literal maker.
    iface: () => {
        const [, def] = iface.types[0]
        assertEq(def.copy?.join(), 'undefined,null,boolean,number')
        assertEq(`${def.literal?.module}.${def.literal?.member}`, 'String.make_string')
        assertEq(iface.functions.map(([k]) => k).join(), 'kind,to_f64,from_f64,to_bool,from_bool,same,address,dup,drop')
        const [, l0Iface] = l0[0]
        assertEq(l0Iface.functions.map(([k]) => k).join(), iface.functions.map(([k]) => k).join())
        assertEq(l0Iface.constants?.map(([k]) => k).join(), iface.constants?.map(([k]) => k).join())
        assertEq(l0Iface.types[0][1].literal?.member, def.literal?.member)
        // a module that imports iface in place of L0 Any still accepts a string literal
        const stringEntry = l0.find(([k]) => k === 'String')
        assert(stringEntry !== undefined)
        const [, stringIface] = stringEntry
        assertOk(checkPlain({
            imports: [['Any', iface], ['String', stringIface]],
            functions: [['hello', fn([], string, () => lit(string, 'hi'))]],
            exports: ['hello'],
        }))
    },
    // The plain stage types every function; the owned stage after the lifetime pass does too.
    checked: () => {
        assertEq(assertOk(checkPlain(module)).functions.map(([k]) => k).join(),
            'isRef,dup,drop,kind,to_f64,from_f64,to_bool,from_bool,same,address,keep,take,forget,undefinedOf,nullOf,falseOf,trueOf')
        assertEq(assertOk(check(assertOk(lifetime(module)))).functions.map(([k]) => k).join(),
            'isRef,dup,drop,kind,to_f64,from_f64,to_bool,from_bool,same,address,keep,take,forget,undefinedOf,nullOf,falseOf,trueOf')
    },
    // The lifetime pass copies and drops through the hooks on bits.
    lifetime: () => {
        const text = print(assertOk(lifetime(module)))
        assert(text.includes('fn keep(v: any) -> any =\n    seal(any, dup(unseal(v)))'))
        assert(text.includes('let $1 = drop(release(v))'))
        assert(text.includes('fn dup(b: u(64)) -> u(64) =\n    if isRef(b) then Ref.dup_ref(b) else b'))
        assert(text.includes('fn drop(b: u(64)) -> unit =\n    if isRef(b) then Ref.drop_ref(b) else {}'))
        assert(text.includes('copy: undefined | null | boolean | number'))
    },
    // Each named export that L0's Any has shares that export's WASM type here.
    wasmTypes: () => {
        const text = emittedWat(module)
        assert(text.includes('(export "kind" (func $kind))'))
        assert(text.includes('(export "to_f64" (func $to_f64))'))
        assert(text.includes('(export "from_f64" (func $from_f64))'))
        assert(text.includes('(export "to_bool" (func $to_bool))'))
        assert(text.includes('(export "from_bool" (func $from_bool))'))
        assert(text.includes('(export "same" (func $same))'))
        assert(text.includes('(export "dup" (func $dup))'))
        assert(text.includes('(export "drop" (func $drop))'))
        // kind / to_bool / same / isRef: (i64) -> i32; to_f64: (i64) -> f64; from_f64: (f64) -> i64; from_bool: (i32) -> i64; dup: (i64) -> i64; drop: (i64) -> ()
        assert(text.includes('(func $kind ') && text.includes('(param $v i64) (result i32)'))
        assert(text.includes('(func $to_f64 ') && text.includes('(param $v i64) (result f64)'))
        assert(text.includes('(func $from_f64 ') && text.includes('(param $x f64) (result i64)'))
        assert(text.includes('(func $to_bool ') && text.includes('(param $v i64) (result i32)'))
        assert(text.includes('(func $from_bool ') && text.includes('(param $b i32) (result i64)'))
        assert(text.includes('(func $same ') && text.includes('(param $a i64) (param $b i64) (result i32)'))
        assert(text.includes('(func $dup ') && text.includes('(param $b i64) (result i64)'))
        assert(text.includes('(func $drop ') && text.includes('(param $b i64)'))
        assert(text.includes('(import "fjs:l0" "dup_ref"'))
        assert(text.includes('(import "fjs:l0" "drop_ref"'))
        // a module imports the functions of an interface that it reaches: only the checked variant asks `kind_ref`
        assert(!text.includes('(import "fjs:l0" "kind_ref"'))
        assert(emittedWat(checked).includes('(import "fjs:l0" "kind_ref"'))
        assert(text.includes('(import "fjs:l0" "same_ref"'))
    },
    // `kind` reads a reference's kind from its `tttt` bits; the checked
    // variant asks L0's `kind_ref`, which also refuses a dead reference.
    kindOfRef: () => {
        assert(!emittedWat(module).includes('call $Ref.kind_ref'))
        assert(emittedWat(checked).includes('call $Ref.kind_ref'))
        assertEq(assertOk(checkPlain(checked)).functions.map(([k]) => k).join(),
            assertOk(checkPlain(module)).functions.map(([k]) => k).join())
    },
    // Forged bits trap as a misuse in every variant, so no function of any may fail, as the interface says of each.
    effect: () => {
        assertEq(failing(module), '')
        assertEq(failing(checked), '')
        assertEq(failing(withHeap), '')
        assertEq(failing(checkedWithHeap), '')
        assert(iface.functions.every(([, { fails }]) => fails !== true))
    },
    // The variants that know the IR heap import the Heap interface beside Ref, the checked one the debug arena's,
    // and define and export what the others do; the others import no Heap.
    heapShape: () => {
        assertEq(withHeap.imports.map(([k]) => k).join(), 'Ref,Heap')
        assertEq(checkedWithHeap.imports.map(([k]) => k).join(), 'Ref,Heap')
        assertEq(withHeap.imports[1][1].functions.map(([k]) => k).join(), 'alloc,dup,drop,free,unique,check,root,hold,park,unroot,parked,enter,leave,note_throw,recover,depth,recover_to,throw_value,has_thrown,take_thrown')
        assertEq(checkedWithHeap.imports[1][1].functions.map(([k]) => k).join(), 'alloc,dup,drop,free,unique,check,root,hold,park,unroot,parked,enter,leave,note_throw,recover,depth,recover_to,throw_value,has_thrown,take_thrown,live,type_of')
        assertEq(`${definedBy(withHeap)} ${definedBy(checkedWithHeap)}`, 'Any Any')
        assertEq(withHeap.exports.join(), module.exports.join())
        assertEq(checkedWithHeap.exports.join(), module.exports.join())
        assert(!emittedWat(module).includes('fjs:ir/heap'))
        assert(!emittedWat(checked).includes('fjs:ir/heap'))
    },
    // The plain stage and the owned stage type every function of the variants that know the IR heap too.
    heapChecked: () => {
        for (const m of [withHeap, checkedWithHeap]) {
            assertEq(assertOk(checkPlain(m)).functions.map(([k]) => k).join(), `${heapNames},root_constant`)
            assertEq(assertOk(check(assertOk(lifetime(m)))).functions.map(([k]) => k).join(), `${heapNames},root_constant`)
        }
    },
    // The hooks send a reference whose kind nibble is 9 to the Heap, with its box, which names its block, and free its block
    // where the drop of its last owner answers that it may; every other reference counts through Ref as before.
    heapHooks: () => {
        const text = print(assertOk(lifetime(withHeap)))
        assert(text.includes([
            'fn dup(b: u(64)) -> u(64) =',
            '    if isRef(b)',
            '    then',
            '        if eq(and(b, 4222124650659840), 2533274790395904) then dup_block(b) else Ref.dup_ref(b)',
            '    else',
            '        b',
            '',
            'inline always fn drop(b: u(64)) -> unit =',
            '    if isRef(b)',
            '    then',
            '        if eq(and(b, 4222124650659840), 2533274790395904) then drop_block(b) else Ref.drop_ref(b)',
            '    else',
            '        {}',
            '',
            'fn dup_block(b: u(64)) -> u(64) =',
            '    let counted = Heap.dup(b)',
            '    b',
            '',
            'fn drop_block(b: u(64)) -> unit =',
            '    if Heap.drop(b) then drop_last(b, b) else {}',
            '',
            'inline never fn drop_last(b: u(64), p: u(64)) -> unit =',
            '    Heap.free(p)',
        ].join('\n')))
        // the checked variant's parts take the block only where its box and its type are a string's, as its `kind`
        // does, so a forged box traps before a count changes
        const checkedText = print(assertOk(lifetime(checkedWithHeap)))
        assert(checkedText.includes([
            'fn dup(b: u(64)) -> u(64) =',
            '    if isRef(b)',
            '    then',
            '        if eq(and(b, 4222124650659840), 2533274790395904) then dup_block(b) else Ref.dup_ref(b)',
            '    else',
            '        b',
            '',
            'inline always fn drop(b: u(64)) -> unit =',
            '    if isRef(b)',
            '    then',
            '        if eq(and(b, 4222124650659840), 2533274790395904) then drop_block(b) else Ref.drop_ref(b)',
            '    else',
            '        {}',
            '',
            'fn dup_block(b: u(64)) -> u(64) =',
            '    let counted =',
            '        Heap.dup(',
            '            if eq(and(b, 18446462603027808255), or(9221401712017801218, and(b, 4294967288)))',
            '            then',
            '                let type = Heap.type_of(b)',
            '                if eq(shr(type, 4), 4) then b else misuse(\'not a value\')',
            '            else',
            '                misuse(\'not a value\')',
            '        )',
            '    b',
            '',
            'fn drop_block(b: u(64)) -> unit =',
            '    let p =',
            '        if eq(and(b, 18446462603027808255), or(9221401712017801218, and(b, 4294967288)))',
            '        then',
            '            let type = Heap.type_of(b)',
            '            if eq(shr(type, 4), 4) then b else misuse(\'not a value\')',
            '        else',
            '            misuse(\'not a value\')',
            '    if Heap.drop(p) then drop_last(b, p) else {}',
            '',
            'inline never fn drop_last(b: u(64), p: u(64)) -> unit =',
            '    Heap.free(p)',
        ].join('\n')))
    },
    // The hooks' WebAssembly: one mask and one compare tell an IR string, whose box goes on to the part that counts it.
    heapDupWat: () => assertEq(watOf(withHeap, 'dup'), [
        "  (func $dup (;8;) (type 0) (param $b i64) (result i64)",
        "    local.get $b",
        "    call $isRef",
        "    if (result i64) ;; label = @1",
        "      local.get $b",
        "      i64.const 4222124650659840",
        "      i64.and",
        "      i64.const 2533274790395904",
        "      i64.eq",
        "      if (result i64) ;; label = @2",
        "        local.get $b",
        "        call $dup_block",
        "      else",
        "        local.get $b",
        "        call $Ref.dup_ref",
        "      end",
        "    else",
        "      local.get $b",
        "    end",
        "  )",
        "",
    ].join('\n')),
    heapDropWat: () => assertEq(watOf(withHeap, 'drop'), [
        "  (func $drop (;9;) (type 1) (param $b i64)",
        "    local.get $b",
        "    call $isRef",
        "    if ;; label = @1",
        "      local.get $b",
        "      i64.const 4222124650659840",
        "      i64.and",
        "      i64.const 2533274790395904",
        "      i64.eq",
        "      if ;; label = @2",
        "        local.get $b",
        "        call $drop_block",
        "      else",
        "        local.get $b",
        "        call $Ref.drop_ref",
        "      end",
        "    end",
        "  )",
        "",
    ].join('\n')),
    // The plain variant reads nibble 9 as a string's, with no call; the checked one asks the debug arena's
    // `type_of` for it, and NaNVM's `kind_ref` for every other reference.
    heapKind: () => {
        const plain = emittedWat(withHeap)
        const debug = emittedWat(checkedWithHeap)
        assert(!plain.includes('call $Ref.kind_ref') && !plain.includes('call $Heap.type_of'))
        assert(debug.includes('call $Ref.kind_ref') && debug.includes('call $Heap.type_of'))
        assert(print(assertOk(lifetime(withHeap))).includes("if eq(t, 8) then 8 else if eq(t, 9) then 4 else assumed('not a value')"))
        assert(print(assertOk(lifetime(module))).includes("if eq(t, 8) then 8 else assumed('not a value')"))
    },
}
