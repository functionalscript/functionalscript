/**
 * Lookup checks the root tree and each job ID before runners start. Init
 * looks up the individual checks of a job that runs and saves its manifests
 * outside the checkout. Report adds each success to the local cache branch
 * in one native Git commit.
 *
 * @module
 *
 * @import { Effect, IoChannel, Operation } from '../../effects/types.ts'
 * @import { EffectList } from '../../effects/list/types.ts'
 * @import { ExecFile, NodeOp, Env, NodeProgramOptions } from '../../effects/node/types.ts'
 * @import { DocumentedCommands } from '../../cli/types.ts'
 * @import { Oid, OidBytes } from '../../git/types.ts'
 * @import { Unknown } from '../../media/json/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { RequiredMap } from '../../types/object/types.ts'
 * @import { Check, Platform } from '../smart/types.ts'
 * @import { Found } from '../../emergent_testing/cov/cache/types.ts'
 * @import { File, Manifest, Rung, Tree } from './types.ts'
 */

import { assertNotNullish } from '../../asserts/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'
import { vecToCBase32 } from '../../basen/cbase32/module.f.js'
import { contentKey, toPath } from '../../cas/module.f.js'
import { branchRef } from '../../cas/git/module.f.js'
import { exactArgs } from '../../cli/module.f.js'
import { computeSync, sha256 } from '../../crypto/sha2/module.f.js'
import { foldStep, history, historyStep, mapStep, pureOk, refuse, resultStep, step } from '../../effects/module.f.js'
import { fromList } from '../../effects/list/module.f.js'
import { access, execFile, exitStep, mkdir, readWholeBytes, writeUtf8File } from '../../effects/node/module.f.js'
import { ascii } from '../../ebnf/byte/module.f.js'
import { identity, save } from '../../emergent_testing/cov/cache/module.f.js'
import { oidBytes } from '../../git/format/module.f.js'
import { hexText, of, tryFromHexOf } from '../../git/oid/module.f.js'
import { tryCommonDir } from '../../git/repo/module.f.js'
import { stringifySorted } from '../../media/json/module.f.js'
import { join } from '../../path/module.f.js'
import { stringToU8List, u8ListToString } from '../../text/utf8/module.f.js'
import { u8ListToMaxVecChunksMsb } from '../../types/bit_vec/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { actions, bun, deno, images, jobTimeout, node, rust, selfCompileTimeout, spidermonkey, typescript, wasmer, wasmPlatformTimeout, wasmtime } from '../config/module.f.js'
import { checks as jobChecks, platform as jobPlatform } from '../smart/module.f.js'
import { jobs } from '../self/module.f.js'
import { select } from './inputs/module.f.js'
import { main as publish } from './publish/module.f.js'

const digest = computeSync(sha256)
const streamDigest = contentKey(sha256)

/** All version pins contribute to the cache contract. @type {typeof import('../config/module.f.js')} */
const pins = { actions, bun, deno, images, jobTimeout, node, rust, selfCompileTimeout, spidermonkey, typescript, wasmer, wasmPlatformTimeout, wasmtime }

const recordMessage = /** @type {const} */ ('ci: record a successful check\n')

/** @type {(value: Unknown) => Vec} */
const contentHash = value => digest(u8ListToMaxVecChunksMsb(stringToU8List(stringifySorted(value))))

/** Canonical JSON's existing SHA-256 CAS identity, with no publication. @type {(value: Unknown) => string} */
export const keyOf = value => vecToCBase32(contentHash(value))

/** The input groups each rung reads, including its lower rungs. @type {RequiredMap<Rung, readonly Rung[]>} */
const above = { fjs: ['fjs', 'js', 'ts'], js: ['js', 'ts'], ts: ['ts'], rust: ['rust'] }

/** A file added to its nested, repository-relative manifest tree. @type {(tree: Tree, path: readonly string[], id: string) => Tree} */
const setFile = (tree, [first, ...rest], id) => {
    const prior = entry(tree, first)
    return { ...tree, [first]: rest.length === 0 ? id : setFile(typeof prior === 'object' ? prior : {}, rest, id) }
}

/**
 * Four input trees, including the deliberate overlaps between generated code
 * and Rust's workspace. An unclassified tracked file fails enumeration.
 *
 * @type {(files: readonly File[]) => Effect<never, RequiredMap<Rung, Tree>, IoChannel>}
 */
export const inputTrees = files => foldStep(pureOk(files), /** @type {RequiredMap<Rung, Tree>} */ ({ fjs: {}, js: {}, ts: {}, rust: {} }), ([path, id]) => trees => {
    const groups = select(path)
    return groups === null
        ? refuse('ERR_CI_INPUT')(`classify the tracked build input: ${path}`)
        : pureOk(groups.flatMap(group => assertNotNullish(entry(above, group))).reduce((t, group) => ({ ...t, [group]: setFile(assertNotNullish(entry(t, group)), path.split('/'), id) }), trees))
})

/** The chained input manifests; a higher rung includes the one below by key. @type {(trees: RequiredMap<Rung, Tree>) => RequiredMap<Rung, string>} */
export const inputKeys = trees => {
    const contract = keyOf({ inputs: 1 })
    const fjs = keyOf({ contract, files: trees.fjs })
    const js = keyOf({ contract, files: trees.js, below: fjs })
    return { fjs, js, ts: keyOf({ contract, files: trees.ts, below: js }), rust: keyOf({ contract, files: trees.rust }) }
}

/** One check's identity over its rung, distinct even when two checks share inputs. @type {(check: Check, platform: Platform, inputs: RequiredMap<Rung, string>, trees: RequiredMap<Rung, Tree>) => Manifest} */
export const checkManifest = (check, platform, inputs, trees) => ({
    contract: keyOf({ version: 1, check: check.id, commands: check.steps, platform, tools: pins }),
    files: assertNotNullish(entry(trees, check.rung)),
    below: assertNotNullish(entry(inputs, check.rung)),
})

/** One NUL-delimited ls-tree record; the first tab separates metadata from the literal path. @type {(width: OidBytes, record: string) => Effect<never, File, IoChannel>} */
const treeFile = (width, record) => {
    const tab = record.indexOf('\t')
    const header = record.slice(0, tab).split(' ')
    const [mode, kind, hex] = header
    const name = record.slice(tab + 1)
    if (tab === -1 || header.length !== 3 || name === '') {
        return refuse('ERR_CI_TREE')('invalid git ls-tree record')
    }
    if (!['100644', '100755'].includes(mode) || kind !== 'blob') {
        return refuse('ERR_CI_INPUT')(`unsupported committed input mode: ${name}`)
    }
    const id = tryFromHexOf(width)(stringToU8List(hex))
    return id === null
        ? refuse('ERR_CI_TREE')(`invalid committed blob id: ${name}`)
        : pureOk([name, vecToCBase32(id)])
}

/** Git's literal, NUL-delimited tree records. @type {(ref: string, paths: readonly string[]) => Effect<ExecFile, readonly string[], IoChannel>} */
const listTree = (ref, paths) => step(execFile('git', ['ls-tree', '-r', '-z', '--full-tree', ref, '--', ...paths]),
    ({ stdout }) => stdout !== '' && !stdout.endsWith('\u0000')
        ? refuse('ERR_CI_TREE')('unterminated git ls-tree output')
        : pureOk(stdout.split('\u0000').slice(0, -1)))

/** Enumerates committed blob ids in one Git process, without reading source blobs or working-tree files. @type {(width: OidBytes) => (commit: Oid) => Effect<ExecFile, readonly File[], IoChannel>} */
export const committedFiles = width => commit =>
    foldStep(listTree(hexText(commit), []), /** @type {readonly File[]} */ ([]), record => files =>
        mapStep(treeFile(width, record), file => [...files, file]))

/** The action's temporary directory is outside the source checkout. @type {(env: Env) => string} */
const manifestDirectory = env => join(env.RUNNER_TEMP ?? '', `fjs-ci-${env.GITHUB_JOB ?? ''}`)

/** The local branch's repository; CI invokes this from the checkout root. */
const repository = () => step(tryCommonDir('.'), dir => dir === null
    ? refuse('ERR_CI_REPOSITORY')('run from the Git checkout root')
    : pureOk({ dir, branch: 'build-cache' }))

/** @param {Env} env */
const source = env => {
    const format = historyStep(history(repository()), repo => oidBytes(repo.dir))
    return step(format, ([width, repo]) => {
        const commit = width === null ? null : tryFromHexOf(width)(ascii(env.GITHUB_SHA ?? ''))
        return commit === null || width === null
            ? refuse('ERR_CI_COMMIT')('GITHUB_SHA must name the checked-out commit')
            : pureOk({ repo, width, commit })
    })
}

/** Use the event's committed tree, including the merge result, even if the working tree changes. @param {Env} env */
const sourceTree = env => {
    const resolved = historyStep(history(source(env)), ({ commit }) =>
        execFile('git', ['rev-parse', '--verify', `${hexText(commit)}^{tree}`]))
    return step(resolved, ([{ stdout }, { repo, width }]) => {
        const tree = tryFromHexOf(width)(ascii(stdout.trim()))
        return tree === null ? refuse('ERR_CI_TREE')('expected the root tree id')
            : pureOk({ repo, width, tree: hexText(tree) })
    })
}

const configuredJobs = () => resultStep(access('Cargo.toml'), result => pureOk(jobs(result[0] === 'ok')))

/** @param {string} id */
const configuredJob = id => step(configuredJobs(), configured => {
    const job = entry(configured, id)
    return job === undefined
        ? refuse('ERR_CI_JOB')('GITHUB_JOB must name a configured CI job')
        : pureOk(job)
})

/** @param {string} tree @param {string} job */
const jobManifest = (tree, job) => ({ version: 1, tree, job })

/**
 * One Git lookup covers all job records. Match the regular file at the CAS
 * path and its expected Git blob ID, so other bytes cannot certify a job.
 * Write the flags together only after a complete read.
 * @type {(options: NodeProgramOptions) => Effect<NodeOp, 0, number>}
 */
export const lookup = ({ env }) => {
    const prepared = historyStep(history(sourceTree(env)), configuredJobs)
    const expected = mapStep(prepared, ([configured, { repo, width, tree }]) => {
        const records = Object.keys(configured).map(job => {
            const manifest = jobManifest(tree, job)
            const path = toPath(contentHash(manifest))
            const blob = of(width)('blob', stringToU8List(stringifySorted(manifest)))
            return { job, path, record: `100644 blob ${hexText(blob)}\t${path}` }
        })
        return { repo, records }
    })
    const listed = historyStep(history(expected), ({ repo, records }) =>
        listTree(`refs/heads/${repo.branch}`, records.map(record => record.path)))
    const hits = mapStep(listed, ([lines, { records }]) => records.map(({ job, record }) =>
        `hit-${job}=${lines.includes(record)}\n`).join(''))
    const written = step(hits, output => writeUtf8File(env.GITHUB_OUTPUT ?? '', output))
    return exitStep(written)
}

/**
 * A manifest can span many vectors. Verify every chunk before trusting a hit.
 * @template {Operation} O
 * @param {Vec} key
 * @param {EffectList<O, Vec, IoChannel>} chunks
 * @returns {Effect<O, boolean, IoChannel>}
 */
export const matchesManifest = (key, chunks) =>
    mapStep(streamDigest(chunks), actual => actual === key)

/** Pin the cache once. A missing branch is a cold cache, a broken ref is an error.
 * @param {string} ref @param {OidBytes} width */
const cacheTip = (ref, width) => step(execFile('git', ['for-each-ref', '--format=%(refname) %(objectname)', ref]), ({ stdout, stderr }) => {
    const line = stdout.split('\n').find(record => record.startsWith(`${ref} `))
    const id = line === undefined ? null : tryFromHexOf(width)(ascii(line.slice(ref.length + 1)))
    return stderr !== '' || (line !== undefined && id === null)
        ? refuse('ERR_CI_CACHE')('invalid build-cache ref')
        : pureOk(id)
})

/** Let Git look up packed objects. Only read a regular file at the exact CAS path.
 * @param {Oid | null} tip @param {Vec} key */
const cached = (tip, key) => {
    if (tip === null) { return pureOk(false) }
    const path = toPath(key)
    const commit = hexText(tip)
    const listed = listTree(commit, [path])
    const blob = step(listed, lines => lines.some(line => line.startsWith('100644 blob ') && line.endsWith(`\t${path}`))
        ? execFile('git', ['cat-file', 'blob', `${commit}:${path}`], { maxBuffer: 16 * 1024 * 1024 })
        : pureOk(null))
    return step(blob, result => result === null
        ? pureOk(false)
        : matchesManifest(key, fromList(u8ListToMaxVecChunksMsb(stringToU8List(result.stdout)))))
}

/** @type {(options: NodeProgramOptions) => Effect<NodeOp, 0, number>} */
export const init = ({ env }) => {
    const id = env.GITHUB_JOB ?? ''
    const checks = history(mapStep(configuredJob(id), job => ({
        checks: jobChecks(id, job), platform: jobPlatform(job['runs-on']),
    })))
    const checkout = historyStep(checks, () => source(env))
    const files = historyStep(checkout, ({ width, commit }) => committedFiles(width)(commit))
    const trees = historyStep(files, inputTrees)
    const cache = historyStep(trees, (_t, _f, { repo, width }) => cacheTip(branchRef(repo), width))
    const created = historyStep(cache, () => mkdir(manifestDirectory(env), { recursive: true }))
    const prepared = mapStep(created, ([, tip, t, , , cs]) => {
        const inputs = inputKeys(t)
        return cs.checks.map(check => ({ check, manifest: checkManifest(check, cs.platform, inputs, t), tip }))
    })
    const outputs = foldStep(prepared, '', ({ check, manifest, tip }) => output => {
        const key = contentHash(manifest)
        const hit = history(cached(tip, key))
        const written = historyStep(hit, () => writeUtf8File(join(manifestDirectory(env), `${check.id}.json`), stringifySorted(manifest)))
        return mapStep(written, ([, found]) => `${output}hit-${check.id}=${found}\n`)
    })
    const written = step(outputs, output => writeUtf8File(env.GITHUB_OUTPUT ?? '', output))
    return exitStep(written)
}

/** The workflow names the author. Git config stays unread: its credential includes belong to checkout.
 * @type {(dir: string, env: Env) => Effect<NodeOp, string, IoChannel>} */
const reporter = (dir, { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email }) => name === undefined || email === undefined
    ? refuse('ERR_CI_AUTHOR')('set both GIT_AUTHOR_NAME and GIT_AUTHOR_EMAIL')
    : identity(dir, { name, email })

/**
 * Add one manifest's text through native Git. Only its own path is looked up,
 * so the cost does not grow with the branch. An entry whose content does not
 * match its key counts as missing and is written again.
 *
 * @type {(env: Env, text: string) => Effect<NodeOp, void, IoChannel>}
 */
const record = (env, text) => {
    const bytes = toArray(stringToU8List(text))
    const key = digest(u8ListToMaxVecChunksMsb(bytes))
    const path = toPath(key)
    const format = historyStep(history(repository()), repo => oidBytes(repo.dir))
    return step(format, ([width, repo]) => {
        if (width === null) { return refuse('ERR_CI_REPOSITORY')('unsupported object format') }
        const pinned = history(cacheTip(branchRef(repo), width))
        const hit = historyStep(pinned, tip => cached(tip, key))
        const present = mapStep(hit, ([found, tip]) => /** @type {Found} */ ({ tip: tip === null ? null : hexText(tip), paths: found ? [path] : [] }))
        const { dir } = repo
        return save({ dir, message: recordMessage, ident: reporter(dir, env), present }, [{ path, payload: text, byteLength: bytes.length }])
    })
}

/** A job success needs no per-check initialization. Only the event's tree and job ID identify it. @param {Env} env */
const jobText = env => {
    const id = env.GITHUB_JOB ?? ''
    const prepared = step(configuredJob(id), () => sourceTree(env))
    return mapStep(prepared, ({ tree }) => stringifySorted(jobManifest(tree, id)))
}

/** The manifest that init saved. It lists every input, so it can exceed one vector. @type {(env: Env, check: string) => Effect<NodeOp, string, IoChannel>} */
const checkText = (env, check) =>
    mapStep(readWholeBytes(join(manifestDirectory(env), `${check}.json`)), u8ListToString)

/** Record this run's job, or one check from the manifest that init saved.
 * @type {(options: NodeProgramOptions) => Effect<NodeOp, 0, number>}
 */
export const report = ({ env, args: [check] }) => {
    const text = check === 'job' ? jobText(env) : checkText(env, check)
    const added = step(text, content => record(env, content))
    return exitStep(added)
}

/** Cache subcommands, alongside the existing argument-free CI generator. @type {DocumentedCommands<NodeOp>} */
export const commands = [
    {
        names: ['lookup'], description: 'Look up successful CI jobs for the committed root tree',
        usage: 'fjs-preview ci lookup', examples: ['npm start ci lookup'],
        note: 'Write a hit flag for each configured job to GITHUB_OUTPUT.', docs: 'fjs/ci/cache/README.md',
        handler: exactArgs('ci lookup', 0)(lookup),
    },
    {
        names: ['init'], description: 'Look up successful checks for this CI job',
        usage: 'fjs-preview ci init', examples: ['npm start ci init'],
        note: 'GITHUB_JOB selects the checks directly from the repository CI configuration.', docs: 'fjs/ci/cache/README.md',
        handler: exactArgs('ci init', 0)(init),
    },
    {
        names: ['report'], description: 'Record a successful check or job in build-cache',
        usage: 'fjs-preview ci report <check|job>', examples: ['npm start ci report tsc', 'npm start ci report job'],
        note: 'Report job only after all required checks pass. Use ci publish to push the records.', docs: 'fjs/ci/cache/README.md',
        handler: exactArgs('ci report', 1)(report),
    },
    {
        names: ['publish'], description: 'Publish cache entries, squashing concurrent additions',
        usage: 'fjs-preview ci publish', examples: ['npm start ci publish'],
        note: 'Attempts at most ten pushes, merging trees without a checkout after rejection.', docs: 'fjs/ci/cache/README.md',
        handler: exactArgs('ci publish', 0)(publish),
    },
]
