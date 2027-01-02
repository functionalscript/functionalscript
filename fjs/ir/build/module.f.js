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
 * The long strings of the program are the narrow and wide ones
 * ([`runtime/string/narrow`](../runtime/string/narrow/module.f.js)): a byte
 * for each unit where every unit of a string fits one. `--strings stock`
 * takes two bytes for each unit of every string.
 *
 * Each stage is an effect of its own, which says its name on `stderr` before
 * it starts: a build of a large program takes long, and what a stage no
 * longer needs is given back between them.
 *
 * @module
 *
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { Effect, IoChannel } from '../../effects/types.ts'
 * @import { NodeOp, NodeProgram, Parallel, Reach, ReadWhole, ResolveFileModule, Write } from '../../effects/node/types.ts'
 * @import { DocumentedCommands } from '../../cli/types.ts'
 * @import { Custom, NameMap } from '../../media/wasm/types.ts'
 * @import { Exp } from '../../edag/types.ts'
 * @import { Block } from '../../js/ast/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { _LowerRuntime, _Made } from '../from_fast/types.ts'
 * @import { Typing } from '../check/typing/types.ts'
 * @import { Module } from '../types.ts'
 * @import { SplitStep } from '../pipeline/types.ts'
 * @import { Split } from '../split/types.ts'
 * @import { Round } from '../pipeline/rounds/types.ts'
 * @import { Options, _Emitted, _Target } from './types.ts'
 */

import { resolveTogether } from '../../compiler/edag/together/module.f.js'
import { errorLocation } from '../../compiler/parser/module.f.js'
import { toFastParts } from '../../edag/to_fast/module.f.js'
import { history, historyStep, ioError, mapStep, pureError, pureOk, resultStep, step } from '../../effects/module.f.js'
import { error as errorLine, errorExit, exitStep, mkdir, parallel, reach, writeChunks, writeFiles } from '../../effects/node/module.f.js'
import { coded, writeChunked } from '../../media/wasm/binary/write/module.f.js'
import { parent } from '../../path/module.f.js'
import { error, mapOk, ok, okThen } from '../../types/result/module.f.js'
import { hostCodes, hostFiles } from '../c/host/embedded/module.f.js'
import { makefile } from '../c/host/makefile/module.f.js'
import { emitUnitsSplit, header } from '../c/module.f.js'
import { l1 } from '../from_fast/l1/embedded/module.f.js'
import { l1Runtime, l1Whole } from '../from_fast/l1/module.f.js'
import { lower, lowerParts } from '../from_fast/module.f.js'
import { valueExport } from '../from_fast/values/module.f.js'
import { cChecked, cRelease, splitChainOf, wasmChecked, wasmRelease } from '../pipeline/module.f.js'
import { firstRound, loweringOf, verdict } from '../pipeline/rounds/module.f.js'
import { done, splitOk } from '../split/module.f.js'
import { emitWith } from '../wasm/module.f.js'

// ── the arguments ─────────────────────────────────────────────────────────────

/** How the command is called. */
export const usage = /** @type {const} */ ('build <input.f.js> <output> [--target c|wasm] [--cli] [--checked] [--strings stock|narrow] [--inline-limit N] [--budget N] [--units N]')

/** The translation units of C where the arguments do not say. */
const defaultUnits = /** @type {const} */ (64)

/** What the options are where the arguments do not say. */
export const defaults = /** @type {const} */ ({ target: 'c', cli: false, checked: false, strings: 'narrow', inlineLimit: 5_000, budget: null, units: null })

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
        if (arg === '--strings') {
            const strings = args[Number(k + 1)]
            return strings === 'stock' || strings === 'narrow' ? from(k + 2, { ...options, strings }, paths) : error('--strings takes stock or narrow')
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

/** What a stage answered, or its refusal under the stage's name. @type {(name: string) => <T>(r: Result<T, string>) => Effect<never, T, IoChannel>} */
const answerOf = name => ([tag, value]) => tag === 'error' ? refused(`${name}: ${value}`) : pureOk(value)

/** A stage: its name said, then what `f` answers. @type {<T>(name: string, f: () => Result<T, string>) => Effect<Write, T, IoChannel>} */
const stage = (name, f) => step(errorLine(`build: ${name}`), () => answerOf(name)(f()))

/** What a computation answers, its parts computed at the same time where the host can. @type {<T>(split: Split<T>) => Effect<Parallel, T, IoChannel>} */
const together = split => {
    if (split[0] === 'done') { return pureOk(split[1]) }
    const { count, part, next } = split[1]
    return step(parallel(part, count), answers => together(next(answers)))
}

/** {@link stage} of work in parts. @type {<T>(name: string, f: () => Split<Result<T, string>>) => Effect<Write | Parallel, T, IoChannel>} */
const splitStage = (name, f) => {
    const answer = step(errorLine(`build: ${name}`), () => together(f()))
    return step(answer, answerOf(name))
}

/** The steps `steps` in their order after `first`, each a stage. @type {<T>(steps: readonly SplitStep<T>[], first: Effect<Write | Parallel, T, IoChannel>) => Effect<Write | Parallel, T, IoChannel>} */
const through = (steps, first) => steps.reduce((before, [name, run]) => step(before, x => splitStage(name, () => run(x))), first)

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

/** The graph of the program at `input`, or where its text is refused. @type {(input: string) => Effect<Parallel | ReadWhole | ResolveFileModule, Exp, IoChannel>} */
const graphOf = input => resultStep(resolveTogether(input), r =>
    r[0] === 'ok' ? pureOk(r[1]) : refused(`${errorLocation(input)(r[1])} - error: ${r[1].message}`))

/** The normalized FAST of the program at `input`. @type {(options: Options) => Effect<Write | Parallel | ReadWhole | ResolveFileModule, Block, IoChannel>} */
const fastOf = ({ input, cli }) => {
    const said = errorLine('build: read')
    const read = step(said, () => graphOf(input))
    const opened = step(read, graph => stage('FAST', () => okThen(toFastParts)(cli ? withEntry(graph) : ok(graph))))
    const made = step(opened, ({ count, part, last }) => mapStep(parallel(part, count), last))
    return cli ? step(made, fast => answerOf('FAST')(entryOnly(fast))) : made
}

/**
 * What `target` makes of the program: `round` lowers again the functions that
 * {@link Round} names, keeps the others as they were made, and where a
 * function's output passes the budget, the next round halves its limit.
 *
 * @template T
 * @param {_Target<T>} target
 * @param {Options} options
 * @param {NonNullable<_LowerRuntime>} runtime
 * @param {Block} fast
 * @returns {(round: Round) => Effect<Write | Parallel | Reach, T, IoChannel>}
 */
const rounds = ({ title, unit, most, release, checked, emitted: emittedOf }, { inlineLimit, budget: asked, checked: keeps, strings }, runtime, fast) => {
    const budget = asked ?? most
    /** What the target makes of a lowered module, where `typing` is what its linking left: the chain of passes, each step a stage of its own, then the emitter. @type {(module: Module, typing: Typing | null) => Effect<Write | Parallel, _Emitted<T>, IoChannel>} */
    const emittedFrom = (module, typing) => {
        const { plain, check: [checking, checker], typed, ready: [last, finish] } = splitChainOf(keeps ? checked : release, typing)
        const before = through(plain, pureOk(module))
        const held = step(before, m => splitStage(checking, () => checker(m)))
        const after = through(typed, held)
        const ready = step(after, m => splitStage(last, () => finish(m)))
        return step(ready, m => splitStage(title, () => emittedOf(m)))
    }
    /** @type {(round: Round) => Effect<Write | Parallel | Reach, T, IoChannel>} */
    const round = now => {
        const opened = stage('lower', () => lowerParts({ ...runtime, ...(strings === 'stock' ? {} : { strings }), ...loweringOf(inlineLimit, now) })(fast))
        const reached = historyStep(history(opened), ({ task, roots, count }) => reach(task, roots, count))
        const assembled = step(reached, ([answers, { whole }]) => together(whole(answers)))
        const lowered = step(assembled, answerOf('lower'))
        const emitted = step(lowered, ({ module, typing, made }) => mapStep(emittedFrom(module, typing), out => ({ ...out, made })))
        /** The output, or the round after this one. @type {(x: _Emitted<T> & Pick<_Made, 'made'>) => Effect<Write, readonly ['done', T] | readonly ['again', Round], IoChannel>} */
        const judge = ({ output, sizes, made }) => {
            const next = verdict(inlineLimit, budget, now, made, sizes)
            if (next[0] === 'done') { return pureOk(['done', output]) }
            if (next[0] === 'stuck') {
                const [, name] = next
                return refused(`${name}: its ${title} passes ${budget} ${unit} with nothing more to outline`)
            }
            const [, over, after] = next
            return mapStep(errorLine(`build: over the budget: ${over.map(([name]) => name).join(', ')}`), () => ['again', after])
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
    emitted: m => m.module.exports.includes(valueExport('main')) ? done(error(valueMain))
        : splitOk(head => splitOk(({ files, sizes }) => done(ok({ output: [...files, ['program.h', head]], sizes })), emitUnitsSplit(m, false, units)), done(header(m, hostCodes))),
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
        return done(ok({
            output: writeChunked(m),
            sizes: m.functions.map(({ code }, k) => /** @type {const} */ ([names[Number(imported + k)][1], code.size])),
        }))
    },
}

/** The files of a program's directory: its C, the host's and the `Makefile`. @type {(c: readonly (readonly [string, string])[]) => readonly (readonly [string, string])[]} */
const directoryOf = c => {
    const files = /** @type {const} */ ([...c, ...hostFiles])
    return [...files, ['Makefile', makefile(files.map(([name]) => name))]]
}

/** Builds the program that `options` name, for their target. @type {(options: Options) => Effect<NodeOp, void, IoChannel>} */
export const written = options => {
    const { output, target, units } = options
    /** What the target makes of the program, with the line that says that it is written. @type {<T>(of: _Target<T>) => Effect<Write | Parallel | Reach | ReadWhole | ResolveFileModule, T, IoChannel>} */
    const madeBy = of => {
        const runtime = stage('L1', () => runtimeOf(of.copies))
        const read = historyStep(history(runtime), () => fastOf(options))
        const made = step(read, ([fast, l1Lowered]) => rounds(of, options, l1Lowered, fast)(firstRound))
        const said = historyStep(history(made), () => errorLine('build: write'))
        return mapStep(said, ([, x]) => x)
    }
    if (target === 'c') {
        return step(madeBy(cTarget(units ?? defaultUnits)), c =>
            writeFiles(directoryOf(c).map(([name, text]) => /** @type {const} */ ([`${output}/${name}`, text]))))
    }
    const made = historyStep(history(madeBy(wasmTarget)), () => mkdir(parent(output), { recursive: true }))
    return step(made, ([, chunks]) => writeChunks(output, chunks))
}

/** Builds what the arguments ask for. @type {NodeProgram} */
export const build = ({ args }) => {
    const [tag, options] = optionsOf(args)
    return tag === 'error' ? errorExit(options) : exitStep(written(options))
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
