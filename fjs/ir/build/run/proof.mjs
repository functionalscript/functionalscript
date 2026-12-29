/**
 * The host proof of the `test` and `run` commands: a directory of modules,
 * whose proofs pass, fail, throw as they should and answer more proofs, is
 * tested by `fjs-ir test` and by `fjs t`, and programs that it holds are run
 * by `fjs-ir run` and `fjs r`: each writes the same to `stdout` and ends
 * with the same exit code. It is skipped where there is no `make`, no C
 * compiler, or on Windows.
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Whether a program is there. @type {(name: string) => boolean} */
const has = name => spawnSync(name, ['--version']).status === 0

const compilers = process.platform === 'win32' || !has('make') ? [] : ['gcc', 'clang'].filter(has)

const at = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url))

const effects = JSON.stringify(at('../../../effects/module.f.js'))
const node = JSON.stringify(at('../../../effects/node/module.f.js'))

/** @type {Readonly<Record<string, string>>} */
const files = {
    'proof.f.js': `
const add = (a, b) => a + b
export const proof = {
    passes: () => { if (add(1, 2) !== 3) { throw 'no' } },
    list: [() => 1, () => 2],
    more: () => ({ inner: () => 1, fails: () => { throw ['a', 1] }, throw: () => { throw 'x' } }),
    fails: () => { throw 'a reason longer than a word' },
    'a b': () => 3,
    throw: { throws: () => { throw 1n }, answers: () => 1 },
    data: 7,
}
`,
    'sub/module.f.js': 'export const twice = x => x * 2\nexport const proof = () => { if (twice(2) !== 4) { throw 4 } }\n',
    'sub/none.f.js': 'export const x = 1\n',
    'program.f.js': `
import { pureError, step } from ${effects}
import { log } from ${node}
export const main = ({ args }) => step(log(args.join('|')), () => pureError(7))
`,
    'table.f.js': `
import { exitStep, log } from ${node}
export const main = [{ names: ['hi'], description: 'Hi', handler: ({ args }) => exitStep(log(\`hi \${args.length}\`)) }]
`,
    'value.f.js': 'export const main = 3\n',
}

/** Whether a word is the unit of a duration. @type {(word: string | undefined) => boolean} */
const isUnit = word => word === 'ms' || word === 's'

/** A line with `T` in place of each duration, a number and its unit. @type {(line: string) => string} */
const untimed = line => line.split(' ')
    .map((word, i, words) => isUnit(words[i + 1]) && Number.isFinite(Number(word)) ? 'T' : word)
    .filter((word, i, words) => !(isUnit(word) && words[i - 1] === 'T'))
    .join(' ')

/** A run of the CLI of `path`: its exit code and its `stdout`, with no time in it. @type {(path: string, args: readonly string[], cwd: string, cc: string) => readonly [number | null, string]} */
const ran = (path, args, cwd, cc) => {
    const { INIT_CWD: _, GITHUB_ACTIONS: _1, ...env } = process.env
    const { status, stdout } = spawnSync(process.execPath, [at(path), ...args], { encoding: 'utf8', cwd, env: { ...env, CC: cc } })
    return [status, stdout.split('\n').map(untimed).join('\n')]
}

/** Both commands on each of `runs`, in a directory with {@link files}, built by each of `ccs`. @type {(ccs: readonly string[], runs: readonly (readonly string[])[]) => void} */
const same = (ccs, runs) => {
    // nothing to compare with, and an absolute path is no specifier on Windows
    if (ccs.length === 0) { return }
    const root = mkdtempSync(join(tmpdir(), 'fjs-ir-run-'))
    try {
        mkdirSync(join(root, 'sub'))
        for (const [name, text] of Object.entries(files)) { writeFileSync(join(root, name), text) }
        for (const args of runs) {
            const expected = ran('../../../fjs-preview.mjs', args, root, '')
            assert.notEqual(expected[1], '')
            for (const cc of ccs) { assert.deepEqual(ran('../main.mjs', args, root, cc), expected, `${cc} ${args.join(' ')}`) }
        }
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
}

export const proof = {
    test: () => { same(compilers, [['test']]) },
    // One compiler is enough for what differs from `test`: which program is built, and what it is given.
    run: () => { same(compilers.slice(0, 1), [['run', './program.f.js', 'a', 'b c'], ['run', 'table.f.js', 'hi', '1'], ['run', './table.f.js', 'help']]) },
}
