/**
 * The proofs of the `build` command, over a file system in memory; the
 * [host proof](./proof.mjs) builds what it writes.
 *
 * @import { State } from '../../effects/node/virtual/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 */

import { assert, assertEq, assertError, assertOk, assertStructurallySame } from '../../asserts/module.f.js'
import { exitCode } from '../../effects/node/module.f.js'
import { nodeProgramOptions, virtualAt } from '../../effects/node/virtual/module.f.js'
import { parse } from '../../media/wasm/binary/parse/module.f.js'
import { length, u8ArrayMsb } from '../../types/bit_vec/module.f.js'
import { nameOf } from '../../types/object/name/module.f.js'
import { utf8 } from '../../text/module.f.js'
import { main } from './main.f.js'
import { entryOnly, optionsOf, withEntry } from './module.f.js'

/** The run of `fjs-ir build a.f.js out` and `more`, where `a.f.js` is `text`. @type {(text: string, more?: readonly string[]) => readonly [State, number]} */
const built = (text, more = []) => {
    const [state, r] = virtualAt({ 'a.f.js': [utf8(text)] })(main(nodeProgramOptions(['build', 'a.f.js', 'out', ...more])))
    return [state, exitCode(r)]
}

/** The names of the files that a run wrote. @type {(state: State) => readonly string[]} */
const names = ({ root: { out } }) => typeof out === 'object' && !(out instanceof Array) ? Object.keys(out) : []

const identity = /** @type {const} */ ('export const main = x => x\n')

/** `count` additions of `x`, as the items of an array. @type {(count: number) => string} */
const additions = count => `[${'x'.repeat(count).split('').map((x, k) => `${x} + ${k}`).join(', ')}]`

/** A module whose `main` calls a helper four times: inlined, its C is about 60,000 characters, and L1's largest function in it is about 30,000. */
const helped = /** @type {const} */ (`const big = x => ${additions(21)}\nexport const main = x => [big(x), big(x + 1), big(x + 2), big(x + 3)]\n`)

export const proof = {
    options: () => {
        assertStructurallySame(assertOk(optionsOf(['a', 'b'])), { target: 'c', cli: false, checked: false, strings: 'narrow', inlineLimit: 5_000, budget: null, units: null, input: 'a', output: 'b' })
        assertStructurallySame(
            assertOk(optionsOf(['--cli', '--checked', '--inline-limit', '0', 'a', '--budget', '7', 'b', '--units', '3'])),
            { target: 'c', cli: true, checked: true, strings: 'narrow', inlineLimit: 0, budget: 7, units: 3, input: 'a', output: 'b' })
        for (const args of [[], ['a'], ['a', 'b', 'c']]) { assert(assertError(optionsOf(args)).startsWith('usage: '), args) }
        assertEq(assertOk(optionsOf(['a', '--target', 'wasm', 'b'])).target, 'wasm')
        for (const target of [[], ['js']]) { assertEq(assertError(optionsOf(['a', 'b', '--target', ...target])), '--target takes c or wasm') }
        assertEq(assertError(optionsOf(['a', 'b', '--units', '2', '--target', 'wasm'])), '--units is of --target c')
        assertEq(assertOk(optionsOf(['a', '--strings', 'narrow', 'b'])).strings, 'narrow')
        assertEq(assertOk(optionsOf(['a', '--strings', 'stock', 'b'])).strings, 'stock')
        for (const strings of [[], ['wide']]) { assertEq(assertError(optionsOf(['a', 'b', '--strings', ...strings])), '--strings takes stock or narrow') }
        assert(assertError(optionsOf(['a', 'b', '--none'])).startsWith('unknown option --none'))
        for (const value of [[], [''], ['x'], ['0'], ['1.5']]) {
            assertEq(assertError(optionsOf(['a', 'b', '--units', ...value])), '--units takes a whole number, 1 or more')
        }
    },
    build: () => {
        const [state, code] = built(identity, ['--units', '2'])
        assertEq(code, 0, state.stderr)
        const files = names(state)
        for (const name of ['program.internal.h', 'program.c', 'program.1.c', 'program.2.c', 'program.h', 'host.h', 'effects.h', 'copies.h', 'image.h', 'host.c', 'effects.c', 'copies.c', 'image.c', 'main.c', 'Makefile']) {
            assert(files.includes(name), name)
        }
        assertEq(files.length, 15)
        assertEq(state.stderr, ['L1', 'read', 'FAST', 'lower', 'lifetime', 'check', 'assume', 'ready', 'C', 'write'].map(x => `build: ${x}\n`).join(''))
    },
    // A release build has none of the tests that the runtime makes of its own data; `--checked` keeps them.
    checked: () => {
        const [release, releaseCode] = built(identity, ['--units', '1'])
        const [checked, checkedCode] = built(identity, ['--units', '1', '--checked'])
        assertEq(releaseCode + checkedCode, 0, checked.stderr)
        /** @type {(state: State) => number} */
        const bits = ({ root: { out } }) => typeof out === 'object' && !(out instanceof Array)
            ? Object.values(out).flatMap(x => x instanceof Array ? x : []).reduce((n, x) => n + Number(length(x)), 0) : 0
        assert(bits(checked) > bits(release))
    },
    // `--strings stock` composes the program with the stock strings and Heap, for both targets: the build ends as
    // one of the narrow strings does, and what it writes is another program. With no `--strings` it is the narrow one.
    strings: () => {
        for (const target of [['--units', '1'], ['--target', 'wasm']]) {
            const [stock, stockCode] = built(identity, ['--strings', 'stock', ...target])
            const [narrow, narrowCode] = built(identity, ['--strings', 'narrow', ...target])
            assertEq(stockCode + narrowCode, 0, narrow.stderr)
            assertEq(narrow.stderr, stock.stderr)
            /** @type {(state: State) => number} */
            const bits = ({ root: { out } }) => typeof out === 'object' && !(out instanceof Array)
                ? Object.values(out).flatMap(x => x instanceof Array ? x : []).reduce((n, x) => n + Number(length(x)), 0) : out instanceof Array ? out.reduce((n, x) => n + Number(length(x)), 0) : 0
            assert(bits(narrow) !== bits(stock))
            // the same files, each of the same bytes
            assertStructurallySame(built(identity, target)[0].root, narrow.root)
        }
    },
    // The bytes of a module, whose functions the budget bounds as it does C's.
    wasm: () => {
        const [state, code] = built(identity, ['--target', 'wasm'])
        assertEq(code, 0, state.stderr)
        // A WASM build copies the hooks, as a stage of its own.
        assertEq(state.stderr, ['L1', 'read', 'FAST', 'lower', 'lifetime', 'check', 'assume', 'hooks', 'ready', 'WASM', 'write'].map(x => `build: ${x}\n`).join(''))
        const { out } = state.root
        assert(out instanceof Array)
        const m = assertOk(parse(out.flatMap(u8ArrayMsb)))
        assert(m.exports.some(x => nameOf(x) === 'main'))
        const [over, overCode] = built(identity, ['--target', 'wasm', '--budget', '1', '--inline-limit', '0'])
        assertEq(overCode, 1)
        assert(over.stderr.includes('its WASM passes 1 bytes with nothing more to outline'), over.stderr)
    },
    refusals: () => {
        const [usage, usageCode] = built(identity, ['more'])
        assertEq(usageCode, 1)
        assert(usage.stderr.startsWith('usage: '))
        const [syntax, syntaxCode] = built('export const')
        assertEq(syntaxCode, 1)
        assert(syntax.stderr.includes('a.f.js:'), syntax.stderr)
        const [lowering, loweringCode] = built('export const main = a => String(x => x)\n')
        assertEq(loweringCode, 1)
        assert(lowering.stderr.includes('lower: main: '), lowering.stderr)
        assertEq(names(lowering).length, 0)
        // The C host calls `main`, which a value is not; a host of WebAssembly may read it.
        const [value, valueCode] = built('export const main = 1\n')
        assertEq(valueCode, 1)
        assert(value.stderr.includes('C: main: a value'), value.stderr)
        assertEq(names(value).length, 0)
        assertEq(built('export const main = 1\n', ['--target', 'wasm'])[1], 0)
    },
    // A function whose C passes the budget is lowered again, alone, with half its limit, until a helper is called.
    rounds: () => {
        const [state, code] = built(helped, ['--inline-limit', '1000', '--budget', '40000'])
        assertEq(code, 0, state.stderr)
        const said = state.stderr.split('\n')
        assert(said.includes('build: over the budget: main'), state.stderr)
        assert(said.filter(x => x === 'build: lower').length > 1)
        assertEq(said.filter(x => x === 'build: L1').length, 1)
    },
    // A function of L1, which the lowering of the program did not make, and one with no helper left to call.
    stuck: () => {
        const [l1, l1Code] = built(helped, ['--budget', '20000', '--inline-limit', '0'])
        assertEq(l1Code, 1)
        assert(l1.stderr.includes(': its C passes 20000 characters with nothing more to outline'), l1.stderr)
        const [own, ownCode] = built(`export const main = x => ${additions(70)}\n`, ['--budget', '40000', '--inline-limit', '1'])
        assertEq(ownCode, 1)
        assert(own.stderr.endsWith('main: its C passes 40000 characters with nothing more to outline\n'), own.stderr)
    },
    // A CLI's `main` is a call: with --cli it is a program, and without a refusal.
    cli: {
        builds: () => {
            const text = /** @type {const} */ ('const dispatch = c => o => c\nexport const commands = [1]\nexport const main = dispatch(commands)\n')
            const [state, code] = built(text, ['--cli'])
            assertEq(code, 0, state.stderr)
            assertEq(built(text)[1], 1)
        },
        withEntry: () => {
            /** @type {Exp} */
            const cli = ['{}', [[':', 'commands', 1], [':', 'main', 2]]]
            const entry = /** @type {const} */ (['=>', 1, [2], ['()', ['frame', 0], [['arg', 0]]]])
            const expected = /** @type {const} */ (['{}', [[':', 'commands', 1], [':', 'main', 2], [':', 'entry', entry]]])
            assertStructurallySame(assertOk(withEntry(cli)), expected)
            assertStructurallySame(assertOk(withEntry([',', [3, cli]])), [',', [3, expected]])
            /** @type {readonly Exp[]} */
            const refused = [1, ['[]', []], ['{}', []], ['{}', [[':', 'main', 1], [':', 'commands', 2]]], ['{}', [[':', 'commands', 1], [':', 'other', 2]]], [',', [3, 4]]]
            for (const x of refused) { assert(assertError(withEntry(x)).startsWith('not a CLI module')) }
        },
        entryOnly: () => {
            assertStructurallySame(
                assertOk(entryOnly({ statements: [], exit: ['yield', [['object', [[':', 'commands', 1], [':', 'main', 2], [':', 'entry', 3]]]]] })).exit,
                ['yield', [['object', [[':', 'main', 3]]]]])
            assertError(entryOnly({ statements: [], exit: ['throw', 1] }))
            assertError(entryOnly({ statements: [], exit: ['yield', [1]] }))
            assertError(entryOnly({ statements: [], exit: ['yield', [['object', [[':', 'commands', 1]]]]] }))
            assertError(entryOnly({ statements: [], exit: ['yield', [['object', [[':', 'a', 1], [':', 'b', 2], [':', 'c', 3]]]]] }))
        },
    },
}
