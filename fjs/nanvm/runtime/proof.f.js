/** @import { Dir } from '../../effects/node/virtual/types.ts' */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { readUtf8File } from '../../effects/node/module.f.js'
import { step } from '../../effects/module.f.js'
import { emptyState, virtual, virtualAt } from '../../effects/node/virtual/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { parseFromTokens } from '../../compiler/parser/module.f.js'
import { tokenize } from '../../compiler/tokenizer/module.f.js'
import { stringToList } from '../../text/utf16/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { edagPath, generate, linked, load, rustPath, source } from './module.f.js'
import { toJson } from '../../media/json/module.f.js'

/** A root holding `text` at the runtime's path. @type {(text: string) => Dir} */
const withRuntime = text => ({ 'fjs': { 'js': { 'runtime': { 'module.f.js': [utf8(text)] } } } })

export const proof = {
    paths: () => {
        assertEq(source, './fjs/js/runtime/module.f.js')
        assertEq(rustPath, 'nanvm/lib/tests/test/gen.runtime.rs')
        assertEq(edagPath, 'fjs/js/runtime/gen.edag.js')
    },
    // Both compiles, in order: the static runtime, a module holding one
    // body, read back as the item it becomes; the EDAG, read back as the
    // graph; and the first compile failing stops the second — a source the
    // linker refuses, and a module the runtime printer refuses, a static
    // that is no function.
    generate: () => {
        const text = 'const entry = (o, p) => { const d = Object.getOwnPropertyDescriptor(o, p); return d?.enumerable ? d.value : undefined }; export const statics = { "Object.x": () => 1 }; export const runtime = { static: id => entry(statics, id) };'
        const [state, result] = virtualAt(withRuntime(text))(generate())
        assertOk(result)
        const [, rust] = virtual(state)(readUtf8File(rustPath))
        assert(assertOk(rust).includes('static LITERAL_1: StaticString = { static UNITS: [u8; 8] = *b"Object.x"; ascii(&UNITS) };') && assertOk(rust).includes('static LITERAL_2: StaticString = { static UNITS: [u8; 30] = *b"function x() { [native code] }"; ascii(&UNITS) };') && assertOk(rust).includes('text: Some(&LITERAL_2) }; StaticObject::new([(&LITERAL_1, StaticAny::function(&ITEM_0))]) };'))
        assert(assertOk(rust).includes('pub fn runtime() -> Any {'))
        const [, edag] = virtual(state)(readUtf8File(edagPath))
        const data = assertOk(edag)
        assert(data.includes('\n/** @type {unknown} */\nconst $') && data.includes('[":","Object.x",["=>",0,[],1]]') && data.includes('[":","static",["=>",1,'))
        // This artifact is ordinary JavaScript holding EDAG data, with an
        // explicit type boundary; comments remain outside DataJS's grammar.
        assertOk(parseFromTokens(toArray(tokenize(stringToList(data))(''))))
        for (const output of [assertOk(rust), data]) {
            assert(output.includes('Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.'))
            assert(output.includes('granted, provided that this notice is preserved.'))
        }
        const registered = `${text} export const typedMembers = { string_test: s => s };`
        const [members, compiled] = virtualAt(withRuntime(registered))(generate())
        assertOk(compiled)
        assert(assertOk(virtual(members)(readUtf8File('nanvm/lib/src/vm/lambda/gen.common/string_test.rs'))[1]).includes('pub fn module()'))
        const [, invalid] = virtualAt(withRuntime(`${text} export const typedMembers = 0;`))(generate())
        assert(toJson(assertError(invalid)).includes('typedMembers must be an object literal'))
        const [broken, failed] = virtualAt(withRuntime('export default ('))(step(generate(), () => readUtf8File(edagPath)))
        assertEq(failed[0], 'error')
        assertEq(Object.keys(broken.root).join(','), 'fjs')
        const [, refused] = virtualAt(withRuntime('export const statics = { "Object.x": 1 }; export const runtime = {};'))(generate())
        assert(toJson(assertError(refused)).includes('a built-in that is no function: Object.x'))
    },
    // The runtime module as one graph, or the linker's refusal of its source.
    linked: () => {
        const [, graph] = virtualAt(withRuntime('export const runtime = {};'))(linked())
        assertStructurallySame(assertOk(graph), ['{}', [[':', 'runtime', ['{}', []]]]])
        const [, refused] = virtualAt(withRuntime('export default ('))(linked())
        assert(toJson(assertError(refused)).includes(source))
    },
    // The `runtime` export as a value, or the reason there is none: a source
    // the interpreter cannot load, or an export that is no object.
    load: () => {
        const [, result] = virtualAt(withRuntime('export const runtime = { member: { x: 1 } };'))(load())
        assertStructurallySame(assertOk(result), { member: { x: 1 } })
        const [, unreadable] = virtual(emptyState)(load())
        assertEq(unreadable[0], 'error')
        const [, notAnObject] = virtualAt(withRuntime('export const runtime = 1;'))(load())
        assertEq(notAnObject[0], 'error')
        const [, noExport] = virtualAt(withRuntime('export default 1;'))(load())
        assertEq(noExport[0], 'error')
    },
}
