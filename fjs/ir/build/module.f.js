/**
 * The `build` command: a FunctionalScript program and its imports read,
 * linked, lowered to Code IR over L1, checked, and written for a target:
 *
 * - `c`: a directory of C with the C host and a `Makefile`, which `make`
 *   builds with no file of this repository and no JavaScript engine.
 * - `wasm`: a WebAssembly module, which a host of
 *   [the contract](../../../doc/sasha-gil/ir/host-contract.md) loads.
 *
 * It is a program of effects, so that Node runs it
 * ([`main.mjs`](./main.mjs)) and so does a C build of itself
 * ([`main.f.js`](./main.f.js)).
 *
 * Inlining is bounded: a call of a helper of the module whose body inlined
 * has more nodes than the function's limit is a call of the helper's own
 * function. Each function starts at the same limit, and one whose output passes
 * the budget is lowered again with half its limit, alone, round after round.
 *
 * The passes between the lowering and the emitter are the
 * [pass pipeline](../pipeline/module.f.js)'s. A build is a release build,
 * without the runtime's tests of its own data
 * ([`assume`](../assume/module.f.js)); `--checked` keeps them.
 *
 * Each stage is an effect of its own, which says its name on `stderr` before
 * it starts: a build of a large program takes long, and what a stage no
 * longer needs is given back between them.
 *
 * @module
 *
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Effect, IoChannel } from '../../effects/types.ts'
 * @import { NodeOp, NodeProgram, ReadWhole, ResolveFileModule, Write } from '../../effects/node/types.ts'
 * @import { DocumentedCommands } from '../../cli/types.ts'
 * @import { Custom, NameMap } from '../../media/wasm/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 * @import { Block } from '../../js/ast/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { _LowerRuntime, _Made } from '../from_fast/types.ts'
 * @import { Module } from '../types.ts'
 * @import { Step } from '../pipeline/types.ts'
 * @import { Options, _Emitted, _Round, _Target } from './types.ts'
 */

import { resolve } from '../../compiler/edag/module.f.js'
import { errorLocation } from '../../compiler/parser/module.f.js'
import { toFast } from '../../edag/to_fast/module.f.js'
import { history, historyStep, ioError, mapStep, pureError, pureOk, resultStep, step } from '../../effects/module.f.js'
import { error as errorLine, errorExit, exitStep, mkdir, writeChunks, writeFiles } from '../../effects/node/module.f.js'
import { coded, writeChunked } from '../../media/wasm/binary/write/module.f.js'
import { parent } from '../../path/module.f.js'
import { empty, fromEntries, mapGet, mapHas, mapSet } from '../../types/map/module.f.js'
import { error, mapOk, ok, okThen } from '../../types/result/module.f.js'
import { hostFiles } from '../c/host/embedded/module.f.js'
import { makefile } from '../c/host/makefile/module.f.js'
import { emitUnits, header } from '../c/module.f.js'
import { l1 } from '../from_fast/l1/embedded/module.f.js'
import { l1Runtime, l1Whole } from '../from_fast/l1/module.f.js'
import { lower, lowerMade } from '../from_fast/module.f.js'
import { valueExport } from '../from_fast/values/module.f.js'
import { cChecked, cRelease, chainOf, wasmChecked, wasmRelease } from '../pipeline/module.f.js'
import { emitWith } from '../wasm/module.f.js'

// ── the arguments ─────────────────────────────────────────────────────────────

/** How the command is called. */
export const usage = /** @type {const} */ ('build <input.f.js> <output> [--target c|wasm] [--cli] [--checked] [--inline-limit N] [--budget N] [--units N]')

/** The translation units of C where the arguments do not say. */
const defaultUnits = /** @type {const} */ (64)

/** What the options are where the arguments do not say. */
const defaults = /** @type {const} */ ({ target: 'c', cli: false, checked: false, inlineLimit: 5_000, budget: null, units: null })

/** The options that take a number: the name of each, and the least it takes. @type {(name: string) => readonly ['inlineLimit' | 'budget' | 'units', number] | null} */
const numeric = name => name === '--inline-limit' ? ['inlineLimit', 0]
    : name === '--budget' ? ['budget', 1]
    : name === '--units' ? ['units', 1]
    : null

/** What the arguments ask for, or why they are refused. @type {(args: readonly string[]) => Result<Options, string>} */
export const optionsOf = args => {
    /** @type {(k: number, options: Omit<Options, 'input' | 'output'>, paths: readonly string[]) => Result<Options, string>} */
    const from = (k, options, paths) => {
        if (k >= args.length) {
            const [input, output] = paths
            return paths.length !== 2 ? error(`usage: ${usage}`)
                : options.target === 'wasm' && options.units !== null ? error('--units is of --target c')
                : ok({ ...options, input, output })
        }
        const arg = args[Number(k)]
        if (arg === '--cli') { return from(k + 1, { ...options, cli: true }, paths) }
        if (arg === '--checked') { return from(k + 1, { ...options, checked: true }, paths) }
        if (arg === '--target') {
            const target = args[Number(k + 1)]
            return target === 'c' || target === 'wasm' ? from(k + 2, { ...options, target }, paths) : error('--target takes c or wasm')
        }
        const option = numeric(arg)
        if (option === null) {
            return arg.startsWith('--') ? error(`unknown option ${arg}: ${usage}`)
                : paths.length === 2 ? error(`usage: ${usage}`)
                : from(k + 1, options, [...paths, arg])
        }
        const [key, least] = option
        const text = args[Number(k + 1)] ?? ''
        const value = Number(text)
        return text !== '' && Number.isSafeInteger(value) && value >= least
            ? from(k + 2, { ...options, [key]: value }, paths)
            : error(`${arg} takes a whole number, ${least} or more`)
    }
    return from(0, defaults, [])
}

// ── the program of a CLI ──────────────────────────────────────────────────────

const notCli = /** @type {const} */ ('not a CLI module: --cli takes one whose exports are commands and main')

/**
 * The graph of a CLI's module with one more export, `entry`: a function that
 * calls `main`. A CLI's `main` is a call, `dispatch(commands)`, and what a
 * program exports is a function. Both exports stay until FAST is made, so
 * that `main` is evaluated once, for the module.
 *
 * @type {(root: Exp) => Result<Exp, string>}
 */
export const withEntry = root => {
    if (root instanceof Array && root[0] === ',') {
        const parts = root[1]
        return mapOk(/** @type {(last: Exp) => Exp} */ (last => [',', [...parts.slice(0, -1), last]]))(withEntry(parts[Number(parts.length - 1)]))
    }
    if (!(root instanceof Array) || root[0] !== '{}' || root[1].length !== 2) { return error(notCli) }
    const [commands, main] = root[1]
    return commands[0] === ':' && commands[1] === 'commands' && main[0] === ':' && main[1] === 'main'
        ? ok(['{}', [commands, main, [':', 'entry', ['=>', 1, [main[2]], ['()', ['frame', 0], [['arg', 0]]]]]]])
        : error(notCli)
}

/** The FAST of {@link withEntry}'s graph with `entry` alone exported, as `main`. @type {(block: Block) => Result<Block, string>} */
export const entryOnly = ({ statements, exit }) => {
    const value = exit[0] === 'yield' ? exit[1][0] : null
    const entry = value instanceof Array && value[0] === 'object' ? value[1][2] : undefined
    return entry !== undefined && entry[0] === ':' && entry[1] === 'entry'
        ? ok({ statements, exit: ['yield', [['object', [[':', 'main', entry[2]]]]]] })
        : error(notCli)
}

// ── the stages ────────────────────────────────────────────────────────────────

/** @type {(message: string) => Effect<never, never, IoChannel>} */
const refused = message => pureError(ioError({ message }))

/** A stage: its name said, then what `f` answers, or its refusal under that name. @type {<T>(name: string, f: () => Result<T, string>) => Effect<Write, T, IoChannel>} */
const stage = (name, f) => step(errorLine(`build: ${name}`), () => {
    const [tag, value] = f()
    return tag === 'error' ? refused(`${name}: ${value}`) : pureOk(value)
})

/** The steps `steps` in their order after `first`, each a stage. @type {<T>(steps: readonly Step<T>[], first: Effect<Write, T, IoChannel>) => Effect<Write, T, IoChannel>} */
const through = (steps, first) => steps.reduce((before, [name, run]) => step(before, x => stage(name, () => run(x))), first)

/**
 * The runtime that a program is lowered over: L1, lowered. A build takes the types that the lowering carries with its
 * terms as they are (`trusted`): the proofs of the lowering hold them to the checker's, and the `check` stage reads the
 * whole module that the build made.
 *
 * @type {(copies: boolean) => Result<NonNullable<_LowerRuntime>, string>}
 */
const runtimeOf = copies => {
    const base = /** @type {const} */ ({ ...l1Runtime(l1.errors), trusted: true, copies })
    return mapOk(module => ({ ...base, l1: module, d1: {} }))(lower(l1Whole, base)(l1.fast, l1.imports))
}

/** The graph of the program at `input`, or where its text is refused. @type {(input: string) => Effect<ReadWhole | ResolveFileModule, Exp, IoChannel>} */
const graphOf = input => resultStep(resolve(input), r =>
    r[0] === 'ok' ? pureOk(r[1]) : refused(`${errorLocation(input)(r[1])} - error: ${r[1].message}`))

/** The normalized FAST of the program at `input`. @type {(options: Options) => Effect<Write | ReadWhole | ResolveFileModule, Block, IoChannel>} */
const fastOf = ({ input, cli }) => {
    const said = errorLine('build: read')
    const read = step(said, () => graphOf(input))
    return step(read, graph => stage('FAST', () => cli
        ? okThen(entryOnly)(okThen(toFast)(withEntry(graph)))
        : toFast(graph)))
}

/** The first round, which lowers everything. @type {_Round} */
const firstRound = { limits: empty, made: empty, again: empty }

/** An export's body is in its bracket, which the Heap's enter and leave wrap. */
const bracket = /** @type {const} */ ('bracket.body.')

/** The function that the lowering made of which `name` is the linked one. @type {(name: string) => string} */
const madeName = name => name.startsWith(bracket) ? name.slice(bracket.length) : name

/**
 * What `target` makes of the program: `round` lowers again the functions that
 * {@link _Round} names, keeps the others as they were made, and where a
 * function's output passes the budget, the next round halves its limit.
 *
 * @template T
 * @param {_Target<T>} target
 * @param {Options} options
 * @param {NonNullable<_LowerRuntime>} runtime
 * @param {Block} fast
 * @returns {(round: _Round) => Effect<Write, T, IoChannel>}
 */
const rounds = ({ title, unit, most, release, checked, emitted: emittedOf }, { inlineLimit, budget: asked, checked: keeps }, runtime, fast) => {
    const budget = asked ?? most
    // The chain of passes between the lowering and the emitter.
    const { plain, check: [checking, checker], typed, ready: [last, finish] } = chainOf(keeps ? checked : release)
    /** What the target makes of a lowered module, each step of the chain a stage of its own. @type {(module: Module) => Effect<Write, _Emitted<T>, IoChannel>} */
    const emittedFrom = module => {
        const before = through(plain, pureOk(module))
        const held = step(before, m => stage(checking, () => checker(m)))
        const after = through(typed, held)
        const ready = step(after, m => stage(last, () => finish(m)))
        return step(ready, m => stage(title, () => emittedOf(m)))
    }
    /** @type {(round: _Round) => Effect<Write, T, IoChannel>} */
    const round = ({ limits, made: before, again }) => {
        /** @type {(name: string) => number} */
        const limitOf = name => mapGet(limits, name) ?? inlineLimit
        const lowered = stage('lower', () => lowerMade({}, {
            ...runtime, inlineLimit: limitOf, reuse: name => mapHas(again, name) ? undefined : mapGet(before, name),
        })(fast))
        const emitted = step(lowered, ({ module, made }) => mapStep(emittedFrom(module), out => ({ ...out, made })))
        /** The output, or the round after this one. @type {(x: _Emitted<T> & Pick<_Made, 'made'>) => Effect<Write, readonly ['done', T] | readonly ['again', _Round], IoChannel>} */
        const judge = ({ output, sizes, made }) => {
            const over = sizes.filter(([, n]) => n > budget).map(([name]) => madeName(name))
            if (over.length === 0) { return pureOk(['done', output]) }
            const all = made.reduce((map, [name, f]) => mapSet(map, name, f), before)
            const stuck = over.find(name => !mapHas(all, name) || limitOf(name) === 0)
            if (stuck !== undefined) { return refused(`${stuck}: its ${title} passes ${budget} ${unit} with nothing more to outline`) }
            return mapStep(errorLine(`build: over the budget: ${over.join(', ')}`), () => ['again', {
                limits: over.reduce((map, name) => mapSet(map, name, Math.floor(limitOf(name) / 2)), limits),
                made: all,
                again: fromEntries(over.map(name => /** @type {const} */ ([name, true]))),
            }])
        }
        const judged = step(emitted, judge)
        return step(judged, x => x[0] === 'done' ? pureOk(x[1]) : round(x[1]))
    }
    return round
}

/** Why the C host has no `main` to call, where the program exports it as a value. */
const valueMain = /** @type {const} */ ('main: a value, where the C host calls a function of the options; --cli takes a main that dispatch(commands) makes')

/** A program's C, in at most `units` files of functions. A C compiler has no limit, but its time grows faster than a function does, and none past 7,531,015 characters was measured. @type {(units: number) => _Target<readonly (readonly [string, string])[]>} */
const cTarget = units => ({
    title: 'C',
    unit: 'characters',
    most: 10_000_000,
    release: cRelease,
    checked: cChecked,
    copies: true,
    emitted: m => m.module.exports.includes(valueExport('main')) ? error(valueMain) : okThen(/** @type {(head: string) => Result<_Emitted<readonly (readonly [string, string])[]>, string>} */ (head =>
        mapOk(/** @type {(x: { readonly files: readonly (readonly [string, string])[], readonly sizes: _Emitted<unknown>['sizes'] }) => _Emitted<readonly (readonly [string, string])[]>} */ (({ files, sizes }) =>
            ({ output: [...files, ['program.h', head]], sizes })))(emitUnits(m, false, units))))(header(m)),
})

/** The names of a WASM module's functions, its imports' first, as its name section has them. @type {(customs: readonly Custom[]) => NameMap} */
const functionNames = customs => customs.flatMap(({ content }) =>
    content[0] === 'name' ? content[1].flatMap(s => s[0] === 'function' ? s[1] : []) : [])

/** A program's WebAssembly module, in chunks. V8 compiles no function body over 7,654,321 bytes. @type {_Target<readonly Vec[]>} */
const wasmTarget = {
    title: 'WASM',
    unit: 'bytes',
    most: Math.floor(7_654_321 * 0.9),
    release: wasmRelease,
    checked: wasmChecked,
    copies: false,
    emitted: ready => {
        const m = emitWith(coded)(ready)
        const names = functionNames(m.customs)
        const imported = names.length - m.functions.length
        return ok({
            output: writeChunked(m),
            sizes: m.functions.map(({ code }, k) => /** @type {const} */ ([names[Number(imported + k)][1], code.size])),
        })
    },
}

/** The files of a program's directory: its C, the host's and the `Makefile`. @type {(c: readonly (readonly [string, string])[]) => readonly (readonly [string, string])[]} */
const directoryOf = c => {
    const files = /** @type {const} */ ([...c, ...hostFiles])
    return [...files, ['Makefile', makefile(files.map(([name]) => name))]]
}

/** Builds what the arguments ask for. @type {NodeProgram} */
export const build = ({ args }) => {
    const [tag, options] = optionsOf(args)
    if (tag === 'error') { return errorExit(options) }
    const { output, target, units } = options
    /** What the target makes of the program, with the line that says that it is written. @type {<T>(of: _Target<T>) => Effect<Write | ReadWhole | ResolveFileModule, T, IoChannel>} */
    const madeBy = of => {
        const runtime = stage('L1', () => runtimeOf(of.copies))
        const read = historyStep(history(runtime), () => fastOf(options))
        const made = step(read, ([fast, l1Lowered]) => rounds(of, options, l1Lowered, fast)(firstRound))
        const said = historyStep(history(made), () => errorLine('build: write'))
        return mapStep(said, ([, x]) => x)
    }
    if (target === 'c') {
        return exitStep(step(madeBy(cTarget(units ?? defaultUnits)), c =>
            writeFiles(directoryOf(c).map(([name, text]) => /** @type {const} */ ([`${output}/${name}`, text])))))
    }
    const made = historyStep(history(madeBy(wasmTarget)), () => mkdir(parent(output), { recursive: true }))
    return exitStep(step(made, ([, chunks]) => writeChunks(output, chunks)))
}

/** The commands of the IR's CLI. @type {DocumentedCommands<NodeOp>} */
export const commands = [
    {
        names: ['build', 'b'],
        description: 'Build a FunctionalScript CLI program as a directory of C, or as WebAssembly',
        usage: `fjs-ir ${usage}`,
        examples: ['fjs-ir build app.f.js out && make -C out', 'fjs-ir build app.f.js app.wasm --target wasm'],
        note: 'The program exports main, which takes the options of a CLI and answers an effect. make builds out/program. A WebAssembly module takes a host.',
        docs: 'fjs/ir/README.md',
        handler: build,
    },
]
