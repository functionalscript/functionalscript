/**
 * What the file commands of the C host's effect runner answer for paths that
 * they refuse (c-backend.md, slice c5), and the entries of a directory: the first argument names a command of
 * a file or a directory, or is `all`, which is each of `commands`; for each argument after it in turn, the
 * command, or each of them, runs on that path, and its result, the code and
 * the message of an error, is written on a line. Node and the C build must
 * write the same. A command of `alone` runs only by its name: one that
 * takes a path away, one that walks a whole tree, and one that takes no path.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../../../effects/types.ts'
 * @import { Dirent, NodeOp, NodeProgram } from '../../../effects/node/types.ts'
 * @import { Result } from '../../../types/result/types.ts'
 * @import { Vec } from '../../../types/bit_vec/types.ts'
 */

import { access, createExclusive, errorExit, homedir, log, mkdir, now, randomInt, readBytes, readdir, readFile, readWhole, rename, resolveFileModule, rm, stat, writeBytes, writeExclusive, writeFile, writeUtf8File } from '../../../effects/node/module.f.js'
import { errorMessage, forEachStep, mapStep, pureOk, resultStep } from '../../../effects/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { nameOf } from '../../../types/object/name/module.f.js'

/** The bytes that each write writes. @type {Vec} */
const data = utf8('x')

/** The words for a directory's entry: its name, and its type where it is a file or a directory. @type {(e: Dirent) => string} */
const entry = e => `${nameOf(e)}${e.isFile ? ' file' : ''}${e.isDirectory ? ' directory' : ''}`

/** Each command that runs on any path, by its name. @type {readonly (readonly [string, (path: string) => Effect<NodeOp, unknown, IoChannel>])[]} */
const commands = [
    ['access', access],
    ['stat', path => mapStep(stat(path), s => s.isFile ? `a file of ${s.size}` : s.isDirectory ? 'a directory' : 'neither')],
    ['readBytes', path => mapStep(readBytes(path, 1, 8), v => v.toString())],
    ['readFile', readFile],
    ['readWhole', readWhole],
    ['writeBytes', path => writeBytes(path, 0, data)],
    ['readdir', path => mapStep(readdir(path, {}), x => x.map(entry).join(', '))],
    ['resolveFileModule', path => resolveFileModule(path, null)],
    ['mkdir', path => mkdir(path)],
    ['mkdir recursive', path => mkdir(path, { recursive: true })],
    ['writeFile', path => writeFile(path, data)],
    ['writeUtf8File', path => writeUtf8File(path, 'x')],
    ['writeExclusive', path => writeExclusive(path, [data, utf8('yz')])],
    ['createExclusive', createExclusive],
]

/** Each command that runs only by its name. @type {typeof commands} */
const alone = [
    ['rm', rm],
    ['rename', path => rename(path, 'd/renamed')],
    ['readdir recursive', path => mapStep(readdir(path, { recursive: true }), x => x.map(e => `${e.parentPath}/${entry(e)}`).join(', '))],
    ['homedir', homedir],
    ['now', () => mapStep(now(), t => Number.isInteger(t) && t > 1.7e12 ? 'a time' : 'none')],
    ['randomInt', () => mapStep(randomInt(), x => Number.isInteger(x) && x >= 0 && x <= 0xffff_ffff ? 'of 32 bits' : 'none')],
]

/** The words for a command's result. @type {(r: Result<unknown, IoChannel>) => string} */
const words = ([tag, e]) =>
    tag === 'ok' ? typeof e === 'string' ? `ok ${e}` : 'ok'
    : e[0] === 'ioError' ? `${e[1].code}: ${errorMessage(e)}`
    : errorMessage(e)

/** Runs one command on `path` and writes its result. @type {(path: string) => (command: typeof commands[number]) => Effect<NodeOp, void, IoChannel>} */
const tried = path => ([name, command]) => resultStep(command(path), r => log(`${name} ${words(r)}`))

/** Runs the command `only`, or each of `commands`, on `path`. @type {(only: string) => (path: string) => Effect<NodeOp, void, IoChannel>} */
const triedAll = only => {
    const chosen = pureOk(only === 'all' ? commands : [...commands, ...alone].filter(([name]) => name === only))
    return path => forEachStep(chosen, tried(path))
}

/** @type {NodeProgram} */
export const main = ({ args }) =>
    resultStep(forEachStep(pureOk(args.slice(1)), triedAll(args[0])), ([tag, e]) => tag === 'ok' ? pureOk(0) : errorExit(errorMessage(e)))
