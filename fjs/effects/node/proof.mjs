/**
 * Host proofs of the Node runner: the operations whose whole contract is
 * what the host does with them, driven against the real host. Each is a
 * `NodeProgram` run through `runEffect`, answering `0` where the host did
 * what the operation promises and a code naming what it did instead.
 *
 * Proofs that need a filesystem own a temporary tree and remove it in
 * `finally`, through {@link withTemporary}. They exercise the sibling host
 * runner; compiler traversal and diagnostics are proved synchronously in
 * `compiler/transpiler/proof.f.js`.
 *
 * Bun's adapter also meets a host registration callback. Its proof observes
 * the emitted names and asynchronous bodies through that callback; a pure
 * FunctionalScript proof cannot execute the `Promise`-based adapter.
 *
 * @import { All, Child, Handle, NodeProgram, NodeOp, ReadRequestBytes, RequestListener as Erl, ServerResponse } from './types.ts'
 * @import { ChildProcess } from 'node:child_process'
 * @import { Agent, Server, ServerResponse as NodeServerResponse } from 'node:http'
 * @import { Effect, IoChannel, Operation } from '../types.ts'
 * @import { EffectList, Next } from '../list/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Nullable } from '../../types/nullable/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 */

import http from 'node:http'
import net from 'node:net'
import { availableParallelism as hostAvailableParallelism, homedir as hostHomedir } from 'node:os'
import { once } from 'node:events'
import { constants as fsConstants, existsSync } from 'node:fs'
import process from 'node:process'
import zlib from 'node:zlib'
import { lstat, mkdir, readFile, readdir, realpath, stat, symlink, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { assert, assertEq, assertStructurallySame } from '../../asserts/module.f.js'
import { ioError, pureError, pureOk, resultMapStep, resultStep, step, unreadableThrownValue } from '../module.f.js'
import { empty as listEnd, nonEmpty } from '../list/module.f.js'
import { byteLength, length, maxLengthBytes, u8ListToVecMsb, u8ArrayMsb } from '../../types/bit_vec/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { asBase } from '../../types/nominal/module.f.js'
import { error, ok, unwrap } from '../../types/result/module.f.js'
import { fromVec, toVec } from '../../types/uint8array/module.mjs'
import { utf8 } from '../../text/module.f.js'
import { utf8ToString } from '../../text/utf8/module.f.js'
import { write as writeEnvelope } from '../../git/object/module.f.js'
import { tagLoose, tagPayload } from '../../git/testlib.f.js'
import {
    availableParallelism, awaitIfPromise, both, capture, catch_, execFile, childWait, close, doubledLengthMessage, errorMessage,
    framingHeaderMessage, fstat, homedir, import_,
    inflate, inflateTrailingCode, open, parallel, pread, randomInt, reach, readWhole, rename, requestBodyOffsetMessage,
    resolveFileModule, maxOffset, readBytes, rmdir, spawn, unframedBodyMessage, utf8Chunks, writeBytes, writeExclusive, writeUtf8File,
    writeFile as writeFileEffect,
} from './module.f.js'
import { _wrapInlineTest, readFlags, runEffect } from './module.mjs'
import { isNode, loopback, within, withServer, withTemporary } from './testlib.mjs'

/** @type {(program: NodeProgram) => Promise<number>} */
const exitCode = runEffect

/** @type {(n: number) => Uint8Array} */
const bytes = n => Uint8Array.from({ length: n }, (_, i) => i * 7 & 0xFF)

/** @type {(data: Uint8Array) => Uint8Array} */
const deflated = data => new Uint8Array(zlib.deflateSync(data))

/** @type {(...parts: readonly Uint8Array[]) => Uint8Array} */
const joined = (...parts) => new Uint8Array(parts.flatMap(p => [...p]))

/**
 * @template T, E
 * @param {Effect<NodeOp, T, E>} effect
 * @param {(result: Result<T, E>) => void} check
 * @returns {Promise<void>}
 */
const hostCheck = async (effect, check) => {
    assertEq(await runEffect(() => resultMapStep(effect, result => {
        check(result)
        return ok(0)
    })), 0)
}

/**
 * `O_EXCL` refusing a name something already holds. The code is the host's,
 * unwrapped, so that a change of flag shows up as a missing refusal rather than
 * as a different message.
 *
 * @type {(result: Result<void, IoChannel>) => void}
 */
const refusedTaken = result => refusedWith('EEXIST')(result)

/**
 * A failure carrying the host's own code, unwrapped so that a change of
 * operation shows up as a different code rather than as a different message.
 *
 * @type {(code: string) => (result: Result<void, IoChannel>) => void}
 */
const refusedWith = code => result => {
    assert(result[0] === 'error')
    assert(result[1][0] === 'ioError')
    assertEq(result[1][1].code, code)
}

/** @type {(n: number) => Uint8Array} */
const payload = n => Uint8Array.from({ length: 8 }, (_, i) => n + i & 0xFF)

const fixtures = {
    'dep #%.mjs': 'export const url = import.meta.url; export default [42];',
    'other.mjs': 'export default [42];',
    'left.mjs': 'import value from "./dep%20%23%25.mjs"; export default value;',
    'right.mjs': 'import value from "./absent/%2e%2e/dep%20%23%25.mjs"; export default value;',
    'cycle.mjs': 'import value from "./%63ycle.mjs"; export default value;',
    'entry #%.mjs': 'export const url = import.meta.url; import a from "./left.mjs"; import b from "./right.mjs"; import c from "./%64ep%20%23%25.mjs"; import d from "./other.mjs"; export default [a, b, c, d];',
}

/**
 * The module-resolution tree, in a directory of its own so that native
 * module-cache keys differ between proofs. Deliberately unusual filenames stay
 * out of the repository.
 *
 * @type {(check: (directory: URL) => Promise<void>) => Promise<void>}
 */
const withFixtures = check => withTemporary('fjs-module-url-', async temporary => {
    const path = join(temporary, 'url%23identity')
    await mkdir(path)
    for (const [name, source] of Object.entries(fixtures)) {
        await writeFile(join(path, name), source)
    }
    // The temporary root may itself be reached through a symlink. Expected
    // identities use its canonical location, independently of this loader.
    await check(pathToFileURL(`${await realpath(path)}${sep}`))
})

/**
 * Bytes whose pattern does not repeat on a chunk boundary. {@link bytes} steps
 * by seven and so repeats every 256, and a `Vec` is 131,072 bytes — a multiple
 * of 256 — so a chunk list joined *out of order* compares equal to one in order
 * and a proof over it watches only the length. A prime modulus leaves no such
 * alignment: every chunk boundary falls somewhere new in the cycle.
 *
 * @type {(n: number) => Uint8Array}
 */
const unalignedBytes = n => Uint8Array.from({ length: n }, (_, i) => i % 251)

/** Every byte a chunk list holds, in order.
 *
 * @type {(chunks: readonly Vec[]) => readonly number[]}
 */
const chunkBytes = chunks => chunks.flatMap(v => u8ArrayMsb(v))

/**
 * Asserts that two byte sequences are the same, by length and then by the first
 * byte that differs.
 *
 * Not `assertStructurallySame` on the two arrays: a body here runs past a
 * hundred thousand bytes, and a failure that prints both of them names nothing a
 * reader can act on, where an index names where the bytes went wrong.
 *
 * @type {(actual: readonly number[], expected: readonly number[]) => void}
 */
const assertSameBytes = (actual, expected) => {
    assertEq(actual.length, expected.length)
    assertEq(actual.findIndex((b, i) => b !== expected[i]), -1)
}

/** How many bytes a chunk list holds.
 *
 * @type {(chunks: readonly Vec[]) => bigint}
 */
const chunkLength = chunks => chunks.reduce((n, v) => n + byteLength(v), 0n)

/**
 * The chunks given, as a body already in hand: every cell is pure, so the whole
 * chain is built before the runner pulls any of it. That is what a listener
 * answering out of memory looks like, beside the lazy bodies the pump proofs
 * below drive.
 *
 * @type {(chunks: readonly Vec[]) => EffectList<never, Vec, IoChannel>}
 */
const ofChunks = chunks => chunks.reduceRight(
    (tail, chunk) => nonEmpty(chunk, tail),
    /** @type {EffectList<never, Vec, IoChannel>} */(listEnd()))

/** A listener holding nothing writes the pure end.
 *
 * @type {Effect<never, null, never>}
 */
const holdsNothing = pureOk(null)

/**
 * A listener that reads its whole request body and answers with it, counting the
 * cells it took in a header.
 *
 * The count is there because a body echoed from one chunk and a body echoed from
 * many are different claims, and the bytes alone do not tell them apart.
 *
 * @type {Erl<ReadRequestBytes>}
 */
const echoBody = ({ body }) => {
    /** @type {(taken: readonly Vec[], rest: EffectList<ReadRequestBytes, Vec, IoChannel>) => Effect<ReadRequestBytes, readonly Vec[], IoChannel>} */
    const loop = (taken, rest) => step(rest, node =>
        node === undefined ? pureOk(taken) : loop([...taken, node.first], node.tail))
    return resultMapStep(loop([], body), r => ok(r[0] === 'ok'
        ? {
            status: 200,
            headers: { 'content-length': `${chunkLength(r[1])}`, 'x-chunks': `${r[1].length}` },
            body: ofChunks(r[1]),
            release: holdsNothing,
        }
        : reported(errorMessage(r[1]))))
}

/**
 * A `500` carrying `text`, which is how a listener reports what it saw of its
 * own request body. The refusal is observable nowhere else: the runner hands the
 * body to the listener and the listener's only way out is a response.
 *
 * @type {(text: string) => ServerResponse<never>}
 */
const reported = text => {
    const bytes = new TextEncoder().encode(text)
    return {
        status: 500,
        headers: { 'content-length': `${bytes.length}` },
        body: ofChunks([toVec(bytes)]),
        release: holdsNothing,
    }
}

/**
 * What one pull of a body cell answered: the number of bytes it took, the end of
 * the stream, or the refusal it met.
 *
 * @type {(r: Result<Next<ReadRequestBytes, Vec, IoChannel>, IoChannel>) => string}
 */
const pulled = r => r[0] === 'error'
    ? `error ${errorMessage(r[1])}`
    : r[1] === undefined ? 'end' : `ok ${byteLength(r[1].first)}`

/**
 * Pulls one body cell twice **at the same time**, then pulls the winner's tail,
 * and answers with what each of the three pulls saw.
 *
 * `both` rather than a second `step` is the whole subject: the Node runner's
 * `all` is `Promise.all`, so it starts both effects before it awaits either, and
 * a sequential re-pull cannot reach that interleaving. The tail pull is here
 * because a refused pull must not refuse the pulls after it — the refusal
 * belongs to the pull that lost, not to the body.
 *
 * @type {Erl<ReadRequestBytes | All>}
 */
const concurrentPulls = ({ body }) => resultMapStep(
    step(both(body)(body), ([a, b]) => {
        const seen = `${pulled(a)} | ${pulled(b)}`
        const won = a[0] === 'ok' && a[1] !== undefined
            ? a[1]
            : b[0] === 'ok' && b[1] !== undefined ? b[1] : null
        /** @type {Effect<ReadRequestBytes, string, never>} */
        const then = won === null
            ? pureOk(seen)
            : resultMapStep(won.tail, t => ok(`${seen} | ${pulled(t)}`))
        return then
    }),
    r => ok(reported(r[0] === 'ok' ? r[1] : 'all was not dispatched')))

/**
 * Reads the body until a pull fails, then pulls the *same* cell again and
 * answers with what the failed pull and its retry each saw.
 *
 * `started` is called after every pull that answered bytes, so the client can
 * cut the connection knowing the listener is already reading. Nothing else
 * orders the two, and a timer would make the proof a race.
 *
 * The retry is the subject: an `EffectList`'s tail is a value, and a listener
 * that caught a failure has the cell it failed on still in hand. What it must
 * not get is the end of the body.
 *
 * @type {(started: () => void, report: (text: string) => void) => Erl<ReadRequestBytes>}
 */
const retriesAFailedPull = (started, report) => ({ body }) => {
    /** @type {(cell: EffectList<ReadRequestBytes, Vec, IoChannel>) => Effect<ReadRequestBytes, string, never>} */
    const loop = cell => resultStep(cell, r => {
        if (r[0] === 'error') {
            return resultMapStep(cell, again => ok(`${pulled(r)} | ${pulled(again)}`))
        }
        if (r[1] === undefined) { return pureOk('the body ended with nothing refused') }
        started()
        return loop(r[1].tail)
    })
    return resultMapStep(loop(body), r => {
        const seen = r[0] === 'ok' ? r[1] : 'the fold failed'
        report(seen)
        return ok(reported(seen))
    })
}

/** A listener that answers at once, reading no part of the request body.
 *
 * @type {Erl<never>}
 */
const ignoresBody = () => pureOk({
    status: 200,
    headers: { 'content-length': '2' },
    body: ofChunks([toVec(new TextEncoder().encode('ok'))]),
    release: holdsNothing,
})

/**
 * The same listener, contradicting the runner: it reads no part of the body and
 * asks for the connection to be **kept**.
 *
 * A listener has every reason to write that header — it is what Node's default
 * already implies — so this is the ordinary case and not a hostile one. The
 * sentinel rides in `x-chunks` because {@link overAnAgent} already reports that
 * header, so the claim *the rest of the listener's headers still go out* needs
 * no new plumbing to assert.
 *
 * @type {Erl<never>}
 */
const keepsAliveIgnoringBody = () => pureOk({
    status: 200,
    headers: { 'content-length': '2', connection: 'keep-alive', 'x-chunks': 'kept' },
    body: ofChunks([toVec(new TextEncoder().encode('ok'))]),
    release: holdsNothing,
})

/**
 * What one request over `agent` came back with, and whether it went out over a
 * socket an earlier request had used.
 *
 * **A later `error` does not undo a response that arrived.** The server may
 * close the connection while the client is still writing an unread body, so
 * `http.request` can emit `EPIPE` or `ECONNRESET` *after* the whole answer has
 * been read. The response wins where there is one, and the error is only an
 * answer where there is not.
 *
 * @type {(port: number, method: string, body: Nullable<Uint8Array>, agent: Agent) => Promise<{ readonly status: number, readonly connection: string, readonly chunks: string, readonly body: Uint8Array, readonly reused: boolean }>}
 */
const overAnAgent = (port, method, body, agent) => new Promise((resolve, reject) => {
    /** @type {boolean} */
    let answered = false
    const request = http.request(
        {
            host: loopback,
            port,
            method,
            path: '/',
            agent,
            headers: body === null ? {} : { 'content-length': `${body.length}` },
        },
        response => {
            let parts = /** @type {readonly Uint8Array[]} */ ([])
            response.on('data', part => { parts = [...parts, part] })
            response.on('end', () => {
                answered = true
                resolve({
                    status: response.statusCode ?? 0,
                    connection: `${response.headers['connection']}`,
                    chunks: `${response.headers['x-chunks']}`,
                    body: Buffer.concat(parts),
                    reused: request.reusedSocket === true,
                })
            })
        })
    request.on('error', e => { if (!answered) { reject(e) } })
    request.end(body ?? undefined)
})

/**
 * What one ordinary request came back with: the status, the declared length, and
 * the bytes that reached the socket — plus how it ended and **how long it waited**,
 * since half of these proofs are about a response that ends badly and one of them
 * is about a client being told at once rather than at an idle timeout.
 *
 * @type {(port: number, method: string) => Promise<{ readonly status: number, readonly length: string, readonly body: Uint8Array, readonly ending: string, readonly ms: number }>}
 */
const answered = (port, method) => new Promise((resolve, reject) => {
    let parts = /** @type {readonly Uint8Array[]} */ ([])
    /** @type {number} */
    let status = 0
    /** @type {string} */
    let length = 'undefined'
    const start = now()
    /** @type {(ending: string) => void} */
    const done = ending => resolve({ status, length, body: Buffer.concat(parts), ending, ms: now() - start })
    const request = http.request({ host: loopback, port, method, path: '/' }, response => {
        status = response.statusCode ?? 0
        length = `${response.headers['content-length']}`
        response.on('data', part => { parts = [...parts, part] })
        response.on('end', () => done('end'))
        response.on('error', e => done(errorCode(e)))
    })
    // The agent keeps the connection alive, which is what makes the short-body
    // case take the idle timeout rather than the close — see `underrunDestroys`.
    request.on('error', e => (status === 0 ? reject(e) : done(errorCode(e))))
    request.end()
})

/** The code a client's failure carries, or its message where the host gave none.
 *
 * @type {(e: unknown) => string}
 */
const errorCode = e => {
    const { code, message } = /** @type {{ readonly code?: string, readonly message: string }} */ (e)
    return code ?? message
}

/**
 * A counter a proof reads and an effect writes, which is how a pump's stopping
 * place is observed from the listener's side rather than from the response's.
 *
 * @typedef {{ n: number }} _Counter
 */

/**
 * What a host answered when asked to open a **directory** — one shape or the
 * other, never both, and `fjs/web` maps each to the same `404`.
 *
 * @typedef {{
 *   readonly refused: Nullable<IoChannel>,
 *   readonly stats: Nullable<{ readonly isFile: boolean, readonly isDirectory: boolean }>,
 *   readonly read: Nullable<Result<Vec, IoChannel>>,
 * }} _DirectoryAnswer
 */

/** @type {() => _Counter} */
const counter = () => ({ n: 0 })

const { now } = Date

/**
 * Waits for `count` to reach `n`, and **gives up** — because a proof that spins
 * until a counter moves is a proof that wedges the whole suite when it never
 * does. Giving up leaves the assertion to report the number, which is a verdict;
 * spinning leaves no verdict at all, and the timer chain keeps the process alive
 * past the failure it was supposed to report.
 *
 * @type {(count: _Counter, n: number) => Promise<void>}
 */
const reaches = (count, n) => new Promise(resolve => {
    /** @type {(left: number) => void} */
    const poll = left => {
        if (count.n >= n || left === 0) {
            resolve(undefined)
            return
        }
        setTimeout(() => poll(left - 1), 20)
    }
    poll(100)
})

/**
 * An effect that counts, and answers the pure end: `release` as a listener would
 * write it if it had something to give back.
 *
 * `catch_` because its thunk runs when the runner dispatches the command rather
 * than when the effect is built, which is the only lazy impure hook the operation
 * set offers. This is the impure shell, where such a thing is allowed.
 *
 * @type {(count: _Counter) => Effect<NodeOp, null, never>}
 */
const counting = count => resultMapStep(catch_(() => { count.n += 1 }), () => ok(null))

/**
 * A body of `count` chunks, produced **one cell per pull** — each cell is built
 * inside a command's continuation, so nothing of it exists until the pump asks —
 * and counting the pulls.
 *
 * The counter records each requested cell, including the end marker. The proof
 * with a paused client checks that each body starts and stays unfinished, while
 * its `onPull` observer checks backpressure by recording any pull while the
 * response's `writableNeedDrain` flag is set.
 *
 * `chunk` is converted once, before the body exists: `toVec` of 128 KiB costs tens
 * of milliseconds, and paying it per cell would make the pull count a measure of
 * this machine rather than of the socket.
 *
 * `onPull` lets a host proof observe the response at the moment the producer is
 * asked for a cell, before the runner has written that cell.
 *
 * @type {(chunk: Vec, count: number, pulls: _Counter, onPull?: () => void) => EffectList<NodeOp, Vec, IoChannel>}
 */
const lazyBody = (chunk, count, pulls, onPull = () => { }) => {
    /** @type {(i: number) => EffectList<NodeOp, Vec, IoChannel>} */
    const cell = i => step(catch_(() => { onPull(); pulls.n += 1 }), () =>
        i === count ? listEnd() : nonEmpty(chunk, cell(i + 1)))
    return cell(0)
}

/** One `Vec`'s worth of bytes, the chunk every pump proof below writes. */
const oneVec = Number(maxLengthBytes)

/** @type {Vec} */
const vecChunk = toVec(new Uint8Array(oneVec).fill(7))

const expectedValue = [[42], [42], [42], [42]]
const expectedSharing = [true, true, true]

/** Observe sharing, not just equal contents. @type {(value: unknown) => readonly boolean[]} */
const sharing = value => {
    assert(value instanceof Array)
    const [a, b, c, d] = value
    return [a === b, b === c, c !== d]
}

/** The child a `Child` brands, for the host's own view of it. @type {(child: Child) => ChildProcess} */
const asChild = child => /** @type {ChildProcess} */ (asBase(child))

/**
 * A `node` child started with `args` on the terminal, as `spawn` answers it,
 * so a proof can act on the host object before it asks the runner to wait.
 *
 * @type {(args: readonly string[]) => Promise<Child>}
 */
const startedChild = async args => {
    /** @type {Child | undefined} */
    let started = undefined
    await hostCheck(spawn('node', args, { stdio: 'inherit' }), result => { started = unwrap(result) })
    assert(started !== undefined)
    return started
}

export const proof = {
    homedir: async () => {
        await hostCheck(homedir(), result => assertEq(unwrap(result), hostHomedir().replaceAll('\\', '/')))
    },
    availableParallelism: async () => {
        await hostCheck(availableParallelism(), result => {
            const count = unwrap(result)
            assert(Number.isInteger(count) && count > 0)
            assertEq(count, hostAvailableParallelism())
        })
    },
    inlineRegistrationNames: {
        ordinary: async () => {
            let called = false
            const context = _wrapInlineTest(async (name, body) => {
                assertEq(name, 'ordinary ...')
                await body()
            })
            await context.test('ordinary', { expectFailure: false }, async () => { called = true })
            assert(called)
        },
        expectedThrow: async () => {
            let called = false
            const context = _wrapInlineTest(async (name, body) => {
                assertEq(name, 'expectedThrow')
                await body()
            })
            await context.test('expectedThrow', { expectFailure: true }, async () => {
                called = true
                throw 'expected'
            })
            assert(called)
        },
    },
    resolveFileModule: {
        symlinkIdentity: () => withFixtures(async directory => {
            const root = fileURLToPath(directory)
            const real = join(root, 'real')
            await mkdir(real)
            await symlink(real, join(root, 'alias'), 'junction')
            await writeFile(join(real, 'dep.mjs'), 'export const url = import.meta.url; export default [42];')
            const entry = new URL('entry%20%23%25.mjs', directory)
            const expected = pathToFileURL(join(real, 'dep.mjs')).href
            for (const name of ['./real/dep.mjs', './alias/dep.mjs']) {
                await hostCheck(resolveFileModule(name, entry.href), result => {
                    assertStructurallySame(unwrap(result), { id: expected, path: join(real, 'dep.mjs') })
                })
            }
            if (isNode()) {
                const direct = await import(new URL('./real/dep.mjs', entry).href)
                const alias = await import(new URL('./alias/dep.mjs', entry).href)
                assertEq(alias.url, expected)
                assertEq(alias.default, direct.default)
            }
        }),
        fileIdentity: () => withFixtures(async directory => {
            const entry = new URL('entry%20%23%25.mjs', directory)
            const dependency = new URL('dep%20%23%25.mjs', directory)
            const path = fileURLToPath(entry)
            for (const name of [path, relative(process.cwd(), path), `${fileURLToPath(directory)}./entry #%.mjs`]) {
                await hostCheck(resolveFileModule(name, null), result => {
                    const location = unwrap(result)
                    assertEq(location.id, entry.href)
                    assertEq(location.path, path)
                })
            }
            for (const spelling of ['./dep%20%23%25.mjs', './%64ep%20%23%25.mjs', './absent/%2e%2e/dep%20%23%25.mjs']) {
                await hostCheck(resolveFileModule(spelling, entry.href), result => {
                    const location = unwrap(result)
                    assertEq(location.id, dependency.href)
                    assertEq(location.path, fileURLToPath(dependency))
                })
            }
        }),
        // Only Node's loader defines this profile. Compare the adapter's
        // identities with import.meta.url and actual native module instances;
        // compiler graph sharing is proved through synchronous mock effects.
        nativeIdentity: () => withFixtures(async directory => {
            if (isNode()) {
                const entry = new URL('entry%20%23%25.mjs', directory)
                const dependency = new URL('dep%20%23%25.mjs', directory)
                const native = await import(entry.href)
                assertStructurallySame(native.default, expectedValue)
                assertStructurallySame(sharing(native.default), expectedSharing)
                for (const name of [fileURLToPath(entry), relative(process.cwd(), fileURLToPath(entry))]) {
                    await hostCheck(resolveFileModule(name, null), result => assertEq(unwrap(result).id, native.url))
                }
                for (const spelling of ['./dep%20%23%25.mjs', './%64ep%20%23%25.mjs', './absent/%2e%2e/dep%20%23%25.mjs']) {
                    const imported = await import(new URL(spelling, entry).href)
                    assertEq(imported.default, native.default[0])
                    await hostCheck(resolveFileModule(spelling, entry.href), result => {
                        assertEq(unwrap(result).id, imported.url)
                        assertEq(unwrap(result).path, fileURLToPath(dependency))
                    })
                }
            }
        }),
        cycleIdentity: () => withFixtures(async directory => {
            const cycle = new URL('cycle.mjs', directory)
            await hostCheck(resolveFileModule(fileURLToPath(cycle), null), result => assertEq(unwrap(result).id, cycle.href))
            await hostCheck(resolveFileModule('./%63ycle.mjs', cycle.href), result => assertEq(unwrap(result).id, cycle.href))
        }),
        resolutionErrors: () => withFixtures(async directory => {
            const entry = new URL('entry%20%23%25.mjs', directory)
            for (const name of ['./missing.mjs', './dep%2Fmjs', './bad%', 'https://example.com/dep.mjs', entry.href, './dep%20%23%25.mjs?v=1', './dep%20%23%25.mjs#copy']) {
                await hostCheck(resolveFileModule(name, entry.href), result => assertEq(result[0], 'error'))
            }
            const missing = fileURLToPath(new URL('missing.mjs', directory))
            await hostCheck(resolveFileModule(missing, null), result => assertEq(result[0], 'error'))
        }),
    },
    // The shared handler through the real runner: a whole number in
    // `[0, 2^32)`, from the host's `crypto.getRandomValues`.
    randomInt: async () => {
        /** @type {NodeProgram} */
        const program = () => resultMapStep(randomInt(), r =>
            r[0] === 'ok' && Number.isInteger(r[1]) && r[1] >= 0 && r[1] < 0x1_0000_0000 ? ok(0) : error(1))
        assertEq(await exitCode(program), 0)
    },
    inflate: {
        // A stream through the real zlib: the bytes it was made from, every
        // one, and the whole input taken.
        roundTrip: async () => {
            const data = bytes(1_000)
            /** @type {NodeProgram} */
            const program = () => resultMapStep(inflate(toVec(deflated(data))), r => {
                if (r[0] === 'error') { return error(1) }
                const out = u8ArrayMsb(r[1])
                return out.length === data.length && out.every((b, i) => b === data[i]) ? ok(0) : error(2)
            })
            assertEq(await exitCode(program), 0)
        },
        // A stream another zlib wrote: the loose object file Git 2.43 wrote
        // for the checked-in tag, inflated to the envelope the tag's bytes
        // make, every one, so what the runner reads is what Git writes and
        // not only what Node deflates.
        gitWrote: async () => {
            const envelope = toArray(writeEnvelope('tag', tagPayload))
            /** @type {NodeProgram} */
            const program = () => resultMapStep(inflate(u8ListToVecMsb(tagLoose)), r => {
                if (r[0] === 'error') { return error(1) }
                const out = u8ArrayMsb(r[1])
                return out.length === envelope.length && out.every((b, i) => b === envelope[i]) ? ok(0) : error(2)
            })
            assertEq(await exitCode(program), 0)
        },
        // Bytes after the end of the stream are refused with the runner's
        // own code, since zlib alone would read the stream and say nothing.
        trailing: async () => {
            const input = joined(deflated(bytes(10)), new Uint8Array([1, 2, 3]))
            /** @type {NodeProgram} */
            const program = () => resultMapStep(inflate(toVec(input)), r =>
                r[0] === 'error' && r[1][0] === 'ioError' && r[1][1].code === inflateTrailingCode
                    && r[1][1].message === '3 bytes after the end of the zlib stream' ? ok(0) : error(1))
            assertEq(await exitCode(program), 0)
        },
        // Bytes that are no zlib stream are the channel's: Node's own code, kept.
        notZlib: async () => {
            /** @type {NodeProgram} */
            const program = () => resultMapStep(inflate(toVec(new Uint8Array([0x6A, 0x75, 0x6E, 0x6B]))), r =>
                r[0] === 'error' && r[1][0] === 'ioError' && r[1][1].code === 'Z_DATA_ERROR' ? ok(0) : error(1))
            assertEq(await exitCode(program), 0)
        },
        // A stream that inflates past the bound is refused, not cut short:
        // one byte over `maxLengthBytes` is `ERR_BUFFER_TOO_LARGE`, and the
        // bound itself inflates.
        bound: async () => {
            const most = Number(maxLengthBytes)
            /** @type {NodeProgram} */
            const over = () => resultMapStep(inflate(toVec(deflated(new Uint8Array(most + 1)))), r =>
                r[0] === 'error' && r[1][0] === 'ioError' && r[1][1].code === 'ERR_BUFFER_TOO_LARGE' ? ok(0) : error(1))
            assertEq(await exitCode(over), 0)
            /** @type {NodeProgram} */
            const fits = () => resultMapStep(inflate(toVec(deflated(new Uint8Array(most)))), r => r[0] === 'ok' ? ok(0) : error(1))
            assertEq(await exitCode(fits), 0)
        },
    },
    // A module the `import` operation evaluates can throw anything, and
    // reading what it threw runs the value's own code. Whatever it is, the
    // operation answers an `IoError` with a string message rather than
    // rejecting.
    import: {
        // A path, relative or absolute, loads the file it names, its URL built
        // by the host so that ` `, `#` and `%` are escaped. A `file:` URL loads
        // as written: its escapes are not escaped again, and its query and
        // fragment reach the module. Each spelling must load exactly what the
        // host's own `import()` loads for the URL it means; the URL that
        // module reports is the host's to spell (macOS resolves `/var` to
        // `/private/var`, Windows keeps a short name, Bun drops a query), so
        // the expectation comes from the host, not from the path.
        spellings: () => withTemporary('fjs-import-spellings-', async root => {
            const path = join(root, 'dep #%.mjs')
            await writeFile(path, 'export const url = import.meta.url')
            const href = pathToFileURL(path).href
            const query = `${href}?q=%20#f%23`
            /** @type {readonly (readonly [string, string])[]} */
            const cases = [
                [path, href],
                [relative(process.cwd(), path), href],
                [href, href],
                [query, query],
            ]
            for (const [name, url] of cases) {
                const { url: expected } = await import(url)
                await hostCheck(import_(name), result => {
                    assert(result[0] === 'ok')
                    assertEq(result[1].url, expected, name)
                })
            }
        }),
        // A relative name whose first segment holds `:` is a path, not a URL
        // with a scheme (`URL.parse` reads `a:` as one): its file is looked
        // for under the working directory, and the refusal names that path.
        // No file is written there; the name is one nothing holds. No Windows
        // file name holds `:`.
        colon: async () => {
            if (process.platform === 'win32') { return }
            const name = 'a:fjs-import-colon-missing.mjs'
            await hostCheck(import_(name), result => {
                assert(result[0] === 'error')
                assert(result[1][0] === 'ioError')
                const { message } = result[1][1]
                assert(message.includes(join(process.cwd(), name)), message)
            })
        },
        thrown: () => withTemporary('fjs-import-thrown-', async root => {
            /** @type {readonly (readonly [string, string, string | undefined])[]} */
            const cases = [
                ['throw new Error("plain")', 'plain', undefined],
                ['throw { toString() { throw 1 } }', unreadableThrownValue, undefined],
                ['throw { get code() { throw 1 } }', unreadableThrownValue, undefined],
                ['throw { get message() { throw 1 } }', unreadableThrownValue, undefined],
                // A string on the first read, an object on any later one: each
                // field is read once, so the string is what is kept.
                ['let n = 0; throw { get message() { return n++ === 0 ? "a" : {} } }', 'a', undefined],
                ['let n = 0; throw { message: "m", get code() { return n++ === 0 ? "EIO" : {} } }', 'm', 'EIO'],
                // The message is settled before `code` is read.
                ['let s = "before"; throw { message: 1, toString: () => s, get code() { s = "after"; return "EIO" } }', 'before', 'EIO'],
            ]
            for (const [i, [source, message, code]] of cases.entries()) {
                const path = join(root, `thrown${i}.mjs`)
                await writeFile(path, source)
                await hostCheck(import_(pathToFileURL(path).href), result => {
                    assert(result[0] === 'error')
                    assert(result[1][0] === 'ioError')
                    assertEq(result[1][1].message, message)
                    assertEq(result[1][1].code, code)
                })
            }
        }),
    },
    tasks: async () => {
        await hostCheck(parallel(k => k * k, 4), result => assertStructurallySame(result, ok([0, 1, 4, 9])))
        await hostCheck(reach(k => [`t${k}`, k === 0 ? [2, 3] : [0]], [0], 4), result => assertStructurallySame(result, ok(['t0', undefined, 't2', 't3'])))
    },
    writeUtf8File: {
        // The bytes are those of the encoder in FunctionalScript, a text past a `Vec` too.
        bytes: () => withTemporary('fjs-node-write-utf8-', async root => {
            const path = join(root, 'f')
            for (const text of /** @type {const} */ (['', 'a\u0000\u00e4\u20ac\u{1F600}', '\ud800-\udc00', '\u20ac'.repeat(100_000)])) {
                await hostCheck(writeUtf8File(path, text), result => assertEq(result[0], 'ok'))
                const expected = Buffer.concat(utf8Chunks(text).map(v => Buffer.from(fromVec(v))))
                assert(expected.equals(await readFile(path)))
            }
        }),
        // An open that fails removes nothing.
        directory: () => withTemporary('fjs-node-write-utf8-', async root => {
            await hostCheck(writeUtf8File(root, 'x'), result => assertEq(result[0], 'error'))
            assert((await stat(root)).isDirectory())
        }),
        // A write that fails is the answer, and what is no regular file stays.
        full: () => withTemporary('fjs-node-write-utf8-', async root => {
            if (!existsSync('/dev/full')) { return }
            const path = join(root, 'full')
            await symlink('/dev/full', path)
            await hostCheck(writeUtf8File(path, 'x'), result => assertEq(result[0], 'error'))
            assert((await lstat(path)).isSymbolicLink())
        }),
    },
    // The operation exists for one property the host holds and no runner here
    // models: the file is created by *this* call or not at all. `O_EXCL` is the
    // whole of it, and these are what fail if the flag goes back to `w`.
    writeExclusive: {
        // A free name is created holding exactly the bytes given, and the same
        // name a second time is refused with the bytes it held left alone. `w`
        // would answer `ok` and truncate.
        exclusive: () => withTemporary('fjs-write-exclusive-', async root => {
            const path = join(root, 'ref')
            const first = payload(1)
            await hostCheck(writeExclusive(path, [toVec(first)]), result => assertEq(result[0], 'ok'))
            assertStructurallySame([...await readFile(path)], [...first])
            await hostCheck(writeExclusive(path, [toVec(payload(100))]), refusedTaken)
            assertStructurallySame([...await readFile(path)], [...first])
        }),
        // Several chunks land in order through the one open: a file has no
        // `Vec`'s bound, and a caller whose contents outgrow one — a rewritten
        // `packed-refs` does at about 1,870 refs — must not have to fall back to
        // a create followed by a reopen by name.
        chunks: () => withTemporary('fjs-write-exclusive-chunks-', async root => {
            const path = join(root, 'packed-refs.new')
            const [a, b, c] = [payload(1), payload(50), payload(99)]
            await hostCheck(writeExclusive(path, [toVec(a), toVec(b), toVec(c)]), result => assertEq(result[0], 'ok'))
            assertStructurallySame([...await readFile(path)], [...a, ...b, ...c])
        }),
        // A symlink planted at the name is refused without being followed: the
        // link is still a link and its target still holds what it held. This is
        // the hole the `createExclusive` + `writeFile` pair had — that write
        // followed the link and overwrote the target — so it is the case the
        // operation was added for.
        //
        // A file symlink needs a privilege on Windows, where the two directory
        // junctions this repository already plants are what is available; the
        // refusal above is platform-independent and covers the flag on its own.
        symlink: () => withTemporary('fjs-write-exclusive-link-', async root => {
            if (process.platform === 'win32') { return }
            const target = join(root, 'target')
            const held = payload(2)
            await writeFile(target, held)
            const link = join(root, 'link')
            await symlink(target, link)
            await hostCheck(writeExclusive(link, [toVec(payload(200))]), refusedTaken)
            assertStructurallySame([...await readFile(target)], [...held])
            assert((await lstat(link)).isSymbolicLink())
            // A dangling link is refused the same way, rather than creating the
            // target it names — `w` through one of those is how a planted link
            // writes a file anywhere the process can reach.
            const dangling = join(root, 'dangling')
            await symlink(join(root, 'absent'), dangling)
            await hostCheck(writeExclusive(dangling, [toVec(payload(300))]), refusedTaken)
            assert(!(await readdir(root)).includes('absent'))
        }),
    },
    writeBytes: {
        // **Node does not refuse an unsafe position; it ignores it.** Measured on
        // Linux with Node 22.16.0 and 26.10.0, `FileHandle.write` at `2 ** 53`
        // answers one byte written, at the descriptor's cursor, so the byte
        // lands at the start of a file it was meant to land far past. Every
        // runner now refuses such an offset in `writeBytes`'s constructor,
        // before the path is opened: the file keeps its bytes, and a missing
        // path is refused for its offset rather than `ENOENT`, and not created.
        // No case writes past the file's end, so no sparse file is made.
        refusesAnOffsetNoPositionNames: () => withTemporary('fjs-write-bytes-', async root => {
            const path = join(root, 'a.bin')
            const missing = join(root, 'missing')
            const held = [42]
            await writeFile(path, Uint8Array.from(held))
            /** @type {(offset: number, data: readonly number[], message: string) => Promise<void>} */
            const refuses = async (offset, data, message) => {
                for (const target of [path, missing]) {
                    await hostCheck(writeBytes(target, offset, toVec(Uint8Array.from(data))), result => {
                        assert(result[0] === 'error', result)
                        assert(result[1][0] === 'ioError', result[1])
                        assertEq(result[1][1].message, message)
                    })
                }
                assertStructurallySame([...await readFile(path)], held)
                assert(!(await readdir(root)).includes('missing'))
            }
            await refuses(-1, [7], 'Offset -1 is negative')
            await refuses(0.5, [7], 'Offset 0.5 is not an integer')
            await refuses(NaN, [7], 'Offset NaN is not an integer')
            await refuses(maxOffset + 1, [7], `Offset ${maxOffset + 1} exceeds maximum allowed offset of ${maxOffset}`)
            await refuses(2 ** 64, [7], `Offset ${2 ** 64} exceeds maximum allowed offset of ${maxOffset}`)
            await refuses(maxOffset, [7, 8], `Write of 2 bytes at offset ${maxOffset} exceeds maximum allowed offset of ${maxOffset}`)
            // The largest offset is not refused: an empty write there opens the
            // file and writes nothing, as the native runner's does.
            await hostCheck(writeBytes(path, maxOffset, toVec(new Uint8Array())), result => assertEq(result[0], 'ok'))
            assertStructurallySame([...await readFile(path)], held)
            // And a safe offset lands where it names.
            await hostCheck(writeBytes(path, 1, toVec(Uint8Array.from([7]))), result => assertEq(result[0], 'ok'))
            assertStructurallySame([...await readFile(path)], [42, 7])
        }),
    },
    // What a ref delete prunes with. The two refusals are the whole reason to use
    // `rmdir` rather than a recursive `rm` behind an emptiness check: a directory
    // holding anything is `ENOTEMPTY` by the host's own decision, so a ref landing
    // in it between the check and the removal cannot be lost; and a symbolic link
    // is `ENOTDIR` rather than followed, so a planted link cannot turn the prune
    // into a removal somewhere else.
    rmdir: {
        emptyOnly: () => withTemporary('fjs-rmdir-', async root => {
            const empty = join(root, 'empty')
            await mkdir(empty)
            await hostCheck(rmdir(empty), result => assertEq(result[0], 'ok'))
            assert(!(await readdir(root)).includes('empty'))
            const full = join(root, 'full')
            await mkdir(join(full, 'ref'), { recursive: true })
            await hostCheck(rmdir(full), refusedWith('ENOTEMPTY'))
            assert((await readdir(full)).includes('ref'))
            await hostCheck(rmdir(join(root, 'absent')), refusedWith('ENOENT'))
        }),
        // A link to a directory is refused and not followed: the link and the
        // directory it names both survive, and so does what is in it. On Windows
        // the link is a junction, which needs no privilege to create and which
        // `RemoveDirectoryW` would remove outright — so this is the case that
        // holds the runner's `lstat` there, and POSIX's own `ENOTDIR` elsewhere.
        // The target holds a file so that removing the link, not the target, is
        // the only way the host could answer `ok`.
        symlink: () => withTemporary('fjs-rmdir-link-', async root => {
            const target = join(root, 'target')
            await mkdir(join(target, 'ref'), { recursive: true })
            const link = join(root, 'link')
            await symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir')
            await hostCheck(rmdir(link), refusedWith('ENOTDIR'))
            assert((await lstat(link)).isSymbolicLink())
            assert((await readdir(target)).includes('ref'))
        }),
    },
    readWhole: {
        // A file larger than one `Vec` comes back as more than one chunk, in
        // order and byte for byte — the property the accumulator inside the
        // operation has to keep whichever way it collects. Nothing else proves
        // the chunking against a real file: the virtual runner hands back the
        // chunk list a fixture was written as, so a fixture cannot be wrong
        // about the boundaries the way an accumulator can.
        pastOneVec: () => withTemporary('fjs-read-whole-', async root => {
            const path = join(root, 'large.bin')
            const content = unalignedBytes(Number(maxLengthBytes) + 1_024)
            await writeFile(path, content)
            await hostCheck(readWhole(path), result => {
                const chunks = unwrap(result)
                assert(chunks.length > 1, chunks.length)
                assertEq(chunkLength(chunks), BigInt(content.length))
                assertSameBytes(chunkBytes(chunks), [...content])
            })
        }),
    },
    // An open file as a value, asked of the host. The virtual runner models these
    // and a fixture is a snapshot by construction there, so the claims that make
    // the model worth trusting are the ones only a descriptor can settle.
    open: {
        // **The one-inode claim.** A file renamed over the name a handle was
        // opened on is still read as the bytes the handle opened, and `fstat`
        // through it still answers the original size. That is what no
        // path-taking operation can offer, and it is what lets a response body be
        // read in windows without the windows coming from two files.
        namesAnInode: () => withTemporary('fjs-handle-inode-', async root => {
            // Replacing a name another handle holds open is what Windows shares
            // least willingly, and nothing here has measured what it does — the
            // same reason `writeExclusive.symlink` above guards it. The claim is
            // modelled on every platform by the virtual runner
            // (`handles.namesAnInode` in `./virtual/proof.f.js`); this is the
            // descriptor it is modelled after.
            if (process.platform === 'win32') { return }
            const path = join(root, 'a.bin')
            const other = join(root, 'b.bin')
            await writeFile(path, 'old')
            await writeFile(other, 'new')
            await hostCheck(step(open(path), handle =>
                step(rename(other, path), () =>
                    step(fstat(handle), s =>
                        step(pread(handle, 0, 8), taken =>
                            step(close(handle), () => pureOk([s.size, utf8ToString(taken)])))))),
                result => assertStructurallySame(unwrap(result), [3, 'old']))
            // The rename landed, so the read above answered the entry the open
            // resolved to rather than the one the name holds.
            assertEq(`${await readFile(path)}`, 'new')
        }),
        // **The other half of the same claim, and the half a snapshot answers
        // wrong.** A write through the name a handle was opened on *does* reach the
        // handle: the name still means the same file, and the write fills it. Both
        // rows at once are the requirement, and a runner that models either by
        // re-reading the name breaks the other — which is what `./virtual/`'s handles
        // are written against.
        //
        // Measured on Darwin with Node 23.11.0, through the operations rather than
        // through `node:fs`, so the descriptor is what answers:
        //
        // | while the handle is open | it reads |
        // | --- | --- |
        // | a write of a different length through the name | the new bytes, at the new size |
        // | `rename` to another name, then a write through that one | the same |
        // | `rename` onto its own name, then a write | the same |
        //
        // The last two were reasoning about inodes until this ran, and they are what
        // lets `handles.movesWithItsName` in `./virtual/proof.f.js` claim them.
        //
        // Skipped on Windows for `namesAnInode`'s reason: what that host does with a
        // name another handle holds open is unmeasured here.
        seesAnInPlaceWrite: () => withTemporary('fjs-handle-write-', async root => {
            if (process.platform === 'win32') { return }
            const path = join(root, 'a.bin')
            const moved = join(root, 'c.bin')
            const arrived = utf8('brandnew!')
            /**
             * That the handle followed its file once `between` has run — the size
             * and the bytes together, because a replacement of the same length
             * leaves the size agreeing with both files and nothing downstream then
             * telling them apart.
             *
             * @type {<T>(between: Effect<NodeOp, T, IoChannel>) => Promise<void>}
             */
            const follows = async between => {
                await writeFile(path, 'old')
                await hostCheck(
                    step(open(path), handle =>
                        step(between, () =>
                            step(fstat(handle), stats =>
                                step(pread(handle, 0, 32), taken =>
                                    step(close(handle), () => pureOk(
                                        /** @type {readonly [number, string]} */([stats.size, utf8ToString(taken)]))))))),
                    result => assertStructurallySame(unwrap(result), [9, 'brandnew!']))
            }
            await follows(writeFileEffect(path, arrived))
            await follows(step(rename(path, moved), () => writeFileEffect(moved, arrived)))
            await follows(step(rename(path, path), () => writeFileEffect(path, arrived)))
        }),
        // **The open does not wait for a writer, and this is the weakest proof in
        // this file — deliberately.** It asserts the flag the runner asks for,
        // not what the flag does, and the reason is worth stating rather than
        // hiding: the behaviour needs a FIFO, `fs` offers no operation that makes
        // one, and calling `mkfifo` would be this repository's code calling an
        // external tool, which [AGENTS.md §6](../../../AGENTS.md#6-external-tools)
        // does not allow without approval first.
        //
        // What the flag does was measured by hand on Darwin with Node 26.8.1 and
        // is recorded where the decision is: `Open` in [`./types.ts`](./types.ts).
        // A plain read-only open of a writerless FIFO never returned and left the
        // process unable to exit at all, holding its thread-pool slot for as long
        // as it lived; `O_RDONLY | O_NONBLOCK` answered in nought milliseconds and
        // the `fstat` said `isFile: false`. Bun 1.4.2 and Deno 2.8.3 answered the
        // same.
        //
        // So this line is here for one reason: it turns dropping the flag from an
        // invisible change into a red test. The `fstat`-through-a-descriptor half
        // of the same guard *is* proven by behaviour, on a directory, below.
        //
        // Windows has no `O_NONBLOCK` and no FIFO an `open` reaches, so the runner
        // asks for `0` there and the open is the one it always had.
        asksForANonBlockingOpen: () => {
            if (process.platform === 'win32') { return }
            assert((readFlags & fsConstants.O_NONBLOCK) !== 0, readFlags)
        },
        // **A directory is never readable as a file, and the two families of host
        // say so differently.** POSIX opens one and fails the *read* with `EISDIR`,
        // measured on Darwin with Node 26.8.1; Windows refuses the **open** with
        // the same code. `fjs/web` maps both to `404` — the `fstat` answers the
        // first and `openFailure` the second — so what is asserted here is the
        // property both shapes have to give it, and a third shape (an open that
        // succeeds and an `fstat` that calls a directory a file) fails.
        //
        // Per platform rather than skipped, because a proof that runs nowhere says
        // nothing about the platform it was skipped on.
        aDirectoryIsNeverAFile: () => withTemporary('fjs-handle-dir-', async root => {
            /** @type {(opened: Result<Handle, IoChannel>) => Effect<NodeOp, _DirectoryAnswer, IoChannel>} */
            const ask = opened => {
                if (opened[0] === 'error') {
                    /** @type {Effect<NodeOp, _DirectoryAnswer, IoChannel>} */
                    const refused = pureOk({ refused: opened[1], stats: null, read: null })
                    return refused
                }
                const handle = opened[1]
                /** @type {Effect<NodeOp, _DirectoryAnswer, IoChannel>} */
                const described = step(fstat(handle), stats =>
                    resultStep(pread(handle, 0, 8), read =>
                        step(close(handle), () => pureOk({ refused: null, stats, read }))))
                return described
            }
            await hostCheck(resultStep(open(root), ask), result => {
                const { refused, stats, read } = unwrap(result)
                if (refused !== null) {
                    // Windows refuses the open. The code is the one `fjs/web`
                    // maps, which is what keeps the `404` the same on both
                    // families of host.
                    assert(refused[0] === 'ioError', refused)
                    assertEq(refused[1].code, 'EISDIR')
                    return
                }
                // POSIX opens it and fails the read.
                assert(stats !== null, stats)
                assert(read !== null, read)
                assertEq(stats.isDirectory, true)
                assertEq(stats.isFile, false)
                assert(read[0] === 'error', read)
                assert(read[1][0] === 'ioError', read[1])
                assertEq(read[1][1].code, 'EISDIR')
            })
        }),
        // Reading through a handle that was given back is `EBADF`, and a second
        // close is `ok` — the two answers the virtual runner copies, so that a
        // caller's branch for either is reachable on both.
        afterClose: () => withTemporary('fjs-handle-closed-', async root => {
            const path = join(root, 'a.bin')
            await writeFile(path, 'abc')
            await hostCheck(step(open(path), handle =>
                step(close(handle), () =>
                    resultStep(pread(handle, 0, 1), first =>
                        resultMapStep(close(handle), again => ok([first, again]))))),
                result => {
                    const [first, again] = unwrap(result)
                    assert(first[0] === 'error', first)
                    assert(first[1][0] === 'ioError', first[1])
                    assertEq(first[1][1].code, 'EBADF')
                    assertEq(again[0], 'ok', again)
                })
        }),
        // **The numbers a read refuses, asked of the host because the host is the
        // side that used to answer them.** `Buffer.alloc` truncates a fractional
        // size instead of refusing it — measured on Node 23.11.0,
        // `Buffer.alloc(1.5)` is one byte long — so a size of `1.5` read one byte
        // here and said nothing, where the virtual runner refused the same call.
        // An offset past the last addressable byte is the mirror of it: Node's own
        // `read` refuses that one, `ERR_OUT_OF_RANGE`, where the virtual runner
        // answered a plausible empty read.
        //
        // Both now go through `windowRefusal`, before the allocation and before
        // the read, so the two runners refuse the same numbers **in the same
        // words** — which is what a proof written against either can rely on.
        // `./proof.f.js` (`windowRefusal`) holds the words; this is the host
        // producing them.
        refusesAWindowNoHostCanRead: () => withTemporary('fjs-handle-window-', async root => {
            const path = join(root, 'a.bin')
            await writeFile(path, 'abc')
            // Both positional reads, because both allocate the buffer the same way
            // and a bound asked in one of them is a bound the other reads through.
            /** @type {(offset: number, size: number) => Effect<NodeOp, Result<Vec, IoChannel>, IoChannel>} */
            const throughHandle = (offset, size) => step(open(path), handle =>
                resultStep(pread(handle, offset, size), taken =>
                    step(close(handle), () => pureOk(taken))))
            /** @type {(offset: number, size: number) => Effect<NodeOp, Result<Vec, IoChannel>, IoChannel>} */
            const throughName = (offset, size) => resultStep(readBytes(path, offset, size), pureOk)
            /** @type {(offset: number, size: number, message: string) => Promise<void>} */
            const refuses = async (offset, size, message) => {
                for (const read of [throughHandle, throughName]) {
                    await hostCheck(read(offset, size), result => {
                        const taken = unwrap(result)
                        assert(taken[0] === 'error', taken)
                        assert(taken[1][0] === 'ioError', taken[1])
                        assertEq(taken[1][1].message, message)
                    })
                }
            }
            await refuses(0, 1.5, 'Chunk size 1.5 is not an integer')
            await refuses(1.5, 1, 'Offset 1.5 is not an integer')
            await refuses(-1, 1, 'Offset -1 is negative')
            await refuses(0, -1, 'Chunk size -1 is negative')
            await refuses(
                maxOffset + 1, 1,
                `Offset ${maxOffset + 1} exceeds maximum allowed offset of ${maxOffset}`)
            await refuses(
                0, Number(maxLengthBytes) + 1,
                `Chunk size ${Number(maxLengthBytes) + 1} exceeds maximum allowed size of ${maxLengthBytes} bytes`)
            // And the largest offset a read may name is not refused: it is an
            // ordinary read past the end of a short file, which answers nothing.
            for (const read of [throughHandle, throughName]) {
                await hostCheck(read(maxOffset, 1), result => {
                    const taken = unwrap(result)
                    assertEq(taken[0], 'ok', taken)
                    assertEq(length(unwrap(taken)), 0n)
                })
            }
        }),
    },
    createServer: {
        // The runner pulls a chunk list a cell at a time, so a body of more
        // than one `Vec` reaches the client whole — the half of
        // [#1819](https://github.com/functionalscript/functionalscript/issues/1819)
        // that is the runner's rather than `fjs/web`'s.
        //
        // **It runs on every runtime**, where it used to run on Node alone. What
        // it used to claim was that *Node* drops a `HEAD` body, which is a claim
        // about a host; what it claims now is that the runner writes what it
        // pulled, which is the same code on all three. Every property the pump
        // leans on was measured identical across Node 26.8.1, Bun 1.4.2 and Deno
        // 2.8.3 — see the table in `./todo/streaming-http-bodies.md`.
        writesEveryChunk: async () => {
            const pulls = counter()
            const releases = counter()
            let signalRelease = () => { }
            const released = new Promise(resolve => { signalRelease = () => resolve(undefined) })
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: { 'content-length': `${3 * oneVec}` },
                    body: lazyBody(vecChunk, 3, pulls),
                    release: resultMapStep(counting(releases), result => {
                        signalRelease()
                        return result
                    }),
                }),
                async port => {
                    const response = await within('a three-chunk body', 10_000, answered(port, 'GET'))
                    // Content-Length lets the client finish before the last
                    // drain and end-marker pull. Wait for the producer before
                    // withServer closes its connections and cancels that pull.
                    // Missing release must fail, rather than silently end the wait.
                    await within('a three-chunk producer release', 10_000, released)
                    return response
                })
            assertEq(answer.status, 200)
            assertEq(answer.length, `${3 * oneVec}`)
            assertEq(answer.ending, 'end')
            assertEq(answer.body.length, 3 * oneVec)
            assertEq(answer.body.findIndex(b => b !== 7), -1)
            // Four pulls: three cells and the end.
            assertEq(pulls.n, 4)
            assertEq(releases.n, 1)
        },
        // **A request body larger than one `Vec` arrives whole and in order**,
        // which is the half of
        // [#1819](https://github.com/functionalscript/functionalscript/issues/1819)
        // the *request* direction owns. The same request used to be answered
        // `413` without the listener seeing it, because `IncomingMessage.body`
        // was one `Vec` and 132,096 bytes could not be one; `200` here is that
        // refusal gone.
        //
        // More than two chunks, checked, because a proof that never crosses a
        // chunk boundary proves nothing about the cap it claims to lift. The
        // fixture steps modulo a prime for the reason `unalignedBytes` gives:
        // a pattern repeating every 256 bytes survives a reordered chunk list.
        readsARequestBodyPastOneVec: async () => {
            if (!isNode()) { return }
            const sent = unalignedBytes(Number(maxLengthBytes) * 2 + 1_024)
            await withServer(echoBody, async port => {
                const agent = new http.Agent({ keepAlive: false })
                const answer = await overAnAgent(port, 'POST', sent, agent)
                assertEq(answer.status, 200)
                assert(Number(answer.chunks) > 2, answer.chunks)
                assertSameBytes([...answer.body], [...sent])
                agent.destroy()
            })
        },
        // **A body the listener did not read closes the connection**, and the
        // client is told rather than cut off: the whole answer arrives, carrying
        // `connection: close`, and the next request over the same keep-alive
        // agent takes a fresh socket. Draining the remainder is the alternative
        // Node itself takes — its `resOnFinish` dumps an unconsumed body — and
        // it reads bytes this server has already decided not to use, which is
        // the argument `respondWith` makes for the runner's own refusals.
        //
        // The body is past the socket's high-water mark on purpose: that is what
        // leaves Node's parser paused with bytes still to come, so `req.complete`
        // is `false` for a reason the timing cannot take away.
        anUnreadBodyClosesTheConnection: async () => {
            if (!isNode()) { return }
            await withServer(ignoresBody, async port => {
                const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
                const first = await overAnAgent(port, 'POST', unalignedBytes(300_000), agent)
                assertEq(first.status, 200)
                assertEq(first.connection, 'close')
                const second = await overAnAgent(port, 'GET', null, agent)
                assertEq(second.status, 200)
                assertEq(second.reused, false)
                agent.destroy()
            })
        },
        // **And a request with nothing left to read keeps its connection**,
        // which is the half that makes the close above a policy rather than a
        // regression. `fjs/web` answers `GET`s that carry no body at all, and a
        // server that closed after every one of them would cost a page one
        // connection per module it imports — the very case
        // [#1819](https://github.com/functionalscript/functionalscript/issues/1819)
        // was reported from.
        //
        // `req.complete` is `false` at the listener's first statement even for a
        // bodiless `GET` — message-complete has not been reached yet — so this is
        // also the proof that the runner reads that flag late enough. A body the
        // listener drains keeps the connection for the same reason: there is
        // nothing left on the wire.
        aReadBodyKeepsTheConnection: async () => {
            if (!isNode()) { return }
            await withServer(echoBody, async port => {
                const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
                const first = await overAnAgent(port, 'GET', null, agent)
                assertEq(first.status, 200)
                assertEq(first.connection, 'keep-alive')
                const second = await overAnAgent(port, 'GET', null, agent)
                assertEq(second.reused, true)
                const drained = await overAnAgent(port, 'POST', unalignedBytes(300_000), agent)
                assertEq(drained.status, 200)
                assertEq(drained.connection, 'keep-alive')
                assertEq(drained.reused, true)
                agent.destroy()
            })
        },
        // **A listener asking to keep the connection does not get to keep it
        // over an unread body.** This is neither of the two above: the request
        // arrives with bytes still to come, as in the close, and the answer
        // names `connection: keep-alive`, as in the keep — the listener
        // contradicting the runner's own policy about a body only the runner can
        // see. The runner's close wins, and the client is told `close` on a
        // response the listener labelled `keep-alive`.
        //
        // It used to lose. The listener's headers were handed to
        // `writeHead(status, outHeaders)`, which applies them one `setHeader` at
        // a time over whatever is pending, so the listener's `keep-alive`
        // arrived last and replaced the close — a `200` carrying `keep-alive` on
        // a socket the server then held for the rest of a body it would never
        // read. A client declaring 300,000 bytes and sending 1,000 kept one that
        // way until the request timeout.
        //
        // **`x-chunks` is here to pin what the override does *not* touch.** Only
        // `connection` is replaced; every other header the listener asked for
        // goes out as it asked for it, and a runner that dropped them to win the
        // argument would be worse than the defect.
        aKeepAliveListenerStillCloses: async () => {
            if (!isNode()) { return }
            await withServer(keepsAliveIgnoringBody, async port => {
                const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
                const first = await overAnAgent(port, 'POST', unalignedBytes(300_000), agent)
                assertEq(first.status, 200)
                assertEq(first.connection, 'close')
                assertEq(first.chunks, 'kept')
                const second = await overAnAgent(port, 'GET', null, agent)
                assertEq(second.status, 200)
                assertEq(second.reused, false)
                agent.destroy()
            })
        },
        // **A cell pulled twice is refused over a real socket too**, with the
        // message the virtual runner refuses it with. The bytes behind a
        // socket's position are gone, so the only thing a second pull of the same
        // cell could be answered with is whatever comes next — a body no client
        // sent, arriving in order and under a correct length. The two runners
        // share the message so a program that meets this refusal in a proof
        // meets the same words here.
        refusesARePull: async () => {
            if (!isNode()) { return }
            /** @type {Erl<ReadRequestBytes>} */
            const rePull = ({ body }) => resultMapStep(
                step(body, () => step(body, () => pureOk(undefined))),
                r => {
                    const message = r[0] === 'ok' ? 'no refusal' : errorMessage(r[1])
                    const bytes = new TextEncoder().encode(message)
                    return ok({
                        status: 500,
                        headers: { 'content-length': `${bytes.length}` },
                        body: ofChunks([toVec(bytes)]),
                        release: holdsNothing,
                    })
                })
            await withServer(rePull, async port => {
                const agent = new http.Agent({ keepAlive: false })
                const answer = await overAnAgent(port, 'POST', unalignedBytes(64), agent)
                assertEq(answer.status, 500)
                assertEq(new TextDecoder().decode(answer.body), requestBodyOffsetMessage(0, 64))
                agent.destroy()
            })
        },
        // **Two pulls of one cell *at the same time* are refused too**, and this
        // is the case `all` reaches that a sequential re-pull does not. The Node
        // runner's `all` is `Promise.all`: it starts every effect before it
        // awaits any, so both pulls used to read the cursor before either
        // advanced it, pass, and come back with successive chunks — two `ok`s
        // from one immutable cell, carrying different bytes, and nothing
        // downstream able to tell which half of the body it had. The virtual
        // runner threads its state through `all` and always refused this, so the
        // host was the odd one out.
        //
        // The body is past the socket's high-water mark so that the loser is
        // refused *bytes* rather than an end-of-stream: a body small enough to
        // arrive in one chunk would let a second pull answer `end` and prove
        // nothing about the splice.
        //
        // The refusal is read off the winner's own length rather than written
        // down here, because Node's first chunk carries the headers with it and
        // its size is not a constant. The third pull is the winner's tail, and it
        // has to succeed: what the loser met is its own refusal, not the body's.
        refusesAConcurrentPull: async () => {
            if (!isNode()) { return }
            await withServer(concurrentPulls, async port => {
                const agent = new http.Agent({ keepAlive: false })
                const answer = await overAnAgent(port, 'POST', unalignedBytes(300_000), agent)
                assertEq(answer.status, 500)
                const [one = '', two = '', tail = ''] = new TextDecoder().decode(answer.body).split(' | ')
                const won = one.startsWith('ok ') ? one : two
                const lost = one.startsWith('ok ') ? two : one
                assert(won.startsWith('ok '), won)
                const taken = Number(won.slice(3))
                assert(taken > 0, taken)
                assertEq(lost, `error ${requestBodyOffsetMessage(0, taken)}`)
                assert(tail.startsWith('ok '), tail)
                agent.destroy()
            })
        },
        // **A client that vanished mid-body goes on being a failure**, rather
        // than becoming the end of the body on the next pull.
        //
        // A client that declares 300,000 bytes, sends 1,000 and cuts the
        // connection rejects the pull that was waiting for the rest — that much
        // was already right. What was wrong is the pull *after* it. A listener
        // may catch an `IoChannel` failure and pull the same cell again, because
        // an `EffectList`'s tail is a value and nothing makes a consumer stop;
        // Node's iterator answers `done` to every call after the one that
        // threw, and `done` is how this stream says *end*. So the retry read
        // the body as complete at 1,000 bytes: a truncated prefix, in order,
        // under a `Content-Length` a thousandth of what arrived, with nothing
        // left anywhere to say the client never finished sending. That is
        // DESIGN §10's plausible wrong value, and the fix is that a failure of
        // the stream belongs to the body rather than to the pull, so the retry
        // meets it again, word for word.
        //
        // **The words are the host's own and are not written down here.** What
        // the retry gets is the very failure the first pull got, so the proof
        // compares the two rather than naming either — an abort reads
        // `ECONNRESET`/`aborted` on Darwin with Node 23.11.0, and a proof that
        // spelled that out would be about the version and not about the rule.
        //
        // The offset refusal is deliberately *not* sticky like this; it belongs
        // to the pull that named the wrong offset, and
        // {@link proof.createServer.refusesAConcurrentPull}'s third pull is what
        // holds that apart.
        refusesARetryAfterAnAbort: async () => {
            if (!isNode()) { return }
            /** @type {() => void} */
            let reading = () => { }
            /** @type {Promise<void>} */
            const started = new Promise(resolve => { reading = () => resolve(undefined) })
            /** @type {(text: string) => void} */
            let saw = () => { }
            /** @type {Promise<string>} */
            const seen = new Promise(resolve => { saw = resolve })
            const listener = retriesAFailedPull(reading, saw)
            await withServer(listener, async port => {
                const request = http.request({
                    host: loopback,
                    port,
                    method: 'POST',
                    path: '/',
                    headers: { 'content-length': '300000' },
                })
                // The socket dies under the listener, so the answer never
                // reaches the client and the client's own write fails. Both are
                // the point rather than a problem: what the listener saw comes
                // back through `seen`.
                request.on('error', () => undefined)
                request.write(bytes(1_000))
                await started
                request.destroy()
                const [failed = '', retry = ''] = (await seen).split(' | ')
                assert(failed.startsWith('error '), failed)
                assertEq(retry, failed)
            })
        },
        // **Gate 2: the body is never pulled.** `res.write` on a `HEAD`, a `204`,
        // a `304` or a `1xx` response does not merely discard the bytes — it
        // answers `true`, measured on all three runtimes — so the socket stops
        // being a brake in exactly the cases where there is nothing to brake, and
        // a method-agnostic pump would read a multi-gigabyte file at the speed of
        // the disk to send nothing. The runner declines before Node is offered a
        // byte, and the declared length still arrives, which is the one thing a
        // `HEAD` is asked for.
        suppressesABodyNodeWillNotCarry: async () => {
            const pulls = counter()
            const releases = counter()
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: { 'content-length': `${oneVec}` },
                    body: lazyBody(vecChunk, 1, pulls),
                    release: counting(releases),
                }),
                port => within('a HEAD response', 10_000, answered(port, 'HEAD')))
            assertEq(answer.status, 200)
            assertEq(answer.length, `${oneVec}`)
            assertEq(answer.body.length, 0)
            assertEq(answer.ending, 'end')
            // The producer was never asked, so a multi-gigabyte body costs
            // nothing here — which the old, method-agnostic runner could not say.
            assertEq(pulls.n, 0)
            assertEq(releases.n, 1)
        },
        // The client asks and reads nothing. At every producer pull, observe the
        // real response's `writableNeedDrain`: after `write` answers `false`, no
        // further cell may be pulled until `drain` clears that flag. This checks
        // the memory bound directly for both a 25 MiB and a 250 MiB lazy body.
        //
        // Pull counts across independent sockets need not match: their buffers
        // and scheduling vary. A macOS CI run correctly parked at five and ten
        // chunks, which failed the old four-chunk allowance.
        //
        // And the client's departure is what ends the pump, since `drain` never
        // comes for a socket that has gone — so `release` runs there too.
        pullsAtTheSocketsPace: async () => {
            /** @type {(chunks: number) => Promise<readonly[number, number, number]>} */
            const parked = async chunks => {
                const pulls = counter()
                const releases = counter()
                const pullsWhileFull = counter()
                /** @type {NodeServerResponse | undefined} */
                let response
                /** @type {() => void} */
                let started = () => { }
                /** @type {Promise<void>} */
                const firstPull = new Promise(resolve => { started = () => resolve(undefined) })
                const held = await withServer(
                    () => pureOk({
                        status: 200,
                        headers: { 'content-length': `${chunks * oneVec}` },
                        body: lazyBody(vecChunk, chunks, pulls, () => {
                            // Record rather than throw here: `catch_` would turn
                            // an assertion into a body error the pump handles.
                            if (response?.writableNeedDrain) { pullsWhileFull.n += 1 }
                            started()
                        }),
                        release: counting(releases),
                    }),
                    async (port, server) => {
                        // The runner awaits the listener before pulling, so this
                        // observer sees the response before its first body cell.
                        // The host's own server, unwrapped as `withServer` does.
                        /** @type {Server} */ (asBase(server)).once('request', (_, res) => { response = res })
                        const socket = net.connect(port, loopback, () => {
                            socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n')
                        })
                        socket.pause()
                        socket.on('error', () => { })
                        try {
                            return await within('a parked pump', 20_000, firstPull.then(async () => {
                                // Let the real socket fill after production has
                                // started; no particular pull count is required.
                                await new Promise(resolve => setTimeout(resolve, 500))
                                return pulls.n
                            }))
                        } finally {
                            socket.destroy()
                            // Give the recorded `close` its chance to end the
                            // parked pull, which is the other half of this proof.
                            await reaches(releases, 1)
                        }
                    })
                assert(response !== undefined)
                return [held, releases.n, pullsWhileFull.n]
            }
            const [small, smallReleases, smallWhileFull] = await parked(200)
            const [large, largeReleases, largeWhileFull] = await parked(2_000)
            assertEq(smallWhileFull, 0)
            assertEq(largeWhileFull, 0)
            // Parked, not finished: an eager pump answers the cell count itself.
            assert(small > 0 && small < 200, small)
            assert(large > 0 && large < 2_000, large)
            // `release` ran on the client's departure, once, on both.
            assertEq(smallReleases, 1)
            assertEq(largeReleases, 1)
        },
        // **A `close` that fired before the pump existed.** The listener holds
        // something before it has a status to return — `fjs/web` opens a handle
        // and `fstat`s it — so a cancelled download arriving a few milliseconds
        // earlier closes the response while nothing is watching. `drain` does not
        // come for a socket that has gone and `close` does not come twice, so a
        // pump that listened for the edge would park for the life of the process,
        // holding its reads open and never running `release`.
        //
        // Recording the closure is what makes this the same case as a client that
        // leaves mid-body rather than a second policy beside it: the response is
        // not answered at all, and `release` runs at the moment the listener
        // returns.
        releasesAfterACloseThatBeatThePump: async () => {
            const pulls = counter()
            const releases = counter()
            await withServer(
                // `resultStep`, not `step`: a `RequestListener`'s channel is
                // `never`, and the wait below can answer `notImplemented` on a
                // runner without it — which is a response frame like any other.
                () => resultStep(
                    // The listener takes its time, as one that opens a file and
                    // stats it does. `await` is the only operation here that can
                    // wait for a clock.
                    awaitIfPromise(new Promise(resolve => setTimeout(resolve, 400))),
                    () => pureOk({
                        status: 200,
                        headers: { 'content-length': `${oneVec}` },
                        body: lazyBody(vecChunk, 1, pulls),
                        release: counting(releases),
                    })),
                port => within('a request the client abandoned', 10_000, new Promise(resolve => {
                    const socket = net.connect(port, loopback, () => {
                        socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n')
                    })
                    socket.on('error', () => { })
                    // Well before the listener returns.
                    setTimeout(() => { socket.destroy() }, 60)
                    reaches(releases, 1).then(() => resolve(undefined))
                })))
            // Nothing was written and nothing was read: a status written to a
            // client that has gone silently sets `headersSent`, which is the flag
            // `failSafe` reads to decide a status is no longer available.
            assertEq(pulls.n, 0)
            assertEq(releases.n, 1)
        },
        // **The count, in the direction the host does catch — eventually, and by
        // then it has lost two responses.** Measured without the count: a response
        // declaring 131,072 bytes and writing 1,000 more put all 132,072 on the
        // wire, `res.write` answered `false` for the surplus exactly as it had for
        // the chunk before it, and the keep-alive client failed
        // `HPE_INVALID_CONSTANT` on the **in-flight** response — the surplus parsed
        // as the following status line, so the request being answered was lost
        // along with the one after it.
        //
        // With the count, a chunk that would carry the body past the declared
        // length is a failed cell: none of it is written, whole or in part. Writing
        // its first `bound − written` bytes and ending cleanly is the other choice
        // and the wrong one, because a body exactly as long as it promised is a
        // body every client reads as whole.
        //
        // Two cases, and they differ in where the bound falls. A length the chunks
        // reach **exactly** is a complete answer, and the surplus simply never
        // goes out. A length that falls **inside** a chunk leaves the body short,
        // over a socket no client can read a whole body from — `ECONNRESET`, so the
        // client is told rather than misled.
        overrunDestroys: async () => {
            /** @type {(declared: number) => Promise<{ readonly body: Uint8Array, readonly ending: string, readonly pulls: number, readonly releases: number }>} */
            const offering = async declared => {
                const releases = counter()
                const pulls = counter()
                const answer = await withServer(
                    () => pureOk({
                        status: 200,
                        headers: { 'content-length': `${declared}` },
                        body: lazyBody(vecChunk, 2, pulls),
                        release: counting(releases),
                    }),
                    port => within('an overrunning body', 10_000, answered(port, 'GET')))
                return { body: answer.body, ending: answer.ending, pulls: pulls.n, releases: releases.n }
            }
            // The declared length is one chunk, and the producer has two. The
            // first fills it, the second is refused, and nothing beyond the
            // promised count reaches the wire.
            const exact = await offering(oneVec)
            assertEq(exact.body.length, oneVec)
            assertEq(exact.ending, 'end')
            // The second cell was pulled and refused, not left unasked.
            assertEq(exact.pulls, 2)
            assertEq(exact.releases, 1)
            // And a length that falls inside the second chunk: 65,536 of it would
            // fit, and none of it is written.
            const inside = await offering(oneVec + oneVec / 2)
            assertEq(inside.body.length, oneVec)
            assertEq(inside.ending, 'ECONNRESET')
            assertEq(inside.releases, 1)
        },
        // **And in the direction it does not.** A body that simply stops leaves
        // nothing for the server side to notice: measured on Darwin against Node
        // 26.8.1, Bun 1.4.2 and Deno 2.8.3 alike, `res.end()` short of a declared
        // length raises nothing, `writableFinished` never becomes `true`, and the
        // client is told nothing for as long as it waits.
        //
        // **The timing is the assertion, not the code.** A client eventually gets
        // an `ECONNRESET` either way — the server's idle timeout delivers one about
        // six seconds in, measured here by removing the check — so a proof that
        // only watched *what* the client saw would pass on a runner that did
        // nothing at all. What destroying buys is that the client is told **at
        // once**, while it can still act on it, so that is what is measured.
        underrunDestroys: async () => {
            const releases = counter()
            const pulls = counter()
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: { 'content-length': `${2 * oneVec}` },
                    body: lazyBody(vecChunk, 1, pulls),
                    release: counting(releases),
                }),
                port => within('a body that ended early', 10_000, answered(port, 'GET')))
            assertEq(answer.ending, 'ECONNRESET')
            assertEq(answer.body.length, oneVec)
            // Immediately, not at the idle timeout. Two seconds is a third of the
            // measured timeout and many times the millisecond a destroy takes, so
            // the margin is the machine's rather than the claim's.
            assert(answer.ms < 2_000, answer.ms)
            assertEq(releases.n, 1)
        },
        // A cell that **fails** after the headers are written destroys too, for
        // the reason the table in `./todo/streaming-http-bodies.md` gives: under
        // chunked framing `res.end()` writes the terminating chunk, so a
        // truncated body arrives as a clean, complete one and no client can tell.
        failedCellDestroys: async () => {
            const releases = counter()
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: {},
                    body: nonEmpty(vecChunk, pureError(ioError({ code: 'EIO', message: 'disk' }))),
                    release: counting(releases),
                }),
                port => within('a failing body', 10_000, answered(port, 'GET')))
            assertEq(answer.ending, 'ECONNRESET')
            assertEq(answer.body.length, oneVec)
            assertEq(releases.n, 1)
        },
        // A continuation that **throws** is the same lie reached by the other
        // door: it never reaches the pump's policy, it reaches `failSafe`, whose
        // `headersSent` branch used to answer `res.end()`. So that branch destroys
        // too — and `release` has already run by then, because the `finally` that
        // runs it is inside the `catch` that leads there.
        throwingCellDestroys: async () => {
            const releases = counter()
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: {},
                    body: nonEmpty(vecChunk, () => { throw new Error('thrown from a cell') }),
                    release: counting(releases),
                }),
                port => within('a throwing body', 10_000, answered(port, 'GET')))
            assertEq(answer.ending, 'ECONNRESET')
            assertEq(answer.body.length, oneVec)
            assertEq(releases.n, 1)
        },
        // **Gate 1**, on the host: a listener that writes a `Transfer-Encoding` is
        // refused before the headers, with the frame both runners share. Node
        // takes such a header over its own default and reads it with a regular
        // expression — `x-chunked` and `chunked, gzip` both make it chunk a body
        // no client de-chunks — so restating the rule would be wrong in the cases
        // it was written for.
        refusesAListenersFraming: async () => {
            const pulls = counter()
            const releases = counter()
            const answer = await withServer(
                () => pureOk({
                    status: 200,
                    headers: { 'transfer-encoding': 'chunked', 'content-length': `${oneVec}` },
                    body: lazyBody(vecChunk, 1, pulls),
                    release: counting(releases),
                }),
                port => within('a refused framing header', 10_000, answered(port, 'GET')))
            assertEq(answer.status, 500)
            assertEq(`${Buffer.from(answer.body)}`, `${framingHeaderMessage}\n`)
            assertEq(pulls.n, 0)
            assertEq(releases.n, 1)
        },
        // **Gate 4**, on the host, and the client's side of it. A listener that
        // spells one header two ways has the later value go out and the earlier one
        // vanish: `setHeader` keeps Node's pending headers under lower-cased names,
        // so the last one applied is the one on the wire, while a runner reading the
        // first would count the body against the other.
        //
        // Measured on Darwin with Node 23.11.0 against this very listener with the
        // gate taken out: `content-length: 2` on the wire, **one** byte after it,
        // and then the client waiting — six seconds of nothing, ended by
        // `ECONNRESET` when the server's idle timeout cut a socket it had put back
        // in the keep-alive pool. `ending` is asserted for that reason: it is the
        // client's side of the defect, where the status alone is only the runner's.
        // A pipelined client fares worse still, since the missing byte is the next
        // response's status line.
        refusesADoubledLength: async () => {
            const pulls = counter()
            const releases = counter()
            /** @type {Erl<NodeOp>} */
            const doubling = () => pureOk({
                status: 200,
                headers: { 'Content-Length': '1', 'content-length': '2' },
                body: lazyBody(toVec(new TextEncoder().encode('a')), 1, pulls),
                release: counting(releases),
            })
            const answer = await withServer(
                doubling,
                port => within('a refused doubled length', 10_000, answered(port, 'GET')))
            assertEq(answer.status, 500)
            assertEq(`${Buffer.from(answer.body)}`, `${doubledLengthMessage}\n`)
            // The refusal's own length, not either of the listener's: a response the
            // gates turn down goes out as the runner's frame.
            assertEq(answer.length, `${doubledLengthMessage.length + 1}`)
            // **And the client reads it to the end**, which is what the defect took
            // away: as many bytes as the frame promised, ended rather than reset.
            assertEq(answer.ending, 'end')
            // The listener's body was never pulled, and it was given back anyway.
            assertEq(pulls.n, 0)
            assertEq(releases.n, 1)
            // **And the connection goes with the refusal**, which is what keeps a
            // keep-alive client off a socket this response has just been refused on:
            // the next request takes a fresh one instead of reading a frame nobody
            // vouched for.
            if (!isNode()) { return }
            await withServer(doubling, async port => {
                const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
                const first = await within(
                    'a refused doubled length over an agent', 10_000, overAnAgent(port, 'GET', null, agent))
                assertEq(first.status, 500)
                assertEq(first.connection, 'close')
                const second = await within(
                    'a second request after a refused doubled length', 10_000, overAnAgent(port, 'GET', null, agent))
                assertEq(second.status, 500)
                assertEq(second.reused, false)
                agent.destroy()
            })
        },
        // **Gate 3, and the gate order, over a raw HTTP/1.0 request** — raw
        // because Node's own client speaks 1.1 only, and 1.0 is the request whose
        // `useChunkedEncodingByDefault` is `false` on all three runtimes.
        //
        // A body with no `Content-Length` on such a request is delimited by the
        // connection closing, so a producer that failed mid-body would hand the
        // client a truncated body byte for byte identical to a whole one. It is
        // refused rather than answered.
        //
        // And a `HEAD` asking for the same thing is **not** refused: gate 2 comes
        // first, because that refusal exists to stop a truncated body from passing
        // for a whole one and a body Node drops is never on the wire to be
        // truncated. The other order answers `500` to a request this server can
        // satisfy exactly.
        gateOrderOverAnOldRequest: async () => {
            const pulls = counter()
            const releases = counter()
            /** @type {(method: string) => Promise<string>} */
            const raw = method => withServer(
                () => pureOk({
                    status: 200,
                    headers: {},
                    body: lazyBody(vecChunk, 1, pulls),
                    release: counting(releases),
                }),
                port => within(`a raw ${method} over HTTP/1.0`, 10_000, new Promise(resolve => {
                    /** @type {Uint8Array[]} */
                    const parts = []
                    const socket = net.connect(port, loopback, () => {
                        socket.write(`${method} / HTTP/1.0\r\nHost: x\r\n\r\n`)
                    })
                    socket.on('data', part => { parts.push(Buffer.from(part)) })
                    socket.on('error', () => { })
                    socket.on('close', () => { resolve(`${Buffer.concat(parts)}`) })
                })))
            const refused = await raw('GET')
            assert(refused.startsWith('HTTP/1.1 500 '), refused)
            assert(refused.endsWith(`${unframedBodyMessage}\n`), refused)
            // The listener's own body was never pulled.
            assertEq(pulls.n, 0)
            assertEq(releases.n, 1)
            const suppressed = await raw('HEAD')
            assert(suppressed.startsWith('HTTP/1.1 200 '), suppressed)
            // No body, and nothing was read to produce one.
            assertEq(pulls.n, 0)
            assertEq(releases.n, 2)
        },
        // A `CONNECT` is answered by the runner, since no listener could answer
        // one, and with the frame every other refusal goes out as: the length is
        // the body's own and the connection closes after it.
        refusesATunnel: async () => {
            const answer = await withServer(
                () => pureOk({ status: 204, headers: {}, body: listEnd(), release: pureOk(null) }),
                port => within('a raw CONNECT', 10_000, new Promise(resolve => {
                    /** @type {Uint8Array[]} */
                    const parts = []
                    const socket = net.connect(port, loopback, () => {
                        socket.write(`CONNECT ${loopback}:1 HTTP/1.1\r\nHost: ${loopback}:1\r\n\r\n`)
                    })
                    socket.on('data', part => { parts.push(Buffer.from(part)) })
                    socket.on('error', () => { })
                    socket.on('close', () => { resolve(`${Buffer.concat(parts)}`) })
                })))
            const body = 'this server cannot tunnel\n'
            assertEq(answer, [
                'HTTP/1.1 501 Not Implemented',
                'content-type: text/plain; charset=utf-8',
                `content-length: ${body.length}`,
                'connection: close',
                '',
                body,
            ].join('\r\n'))
        },
        // `chunkedResponse` is the host's own answer, and this is what it answers:
        // `true` for the HTTP/1.1 request a browser sends, `false` for a raw 1.0
        // one. Measured identical on Node 26.8.1, Bun 1.4.2 and Deno 2.8.3, which
        // is what makes gate 3 one field read in both runners rather than two
        // restatements of Node's rule.
        chunkedResponseIsTheHostsAnswer: async () => {
            /** @type {boolean[]} */
            const seen = []
            await withServer(
                ({ chunkedResponse }) => {
                    seen.push(chunkedResponse)
                    return pureOk({
                        status: 204,
                        headers: {},
                        body: listEnd(),
                        release: pureOk(null),
                    })
                },
                async port => {
                    await within('an HTTP/1.1 request', 10_000, answered(port, 'GET'))
                    await within('a raw HTTP/1.0 request', 10_000, new Promise(resolve => {
                        const socket = net.connect(port, loopback, () => {
                            socket.write('GET / HTTP/1.0\r\nHost: x\r\n\r\n')
                        })
                        socket.on('data', () => { })
                        socket.on('error', () => { })
                        socket.on('close', () => resolve(undefined))
                    }))
                })
            assertStructurallySame(seen, [true, false])
        },
    },
    // The subprocess slice of `./todo/spawn-effect.md`: a child on the terminal,
    // waited for. The host boundary is the child's lifecycle — what Node reports
    // for an exit, a signal and a missing executable — which no in-memory runner
    // has. `node` is named rather than `process.execPath`: under Deno and Bun that
    // path is their own binary, and only Node takes `-e`.
    capture: {
        argumentsDirectoryAndInputEof: () => withTemporary('fjs-capture-cwd-', async directory => {
            /** @type {readonly string[]} */
            const args = ["space and 'quote'", '$(echo wrong)', '& %PATH%']
            await writeFile(join(directory, 'marker'), 'selected working directory')
            await within('capture input EOF', 10_000, hostCheck(capture('node', ['-e',
                'setTimeout(() => process.exit(99), 5000).unref(); process.stdin.resume(); process.stdin.on("end", () => { process.stdout.write(JSON.stringify({ args: process.argv.slice(1), marker: require("node:fs").readFileSync("marker", "utf8") })); process.stderr.write("stderr"); });',
                ...args], { cwd: directory }), result => {
                const { status, stdout, stderr } = unwrap(result)
                assertStructurallySame(status, ['exited', 0])
                assertStructurallySame(JSON.parse(stdout), { args, marker: 'selected working directory' })
                assertEq(stderr, 'stderr')
            }))
        }),
        nonzeroRetainsBothStreams: async () => {
            await within('capture nonzero exit', 10_000, hostCheck(capture('node', ['-e',
                'process.stdout.write("stdout before failure"); process.stderr.write("stderr before failure"); process.exitCode = 3;']), result => {
                assertStructurallySame(unwrap(result), {
                    status: ['exited', 3], stdout: 'stdout before failure', stderr: 'stderr before failure',
                })
            }))
        },
        largeUtf8Streams: async () => {
            /** @type {number} */
            const copies = 270_000
            const emoji = String.fromCodePoint(0x1_f642)
            await within('capture drains both large pipes', 10_000, hostCheck(capture('node', ['-e',
                'setTimeout(() => process.exit(99), 5000).unref(); const text = String.fromCodePoint(0x1f642).repeat(Number(process.argv[1])); process.stdout.write("x" + text); process.stderr.write("y" + text);',
                String(copies)]), result => {
                const { status, stdout, stderr } = unwrap(result)
                assertStructurallySame(status, ['exited', 0])
                assertEq(stdout, 'x' + emoji.repeat(copies))
                assertEq(stderr, 'y' + emoji.repeat(copies))
            }))
        },
        splitUtf8Sequences: async () => {
            await within('capture UTF-8 across data events', 10_000, hostCheck(capture('node', ['-e',
                'process.stdout.write(Buffer.from([0xf0, 0x9f])); process.stderr.write(Buffer.from([0xc3])); setTimeout(() => { process.stdout.write(Buffer.from([0x99, 0x82])); process.stderr.write(Buffer.from([0xa9])); }, 20);']), result => {
                assertStructurallySame(unwrap(result), {
                    status: ['exited', 0], stdout: '\u{1f642}', stderr: '\u00e9',
                })
            }))
        },
        trailingOutputAfterExit: async () => {
            // Windows kills non-detached descendants when their parent exits.
            // This child must survive its parent to finish the inherited pipes.
            /** @type {string} */
            const descendant = 'setTimeout(() => { process.stdout.write("late stdout"); process.stderr.write("late stderr"); }, 50)'
            const source = `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(descendant)}], { stdio: ["ignore", 1, 2], detached: true }).unref();`
            await within('capture waits for both pipes to close', 10_000, hostCheck(capture('node', ['-e', source]), result => {
                assertStructurallySame(unwrap(result), {
                    status: ['exited', 0], stdout: 'late stdout', stderr: 'late stderr',
                })
            }))
        },
        signaledRetainsOutput: async () => {
            // Windows cannot portably deliver a signal from a child to itself.
            if (process.platform === 'win32') { return }
            await within('capture signal exit', 10_000, hostCheck(capture('node', ['-e',
                'process.stdout.write("stdout", () => process.stderr.write("stderr", () => process.kill(process.pid, "SIGTERM")));']), result => {
                assertStructurallySame(unwrap(result), {
                    status: ['signaled', 'SIGTERM'], stdout: 'stdout', stderr: 'stderr',
                })
            }))
        },
        missing: async () => {
            await within('capture missing executable', 10_000, hostCheck(capture('fjs-no-such-command-29e41680', []), result => {
                assert(result[0] === 'error', result)
                assertEq(result[1][0], 'ioError')
            }))
        },
    },
    execFile: {
        utf8InputAndLiteralArguments: async () => {
            const args = ['space and quote\'', '$(echo wrong)', '& %PATH%']
            const stdin = 'héllo\nsecond line \u{1f600}\n$(still literal)'
            await hostCheck(execFile('node', ['-e',
                'process.stdin.setEncoding("utf8"); let input = ""; process.stdin.on("data", chunk => input += chunk); process.stdin.on("end", () => { process.stdout.write(JSON.stringify({ args: process.argv.slice(1), stdin: input })); process.stderr.write("stderr"); });',
                ...args], { stdin }), result => {
                const { stdout, stderr } = unwrap(result)
                assertStructurallySame(JSON.parse(stdout), { args, stdin })
                assertEq(stderr, 'stderr')
            })
        },
        explicitCaptureBound: async () => {
            const size = 0x10_0000 + 1
            await hostCheck(execFile('node', ['-e',
                'const size = Number(process.argv[1]); process.stdout.write("x".repeat(size)); process.stderr.write("y".repeat(size));',
                String(size)], { maxBuffer: size * 2 }), result => {
                const { stdout, stderr } = unwrap(result)
                assertEq(stdout, 'x'.repeat(size))
                assertEq(stderr, 'y'.repeat(size))
            })
        },
        closedInputKeepsProcessOutcome: async () => {
            const stdin = 'unread input'.repeat(0x10_0000)
            await hostCheck(execFile('node', ['-e', 'process.stdout.write("done");'], { stdin }), result => {
                assertStructurallySame(unwrap(result), { stdout: 'done', stderr: '' })
            })
            await hostCheck(execFile('node', ['-e', 'process.stderr.write("refused input"); process.exitCode = 3;'], { stdin }), result => {
                assert(result[0] === 'error')
                assert(errorMessage(result[1]).includes('refused input'))
            })
        },
        literalArguments: async () => {
            /** @type {readonly string[]} */
            const args = ["space and 'quote'", '$(echo wrong)', '& %PATH% ^ \"quoted\"']
            await hostCheck(execFile('node', ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1))); process.stderr.write("stderr")', ...args]), result => {
                const { stdout, stderr } = unwrap(result)
                assertStructurallySame(JSON.parse(stdout), args)
                assertEq(stderr, 'stderr')
            })
        },
        failure: async () => {
            await hostCheck(execFile('node', ['-e', 'process.exitCode = 3']), result => {
                assertEq(result[0], 'error')
            })
        },
        missing: async () => {
            await hostCheck(execFile('fjs-no-such-command-29e41680', []), result => {
                assertEq(result[0], 'error')
            })
        },
    },
    spawn: {
        workingDirectory: () => withTemporary('fjs-spawn-cwd-', async directory => {
            await writeFile(join(directory, 'marker'), '')
            const started = spawn('node', ['-e', 'process.exitCode = require("node:fs").existsSync("marker") ? 0 : 7'], {
                stdio: 'inherit', cwd: directory,
            })
            const program = step(started, childWait)
            await hostCheck(program, result => {
                assertStructurallySame(unwrap(result), ['exited', 0])
            })
        }),
        exited: async () => {
            const program = step(
                spawn('node', ['-e', 'process.exitCode = 3'], { stdio: 'inherit' }),
                childWait)
            await hostCheck(program, result => {
                assertStructurallySame(unwrap(result), ['exited', 3])
            })
        },
        // `childWait` reads the outcome before it listens: here the child is
        // gone — the host saw its `'exit'` — before the wait is asked for, and
        // a wait that only subscribed would never answer.
        alreadyExited: async () => {
            const started = await startedChild(['-e', ''])
            await once(asChild(started), 'exit')
            await hostCheck(childWait(started), result => {
                assertStructurallySame(unwrap(result), ['exited', 0])
            })
        },
        // Killed from outside — the host stands in for the `childKill` the
        // family does not have yet — so the status is the signal, with no code
        // to report. Node emulates the signal on Windows and reports it the
        // same way.
        signaled: async () => {
            const started = await startedChild(['-e', 'setTimeout(() => {}, 60000)'])
            asChild(started).kill()
            await hostCheck(childWait(started), result => {
                assertStructurallySame(unwrap(result), ['signaled', 'SIGTERM'])
            })
        },
        // A command that cannot run is the operation's failure, and no handle
        // is minted: nothing here could be waited on.
        missing: async () => {
            await hostCheck(spawn('fjs-no-such-command-29e41680', [], { stdio: 'inherit' }), result => {
                assert(result[0] === 'error', result)
                assertEq(result[1][0], 'ioError')
            })
        },
    },
}
