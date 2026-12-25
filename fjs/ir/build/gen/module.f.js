/**
 * Writes what the `build` command (row c6 of
 * [c-backend.md](../../../../doc/sasha-gil/ir/c-backend.md)) holds of the
 * repository, so that it needs no file of it: L1 as
 * [packed data](../../from_fast/l1/embedded/pack/module.f.js), and the
 * [C host's files](../../c/host/embedded/module.f.js). It imports neither,
 * nor anything else that a generator writes.
 *
 * L1 goes to several files, each below what `readFile` takes as one `Vec`.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { NodeProgram, ReadFile } from '../../../effects/node/types.ts'
 * @import { List } from '../../../types/list/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { L1 } from '../../from_fast/l1/embedded/types.ts'
 * @import { _Texts } from './private.ts'
 */

import { allFiles } from '../../../dev/module.f.js'
import { foldStep, history, historyStep, ioError, pureError, pureOk, step } from '../../../effects/module.f.js'
import { exitStep, readUtf8File, writeFiles } from '../../../effects/node/module.f.js'
import { _tryUnknownStringify } from '../../../media/datajs/serializer/module.f.js'
import { toArray } from '../../../types/list/alt/module.f.js'
import { empty as noTexts, mapGet, mapSet } from '../../../types/map/module.f.js'
import { mapOk, okThen, unwrap } from '../../../types/result/module.f.js'
import { pack } from '../../from_fast/l1/embedded/pack/module.f.js'
import { errorsSpecifier, l1Source, sourceOf } from '../../from_fast/l1/source/module.f.js'
import { errorTable } from '../../from_fast/link/module.f.js'

/** Where L1 is authored. */
const l1Directory = /** @type {const} */ ('fjs/wasm/runtime/l1')

/** Where L1's data goes. */
export const l1Data = /** @type {const} */ ('fjs/ir/from_fast/l1/embedded/gen.data')

/** Where the C host is authored. */
const hostDirectory = /** @type {const} */ ('fjs/ir/c/host')

/** Where the C host's files go as data. */
export const hostData = /** @type {const} */ ('fjs/ir/c/host/embedded/gen.files.js')

/** The files of the C host of a CLI program. */
const hostNames = /** @type {const} */ (['host.h', 'effects.h', 'host.c', 'effects.c', 'main.c'])

/** The characters of data past which a file of L1's statements takes no more. */
const partMost = /** @type {const} */ (90_000)

/** The texts of the files at `paths`, by their paths. @type {(paths: readonly string[]) => Effect<ReadFile, _Texts, IoChannel>} */
const texts = paths => foldStep(pureOk(paths), /** @type {_Texts} */ (noTexts), path => read =>
    step(readUtf8File(path), text => pureOk(mapSet(read, path, text))))

/** L1 as data, from the texts of its files. @type {(read: _Texts) => Result<L1, string>} */
const l1Of = read => {
    /** @type {(path: string) => string | null} */
    const textAt = path => mapGet(read, `${l1Directory}/${path}`) ?? null
    const errors = okThen(({ fast }) => errorTable(fast))(sourceOf(textAt(errorsSpecifier.slice(2)) ?? ''))
    return okThen(table => mapOk(source => ({ ...source, errors: table }))(l1Source(textAt)))(errors)
}

/** A value as a module of data. What a compiler makes is a value that the writer takes, so a refusal is a defect here. @type {(value: unknown) => string} */
const dataText = value => `${unwrap(_tryUnknownStringify(value))}\n`

/**
 * The statements in parts of about {@link partMost} characters of data each,
 * in their order. No node of one statement is shared with another, so each
 * part has every node it shares.
 *
 * @type {(statements: readonly unknown[]) => readonly (readonly unknown[])[]}
 */
const partsOf = statements => {
    /** @type {List<unknown>} */
    let part = null
    /** @type {List<readonly unknown[]>} */
    let parts = null
    let size = 0
    for (const statement of statements) {
        part = { first: statement, tail: part }
        size += dataText(statement).length
        if (size >= partMost) {
            parts = { first: toArray(part).toReversed(), tail: parts }
            part = null
            size = 0
        }
    }
    return [...toArray(parts).toReversed(), toArray(part).toReversed()]
}

/**
 * The files of L1's data: its statements in parts, the rest of it, and the
 * module that has them all.
 *
 * @type {(l1: L1) => readonly (readonly [path: string, text: string])[]}
 */
export const l1Files = ({ fast, imports, errors }) => {
    const parts = partsOf(fast.statements)
    const names = parts.map((_, k) => `part${k}`)
    const index = [
        ...names.map(name => `import ${name} from './${name}.js'`),
        "import restValue from './rest.js'",
        '',
        '/** The statements of L1, in packed parts. */',
        `export const parts = [${names.join(', ')}]`,
        '',
        '/** Its exit, its imports and its error table, packed. */',
        'export const rest = restValue',
        '',
    ].join('\n')
    return [
        ...parts.map((statements, k) => /** @type {const} */ ([`${l1Data}/part${k}.js`, dataText(pack(statements))])),
        [`${l1Data}/rest.js`, dataText(pack({ exit: fast.exit, imports, errors }))],
        [`${l1Data}/module.js`, index],
    ]
}

/** Whether a file is one that L1 may be linked of. @type {(path: string) => boolean} */
const isModule = path => path.endsWith('/module.f.js')

/** The paths of the C host's files. */
const hostPaths = hostNames.map(name => `${hostDirectory}/${name}`)

/** @type {NodeProgram} */
export const main = () => {
    const paths = allFiles(l1Directory, isModule)
    const read = step(paths, texts)
    const l1 = step(read, x => {
        const [tag, value] = l1Of(x)
        return tag === 'error' ? pureError(ioError({ message: `${l1Directory}: ${value}` })) : pureOk(value)
    })
    const both = historyStep(history(l1), () => texts(hostPaths))
    return exitStep(step(both, ([host, value]) => writeFiles([
        ...l1Files(value),
        [hostData, dataText(hostNames.map(name => [name, mapGet(host, `${hostDirectory}/${name}`)]))],
    ])))
}
