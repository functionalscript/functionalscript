/**
 * A small CLI program for the C host's effect runner (c-backend.md, slice
 * c5, milestone M2): it writes its arguments, reads the file that the first
 * names as UTF-8 and writes how many lines it has and its first, lists the
 * directory that the second names, writes a file there and reads it back, as bytes and twice as a text,
 * patches its first bytes and reads it whole, makes a directory twice over,
 * resolves the first file as a module, and from it the specifier that its
 * third argument is, removes the file that it wrote and lists the directory
 * again, writes to `stderr`, and ends with the exit code 3, or
 * with 1 where a command failed, whose message it writes to `stderr`. Node and the C build
 * must give the same output and exit code.
 *
 * @module
 */

import { error, errorExit, errorMessage, log, mkdir, readdir, readUtf8File, readWhole, resolveFileModule, rm, writeBytes, writeFile, writeUtf8File } from '../../../effects/node/module.f.js'
import { history, historyStep, pureError, resultStep, step } from '../../../effects/module.f.js'
import { utf8 } from '../../../text/module.f.js'
import { nameOf } from '../../../types/object/name/module.f.js'

/** @type {(x: { readonly name: string, readonly parentPath: string, readonly isDirectory: boolean }) => string} */
const entryName = x => `[${x.parentPath}] ${nameOf(x)}${x.isDirectory ? '/' : ''}`

/** The exit code of a run that did every step. @type {number} */
const ioExit = 3

/**
 * @type {import('../../../effects/node/types.ts').NodeProgram}
 */
export const main = ({ args, packageRoot }) => {
    const [file, dir, sibling] = args
    const out = `${dir}/out.txt`
    const said = log(`args: ${args.join(' ')}; root is a ${typeof packageRoot}`)
    const read = step(said, () => readUtf8File(file))
    const lines = step(read, text => {
        const all = text.split('\n')
        return log(`${all.length} lines; the first: ${all[0]}`)
    })
    const listed = step(lines, () => readdir(dir, {}))
    const named = step(listed, entries => log(entries.map(entryName).join(', ')))
    const written = step(named, () => writeFile(out, utf8('ä€😀 back\n')))
    const read8 = step(written, () => readUtf8File(out))
    const first = step(read8, text => log(`back: ${text}`))
    // a null character, an unpaired surrogate of each kind, and a text past the host's buffer, whose edge a pair is on
    const texted = step(first, () => writeUtf8File(out, `\u0000ä€😀\ud800\udc00\udc00-\ud800${'€'.repeat(21838)}${'😀'.repeat(10000)}`))
    const wide = step(texted, () => readUtf8File(out))
    const shownWide = step(wide, log)
    const rewritten = step(shownWide, () => writeUtf8File(out, 'ä€😀 back\n'))
    const back = step(rewritten, () => readUtf8File(out))
    const shown = step(back, text => log(`back: ${text}`))
    const patched = step(shown, () => writeBytes(out, 0, utf8('Ä')))
    const whole = step(patched, () => readWhole(out))
    const counted = step(whole, chunks => log(`${chunks.length} chunk`))
    const made = step(counted, () => mkdir(`${dir}/m/n`, { recursive: true }))
    const again = step(made, () => mkdir(`${dir}/m/n`, { recursive: true }))
    const found = history(step(again, () => resolveFileModule(file, null)))
    const told = historyStep(found, ({ id, path }) => log(`${id.endsWith(file)} ${path.endsWith(file)}`))
    const next = step(told, ([, { id }]) => resolveFileModule(sibling, id))
    const resolved = step(next, ({ id, path }) => log(`resolved: ${id.split('/').at(-1)} ${path.split('/').at(-1)}`))
    const removed = step(resolved, () => rm(out))
    const left = step(removed, () => readdir(dir, {}))
    const listedAgain = step(left, entries => log(entries.map(entryName).join(', ')))
    const warned = step(listedAgain, () => error('to stderr'))
    return resultStep(warned, ([tag, e]) => tag === 'ok' ? pureError(ioExit) : errorExit(errorMessage(e)))
}
