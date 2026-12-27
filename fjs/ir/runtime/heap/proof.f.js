/**
 * Proofs of the Heap module's arenas and its paged heap: each imports L0's
 * `Memory` alone,
 * its exports are the Heap interface's functions with their signatures,
 * and in debug those of the debug interface, `live` and `type_of`, none
 * may fail, since running out of memory and
 * every misuse trap as a misuse, the fast path of the release `alloc` is a
 * bump of the pointer, and the debug `dup` checks that a block starts at
 * the address, in its page's bitmap, and the count before it adds 1. The
 * [host proof](./proof.mjs) runs both arenas against the
 * [model](./model/module.f.js), and [another](./paged.proof.mjs) the paged
 * heap against [its model](./model/paged/module.f.js).
 *
 * @import { Module } from '../../types.ts'
 */

import { assertEq, assertNotNullish, assertOk } from '../../../asserts/module.f.js'
import { functions } from '../../../media/wasm/wat/module.f.js'
import { check } from '../../check/module.f.js'
import { equal, u } from '../../module.f.js'
import { emit } from '../../wasm/module.f.js'
import { checkedPaged, copied, counted, debugIface, iface, module, paged } from './module.f.js'
import { ownedReadyOf, wasmChecked } from '../../pipeline/module.f.js'

/** What the WASM emitter reads of a module that has its own `dup` and `drop`. */
const ownedWasm = ownedReadyOf(wasmChecked)

/** The interface's functions by name. */
const names = iface.functions.map(([k]) => k)

/** The debug interface's functions by name. */
const debugNames = debugIface.functions.map(([k]) => k)

/** The WAT of a module's function `name`. @type {(m: Module, name: string) => string} */
const wat = (m, name) => {
    const ready = assertOk(ownedWasm(m))
    const k = ready.module.functions.findIndex(([f]) => f === name)
    return functions(emit(ready))[Number(k)]
}

export const proof = {
    // Each arena imports Memory alone, keeps its state in one constant, and exports the interface's functions, and
    // debug those of the debug interface, which are the interface's, `live` and `type_of`.
    shape: () => {
        for (const m of [module, counted, paged, copied]) {
            assertEq(m.imports.map(([k]) => k).join(), 'Memory')
            assertEq(m.constants?.map(([k]) => k).join(), 'state')
        }
        assertEq(module.exports.join(), names.join())
        assertEq(paged.exports.join(), names.join())
        assertEq(copied.exports.join(), [...names, 'copy_start', 'copy_size', 'copy_place'].join())
        assertEq(counted.exports.join(), debugNames.join())
        assertEq(debugNames.join(), [...names, 'live', 'type_of'].join())
        assertEq(debugIface.abi, iface.abi)
    },
    // Each export has the signature that its interface gives it: `live` takes nothing and answers a `u(32)`, and
    // `type_of` takes a box and answers a type. `alloc` alone counts on bits: it answers a new owner's token.
    signatures: () => {
        /** How each function of an interface counts on bits, `-` for nothing. @type {(i: typeof iface) => string} */
        const countsOf = i => i.functions.map(([k, { counts }]) => `${k}: ${counts ?? '-'}`).join(', ')
        for (const [m, face] of /** @type {const} */ ([[module, iface], [counted, debugIface], [paged, iface], [checkedPaged, debugIface]])) {
            for (const [name, { params, result }] of face.functions) {
                const [, f] = assertNotNullish(m.functions.find(([k]) => k === name))
                assertEq(equal(f.params, params) && equal(f.result, result), true)
            }
        }
        // `alloc` answers a new owner's token, which only a seal takes, and nothing else counts on bits
        assertEq(countsOf(iface), 'alloc: new, dup: -, drop: -, free: -, unique: -, check: -, root: -, hold: -, park: -, unroot: -, parked: -, enter: -, leave: -, note_throw: -, recover: -, depth: -, recover_to: -, throw_value: -, has_thrown: -, take_thrown: -')
        assertEq(countsOf(debugIface), 'alloc: new, dup: -, drop: -, free: -, unique: -, check: -, root: -, hold: -, park: -, unroot: -, parked: -, enter: -, leave: -, note_throw: -, recover: -, depth: -, recover_to: -, throw_value: -, has_thrown: -, take_thrown: -, live: -, type_of: -')
        const [, live] = assertNotNullish(debugIface.functions.find(([k]) => k === 'live'))
        assertEq(live.params.length === 0 && equal(live.result, u(32)), true)
        const [, typeOf] = assertNotNullish(debugIface.functions.find(([k]) => k === 'type_of'))
        assertEq(typeOf.params.length === 1 && equal(typeOf.params[0][1], u(64)) && equal(typeOf.result, u(8)), true)
    },
    // Running out of memory, a free in release and every misuse in debug trap as a misuse, so no function may fail.
    effect: () => {
        /** @type {(m: Module) => string} */
        const fails = m => assertOk(check(m)).functions.map(([k, { fails }]) => `${k}: ${fails}`).join(', ')
        assertEq(fails(module), 'place: false, alloc: false, grown: false, taken: false, dup: false, drop: false, free: false, unique: false, check: false, root: false, hold: false, park: false, unroot: false, parked: false, enter: false, leave: false, note_throw: false, recover: false, depth: false, recover_to: false, throw_value: false, has_thrown: false, take_thrown: false')
        assertEq(fails(paged), 'place: false, alloc: false, class_of: false, class_size: false, small: false, fresh: false, take: false, large: false, pages: false, grown: false, region: false, insert_run: false, linked_run: false, take_run: false, dup: false, drop: false, unique: false, check: false, free: false, free_small: false, free_run: false, free_paged: false, recount: false, mark_items: false, release_item: false, release_block: false, walk: false, walk_pages: false, walk_slots: false, visit: false, mark_roots: false, mark: false, root: false, hold: false, park: false, unroot: false, parked: false, enter: false, leave: false, note_throw: false, recover: false, depth: false, recover_to: false, throw_value: false, has_thrown: false, take_thrown: false')
        assertEq(fails(copied), `${fails(paged)}, copy_start: false, copy_size: false, copy_place: false`)
        assertEq(fails(checkedPaged).includes('true'), false)
        assertEq(checkedPaged.exports.join(), counted.exports.join())
        assertEq(fails(counted), 'place: false, alloc: false, grown: false, taken: false, paged: false, dup: false, drop: false, unique: false, check: false, free: false, root: false, hold: false, park: false, unroot: false, parked: false, enter: false, leave: false, note_throw: false, recover: false, depth: false, recover_to: false, throw_value: false, has_thrown: false, take_thrown: false, live: false, type_of: false')
    },
    // The release fast path lives in `place`: it loads the pointer, moves it past the rounded size where the region
    // holds it, and answers where it was. `alloc` is a thin wrapper that calls `place`.
    fastPath: () => assertEq(wat(module, 'place'), [
        "  (func $place (;0;) (type 0) (param $t i32) (param $n i32) (result i32)",
        "    (local $size i32) (local $top i32) (local $next i64)",
        "    local.get $n",
        "    i32.const 0",
        "    i32.eq",
        "    if (result i32) ;; label = @1",
        "      i32.const 8",
        "    else",
        "      local.get $n",
        "      i32.const 7",
        "      i32.add",
        "      i32.const -8",
        "      i32.and",
        "    end",
        "    local.set $size",
        "    global.get $state",
        "    i32.load",
        "    local.set $top",
        "    local.get $top",
        "    i64.extend_i32_u",
        "    local.get $size",
        "    i64.extend_i32_u",
        "    i64.add",
        "    local.set $next",
        "    local.get $next",
        "    global.get $state",
        "    i32.const 4",
        "    i32.add",
        "    i32.load",
        "    i64.extend_i32_u",
        "    i64.le_u",
        "    if (result i32) ;; label = @1",
        "      global.get $state",
        "      local.get $next",
        "      i32.wrap_i64",
        "      i32.store",
        "      local.get $top",
        "    else",
        "      local.get $t",
        "      local.get $n",
        "      call $grown",
        "    end",
        "  )",
        "",
    ].join('\n')),
    // The debug `dup` refuses a box whose tag is not 0, an address that is not 8-aligned, is below the first block or
    // whose bit is not set in its page's bitmap, which the directory finds, and a count of 0 or one that cannot grow,
    // then adds 1.
    countedDup: () => assertEq(wat(counted, 'dup'), [
        "  (func $dup (;5;) (type 4) (param $b i64)",
        "    (local $p|header i32) (local $bitmap|count i32)",
        "    local.get $b",
        "    i64.const 32",
        "    i64.shr_u",
        "    i32.wrap_i64",
        "    i32.const 65535",
        "    i32.and",
        "    i32.const 0",
        "    i32.eq",
        "    if ;; label = @1",
        "      local.get $b",
        "      i64.const 4294967288",
        "      i64.and",
        "      i32.wrap_i64",
        "      local.set $p|header",
        "      local.get $p|header",
        "      i32.const 7",
        "      i32.and",
        "      i32.const 0",
        "      i32.eq",
        "      if ;; label = @2",
        "        local.get $p|header",
        "        global.get $state",
        "        i32.const 32",
        "        i32.add",
        "        i32.lt_u",
        "        if ;; label = @3",
        "          unreachable",
        "        else",
        "          global.get $state",
        "          i32.const 65536",
        "          i32.add",
        "          local.get $p|header",
        "          i32.const 16",
        "          i32.shr_u",
        "          i32.const 2",
        "          i32.shl",
        "          i32.add",
        "          i32.load",
        "          local.set $bitmap|count",
        "          local.get $bitmap|count",
        "          i32.const 0",
        "          i32.eq",
        "          if ;; label = @4",
        "            unreachable",
        "          else",
        "            local.get $bitmap|count",
        "            local.get $p|header",
        "            i32.const 65535",
        "            i32.and",
        "            i32.const 8",
        "            i32.shr_u",
        "            i32.const 2",
        "            i32.shl",
        "            i32.or",
        "            i32.load",
        "            local.get $p|header",
        "            i32.const 3",
        "            i32.shr_u",
        "            i32.const 31",
        "            i32.and",
        "            i32.shr_u",
        "            i32.const 1",
        "            i32.and",
        "            i32.const 0",
        "            i32.eq",
        "            if ;; label = @5",
        "              unreachable",
        "            else",
        "              local.get $p|header",
        "              i32.const 8",
        "              i32.sub",
        "              local.set $p|header",
        "              local.get $p|header",
        "              i32.load",
        "              local.set $bitmap|count",
        "              local.get $bitmap|count",
        "              i32.const 0",
        "              i32.eq",
        "              if ;; label = @6",
        "                unreachable",
        "              else",
        "                local.get $bitmap|count",
        "                i32.const -1",
        "                i32.eq",
        "                if ;; label = @7",
        "                  unreachable",
        "                else",
        "                  local.get $p|header",
        "                  local.get $bitmap|count",
        "                  i32.const 1",
        "                  i32.add",
        "                  i32.store",
        "                end",
        "              end",
        "            end",
        "          end",
        "        end",
        "      else",
        "        unreachable",
        "      end",
        "    else",
        "      unreachable",
        "    end",
        "  )",
        "",
    ].join('\n')),
}
