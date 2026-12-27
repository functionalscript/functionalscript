/**
 * Node.js effect runner: interprets `Effect<NodeOp, T, E>` directly against the
 * Node globals and built-in modules (`fs`, `http`, `child_process`, `process`,
 * `fetch`, …).
 *
 * There is deliberately no injectable IO seam here. Effectful programs are
 * tested against the in-memory interpreters in `fjs/effects/mock` and
 * `fjs/effects/node/virtual`, which interpret the same operations without
 * touching the OS, so a handler-table indirection in this module would have
 * exactly one instance and no consumer — the handlers reference the Node
 * globals directly instead.
 *
 * @module
 *
 * @import { Effect, IoChannel } from '../types.ts'
 * @import { Child, ExitStatus, FileStat, Handle, Headers, IoResult, Server as EffectServer, Module, NodeOp, RequestListener as Erl, NodeProgram, NodeProgramOptions, ServerResponse, WriteConsoles, TestContext, TestFn, } from './types.ts'
 * @import { _CloseRecord, _IncomingMessage, _Readable, _RequestBodyReader, _RequestListener, _Server, _ServerResponse } from './private.ts'
 * @import { Next } from '../list/types.ts'
 * @import { Result } from '../../types/result/types.ts'
 * @import { Nullable } from '../../types/nullable/types.ts'
 * @import { Vec } from '../../types/bit_vec/types.ts'
 * @import { FileHandle } from 'node:fs/promises'
 * @import { Stats } from 'node:fs'
 * @import { ChildProcess } from 'node:child_process'
 */

import http from 'node:http'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import process from 'node:process'
import zlib from 'node:zlib'
import { once } from 'node:events'
import { test as registerTest } from 'node:test'

import { normalize, toPosix } from '../../path/module.f.js'
import { decode as decodeImportPath } from '../../path/import/module.f.js'
import { asyncRunAll, io } from '../module.mjs'
import { asyncMemoryOperationMap } from './memory/module.mjs'
import { taskOperationMap } from './tasks/module.mjs'
import { commonOperationMap, randomIntOperationMap } from '../common/module.mjs'
import {
    emptyHost, emptyHostCode, emptyHostMessage, exitCode, fileSizeRefusal, inflateTrailingCode, inflateTrailingMessage, invalidModuleSpecifier,
    notAFileCode, notAFileMessage, pumpCell, refusalMessage, refusedStatus, requestBody, requestBodyOffsetMessage,
    responseGate, runnerResponse, toIoError, windowRefusal,
} from './module.f.js'
import { asBase, asNominal } from '../../types/nominal/module.f.js'
import { maxVecBytes } from '../../types/bit_vec/module.f.js'
import { definedEntries } from '../../types/object/module.f.js'
import { error, ok, unwrap } from '../../types/result/module.f.js'
import { asyncTryCatch, tryCatch } from '../../types/result/module.mjs'
import { fromVec, toVec } from '../../types/uint8array/module.mjs'
import { _orderDirents } from './virtual/readdir/module.f.js'

/**
 * Narrowed structural view of `node:http`'s `createServer`. The official types
 * declare `method`/`url` optional and header values as
 * `string | string[] | undefined`, while the effect-level `_RequestListener`
 * requires them present; this local view keeps the narrowing in one place.
 * @type {(listener: _RequestListener) => _Server}
 */
const createServer = http.createServer

/**
 * One request body's cursor: the chunks the client sent, handed out one pull at
 * a time and never held.
 *
 * **Nothing accumulates here, and that is the change.** This used to be
 * `collectBounded`, which read the whole body into an array before the listener
 * was called and gave up at the `Vec` cap, because `IncomingMessage.body` was
 * one `Vec` and there was no larger request value to build. An `EffectList`
 * body means the listener pulls, so the runner's own cost per request is one
 * chunk rather than the body — and there is no cap left to refuse at.
 *
 * **The position is `let`, and a closure is where it can be.** The offset a
 * pull names is checked against it rather than sought to, because a socket has
 * one position and cannot go back — see `ReadRequestBytes` in `./types.ts` for
 * why that check is the answer to a second pull and not a convenience. The
 * variable never leaves this function, so nothing observes the mutation, which
 * is the condition under which the impure shell is allowed to be impure.
 *
 * **The check, the read and the update are one step, and the queue is what
 * makes them one.** {@link runNodeEffect} answers `all` with `Promise.all`, so
 * a listener that pulls one cell twice through `all` or `both` has both pulls
 * started before either awaits. Checked per pull, both passed, both read, and
 * both answered `ok` — one immutable cell handing out two different chunks,
 * each a piece of the body, in order and under a correct length, with
 * nothing downstream able to tell which piece it had. So a pull runs behind the
 * pull before it, and the second then meets the position the first left.
 *
 * **What the loser gets is the offset refusal, not a refusal of its own.** A
 * cell has one consumer — an `EffectList` gives a consumer no way to tell a
 * producer it has stopped ([`../list/types.ts`](../list/types.ts)) — so the
 * second pull is refused either way, and the only question is in whose words.
 * The virtual runner folds `all` over its state, so it already answers a
 * concurrent re-pull with `requestBodyOffsetMessage`. A busy flag — "a read is
 * in flight", answered at once — would need a second message that only this
 * runner could ever produce, and no proof against the virtual runner could meet
 * it. Queueing costs nothing to wait for, either: the listener is awaiting both
 * pulls, so the refusal arrives with the chunk that caused it.
 *
 * The queue links on *settlement*, not on success, so a refused pull refuses
 * nothing after it — the refusal belongs to the pull that lost, and the winner's
 * tail is still there to be read.
 *
 * **A failure of the stream itself belongs to the body, so it is kept and
 * answered again.** The two kinds of failure here are not alike. An offset
 * refusal is the pull's: it names a position, the body is untouched, and the
 * pulls after it read on. A client that cut the connection is the body's: the
 * bytes it promised are never coming, and Node's iterator answers `done` to
 * every call after the one that threw. Handed on as it came, that `done` is how
 * this stream says *end* — so a listener that caught the failure and pulled the
 * same cell again was told the body was complete, holding a prefix of it, in
 * order and under a `Content-Length` many times its size, with nothing anywhere
 * left to say the client never finished. That is DESIGN §10's plausible wrong
 * value, so the failure is recorded and every later pull meets it again, in the
 * host's own words rather than in any this runner invents. The record covers the
 * read alone: put it around the offset check as well and a concurrent re-pull's
 * loser would poison the winner's tail.
 *
 * An empty chunk is skipped rather than reported, because no bytes is how this
 * operation says *end* and Node's parser has no obligation to keep the two
 * apart. A chunk larger than a `Vec` is refused by `toVec` at the call site,
 * loudly, rather than truncated — Node hands at most the socket's own
 * high-water mark, 65,536 bytes on Darwin with Node 23.11.0, which is half the
 * cap, so `size` is a bound the return type already keeps.
 *
 * @param {_Readable} v
 * @returns {_RequestBodyReader}
 */
const requestBodyReader = v => {
    const i = v[Symbol.asyncIterator]()
    let position = 0
    /** @type {Promise<unknown>} */
    let queue = Promise.resolve()
    /** @type {Nullable<unknown>} */
    let failed = null
    return (offset, _size) => {
        const pull = queue.then(async () => {
            // Asked before the offset, because a stream that has failed has
            // nothing left to say about positions.
            if (failed !== null) { throw failed }
            if (offset !== position) {
                throw new Error(requestBodyOffsetMessage(offset, position))
            }
            try {
                for (;;) {
                    const next = await i.next()
                    if (next.done === true) { return emptyBody }
                    if (next.value.length !== 0) {
                        position += next.value.length
                        return next.value
                    }
                }
            } catch (e) {
                // Only the stream's own failure is recorded, and the `try`
                // covers only the loop for that reason: the offset refusal
                // above belongs to the pull that named the wrong offset.
                failed = e
                throw e
            }
        })
        queue = pull.catch(() => undefined)
        return pull
    }
}

/**
 * The runner's own answer, for the one case a listener never gets to give one —
 * a listener that threw — and for the two the gates refuse.
 *
 * The frame is {@link runnerResponse}'s, shared with the virtual runner so that a
 * refusal a program is proven against is the refusal it meets. **It closes the
 * connection**, which is the whole difference between refusing a request and
 * surviving the refusal; that argument lives with the frame, and
 * {@link answerRequest} applies the same one to a listener that answers without
 * reading its body.
 *
 * @type {(res: _ServerResponse) => (status: number) => (message: string) => void}
 */
const respondWith = res => status => message => {
    const { headers, body } = runnerResponse(status, message)
    res.writeHead(status, headers).end(fromVec(body[0]))
}

/**
 * Whether the client has gone, as a value the runner **records** rather than an
 * edge the pump listens for.
 *
 * `answerRequest` is handed `res` before it calls the listener, which is early
 * enough. A pump is the last thing a request does, and `fjs/web`'s listener opens
 * a handle and `fstat`s it before it has a status to return — so a cancelled
 * download arriving a few milliseconds earlier closes the response while nothing
 * is watching. Measured on Darwin with Node 26.8.1 and reproduced on 22.23.2, the
 * client destroyed 111 ms in and the listener returning at 300: `close` fired at
 * 112 ms, `writeHead` then raised nothing and set `headersSent`, the first
 * `res.write` answered `false` like any full buffer, and the wait on `drain` never
 * ended — because `drain` does not come for a socket that has gone and `close`
 * does not come twice. Nothing ended that pump, so nothing ran `release`, and the
 * handle it held was held for the life of the process.
 *
 * Two things follow from recording it. A response already closed when the listener
 * returns is not answered at all, and the park is a race between `drain` and the
 * record rather than between `drain` and a second `close` — so a closure that
 * already happened wins it at once instead of never arriving.
 *
 * @type {(res: _ServerResponse) => _CloseRecord}
 */
const recordClose = res => {
    /** @type {_CloseRecord} */
    const record = { closed: false, waiting: new Set() }
    res.on('close', () => {
        record.closed = true
        // Copied before waking: each waiter removes itself from the set.
        for (const wake of [...record.waiting]) { wake() }
    })
    return record
}

/**
 * Waits for the response's buffer to drain, **or** for the client to have gone.
 *
 * `res.write` answering `false` is the only memory bound a lazy body has: measured
 * on Darwin with Node 23.11.0 against a client that asked and then read nothing,
 * the first 131,072-byte write already answered `false` — the default high-water
 * mark being 16 KiB — and a pump that wrote on regardless left all 26,216,371
 * bytes of a 25 MiB body resident for one request.
 *
 * And `drain` is not the only way out of that wait. Measured the same way with the
 * pump parked: ten chunks written, the client destroyed at 1,023 ms, `close` on
 * the response at 1,026 ms — and the pump still parked three seconds later,
 * because `drain` never comes for a socket that has gone. Waiting on `drain` alone
 * does not throttle a body so much as strand one, holding its reads open for as
 * long as the process lives. So a recorded `close` releases the park as surely as
 * `drain` does, and the one resolver serves both triggers: whichever fires removes
 * the `drain` listener and forgets the waiter, so neither leaks.
 *
 * @type {(res: _ServerResponse, record: _CloseRecord) => Promise<void>}
 */
const park = (res, record) => new Promise(resolve => {
    if (record.closed) {
        resolve(undefined)
        return
    }
    /** @type {() => void} */
    const wake = () => {
        res.removeListener('drain', wake)
        record.waiting.delete(wake)
        resolve(undefined)
    }
    record.waiting.add(wake)
    res.on('drain', wake)
})

/**
 * Pulls the body one cell at a time and writes it at the socket's pace, counting
 * the bytes against the length the listener declared.
 *
 * **The runner counts, because that bound is one producer's discipline and
 * `ServerResponse<O>` is everyone's.** `fjs/web` can be trusted to stop at the
 * `fstat` size because it writes both the header and the fold; nothing in the type
 * ties them together, and a `Content-Length` that disagrees with the body is
 * ordinary code rather than an abuse. Measured on Darwin with Node 26.8.1 and
 * reproduced on 22.23.2, a response declaring 131,072 bytes and writing 1,000 more
 * put all 132,072 on the wire and `res.end()` raised nothing: the keep-alive client
 * failed `HPE_INVALID_CONSTANT` on the **in-flight** response, the surplus parsed
 * as the following status line, so the request being answered was lost along with
 * the one after it. The other direction is as quiet: 65,536 bytes written of a
 * declared 131,072, and nothing on the server side notices — `writableFinished` is
 * `true` and the socket goes back into the keep-alive pool, while two pipelined
 * requests came back as one 131,342-byte stream whose second status line sat well
 * inside body 1's declared window.
 *
 * So each cell is {@link pumpCell}'s to decide, the same decision the virtual
 * runner records by: a chunk that would carry the count past the declared length
 * is a failed cell, **none of it is written**, and the socket is destroyed. A body
 * that ends short of the length destroys for the same reason, and at once rather
 * than at the idle timeout.
 *
 * @type {(res: _ServerResponse, record: _CloseRecord, bound: Nullable<number>, body: Effect<NodeOp, Next<NodeOp, Vec, IoChannel>, IoChannel>) => Promise<void>}
 */
const pumpBody = async (res, record, bound, body) => {
    let e = body
    let written = 0
    for (;;) {
        // A recorded `close` ends the pump as surely as `drain` releases it: it
        // stops pulling, and the producer's reads stop with it. A client that
        // hangs up is the ordinary case — a cancelled download, a closed tab.
        if (record.closed) { return }
        const step = pumpCell(bound, written, await runNodeEffect(e))
        if (step[0] === 'stop') {
            // Any stop but a clean one must destroy the socket rather than end the
            // response: measured, one 131,072-byte chunk written under chunked
            // framing and then a failure, `res.end()` left the client a clean,
            // complete 131,072-byte response with `res.complete` true and no error
            // raised.
            if (step[1] === null) { res.end(emptyBody) } else { res.destroy() }
            return
        }
        const [, sent, { first, tail }] = step
        written = sent
        e = tail
        if (!res.write(fromVec(first))) { await park(res, record) }
    }
}

/**
 * Puts the listener's status and headers on the wire, one header at a time, and
 * adds the runner's own `connection: close` for a request whose body has not all
 * arrived — see {@link answerRequest} for why the close is last and why
 * `req.complete` is read here rather than before the listener ran.
 *
 * It is not on the refusal path: a response the gates turn down goes out as
 * {@link runnerResponse}'s frame, which carries its own close, and a listener's
 * headers may not be mixed into it.
 *
 * @type {(res: _ServerResponse, req: _IncomingMessage, status: number, headers: Headers) => void}
 */
const writeListenerHead = (res, req, status, headers) => {
    for (const [name, value] of definedEntries(headers)) {
        res.setHeader(name, value)
    }
    if (!req.complete) { res.setHeader('connection', 'close') }
    res.writeHead(status)
}

/**
 * Writes one response: the gates in their stated order, then the body.
 *
 * A response **already closed** when the listener returned is not answered at all
 * — no `writeHead`, no gates, no pull. A status written to a client that has gone
 * is a `writeHead` that silently sets `headersSent` on a destroyed socket, and
 * `headersSent` is the flag {@link failSafe} reads to decide that a status is no
 * longer available.
 *
 * @type {(res: _ServerResponse, record: _CloseRecord, req: _IncomingMessage, answer: ServerResponse<NodeOp>) => Promise<void>}
 */
const deliver = async (res, record, req, { status, headers, body }) => {
    if (record.closed) { return }
    const gate = responseGate(req.method, res.useChunkedEncodingByDefault, status, headers)
    if (gate[0] === 'noBody') {
        writeListenerHead(res, req, status, headers)
        res.end(emptyBody)
        return
    }
    // Every remaining tag but `pump` is a refusal, asked this way round rather
    // than listed, so a gate added to `responseGate` cannot fall through to the
    // listener's headers by being left out of a list here. It is the form the
    // virtual runner's `recordResponse` already takes.
    if (gate[0] !== 'pump') {
        respondWith(res)(refusedStatus)(refusalMessage(gate))
        return
    }
    writeListenerHead(res, req, status, headers)
    await pumpBody(res, record, gate[1], body)
}

/**
 * A {@link runnerResponse} frame as the bytes of an HTTP/1.1 response, for a raw
 * socket.
 *
 * Rendered here rather than through {@link respondWith}, because the `connect`
 * event hands over a socket and not a `ServerResponse` — there is no object to
 * ask for a status line. The frame is the same one, so the length is measured
 * and the `close` is the one every other refusal carries.
 *
 * @type {(frame: { readonly status: number, readonly headers: Headers, readonly body: readonly Vec[] }) => Buffer}
 */
const rawResponse = ({ status, headers, body }) => Buffer.concat([
    Buffer.from(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\n`
        + definedEntries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join('')
        + '\r\n'),
    ...body.map(fromVec),
])

/** The whole HTTP response to a `CONNECT`. @type {Buffer} */
const connectRefusal = rawResponse(runnerResponse(501, 'this server cannot tunnel'))

/**
 * Answers one request through `listener`, or explains that it could not.
 *
 * **The request body is a stream the listener pulls**, so nothing about its size
 * is this function's business any more. It used to buffer the body first and
 * answer `413` past the `Vec` cap, because `IncomingMessage.body` was one `Vec`
 * and a larger request had no value to arrive as. What is left of `413` in this
 * server is nothing: a listener with a size policy of its own is the party that
 * should answer it, and it can, because it sees the request before the bytes.
 *
 * **A body the listener did not finish reading closes the connection.** The
 * question is what to do with bytes a client is still sending for a request that
 * has already been answered, and there are two answers: read them and throw them
 * away, or stop. {@link respondWith} argues it for the runner's own refusals —
 * draining reads bytes the server has already decided not to use, and a client
 * declaring ten megabytes and sending a hundred kilobytes would hold a
 * connection for as long as it liked — and a listener answering early is the
 * same shape, so it gets the same answer. Node's own choice is the other one:
 * its `resOnFinish` calls `req._dump()` for a body nobody consumed, which waits
 * at the client's pace for the rest and discards it. So the runner has to say
 * something, and what it says is `connection: close`. What that changes is the
 * waiting, not the discarding: Node still throws away whatever had already
 * arrived, and the socket stops being held for whatever had not.
 *
 * `connection: close` rather than destroying the socket, because the client is
 * then *told* rather than cut off: Node flushes the whole answer and closes
 * after it, where a `res.destroy()` races the flush and turns a complete
 * response into an `ECONNRESET` (`./todo/streaming-http-bodies.md` measures that
 * table). Measured on Darwin with Node 23.11.0: a 200,000-byte answer to an
 * unread 300,000-byte `POST` arrived whole, carried `connection: close`, and the
 * next request on the same keep-alive agent took a fresh socket.
 *
 * **The predicate is `req.complete`, and reading it after the listener has
 * answered is what makes it right.** It is Node's own record of whether the
 * whole request has arrived and been parsed, so nothing here restates a framing
 * rule. Measured the same way, it is `false` *synchronously* at the listener's
 * first statement even for a bodiless `GET` — message-complete has not been
 * reached yet — and `true` one microtask later; running the listener's effect is
 * an `await`, so by the time there is a response to write, a request with no
 * body reads `true` and keeps its connection. A body still arriving reads
 * `false` however long it is waited on, which is the case this closes for. A
 * body that is short enough to have arrived already may read either, and both
 * readings are right: the flag is a statement about what has been received, not
 * a guess about what will be.
 *
 * **The close is set after the listener's headers, so the listener cannot
 * cancel it.** Every header the listener asked for goes out through
 * `setHeader`, and the close is the last one set. It used to be the first:
 * `writeHead(status, outHeaders)` applies the object it is handed one
 * `setHeader` at a time over whatever is already pending, so a listener
 * answering `connection: keep-alive` — the header Node's own default already
 * implies, so an ordinary listener writes it — replaced the close and undid the
 * policy above. A client declaring 300,000 bytes and sending 1,000 then held
 * the socket until the request timeout, with a complete `200` in hand. Node
 * keeps its pending headers under lower-cased names, so `Connection`,
 * `CONNECTION` and `connection` are one entry here and `close` replaces
 * whichever spelling the listener used.
 *
 * **Only `connection` is overridden, and only while `req.complete` is `false`.**
 * Every other header the listener asked for goes out as it asked for it, and a
 * request with nothing left to read keeps the listener's `connection` too.
 * Dropping headers a listener chose, to be sure of winning an argument about
 * one of them, would be a worse failure than the one this prevents.
 *
 * **The response body is pulled, one cell at a time, at the socket's pace** —
 * {@link pumpBody}. Closure is recorded before the listener runs
 * ({@link recordClose}), because the listener may hold something before it has a
 * status to return.
 *
 * **`release` runs exactly once, on every exit.** Every one of them stops short of
 * the far end of the body, which is the only place a `close` cell could sit: a
 * response closed before the pump starts is never answered, the gates refuse or
 * suppress before the first pull, a recorded `close` ends the pump wherever the
 * client hung up, a count that disagrees destroys, a failed cell destroys, and a
 * continuation that *throws* leaves through {@link failSafe}. Only a response that
 * runs to its end reaches the far end, which is the one case nobody was worried
 * about. So the `finally` is what makes it once and always — the throw included,
 * since `createServer`'s wrapper catches that one after this has released.
 *
 * `unwrap` is total here: a `RequestListener` answers
 * `Effect<…, ServerResponse<O>, never>`, because the response frame *is* where a
 * listener puts its failures.
 *
 * @type {(listener: Erl<NodeOp>) => _RequestListener}
 */
const answerRequest = listener => async (req, res) => {
    const record = recordClose(res)
    const { method, url, headers } = req
    const answer = unwrap(await runNodeEffect(listener({
        method,
        url,
        headers,
        body: requestBody(asNominal(requestBodyReader(req))),
        // Node's own answer, which the runner has in hand and no `.f.mjs` could
        // compute — see `IncomingMessage.chunkedResponse` in `./types.ts`.
        chunkedResponse: res.useChunkedEncodingByDefault,
    })))
    try {
        await deliver(res, record, req, answer)
    } finally {
        await runNodeEffect(answer.release)
    }
}

/**
 * What a request gets when answering it threw.
 *
 * Once the headers have gone out there is no status left to change, and there is
 * now a body to truncate: a `res.end()` here writes the terminating chunk of a
 * chunked response, so a body cut short by a throw arrives as a **clean, complete**
 * one — measured, `res.complete` `true` and no error raised. That is the same lie
 * {@link pumpBody} destroys for when a cell *fails*, reached by the other door, so
 * it destroys here too.
 *
 * What this keeps is the pre-headers case, where a status is still available and
 * `500` is the answer. `release` has already run by the time this is reached:
 * {@link answerRequest}'s `finally` is inside the `catch` that leads here.
 *
 * @type {(res: _ServerResponse) => void}
 */
const failSafe = res => {
    if (res.headersSent) {
        res.destroy()
        return
    }
    respondWith(res)(500)('internal server error')
}

const { mkdir, open, readFile, readdir, rename, writeFile, rm, rmdir, access, stat, lstat } = fs.promises

/** What `stat` and `fstat` answer of a host's `Stats`. @type {(s: Stats) => FileStat} */
const fileStat = s => ({ size: s.size, isFile: s.isFile(), isDirectory: s.isDirectory() })

const { exec, execFile, spawn } = childProcess

/** The child a {@link Child} brands, as `asFileHandle` recovers a handle. @type {(child: Child) => ChildProcess} */
const asChild = child => /** @type {ChildProcess} */ (asBase(child))

/**
 * How a child ended, from the pair Node reports on `'exit'` and keeps on the
 * object: a signaled child has no code, so the signal is the status, and an
 * exited one has the opposite — Node leaves exactly one of the two `null`.
 *
 * @type {(code: number | null, signal: string | null) => ExitStatus}
 */
const exitStatus = (code, signal) => code !== null ? ['exited', code] : ['signaled', /** @type {string} */ (signal)]

/**
 * An `Error` carrying `code`, the shape Node gives its own I/O failures and
 * `toIoError` reads back, for a refusal this runner raises itself.
 *
 * @type {(code: string, message: string) => Error}
 */
const hostError = (code, message) => Object.assign(new Error(message), { code })

const textEncoder = new TextEncoder()

const emptyBody = new Uint8Array()

/**
 * What `import()` loads for the `import` operation's argument: a `file:` URL
 * as it is, escapes, query and fragment kept, and anything else as a
 * filesystem path, relative ones against the working directory. Only `file:`
 * is a URL here, so a drive letter or a relative name holding `:` stays a path.
 *
 * @type {(v: string) => Promise<Module>}
 */
const asyncImport = v => {
    const url = URL.parse(v)
    return import((url?.protocol === 'file:' ? url : pathToFileURL(v)).href)
}


/** @type {(p: unknown) => Promise<readonly [unknown]>} */
const awaitPromise = async p =>
    [p instanceof Promise ? await p : p]

const { now } = Date

/** Maps `WriteConsoles` names to the corresponding Node.js writable streams.
 * @type {{ readonly [k in WriteConsoles]: NodeJS.WritableStream }}
 */
const streams = {
    stdout: process.stdout,
    stderr: process.stderr,
}

/**
 * Writes `data` to `stream` respecting Node.js backpressure.
 *
 * `stream.write()` returns `false` when the internal buffer is full; the data
 * is already buffered at that point (no retry needed) but the caller must not
 * issue more writes until the `'drain'` event fires. Waiting here throttles the
 * producer to the speed of the OS consumer, preventing unbounded memory growth
 * when many large messages arrive faster than they can be flushed.
 *
 * When the buffer is not full `write()` returns `true` and we return
 * immediately, so large computations with occasional prints never stall.
 *
 * @see {@link https://nodejs.org/api/stream.html#writablewritechunk}
 * @type {(stream: NodeJS.WritableStream, data: Uint8Array) => Promise<void>}
 */
const writeAll = async (stream, data) => {
    if (!stream.write(data)) {
        await once(stream, 'drain')
    }
}

/**
 * Resolves `true` once stdin reaches EOF, or `false` as soon as more data is
 * readable. Both listeners are removed the moment either fires, so a
 * long-running server that idles between messages never accumulates leftover
 * `'readable'`/`'end'` listeners (which would eventually trip
 * `MaxListenersExceededWarning`).
 * @type {(stdin: NodeJS.ReadStream) => Promise<boolean>}
 */
const waitReadableOrEnd = stdin =>
    new Promise(resolve => {
        const cleanup = () => {
            stdin.removeListener('readable', onReadable)
            stdin.removeListener('end', onEnd)
        }
        const onReadable = () => { cleanup(); resolve(false) }
        const onEnd = () => { cleanup(); resolve(true) }
        stdin.once('readable', onReadable)
        stdin.once('end', onEnd)
    })

/**
 * Reads one byte from `process.stdin`, or `null` at EOF.
 *
 * `read(1)` returns `null` both at end-of-stream and when no byte is buffered
 * yet, so the two are told apart by waiting on `'readable'` (more data) vs
 * `'end'` (EOF). The line framing lives in the pure `readLine` combinator; this
 * interpreter is deliberately just "next byte".
 * @type {() => Promise<number | null>}
 */
const readStdinByte = async () => {
    const stdin = process.stdin
    while (true) {
        const chunk = stdin.read(1)
        if (chunk !== null) {
            return chunk[0]
        }
        if (stdin.readableEnded) {
            return null
        }
        if (await waitReadableOrEnd(stdin)) {
            return null
        }
    }
}

/**
 * Runs `f` over a descriptor opened on `path` with `flags`, and closes the
 * descriptor on every exit — the bracket the descriptor handlers below share.
 *
 * @type {(path: string, flags: string) => <T>(f: (fh: FileHandle) => Promise<T>) => Promise<T>}
 */
const withOpen = (path, flags) => async f => {
    const fh = await open(path, flags)
    try {
        return await f(fh)
    } finally {
        await fh.close()
    }
}

/**
 * Refuses a window {@link windowRefusal} names, **before a buffer is allocated
 * and before a byte is read**.
 *
 * The order matters as much as the check: `Buffer.alloc` silently truncates a
 * fractional size, so a size of `1.5` allocated first reads one byte and reports
 * nothing, and `FileHandle.read` raises its own `ERR_OUT_OF_RANGE` for an offset
 * past `maxOffset`, so a read reached first answers in Node's words where the
 * virtual runner answers in the repository's. Asking here makes the two runners
 * refuse the same numbers and say the same sentence about them.
 *
 * @type {(offset: number, size: number) => void}
 */
const refuseWindow = (offset, size) => {
    const refusal = windowRefusal(offset, size)
    if (refusal !== null) { throw new Error(refusal) }
}

/**
 * Fills `buffer` from `fh`, starting at `position`, and answers the filled
 * prefix: all of `buffer`, or less only at the end of the file. `position`
 * `null` reads at the descriptor's own cursor and advances it.
 *
 * One `read` may answer less than it was asked for without the file being at
 * its end: a positional read of `/proc/self/maps` answers 4,007 bytes for a
 * 1 MiB request and 4,034 more at the next offset, measured on node 22, and a
 * network or virtual filesystem may do the same for a file a caller believes
 * is ordinary. So the buffer is filled rather than read once, and a short
 * answer then means the end of the file — which is what every caller of
 * `readBytes` and `readWhole` already assumes. `fjs/cas`'s streams advance by a
 * whole chunk and stop only on an empty read, so without the loop a short read
 * there would drop bytes out of the middle of a content-addressed file.
 *
 * @type {(fh: FileHandle, buffer: Buffer, position: number | null) => Promise<Buffer>}
 */
const fill = async (fh, buffer, position) => {
    let taken = 0
    while (taken < buffer.length) {
        const { bytesRead } = await fh.read(buffer, taken, buffer.length - taken, position === null ? null : position + taken)
        if (bytesRead === 0) {
            break
        }
        taken += bytesRead
    }
    return buffer.subarray(0, taken)
}

const { O_RDONLY, O_NONBLOCK = 0 } = fs.constants

/**
 * The flags a {@link Handle} is opened with — see the `open` handler for why the
 * second one is the operation rather than a detail of it. Windows has no
 * `O_NONBLOCK`, so the default leaves the open exactly as it was there.
 *
 * **Exported for one proof, which says why it has to be.** What the flag does
 * needs a FIFO, and nothing in `fs` makes one; `./proof.mjs`
 * (`open.asksForANonBlockingOpen`) therefore checks that the open asks for it,
 * which is enough to turn dropping it into a red test rather than a silent
 * change. Nothing else reads this.
 *
 * @type {number}
 */
export const readFlags = O_RDONLY | O_NONBLOCK

/**
 * What a `Handle` holds here: the host's own open file. The same reach-through the
 * runner performs for a `Server` — a `Nominal` over `unknown` leaves what is inside
 * to whoever created it.
 *
 * @type {(handle: Handle) => FileHandle}
 */
const asFileHandle = handle => /** @type {FileHandle} */ (asBase(handle))

/** @type {<T, E>(effect: Effect<NodeOp, T, E>) => Promise<Result<T, E>>} */
export const runNodeEffect = asyncRunAll({
    ...asyncMemoryOperationMap(),
    fetch: url => io(async () => {
        const response = await fetch(url)
        if (!response.ok) {
            throw new Error(`Fetch error: ${response.status} ${response.statusText}`)
        }
        return toVec(new Uint8Array(await response.arrayBuffer()))
    }),
    mkdir: (path, options) => io(async () => { await mkdir(path, options) }),
    resolveFileModule: (name, parent) => io(async () => {
        if (parent !== null && decodeImportPath(name) === null) {
            throw new Error(invalidModuleSpecifier)
        }
        const url = parent === null ? pathToFileURL(name) : new URL(name, parent)
        if (url.protocol !== 'file:') {
            throw new Error('only file modules are supported')
        }
        const loadingPath = fileURLToPath(url)
        const path = await fs.promises.realpath(loadingPath)
        return { id: pathToFileURL(path).href, path }
    }),
    readFile: path => io(async () => {
        // if the file is too big, toVec should fail anyway but in this case we don't want to load the file.
        const refusal = fileSizeRefusal(path, (await stat(path)).size)
        if (refusal !== null) { throw new Error(refusal) }
        return toVec(await readFile(path))
    }),
    // Windows scans need not be byte-sorted, and recursive order varies with
    // Node versions. Sort the raw entries using physical parent components
    // before normalize can turn a POSIX name's literal backslash into a separator.
    // Leave native traversal, returned fields and failures untouched.
    // See ./virtual/readdir/README.md.
    readdir: (path, r) => io(async () => _orderDirents(
        await readdir(path, { ...r, withFileTypes: true }),
        v => relative(path, v.parentPath).split(sep).filter(part => part !== ''),
    ).map(v => ({
        name: v.name,
        parentPath: normalize(v.parentPath),
        isFile: v.isFile(),
        isDirectory: v.isDirectory()
    }))),
    // A `Vec` that is not whole bytes never reaches here: the effect in
    // `module.f.js` refuses it before the host is asked, since `fromVec` would
    // pad the last byte.
    writeFile: (path, data) => io(() => writeFile(path, fromVec(data))),
    // `writeFile` of a string is Node's own encoder, which writes an unpaired
    // surrogate as U+FFFD. The handle is this call's, so a failure past the open
    // is known to be one, and what it opened is known to be a regular file.
    writeUtf8File: (path, text) => io(async () => {
        const fh = await open(path, 'w')
        const written = await asyncTryCatch(async () => {
            await fh.writeFile(text)
        })
        const stats = await asyncTryCatch(() => fh.stat())
        const closed = await asyncTryCatch(() => fh.close())
        const failed = written[0] === 'error' ? written : closed
        if (failed[0] === 'error') {
            // the write's own failure is the answer, whatever the removal's is
            if (stats[0] === 'ok' && stats[1].isFile()) { await asyncTryCatch(() => rm(path)) }
            throw failed[1]
        }
    }),
    rm: path => io(() => rm(path)),
    // A link is refused before `rmdir` is asked, because Windows would remove it:
    // a directory link there is a junction or a directory symlink, and
    // `RemoveDirectoryW` removes the reparse point whatever the target holds,
    // where POSIX `rmdir` answers `ENOTDIR` for a link. The contract is `ENOTDIR`
    // on every host (`Rmdir` in `./types.ts`), so a prune never removes a link
    // to a directory of refs. The `lstat` does not follow the link; a link that
    // appears between it and the `rmdir` is not caught, the same window every
    // check-then-act by name has here.
    rmdir: path => io(async () => {
        if ((await lstat(path)).isSymbolicLink()) {
            throw hostError('ENOTDIR', `ENOTDIR: not a directory, rmdir '${path}'`)
        }
        return rmdir(path)
    }),
    rename: (src, dst) => io(() => rename(src, dst)),
    // The handle carries the reader itself, which is the whole of what a
    // `Nominal` over `unknown` is for: the position a request body is at is one
    // request's, and a closure is the only place it belongs. `asBase` reads it
    // back, exactly as `listen` reads a `Server` back below.
    //
    // `toVec` here rather than in the reader, so a chunk past the `Vec` cap is
    // refused through `io` like any other host failure rather than as a throw
    // nobody catches.
    readRequestBytes: (body, offset, size) => io(async () =>
        toVec(await (/** @type {_RequestBodyReader} */ (asBase(body)))(offset, size))),
    readBytes: (path, offset, size) => io(async () => {
        refuseWindow(offset, size)
        return withOpen(path, 'r')(async fh => toVec(await fill(fh, Buffer.alloc(size), offset)))
    }),
    // One open for the whole file, which is the point of the operation: a caller
    // reading in windows through `readBytes` opens the path per window and can
    // straddle two files, since each open resolves the name again. `git
    // pack-refs` replaces `packed-refs` by rename on every run, so that is not a
    // rare race — and where the replacement is the same length, every window is
    // exactly as long as it should be and the join is an old prefix on a new
    // suffix that still parses.
    //
    // The kind is checked before the open rather than after it, because opening
    // a FIFO with no writer blocks until one appears — there is no answer to
    // wait for. That leaves a window between the `stat` and the `open` in which
    // the path could become one, which is the host's own race and not one this
    // operation creates; what it removes is the race *between* reads.
    //
    // Each chunk is filled at the descriptor's own cursor, so a chunk that comes
    // back short of its buffer is the end.
    readWhole: path => io(async () => {
        const s = await stat(path)
        if (!s.isFile()) {
            throw hostError(notAFileCode, notAFileMessage(path))
        }
        return withOpen(path, 'r')(async fh => {
            // Rebuilt rather than appended to, and serving an arbitrary file
            // does not change that. A window is a fixed 128 KiB, so the count
            // is the file's size divided by it — a gigabyte is some eight
            // thousand windows, and the tens of millions of *reference* copies
            // that rebuild costs are noise beside reading the gigabyte itself.
            // The collector that did mutate was the request body's, and its
            // count was not the byte count at all: a client picked it, and
            // 20,000 one-byte chunks are 20 KB. It is gone with the cap, in
            // this same change. A fixed window leaves no such gap between size
            // and count, so §3.1 has no exception to spend here.
            //
            // Holding a whole file to answer one request was the real cost, and
            // `./todo/streaming-http-bodies.md` stage 1 is where it went away:
            // `fjs/web` no longer asks for the file at all, and reads chunks
            // through a handle instead.
            let chunks = /** @type {readonly Vec[]} */ ([])
            for (;;) {
                const chunk = await fill(fh, Buffer.alloc(maxVecBytes), null)
                if (chunk.length !== 0) {
                    chunks = [...chunks, toVec(chunk)]
                }
                if (chunk.length < maxVecBytes) {
                    return chunks
                }
            }
        })
    }),
    // `maxOutputLength` is what makes the bound a refusal rather than a
    // truncation: Node stops inflating and throws `ERR_BUFFER_TOO_LARGE`, so
    // a stream that would inflate past the `Vec` cap costs the cap and not
    // whatever it held. And zlib stops at the end of the stream, whatever
    // follows it, so the bytes it took are counted against the bytes given:
    // a loose object with bytes after its stream is one Git refuses as
    // garbage at its end, and this must not hand back the object in front.
    // A `Vec` that is not whole bytes never reaches here: the effect in
    // `module.f.js` refuses it before the host is asked.
    inflate: data => io(async () => {
        const input = fromVec(data)
        // `info: true` answers `{ buffer, engine }`, an overload the Node
        // typings do not spell, so the shape is stated here, once, at the
        // boundary.
        const { buffer, engine } = /** @type {{ readonly buffer: Uint8Array, readonly engine: { readonly bytesWritten: number } }} */
            (/** @type {unknown} */ (zlib.inflateSync(input, { info: true, maxOutputLength: maxVecBytes })))
        if (engine.bytesWritten !== input.length) {
            throw hostError(inflateTrailingCode, inflateTrailingMessage(input.length - engine.bytesWritten))
        }
        return toVec(buffer)
    }),
    access: path => io(() => access(path)),
    createExclusive: path => io(async () => {
        const fh = await open(path, 'wx')
        await fh.close()
    }),
    // One open, `wx` rather than `w`, and the rollback here rather than at the
    // caller — all three are the contract, and the third is why this is not
    // `writeFile(path, data, { flag: 'wx' })`. `O_EXCL` succeeding is the only
    // evidence that the file is *this* call's, and it exists on this side of the
    // boundary alone: a caller holding an error code cannot tell a write that
    // failed after creating the file from an open that never created one.
    // Measured on node 22.22.2, with descriptors exhausted, a `wx` open of a
    // name another writer holds answers `EMFILE` and not `EEXIST` — so "every
    // error but `EEXIST` means I created it" is wrong, and a caller that cleaned
    // up on it would unlink somebody else's file.
    //
    // So the file either exists holding `data` or does not exist, and nothing
    // above needs to reason about which. Git's lockfile does the same from the
    // same knowledge: it writes through the descriptor it opened and its
    // `rollback_lock_file` unlinks.
    writeExclusive: (path, data) => io(async () => {
        const fh = await open(path, 'wx')
        let failure = null
        try {
            await fh.writeFile(Buffer.concat(data.map(fromVec)))
        } catch (e) {
            failure = e
        }
        // Not in a `finally`: a failure to close must not replace the write's,
        // which is the one a caller can act on. If the close itself fails the
        // file is left behind, which is a stale lock on a filesystem already
        // failing — recorded in `fjs/git/refstore/todo/ref-writing.md`.
        await fh.close()
        if (failure !== null) {
            await rm(path, { force: true })
            throw failure
        }
    }),
    // As for `writeFile`: a `Vec` that is not whole bytes is refused before here.
    writeBytes: (path, offset, data) => io(() => withOpen(path, 'r+')(async fh => {
        const buffer = fromVec(data)
        // Loop over short writes so the whole Vec lands — a partial pwrite would
        // leave a hole the publish-time size check could pass over.
        let written = 0
        while (written < buffer.length) {
            const { bytesWritten } = await fh.write(buffer, written, buffer.length - written, offset + written)
            written += bytesWritten
        }
    })),
    stat: path => io(async () => fileStat(await stat(path))),
    // **The flag is the operation**, and without it the three that follow could
    // not be reached for the one entry they exist to refuse. A plain read-only
    // open of a FIFO with no writer never returns: measured on Darwin with Node
    // 26.8.1, it left the process unable to exit at all, holding its thread-pool
    // slot for as long as it lived — which is why every other read in `Fs` asks a
    // *name* whether it is a regular file and then opens whatever that name has
    // become. `O_NONBLOCK` answered at once for the same FIFO, and the `fstat`
    // below then said `isFile: false`, so the guard moves onto the descriptor and
    // the window between the two closes.
    //
    // A regular file is unaffected by the flag — measured, the same open read its
    // bytes — and Windows, which has no `O_NONBLOCK` and no FIFO an `open` reaches,
    // gets `0` and the open it always had.
    open: path => io(async () => /** @type {Handle} */ (asNominal(await open(path, readFlags)))),
    fstat: handle => io(async () => fileStat(await asFileHandle(handle).stat())),
    // `fill` rather than one `read`, for the reason it gives: one positional read
    // may answer less than it was asked for without the file being at its end, and
    // a caller counting bytes against a declared length would read that as a hole.
    pread: (handle, offset, size) => io(async () => {
        refuseWindow(offset, size)
        return toVec(await fill(asFileHandle(handle), Buffer.alloc(size), offset))
    }),
    close: handle => io(() => asFileHandle(handle).close()),
    import: path => io(() => asyncImport(path)),
    exec: (command, stdin) => new Promise(resolve => {
        const child = exec(command, (e, stdout, stderr) =>
            resolve(e !== null ? error(toIoError(e)) : ok({ stdout, stderr }))
        )
        child.stdin?.end(stdin)
    }),
    execFile: (command, args, options) => new Promise(resolve => {
        /** @type {NodeJS.ErrnoException | null} */
        let inputError = null
        const child = execFile(command, args,
            options?.maxBuffer === undefined ? {} : { maxBuffer: options.maxBuffer },
            (e, stdout, stderr) => {
                const failure = e ?? inputError
                resolve(failure !== null ? error(toIoError(failure)) : ok({ stdout, stderr }))
            })
        if (options?.stdin !== undefined) {
            // A child may finish before consuming all input: Node reports the
            // closed pipe as EPIPE or, on Windows, EOF. Its exit still decides
            // the operation; other stream errors keep host diagnostics.
            child.stdin?.on('error', (/** @type {NodeJS.ErrnoException} */ e) => { if (e.code !== 'EPIPE' && e.code !== 'EOF') { inputError = e } })
            child.stdin?.end(options.stdin, 'utf8')
        }
    }),
    capture: (command, args, options) => io(() => new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd: options?.cwd, stdio: ['ignore', 'pipe', 'pipe'],
        })
        let stdout = ''
        let stderr = ''
        // Both pipes drain immediately: waiting on one first can block a child
        // whose other stream fills. Encoding on the stream retains split UTF-8
        // sequences, unlike decoding each data event independently.
        child.stdout.setEncoding('utf8')
        child.stderr.setEncoding('utf8')
        child.stdout.on('data', (/** @type {string} */ chunk) => { stdout += chunk })
        child.stderr.on('data', (/** @type {string} */ chunk) => { stderr += chunk })
        /** @type {(problem: Error) => void} */
        const streamFailure = problem => {
            tryCatch(() => child.kill())
            reject(problem)
        }
        child.stdout.once('error', streamFailure)
        child.stderr.once('error', streamFailure)
        child.once('error', reject)
        // `exit` can precede the final data events, including output inherited
        // by a descendant. `close` follows EOF on both captured pipes.
        child.once('close', (code, signal) => resolve({ status: exitStatus(code, signal), stdout, stderr }))
    })),
    // The subprocess slice of `./todo/spawn-effect.md`: a child on this process's
    // terminal, waited for. The handle is the branded `ChildProcess` itself, as
    // `createServer` brands its server below — no table. It is answered only
    // once the child runs: a missing executable is an asynchronous `'error'`
    // with no `'exit'` after it, so a handle minted before `'spawn'` could only
    // hang its caller. `io` turns that `'error'`, and a host that refuses to
    // spawn at all, into the operation's `IoError`.
    spawn: (command, args, options) => io(() => new Promise((resolve, reject) => {
        const child = spawn(command, args, options)
        child.once('spawn', () => resolve(/** @type {Child} */ (asNominal(child))))
        child.once('error', reject)
    })),
    // Reads before it listens: a child may be gone before anyone waits on it, and
    // an `'exit'` listener attached afterwards never fires. Node keeps the
    // outcome on the object, so that is read first and `'exit'` awaited only
    // while both halves are still `null`.
    childWait: child => io(async () => {
        const c = asChild(child)
        if (c.exitCode !== null || c.signalCode !== null) {
            return exitStatus(c.exitCode, c.signalCode)
        }
        const [code, signal] = await once(c, 'exit')
        return exitStatus(code, signal)
    }),
    createServer: async requestListener => {
        const answer = answerRequest(/** @type {Erl<NodeOp>} */ (requestListener))
        // **Nothing may escape this handler.** Node does not await the promise
        // an `async` request listener returns, so a throw inside one becomes an
        // unhandled rejection and ends the *process*: one request, and the
        // whole server is gone. A panic must not outlive the request that
        // caused it, so the answer is caught here and the fallback — itself
        // able to throw on a socket that has since died — is caught too.
        /** @type {_RequestListener} */
        const nodeRl = async (req, res) => {
            const r = await asyncTryCatch(() => answer(req, res))
            if (r[0] === 'error') { tryCatch(() => failSafe(res)) }
        }
        const server = createServer(nodeRl)
        // A `CONNECT` never reaches the listener: Node routes it to the
        // `connect` event, and with no handler there it drops the socket
        // without a byte of HTTP — checked on Linux with Node 22.22.2, where
        // `CONNECT localhost:18084 HTTP/1.1` closed the connection while a
        // `POST` to the same server was answered. A client that asked a
        // question deserves an answer, so the runner gives the one it can.
        //
        // `501`, not `405`. A `405` must carry `Allow` (RFC 9110 §15.5.6) and
        // only the listener knows what it allows, while `501` is exactly what
        // RFC 9110 §15.6.2 describes — a method the server cannot support for
        // any resource. That is true of *every* server this effect layer can
        // build: `RequestListener` maps a request frame to a response frame and
        // has no vocabulary for a tunnel, so no listener could answer a
        // `CONNECT` even if it were handed one.
        //
        // Answering here rather than passing it on follows the `500` above: the
        // runner answers on the listener's behalf exactly when the listener
        // structurally cannot. The `413` that used to stand beside it is gone —
        // a request body is a stream now, so there is no size a listener cannot
        // be handed.
        server.on('connect', (_, socket) => { tryCatch(() => socket.end(connectRefusal)) })
        return ok(/** @satisfies {EffectServer} */ (asNominal(server)))
    },
    // Binding is asynchronous, and its failure arrives as an `error` event
    // rather than a throw: answering `ok` the moment `listen` was *called*
    // reported a server that never started, and Node then killed the process
    // with an unhandled `EADDRINUSE` — after the program had already printed
    // the URL it was serving. So this settles on the outcome, not on the call.
    listen: (server, port, host) => io(() => new Promise((resolve, reject) => {
        const s = /** @type {_Server} */ (asBase(server))
        // An empty host is the trap this operation's required `host` argument
        // exists to close, so it is refused rather than forwarded. Node treats
        // `''` exactly as it treats an omitted argument and binds the
        // unspecified address — `0.0.0.0` on Linux with Node 22.22.2 and `::`
        // on Darwin with Node 23.11.0, a different address each and the same
        // mistake — which is how a missing configuration value publishes a
        // server on every interface while the program believes it stated an
        // address. A program that wants every interface says `'0.0.0.0'` or
        // `'::'` and means it.
        //
        // The error is Node's own code and message shape for an argument it
        // rejects, since a caller reading `IoError.code` should not have to
        // learn a second vocabulary for a refusal that is this runner's own.
        if (host === emptyHost) {
            reject(hostError(emptyHostCode, emptyHostMessage))
            return
        }
        // Each handler removes the other, so exactly one outcome is recorded and
        // neither is left attached. `once` only removes the handler that fired:
        // a failed bind used to leave its `listening` handler behind, and a
        // caller retrying after an `EADDRINUSE` accumulated one per attempt
        // until Node warned about the leak.
        /** @type {() => void} */
        const onListening = () => {
            // A later `error` event is not this effect's to answer, and a
            // handler still holding `reject` would swallow it into an
            // already-settled promise.
            s.removeListener('error', onError)
            resolve(undefined)
        }
        /** @type {(e: unknown) => void} */
        const onError = e => {
            s.removeListener('listening', onListening)
            reject(e)
        }
        s.once('error', onError)
        s.once('listening', onListening)
        // `listen` can also fail *synchronously* — an out-of-range port throws
        // `ERR_SOCKET_BAD_PORT`, an already-listening server throws too — and a
        // throw here would reject the promise past both handlers, leaving them
        // attached: 20 attempts, 20 stale `error` handlers, each holding a
        // `reject` that can never fire and would swallow a later error into an
        // already-settled promise. So the synchronous path cleans up after
        // itself, exactly as the two event paths do.
        const started = tryCatch(() => s.listen(port, host))
        if (started[0] === 'error') {
            s.removeListener('error', onError)
            s.removeListener('listening', onListening)
            reject(started[1])
        }
    })),
    forever: () => new Promise(() => {}),
    now: async () => ok(now()),
    homedir: () => io(async () => toPosix(os.homedir())),
    availableParallelism: () => io(async () => os.availableParallelism()),
    // `sandbox` and `catch` are every host's, and `randomInt` is the browser
    // page's too, so node spreads them rather than writing a second copy:
    // `../common/module.mjs`.
    ...commonOperationMap,
    ...randomIntOperationMap,
    ...taskOperationMap,
    await: async p => ok(await awaitPromise(p)),
    write: async (stream, data) => ok(await writeAll(streams[stream], fromVec(data))),
    read: async () => ok(await readStdinByte()),
    test: async (ctx, name, expectFailure, test) =>
        // The body's answer is `ok(undefined)` — a `Test` callback absorbs its
        // own failures by panicking, which is the only signal these frameworks
        // read — so it is awaited and discarded rather than returned.
        ok(await ctx.test(name, { expectFailure }, async t => { await runNodeEffect(test(t)) })),
})

/** @type {TestFn} */
const inlineTest = async (name, { expectFailure }, fn) => {
    if (expectFailure) {
        try { await fn(inlineContext) } catch { return }
        throw new Error(`expected to throw: ${name}`)
    } else {
        await fn(inlineContext)
    }
}

/** @type {TestContext} */
const inlineContext = { test: inlineTest }

/**
 * Bun's external registration adapter. Each ordinary registration executes its
 * nested tests inline, so ` ...` marks that one reported test may cover more
 * leaves. Expected-to-throw tests never produce nested tests and keep their name.
 *
 * Private linkage lets the co-located host proof's `inlineRegistrationNames`
 * observe the names handed to the registration callback, which the native
 * frameworks do not expose back through `TestContext`.
 *
 * @internal
 * @type {(register: (name: string, fn: () => Promise<void>) => Promise<void>) => TestContext}
 */
export const _wrapInlineTest = register => ({
    test: (name, opts, fn) => register(
        opts.expectFailure ? name : `${name} ...`,
        () => inlineTest(name, opts, fn)),
})

/**
 * Whether Bun is the runtime running this module, whose test runner is the one
 * that registers through {@link _wrapInlineTest}.
 *
 * @type {boolean}
 */
export const isBun = 'Bun' in globalThis

/** @type {NodeProgramOptions} */
const options = {
    args: process.argv.slice(2),
    env: process.env,
    std: { stdout: process.stdout, stderr: process.stderr },
    testContext: isBun ? _wrapInlineTest(registerTest) : { test: registerTest },
    // this file is `fjs/effects/node/module.mjs` of the package it runs from
    packageRoot: toPosix(fileURLToPath(new URL('../../..', import.meta.url))),
    engine: isBun ? 'bun' : 'Deno' in globalThis ? 'deno' : 'node',
}

/**
 * Runs a `NodeProgram` against the real Node globals and process arguments,
 * resolving to its exit code **without** terminating the process.
 *
 * Use this when the caller must stay alive afterwards — e.g. when proofs are
 * registered under an external test runner (Node `--test`, Bun, Deno) that owns
 * the process lifecycle. For a standalone CLI entry point that should exit with
 * the program's code, use {@link run} instead.
 * @type {(p: NodeProgram) => Promise<number>}
 */
export const runEffect = async program =>
    exitCode(await runNodeEffect(program(options)))

/**
 * CLI entry point: runs a `NodeProgram` via {@link runEffect}, then calls
 * `process.exit` with its exit code. The `Promise<never>` return type reflects
 * that control never returns to the caller — the process terminates.
 *
 * A `bin` script can simply
 * `import { run } from '.../fjs/effects/node/module.mjs'; await run(main)`.
 * @type {(p: NodeProgram) => Promise<never>}
 */
export const run = async p =>
    process.exit(await runEffect(p))
