/**
 * @import { Vec } from "../../types/bit_vec/types.ts"
 * @import { Access, IoChannel, IoError, IoResult, NodeOp, Parallel, Reach, ReadBytes, CreateExclusive, ReadFile, Rm, Stat, WriteBytes, WriteFile, WriteUtf8File, _ChunkSource, _Gate, _PumpStep } from "./types.ts"
 * @import { Result } from "../../types/result/types.ts"
 * @import { EffectList, Next } from "../list/types.ts"
 * @import { List } from "../../types/list/types.ts"
 * @import { Effect, OperationMap } from "../types.ts"
 * @import { MemOperationMap } from "../mock/types.ts"
 */

import { byteLength, empty, isVec, length, maxLengthBytes, msb, u8ArrayMsb, u8ListToVecMsb, uint, vec, vec8 } from "../../types/bit_vec/module.f.js"
import { utf8 } from "../../text/module.f.js"
import { utf8ToString } from "../../text/utf8/module.f.js"
import { asNominal } from "../../types/nominal/module.f.js"
import { match } from "../module.f.js"
import { mapStep, pureError, pureOk, step as ioStep } from "../module.f.js"
import {
    availableParallelism, capture, handleSource, isDirectory, notAFileMessage, open, parallel, reach, releaseHandle, requestBody,
    requestBodyOffsetMessage, writeBytes, writeExclusive,
} from "./module.f.js"
import { badPortCode, badPortMessage, both, carriesNoBody, declaredLength, doubledLengthMessage, errorMessage, errorSummary, exists, exitStep, fetch, framingHeaderMessage, headerValue, inflate, inflateTrailingMessage, invalidModuleSpecifier, ioError, lexicalFileModule, isNotFound, isPort, maxPort, mkdir, now, readdir, readFile, readUtf8File, refusalMessage, refusedStatus, responseGate, rm, runnerResponse, sandbox, unframedBodyMessage, writeFile, writeChunks, writeFiles, writeUtf8File, writeExclusiveUtf8File, _pieces, _vecList, rename, readBytes, randomInt, random256, writeFromStream, plainTextResponse, pumpCell, readWholeBytes, readChunks, windowRefusal, maxOffset, fileSizeRefusal } from "./module.f.js"
import { create as memCreate, read as memRead, write as memWrite } from "../memory/module.f.js"
import { empty as listEmpty, nonEmpty as listNonEmpty } from "../list/module.f.js"
import { emptyState, virtual, virtualAt } from "./virtual/module.f.js"
import { assert, assertEq, assertNotNullish, assertOk, assertStructurallySame, todo } from '../../asserts/module.f.js'
import { assertIoMessage } from '../testlib.f.js'
import { error, ok } from '../../types/result/module.f.js'
import { toArray } from '../../types/list/alt/module.f.js'
import { min } from '../../types/number/min/module.f.js'
import { run as mockRun } from '../mock/module.f.js'
import { generate } from '../../types/array/module.f.js'
import { nameOf } from '../../types/object/name/module.f.js'
import { entry } from '../../types/object/entry/module.f.js'

// Answers the one command the `map` proof below drives. Routing the loop
// through `match` keeps the `Pure`/`Do` layout out of this module: the map key
// is the command assertion, and `MatchResult` types the continuation.
/** @type {OperationMap<ReadFile, IoResult<Vec>>} */
const readHelloMap = {
    readFile: path => {
        assertEq(path, 'hello')
        return ok(vec8(0x15n))
    },
}

const readHello = match(readHelloMap)

/**
 * What `exists` answers when `access` answers `answer`, for a failure code
 * the virtual file system does not produce.
 *
 * @type {(answer: IoResult<void>) => Result<boolean, IoChannel>}
 */
const existsWhen = answer => {
    /** @type {MemOperationMap<Access, null>} */
    const map = { access: () => state => [state, answer] }
    return mockRun(map)(null)(exists('a'))[1]
}

/** The answers of three tasks from a host that answers the question for them so, of `parallel` and then of `reach`.
 * @type {(answer: IoResult<readonly any[] | null>) => readonly [IoResult<readonly number[]>, IoResult<readonly (string | undefined)[]>]}
 */
const tasksWhen = answer => {
    /** @type {MemOperationMap<Parallel | Reach, null>} */
    const map = { parallel: () => state => [state, answer], reach: () => state => [state, answer] }
    const run = mockRun(map)(null)
    return [run(parallel(k => k * k, 3))[1], run(reach(k => [`t${k}`, [2]], [0], 3))[1]]
}

/** `n` zero bytes as a `Vec`.
 * @type {(n: number) => Vec} */
const bytes = n => u8ListToVecMsb(generate(n, () => 0))

/** Runs an effect against the empty virtual file system.
 * @type {<T>(e: Effect<NodeOp, T, IoChannel>) => readonly [unknown, Result<T, IoChannel>]} */
const run = e => virtual(emptyState)(e)

/**
 * Pulls a whole stream, answering the byte length of every cell in order — or
 * the channel error that ended it.
 *
 * **Pulling is the point.** An `EffectList` cell is an effect, so a stream that
 * fails on its SECOND cell answers `ok` when only the first is taken: the
 * failure lives in a tail nobody pulled. A leaf that stopped at the first cell
 * would pass whether or not the loop refused, which is how the short-read leaf
 * below first passed against an implementation that was in fact correct.
 *
 * @type {(source: _ChunkSource<NodeOp>, bound: number | null) => Result<readonly number[], IoChannel>}
 */
const drain = (source, bound) => {
    /** @type {(l: any, acc: readonly number[]) => any} */
    const loop = (l, acc) => ioStep(l, cell => cell === undefined
        ? pureOk(acc)
        : loop(cell.tail, [...acc, Number(byteLength(cell.first))]))
    return run(loop(readChunks(source, bound), []))[1]
}

/** The cell lengths of a stream that must not fail.
 * @type {(source: _ChunkSource<NodeOp>, bound: number | null) => readonly number[]} */
const lengths = (source, bound) => {
    const r = drain(source, bound)
    assert(r[0] === 'ok', r)
    return r[1]
}


/** One `randomInt` draw as a `Vec`: 32 bits. */
const vec32 = vec(32n)

export const proof = {
    tasks: {
        // a host that leaves the tasks to the program
        computedHere: () => assertStructurallySame(tasksWhen(ok(null)), [ok([0, 1, 4]), ok(['t0', undefined, 't2'])]),
        computedByHost: () => assertStructurallySame(tasksWhen(ok(['a'])), [ok(['a']), ok(['a'])]),
        // no task, which is an answer and not `null`
        none: () => assertStructurallySame(tasksWhen(ok([])), [ok([]), ok([])]),
        failed: () => {
            const e = error(ioError({ code: 'EIO', message: 'no process' }))
            assertStructurallySame(tasksWhen(e), [e, e])
        },
    },
    availableParallelismIsUnavailableInVirtualRunner: () => {
        const [, result] = virtual(emptyState)(availableParallelism())
        assertStructurallySame(result, error(['notImplemented', 'availableParallelism']))
    },
    captureIsUnavailableInVirtualRunner: () => {
        const [, result] = virtual(emptyState)(capture('node', ['--version']))
        assertStructurallySame(result, error(['notImplemented', 'capture']))
    },
    directoryFailure: () => {
        assert(isDirectory(ioError({ code: 'EISDIR', message: 'directory' })))
        assert(!isDirectory(ioError({ code: 'ENOENT', message: 'missing' })))
        assert(!isDirectory(['notImplemented', 'readFile']))
    },
    refusedWritesLeaveFilesUntouched: () => {
        const initial = /** @type {const} */ ({ file: [utf8('unchanged')] })
        const [exclusive, refused] = virtualAt(initial)(writeExclusive('new', [vec(1n)(1n)]))
        assert(refused[0] === 'error')
        assertIoMessage(refused[1], 'invalid buffer size')
        assertStructurallySame(exclusive.root, initial)
        for (const [offset, message] of /** @type {const} */ ([
            [-1, 'Offset -1 is negative'],
            [maxOffset, `Write of 2 bytes at offset ${maxOffset} exceeds maximum allowed offset of ${maxOffset}`],
        ])) {
            const [state, result] = virtualAt(initial)(writeBytes('file', offset, utf8('ab')))
            assert(result[0] === 'error')
            assertIoMessage(result[1], message)
            assertStructurallySame(state.root, initial)
        }
    },
    openFileSourceAndRelease: () => {
        const [opened, result] = virtualAt({ file: [utf8('abc')] })(open('file'))
        const handle = assertOk(result)
        const [read, bytes] = virtual(opened)(handleSource(handle)(1, 1))
        assertEq(utf8ToString(assertOk(bytes)), 'b')
        const [closed, released] = virtual(read)(releaseHandle(handle))
        assertEq(assertOk(released), null)
        assertEq(closed.handles.length, 0)
        // A failed close also completes cleanup without replacing its result.
        assertEq(assertOk(virtual(closed)(releaseHandle(handle))[1]), null)
    },
    requestStream: () => {
        const body = requestBody(asNominal(0))
        const [firstState, first] = virtual({ ...emptyState, bodies: [{ rest: [utf8('ab'), utf8('c')], offset: 0 }] })(body)
        const one = assertOk(first)
        assert(one !== undefined)
        assertEq(utf8ToString(one.first), 'ab')
        const [secondState, second] = virtual(firstState)(one.tail)
        const two = assertOk(second)
        assert(two !== undefined)
        assertEq(utf8ToString(two.first), 'c')
        const [endState, end] = virtual(secondState)(two.tail)
        assertEq(assertOk(end), undefined)
        assertEq(endState.bodies[0].offset, 3)
        assertEq(requestBodyOffsetMessage(0, 3), 'request body is at 3, not 0')
        assertEq(notAFileMessage('dir/device'), 'dir/device is not a regular file')
    },
    isPort: {
        // Both ends are ports: `0` asks for an ephemeral one.
        inRange: () => {
            assert(isPort(0))
            assert(isPort(-0))
            assert(isPort(8_080))
            assert(isPort(maxPort))
        },
        outOfRange: () => {
            assert(!isPort(-1))
            assert(!isPort(maxPort + 1))
        },
        notInteger: () => {
            assert(!isPort(1.5))
            assert(!isPort(NaN))
            assert(!isPort(Infinity))
        },
    },
    // Node's own words, byte-for-byte, as the virtual runner reports them.
    badPort: () => {
        assertEq(badPortCode, 'ERR_SOCKET_BAD_PORT')
        assertEq(badPortMessage(-1), 'options.port should be >= 0 and < 65536. Received type number (-1).')
        assertEq(badPortMessage(NaN), 'options.port should be >= 0 and < 65536. Received type number (NaN).')
    },
    // A root name is its own path; an import resolves against its importer;
    // the identity is the path normalized.
    lexicalFileModule: () => {
        assertStructurallySame(lexicalFileModule('./dir/../main.mjs', null), ok({ id: 'main.mjs', path: './dir/../main.mjs' }))
        assertStructurallySame(lexicalFileModule('../lib/dep.mjs', 'app/main.mjs'), ok({ id: 'lib/dep.mjs', path: 'lib/dep.mjs' }))
        assertStructurallySame(lexicalFileModule('./bad%', 'main.mjs'), error(invalidModuleSpecifier))
        assertEq(invalidModuleSpecifier, 'invalid module specifier')
    },
    isNotFound: {
        enoent: () => {
            assert(isNotFound(ioError({ code: 'ENOENT', message: 'no such file or directory' })))
        },
        otherCode: () => {
            assert(!isNotFound(ioError({ code: 'EACCES', message: 'permission denied' })))
        },
        // A runner that cannot perform the operation has not looked for the
        // path at all, so a missing handler is never "not found".
        notImplemented: () => {
            assert(!isNotFound(['notImplemented', 'readFile']))
        },
    },
    errorMessage: {
        io: () => {
            assertEq(errorMessage(ioError({ message: 'disk full' })), 'disk full')
        },
        notImplemented: () => {
            assertEq(errorMessage(['notImplemented', 'readFile']), 'operation not implemented: readFile')
        },
    },
    errorSummary: {
        // The distinction that matters: `errorMessage` hands back the host's
        // words, which is where the path lives; `errorSummary` never does.
        io: () => {
            assertEq(errorSummary(ioError({ code: 'ENOENT', message: "no such file or directory, scandir '/home/u/.cas'" })), 'io error: ENOENT')
        },
        ioWithoutCode: () => {
            assertEq(errorSummary(ioError({ message: "cannot read '/home/u/.cas'" })), 'io error')
        },
        notImplemented: () => {
            assertEq(errorSummary(['notImplemented', 'readdir']), 'operation not implemented: readdir')
        },
    },
    exitStep: {
        // The exit-code policy a `NodeProgram` ends with: success is `0`...
        ok: () => {
            const [state, code] = virtual(emptyState)(exitStep(writeFile('hello', vec8(0x2An))))
            assertEq(code[0], 'ok')
            assertEq(code[1], 0)
            assertEq(state.stderr, '')
        },
        // ...and a failure is reported on `stderr` and exits `1`.
        // ...and the code is `[1]` either way, which is what lets a runner
        // read it without asking which branch it came from.
        error: () => {
            const [state, code] = virtual(emptyState)(exitStep(readFile('missing')))
            assertEq(code[0], 'error')
            assertEq(code[1], 1)
            assertEq(state.stderr, 'no such file or directory\n')
        },
    },
    map: () => {
        const e = mapStep(readFile('hello'), v => uint(v) * 2n)
        //
        let r = readHello(e)
        while (r[0] === 'cont') {
            r = readHello(r[2](r[1]))
        }
        // `done` carries the whole `Result`: an interpreter never separates the
        // channels, so the projection's value is inside the `ok`.
        assertEq(r[1][1], 0x2An)
    },
    fetch: () => {
        const [_, [t, result]] = virtual({
            ...emptyState,
            internet: {
                'https://example.com/data': vec8(0x2An),
            },
        })(fetch('https://example.com/data'))
        assert(t !== 'error', result)
        assert(isVec(result), result)
        assertEq(uint(result), 0x2An, result)
    },
    // The virtual runner has no inflater, and says so through the channel
    // rather than by guessing: a program that needs one gets its control back.
    inflate: () => {
        const [_, [t, result]] = virtual(emptyState)(inflate(vec8(0x78n)))
        assertEq(t, 'error')
        assertStructurallySame(result, ['notImplemented', 'inflate'])
        assertEq(inflateTrailingMessage(3), '3 bytes after the end of the zlib stream')
        // A `Vec` that is not whole bytes is refused before any runner is
        // asked: the virtual one, which would have said `notImplemented`,
        // never sees it.
        const [__, [tu, unaligned]] = virtual(emptyState)(inflate(vec(4n)(0b1010n)))
        assert(tu === 'error', unaligned)
        assertIoMessage(unaligned, 'invalid buffer size')
    },
    mkdir: {
        one: () => {
            const [state, [t, result]] = virtual(emptyState)(mkdir('a'))
            assert(t !== 'error', result)
            const a = state.root.a
            assert(!(a === undefined || a instanceof Array), a)
        },
        rec: () => {
            const [state, [t, result]] = virtual(emptyState)(
                mkdir('tmp/cache', { recursive: true })
            )
            assert(t === 'ok', result)
            const tmp = state.root.tmp
            // `instanceof Array`, not `Array.isArray`: only the former's negative
            // branch removes a `readonly` array from a union, so only it narrows
            // `_Entity` to `Dir`.
            assert(!(typeof tmp !== 'object' || tmp instanceof Array), state.root)
            const cache = tmp.cache
            assert(!(typeof cache !== 'object' || cache instanceof Array), tmp)
        },
        nonRec: () => {
            const [state, [t, result]] = virtual(emptyState)(
                mkdir('tmp/cache')
            )
            assert(t === 'error', result)
            assertEq(state.root.tmp, undefined)
        }
    },
    readFile: {
        one: () => {
            const [state, [t, result]] = virtualAt({
                hello: [vec8(0x2An)],
            })(readFile('hello'))
            assert(t !== 'error', result)
            assert(isVec(result), result)
            assertEq(uint(result), 0x2An, result)
            assert(state.root.hello !== undefined, state.root)
        },
        nested: () => {
            const [_, [tag, result]] = virtualAt({ tmp: { cache: [vec8(0x15n)] } })(readFile('tmp/cache'))
            assert(tag !== 'error', result)
            assertEq(uint(result), 0x15n, result)
        },
        noSuchFile: () => {
            const [_, [t, result]] = virtual(emptyState)(readFile('hello'))
            assert(t === 'error', result)
        },
        nestedPath: () => {
            const [_, [t, result]] = virtual(emptyState)(readFile('tmp/cache'))
            assert(t === 'error', result)
            assert(result[0] === 'ioError', result)
            assertEq(result[1].code, 'ENOENT', result)
        },
        withinLimit: () => {
            // Test with a small file well within the 131,072 byte limit
            const [_, [t, result]] = virtualAt({
                smallFile: [vec8(0x2An)],
            })(readFile('smallFile'))
            assert(t !== 'error', result)
            assert(isVec(result), result)
        }
    },
    readUtf8File: {
        ok: () => {
            const [_, [t, result]] = virtualAt({ hello: [utf8('Hello, world!')] })(readUtf8File('hello'))
            assert(t === 'ok', result)
            assertEq(result, 'Hello, world!')
        },
        noSuchFile: () => {
            const [_, [t, result]] = virtual(emptyState)(readUtf8File('hello'))
            assert(t === 'error', result)
        },
    },
    readdir: {
        one: () => {
            const [_, [t, result]] = virtualAt({
                file: [vec8(0x2An)],
                dir: {
                    a: [empty]
                },
            })(readdir('', { recursive: true }))
            assert(t === 'ok', result)
            const file = result.find(x => nameOf(x) === 'file')
            assert(file !== undefined && file.parentPath === '' && file.isFile, `file: ${file}`)
            const dirA = result.find(x => nameOf(x) === 'a')
            assert(dirA !== undefined && dirA.parentPath === '/dir', `dirA: ${dirA?.parentPath}`)
        },
        nonRecursive: () => {
            const [_, [t, result]] = virtualAt({
                file: [vec8(0x2An)],
                dir: {
                    a: [empty]
                },
            })(readdir('', { }))
            assert(t === 'ok', result)
            assertEq(result.length, 2, result)
            assertNotNullish(result.find(x => nameOf(x) === 'file'))
            assertNotNullish(result.find(x => nameOf(x) === 'dir'))
        },
        nested: () => {
            const [_, [t, result]] = virtualAt({ tmp: { cache: [vec8(0x15n)] } })(readdir('tmp', { recursive: true }))
            assert(t === 'ok', result)
            assertEq(result.length, 1, result)
            const [r0] = result
            assertEq(nameOf(r0), 'cache', r0)
            assertEq(r0.parentPath, 'tmp', r0)
        },
        noSuchDir: () => {
            const [_, [t, result]] = virtual(emptyState)(readdir('tmp', { recursive: true }))
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid path')
        },
    },
    writeFile: {
        one: () => {
            const [state, [t, result]] = virtual(emptyState)(
                writeFile('hello', vec8(0x2An))
            )
            assert(t === 'ok', result)
            const file = state.root.hello
            assert(file instanceof Array, file)
            assertEq(uint(file[0]), 0x2An, file)
        },
        overwrite: () => {
            const [state, [t, result]] = virtualAt({
                hello: [vec8(0x15n)],
            })(
                writeFile('hello', vec8(0x2An))
            )
            assert(t === 'ok', result)
            const file = state.root.hello
            assert(file instanceof Array, file)
            assertEq(uint(file[0]), 0x2An, file)
        },
        nestedPath: () => {
            const [state, [t, result]] = virtual(emptyState)(
                writeFile('tmp/cache', vec8(0x2An))
            )
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid file')
            assertEq(state.root.tmp, undefined, state.root)
        },
        directory: () => {
            const [state, [t, result]] = virtualAt({
                tmp: {},
            })(
                writeFile('tmp', vec8(0x2An))
            )
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid file')
            const tmp = state.root.tmp
            assert(!(tmp === undefined || tmp instanceof Array), tmp)
        },
        // A `Vec` that is not whole bytes is refused before any runner is
        // asked: the node one would pad the last byte and write a byte the
        // caller never gave, and this one would store what no file can hold.
        // The file it would have replaced is left as it was.
        notWholeBytes: () => {
            const root = { hello: [vec8(0x15n)] }
            const [state, [t, result]] = virtualAt(root)(
                writeFile('hello', vec(4n)(0b1010n))
            )
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid buffer size')
            assertStructurallySame(state.root, root)
        },
    },
    // `readWhole`'s chunks written back are the same file, and no chunks is
    // an empty one.
    writeChunks: {
        several: () => {
            const chunks = [utf8('a'.repeat(Number(maxLengthBytes))), utf8('b')]
            const [state, [t, result]] = virtual(emptyState)(writeChunks('f', chunks))
            assert(t === 'ok', result)
            const file = state.root.f
            assert(file instanceof Array, file)
            assertEq(file.map(utf8ToString).join(''), `${'a'.repeat(Number(maxLengthBytes))}b`)
        },
        none: () => {
            const [state, [t, result]] = virtual(emptyState)(writeChunks('f', []))
            assert(t === 'ok', result)
            const file = state.root.f
            assert(file instanceof Array, file)
            assertEq(file.map(utf8ToString).join(''), '')
        },
    },
    writeUtf8File: {
        small: () => {
            const [state, [t, result]] = virtual(emptyState)(
                writeUtf8File('hello', 'Hello, world!')
            )
            assert(t === 'ok', result)
            const file = state.root.hello
            assert(file instanceof Array, file)
            assertEq(utf8ToString(file[0]), 'Hello, world!', file)
        },
        // A text of a `Vec`'s size or less is one chunk, a text past it several,
        // each a `Vec`, and the file reads back as the whole text.
        large: () => {
            const text = 'a'.repeat(Number(maxLengthBytes) + 7)
            const [state, [t, result]] = virtual(emptyState)(writeUtf8File('big', text))
            assert(t === 'ok', result)
            const file = entry(state.root, 'big')
            assert(file instanceof Array, file)
            assert(file.length > 1, file.length)
            assert(file.every(v => byteLength(v) <= maxLengthBytes))
            assertEq(file.map(utf8ToString).join(''), text)
        },
        // Three bytes to a code unit is the widest a piece can be.
        wide: () => {
            const text = '\u20ac'.repeat(Number(maxLengthBytes))
            const [state, [t, result]] = virtual(emptyState)(writeUtf8File('wide', text))
            assert(t === 'ok', result)
            const file = state.root.wide
            assert(file instanceof Array, file)
            assert(file.every(v => byteLength(v) <= maxLengthBytes))
            assertEq(file.map(utf8ToString).join(''), text)
        },
        // A surrogate pair across where a piece would end stays whole: each chunk
        // decodes alone, and none holds half a pair. Three-byte characters make
        // the text past one `Vec`, so it is cut at all.
        pair: () => {
            const unit = Math.floor(Number(maxLengthBytes) / 3) - 1
            const text = `${'\u20ac'.repeat(unit - 1)}\u{1F600}${'\u20ac'.repeat(unit * 2)}`
            const [state, [t, result]] = virtual(emptyState)(writeUtf8File('pair', text))
            assert(t === 'ok', result)
            const file = state.root.pair
            assert(file instanceof Array, file)
            assertEq(file.map(utf8ToString).join(''), text)
            assertEq(utf8ToString(file[0]).length, unit - 1)
        },
        // A text whose UTF-8 is exactly a `Vec` is one chunk, however many code
        // units it has; one byte more is cut into pieces.
        exact: () => {
            const [state, [t, result]] = virtual(emptyState)(
                writeUtf8File('exact', 'a'.repeat(Number(maxLengthBytes))))
            assert(t === 'ok', result)
            const file = state.root.exact
            assert(file instanceof Array, file)
            assertEq(file.length, 1)
            const [more, [t2]] = virtual(emptyState)(
                writeUtf8File('more', 'a'.repeat(Number(maxLengthBytes) + 1)))
            assert(t2 === 'ok')
            const chunks = more.root.more
            assert(chunks instanceof Array, chunks)
            assert(chunks.length > 1, chunks.length)
            assertEq(chunks.map(utf8ToString).join(''), 'a'.repeat(Number(maxLengthBytes) + 1))
        },
        // An unpaired surrogate is U+FFFD in the file, in a text of one chunk and
        // in one of several, and a null character is itself.
        unpaired: () => {
            const long = 'a'.repeat(Number(maxLengthBytes))
            for (const pad of /** @type {const} */ (['', long])) {
                const [state, [t, result]] = virtual(emptyState)(writeUtf8File('f', `${pad}\ud800-\udc00\u0000`))
                assert(t === 'ok', result)
                const file = state.root.f
                assert(file instanceof Array, file)
                assertEq(file.map(utf8ToString).join(''), `${pad}\ufffd-\ufffd\u0000`)
            }
        },
        // One operation, whatever the text's length.
        oneOperation: () => {
            /** @type {MemOperationMap<WriteUtf8File, readonly number[]>} */
            const operations = {
                writeUtf8File: (_, text) => lengths => [[...lengths, text.length], ok(undefined)],
            }
            const [lengths, result] = mockRun(operations)([])(writeUtf8File('big', 'a'.repeat(500_000)))
            assertEq(result[0], 'ok')
            assertStructurallySame(lengths, [500_000])
        },
        // Pieces are made by index: a text cut at one unit is as many pieces as
        // it has units, 200,000 of them, with no recursion to overflow, a pair
        // never split, and the pieces rejoining to the text.
        pieces: () => {
            const text = `${'ab'.repeat(50000)}\u{1F600}${'\u20ac'.repeat(49999)}`
            const parts = _pieces(1)(text)
            assertEq(parts.join(''), text)
            assert(parts.length > 100_000, parts.length)
            assert(parts.every(p => p.length <= 2))
            assert(parts.every(p => utf8(p) !== null))
            assertStructurallySame(_pieces(5)(''), [''])
            assertStructurallySame(_pieces(5)('abc'), ['abc'])
            assertStructurallySame(_pieces(NaN)('abc'), [])
            assertStructurallySame(_pieces(0)(''), [])
        },
        // The list is walked in constant stack: 200,000 cells through the
        // stream writer, against a host that only counts what it is given (the
        // virtual file system appends by copying, which is no place to measure).
        // The count is the state the mock runner threads through the writes.
        longList: () => {
            /** @type {MemOperationMap<CreateExclusive | WriteBytes | Rm, number>} */
            const operations = {
                createExclusive: () => written => [written, ok(undefined)],
                writeBytes: () => written => [written + 1, ok(undefined)],
                rm: () => written => [written, ok(undefined)],
            }
            const vs = generate(200_000, () => vec8(0x2An))
            const [written, result] = mockRun(operations)(0)(writeFromStream('long', _vecList(vs, 0)))
            assertEq(result[0], 'ok')
            assertEq(written, 200_000)
        },
    },
    writeFiles: {
        // Each file after its directory: a nested one, one a file before made,
        // and `.` for a bare name.
        several: () => {
            /** @type {readonly (readonly [string, string])[]} */
            const files = [['a/b/x.txt', 'x'], ['a/b/y.txt', 'y'], ['z.txt', 'z']]
            const [state, [t, result]] = virtual(emptyState)(writeFiles(files))
            assert(t === 'ok', result)
            for (const [path, text] of files) {
                const [, read] = virtual(state)(readUtf8File(path))
                assertStructurallySame(read, ok(text))
            }
        },
        none: () => {
            const [state, [t, result]] = virtual(emptyState)(writeFiles([]))
            assert(t === 'ok', result)
            assertStructurallySame(state.root, emptyState.root)
        },
        // The first failure is the answer, and nothing after it is written:
        // here a directory that is a file.
        stops: () => {
            const root = { a: [utf8('file')] }
            const [state, [t, result]] = virtualAt(root)(
                writeFiles([['a/x.txt', 'x'], ['b.txt', 'b']]))
            assert(t === 'error', result)
            assertStructurallySame(state.root, root)
        },
    },
    // The text form of `writeExclusive`: a free name is created holding the
    // text's UTF-8 bytes, and a taken one is refused with the bytes already
    // there kept.
    writeExclusiveUtf8File: () => {
        const [made, [t, result]] = virtual(emptyState)(writeExclusiveUtf8File('x.lock', 'Hello, world!'))
        assert(t === 'ok', result)
        const file = made.root['x.lock']
        assert(file instanceof Array, file)
        assertEq(utf8ToString(file[0]), 'Hello, world!')
        const [again, [t2, taken]] = virtual(made)(writeExclusiveUtf8File('x.lock', 'other'))
        assert(t2 === 'error', taken)
        assertStructurallySame(again.root, made.root)
    },
    rm: {
        one: () => {
            const [state, [t, result]] = virtualAt({ hello: [vec8(0x2An)] })(rm('hello'))
            assert(t === 'ok', result)
            assertEq(state.root.hello, undefined, state.root)
        },
        nested: () => {
            const [state, [t, result]] = virtualAt({ tmp: { cache: [vec8(0x15n)] } })(rm('tmp/cache'))
            assert(t === 'ok', result)
            const tmp = state.root.tmp
            assert(!(typeof tmp !== 'object' || tmp instanceof Array), state.root)
            assertEq(tmp.cache, undefined, tmp)
        },
        // `ENOENT`, as node answers and as `stat`, `readFile` and `access` here
        // already did — it used to be a message of its own with no code, so
        // `isNotFound` could not recognise it.
        noSuchFile: () => {
            const [_, [t, result]] = virtual(emptyState)(rm('hello'))
            assert(t === 'error', result)
            assert(isNotFound(result), result)
        },
        isDirectory: () => {
            const [state, [t, result]] = virtualAt({ tmp: {} })(rm('tmp'))
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid path')
            assert(state.root.tmp !== undefined, state.root)
        },
    },
    both: () => {
        const [_, both2] = virtualAt({
            a: [vec8(0x2An)],
            b: [vec8(0x15n)],
        })(both(readFile('a'))(readFile('b')))
        assert(both2[0] === 'ok', both2)
        const results = both2[1]
        assert(results[0][0] === 'ok', results[0])
        assert(results[1][0] === 'ok', results[1])
        assertEq(uint(results[0][1]), 0x2An, results[0][1])
        assertEq(uint(results[1][1]), 0x15n, results[1][1])
    },
    now: () => {
        const [_, result] = virtual({ ...emptyState, epochNs: 1_000_000 })(now())
        assertEq(assertOk(result), 1_000_000)
    },
    sandbox: {
        // Virtual `sandbox` is now a pass-through: the function is expected
        // to return a `SandboxResult` directly. Fixtures dictate the result
        // (and `duration`) instead of the runner measuring.
        ok: () => {
            const [_, sandboxed] = virtual(emptyState)(
                sandbox(() => ({ result: ['ok', 42], duration: 0 })))
            // Two `Result`s, one inside the other on purpose: the outer one is
            // the operation's own status, the inner one is the sandboxed
            // function's outcome — returned data, not effect status.
            assert(sandboxed[0] === 'ok', sandboxed)
            const { result, duration } = sandboxed[1]
            assert(result[0] === 'ok', result)
            assertEq(result[1], 42)
            assertEq(duration, 0)
        },
        error: () => {
            const err = ioError({ message: 'fail' })
            const [_, sandboxed] = virtual(emptyState)(
                sandbox(() => ({ result: ['error', err], duration: 0 })))
            assert(sandboxed[0] === 'ok', sandboxed)
            const { result } = sandboxed[1]
            assert(result[0] === 'error', result)
            assertEq(result[1], err)
        },
    },
    memory: {
        createAndRead: () => {
            const effect = ioStep(memCreate(42), key => memRead(key))
            const [_, value] = virtual(emptyState)(effect)
            assertEq(assertOk(value), 42)
        },
        createAndWrite: () => {
            const effect = ioStep(
                    memCreate(1),
                    key => ioStep(
                        memWrite(key, 99),
                        () => memRead(key)))
            const [_, value] = virtual(emptyState)(effect)
            assertEq(assertOk(value), 99)
        },
    },
    rename: {
        fileOverFile: () => {
            const [state, [t, result]] = virtualAt({ src: [vec8(0x2An)], dst: [vec8(0x15n)] })(rename('src', 'dst'))
            assert(t === 'ok', result)
            assertEq(state.root.src, undefined, state.root)
            assert(state.root.dst instanceof Array, state.root)
            assertEq(uint(state.root.dst[0]), 0x2An, state.root)
        },
        nestedRename: () => {
            const [state, [t, result]] = virtualAt({ tmp: { src: [vec8(0x2An)] } })(rename('tmp/src', 'tmp/dst'))
            assert(t === 'ok', result)
            const tmp = state.root.tmp
            assert(!(typeof tmp !== 'object' || tmp instanceof Array), state.root)
            assertEq(tmp.src, undefined, tmp)
        },
        dirOverFile: () => {
            const [state, [t, result]] = virtualAt({ src: {}, dst: [vec8(0x15n)] })(rename('src', 'dst'))
            assert(t === 'error', result)
            assert(state.root.dst instanceof Array, state.root)
        },
        missingSource: () => {
            const [_, [t, result]] = virtual(emptyState)(rename('missing', 'dst'))
            assert(t === 'error', result)
        },
    },
    readBytes: {
        simple: () => {
            const [_, [t, result]] = virtualAt({ file: [vec8(0xABn)] })(readBytes('file', 0, 1))
            assert(t === 'ok', result)
            assert(isVec(result), result)
        },
        withOffset: () => {
            const [_, [t, result]] = virtualAt({ file: [vec8(0xABn), vec8(0xCDn)] })(readBytes('file', 1, 1))
            assert(t === 'ok', result)
            assert(isVec(result), result)
        },
        oversizeChunk: () => {
            const [_, [t, result]] = virtualAt({ file: [vec8(0x2An)] })(readBytes('file', 0, Number(2n ** 32n)))
            assert(t === 'error', result)
        },
        missingFile: () => {
            const [_, [t, result]] = virtual(emptyState)(readBytes('missing', 0, 4))
            assert(t === 'error', result)
        },
    },
    // **Which pair of numbers is a window at all**, asked here because both
    // runners ask it: the node one before it allocates a buffer, the virtual one
    // before it walks the chunks. Four bounds and two runners is eight places a
    // bound could have been spelled differently, so the words are asserted and not
    // only the refusal.
    windowRefusal: {
        // A window a host will read.
        accepted: () => {
            assertEq(windowRefusal(0, 0), null)
            assertEq(windowRefusal(0, 1), null)
            assertEq(windowRefusal(7, Number(maxLengthBytes)), null)
            // The largest offset Node takes, inclusive: measured on Darwin with
            // Node 23.11.0, a `read` at this position answers nought bytes for a
            // short file and one byte further fails `ERR_OUT_OF_RANGE`.
            assertEq(windowRefusal(maxOffset, 1), null)
        },
        // **The two Node answers silently.** `Buffer.alloc` truncates a fractional
        // size rather than refusing it — measured on Node 23.11.0,
        // `Buffer.alloc(1.5)` is one byte long and `Buffer.alloc(0.5)` is none — so
        // a runner that allocated first would read one byte for a size of `1.5`
        // and say nothing about the half it dropped, while the other refused.
        fractional: () => {
            assertEq(windowRefusal(1.5, 1), 'Offset 1.5 is not an integer')
            assertEq(windowRefusal(0, 1.5), 'Chunk size 1.5 is not an integer')
            assertEq(windowRefusal(0, 0.5), 'Chunk size 0.5 is not an integer')
            // NaN and infinity are also refused by `isInteger`.
            assertEq(windowRefusal(NaN, 1), 'Offset NaN is not an integer')
            assertEq(windowRefusal(Infinity, 1), 'Offset Infinity is not an integer')
            assertEq(windowRefusal(0, NaN), 'Chunk size NaN is not an integer')
        },
        negative: () => {
            assertEq(windowRefusal(-1, 1), 'Offset -1 is negative')
            assertEq(windowRefusal(0, -1), 'Chunk size -1 is negative')
        },
        // **Past the largest byte a position may name**, which is Node's limit and
        // not a choice: `read` at `maxOffset + 1` fails `ERR_OUT_OF_RANGE` —
        // `must be >= -1 && <= 9007199254740991` — where an integer that large is
        // otherwise an ordinary end-of-file read. A runner answering the plausible
        // empty read for it hands a caller a branch the host never takes.
        unsafeOffset: () => {
            assertEq(
                windowRefusal(maxOffset + 1, 1),
                `Offset ${maxOffset + 1} exceeds maximum allowed offset of ${maxOffset}`)
            assertEq(
                windowRefusal(2 ** 60, 1),
                `Offset ${2 ** 60} exceeds maximum allowed offset of ${maxOffset}`)
        },
        oversizeChunk: () => {
            const over = Number(maxLengthBytes) + 1
            assertEq(
                windowRefusal(0, over),
                `Chunk size ${over} exceeds maximum allowed size of ${maxLengthBytes} bytes`)
        },
        // The order the bounds are asked in, because a value breaks two of them at
        // once and the answer says which was asked first.
        order: () => {
            // Not an integer before negative: `-1.5` is both.
            assertEq(windowRefusal(-1.5, 1), 'Offset -1.5 is not an integer')
            assertEq(windowRefusal(0, -1.5), 'Chunk size -1.5 is not an integer')
            // Every bound of the offset before any of the size, so one call
            // reports one thing, and the offset's words are the ones a write's
            // offset is refused with too.
            assertEq(windowRefusal(-1, -1), 'Offset -1 is negative')
            assertEq(windowRefusal(1.5, 1.5), 'Offset 1.5 is not an integer')
            assertEq(windowRefusal(-1, 1.5), 'Offset -1 is negative')
            // Negative before too-large, and the offset's bound before the size's.
            assertEq(
                windowRefusal(maxOffset + 1, Number(maxLengthBytes) + 1),
                `Offset ${maxOffset + 1} exceeds maximum allowed offset of ${maxOffset}`)
        },
    },
    // `readFile`'s limit, asked by both runners with the size their `stat`
    // reports, so the words are asserted and not only the refusal.
    fileSizeRefusal: {
        // The limit is inclusive: a file of exactly the limit is read whole.
        atLimit: () => {
            assertEq(fileSizeRefusal('a', 0), null)
            assertEq(fileSizeRefusal('a', Number(maxLengthBytes)), null)
        },
        // One byte over is refused, and the message names the size and the path.
        overLimit: () => {
            const over = Number(maxLengthBytes) + 1
            assertEq(
                fileSizeRefusal('a/b/big', over),
                `File size ${over} exceeds maximum allowed size of ${maxLengthBytes} bytes: 'a/b/big'`)
        },
    },
    readWholeBytes: {
        // A file of one chunk and a file of more read the same, and the chunks
        // come back joined into one byte list. The virtual filesystem holds a
        // file as its chunks already, so this is the shape a real open answers.
        whole: () => {
            for (const chunks of [
                /** @type {readonly Vec[]} */ ([]),
                [vec8(0x2An)],
                [vec8(0x01n), vec8(0x02n)],
                [u8ListToVecMsb([1, 2, 3]), u8ListToVecMsb([4, 5])],
            ]) {
                const [, [t, result]] = virtualAt({ file: chunks })(
                    readWholeBytes('file'))
                assert(t === 'ok', result)
                assertStructurallySame(
                    toArray(/** @type {List<number>} */ (result)),
                    chunks.flatMap(v => u8ArrayMsb(v)))
            }
        },
        // A whole file is not bounded by a `Vec`, which is the reason the
        // operation answers chunks: `readFile` refuses the same fixture.
        pastTheVecCap: () => {
            const big = generate(3, () => u8ListToVecMsb(generate(Number(maxLengthBytes), i => i % 251)))
            const root = { file: big }
            const [, [t, result]] = virtualAt(root)(readWholeBytes('file'))
            assert(t === 'ok', result)
            assertEq(toArray(/** @type {List<number>} */ (result)).length, Number(maxLengthBytes) * 3)
            // and the bounded read of the same file refuses
            const [, [rt]] = virtualAt(root)(readFile('file'))
            assertEq(rt, 'error')
        },
        // A path that is not there is the channel's, as every other read is.
        missingFile: () => {
            const [, [t]] = virtual(emptyState)(readWholeBytes('missing'))
            assertEq(t, 'error')
        },
    },
    // Eight `randomInt` draws, each 32 bits, the first one first: from the
    // virtual host's counter, `0` to `7`.
    random256: () => {
        const [, r] = virtual(emptyState)(random256)
        const expected = [0, 1, 2, 3, 4, 5, 6, 7].reduce((acc, i) => msb.concatVec(acc)(vec32(BigInt(i))), empty)
        assertEq(msb.cmp(assertOk(r))(expected), 0)
        assertEq(length(assertOk(r)), 256n)
    },
    randomInt: {
        increments: () => {
            const [state1, r1] = virtual(emptyState)(randomInt())
            assertEq(assertOk(r1), 0)
            const [state2, r2] = virtual(state1)(randomInt())
            assertEq(assertOk(r2), 1)
            const [_, r3] = virtual(state2)(randomInt())
            assertEq(assertOk(r3), 2)
        },
    },
    readChunks: {
        // Drains a stream into the byte counts of its cells. Every leaf below
        // asks the same question of a different source, so it is asked once.
        //
        // An `EffectList` is an effect answering `{first, tail}` or
        // `undefined`, so draining it is an ordinary `ioStep` recursion — the
        // same shape a consumer writes.
        //
        // The counts are what these leaves assert, not merely the cell count:
        // the defect this loop exists to prevent is a chunk of the wrong SIZE,
        // and a leaf that counted cells would pass through it.
        unboundedEndsAtTheFirstEmptyRead: () => {
            const whole = Number(maxLengthBytes)
            /** @type {_ChunkSource<never>} */
            const source = offset => pureOk(offset >= 3 * whole ? empty : bytes(whole))
            assertStructurallySame(lengths(source, null), [whole, whole, whole])
        },
        boundedStopsAtTheBoundWithoutAnEmptyRead: () => {
            // A source that would answer forever still ends, because the bound
            // ends it. The unbounded loop had no way to express this: it ended
            // only on an empty read.
            const whole = Number(maxLengthBytes)
            /** @type {_ChunkSource<never>} */
            const source = (_, size) => pureOk(bytes(size))
            assertStructurallySame(lengths(source, whole + 7), [whole, 7])
        },
        boundedAdvancesByWhatItGotNotByChunkBytes: () => {
            // THE LEAF NEITHER OLD LOOP COULD HAVE HAD. Both stepped
            // `offset + chunkBytes` whatever the read returned. This source
            // answers SHORT of what was asked, so a fixed step would skip the
            // bytes it did not return — a hole in a body whose length the
            // client has already been told.
            /** @type {_ChunkSource<never>} */
            const source = (_, size) => pureOk(bytes(min(size, 100)))
            assertStructurallySame(lengths(source, 250), [100, 100, 50])
        },
        aBoundedStreamThatEndsShortFailsTheCell: () => {
            // A file that shrank mid-read is a truncated body under a declared
            // length — the plausible wrong value DESIGN §10 refuses. It fails
            // rather than ending, which is the whole difference from the
            // unbounded case above.
            const whole = Number(maxLengthBytes)
            /** @type {_ChunkSource<never>} */
            const source = offset => pureOk(offset === 0 ? bytes(whole) : empty)
            // Drained, not taken: the refusal is in the SECOND cell, so a leaf
            // that read only the first would answer `ok` and pass against an
            // implementation that refuses correctly. This one did, until it was
            // watched.
            const result = drain(source, whole * 2)
            assert(result[0] === 'error', result)
            assertIoMessage(result[1], `read ended at ${whole} of ${whole * 2} bytes`)
        },
        aFailedReadFailsTheStream: () => {
            // A cell's own failure is never mistaken for the `undefined` that
            // ends one.
            /** @type {_ChunkSource<ReadBytes>} */
            const source = () => readBytes('nope', 0, 8)
            const result = drain(source, null)
            assertEq(result[0], 'error')
        },
        aChunkThatIsNotWholeBytesIsRefused: () => {
            // The return type permits one, and `bytesIn` would report a 1-bit
            // chunk as nought — an end-of-stream the source never signalled,
            // with the bits discarded.
            /** @type {_ChunkSource<never>} */
            const source = () => pureOk(vec(1n)(1n))
            const result = drain(source, null)
            assert(result[0] === 'error', result)
            assertIoMessage(result[1], 'chunk at 0 is 1 bits, not whole bytes')
        },
        aZeroBoundAsksForNothing: () => {
            /** @type {_ChunkSource<never>} */
            const source = todo
            assertStructurallySame(lengths(source, 0), [])
        },
    },
    writeFromStream: {
        createExclusiveFails: () => {
            // The destination already exists, so `createExclusive` fails (EEXIST) and
            // the error propagates without ever touching `writeBytes`.
            /** @type {EffectList<never, Vec, IoChannel>} */
            const chunks = listEmpty()
            const [state, [t, result]] = virtualAt({ hello: [vec8(0x2An)] })(writeFromStream('hello', chunks))
            assert(t === 'error', result)
            const file = state.root.hello
            assert(!(!(file instanceof Array) || uint(file[0]) !== 0x2An), file)
        },
        writesEveryChunk: () => {
            /** @type {EffectList<never, Vec, IoChannel>} */
            const chunks = listNonEmpty(vec8(0x01n), listNonEmpty(vec8(0x02n), listEmpty()))
            const [state, [t, result]] = virtual(emptyState)(writeFromStream('hello', chunks))
            assert(t === 'ok', result)
            const file = state.root.hello
            assert(file instanceof Array, file)
            assertStructurallySame(file.map(uint), [0x01n, 0x02n])
        },
        invalidBufferSize: () => {
            // A chunk whose bit length isn't a multiple of 8 is refused by
            // `writeBytes` before any runner is asked, and the file the good
            // chunk before it went into is removed.
            /** @type {EffectList<never, Vec, IoChannel>} */
            const chunks = listNonEmpty(vec8(0x01n), listNonEmpty(vec(4n)(0b1010n), listEmpty()))
            const [state, [t, result]] = virtual(emptyState)(
                writeFromStream('hello', chunks)
            )
            assert(t === 'error', result)
            assertIoMessage(result, 'invalid buffer size')
            assert(state.root.hello === undefined, state.root)
        },
        streamFails: () => {
            // The stream itself fails after one chunk is written: the error is
            // the stream's, and the partial file is gone.
            /** @type {EffectList<never, Vec, IoChannel>} */
            const chunks = listNonEmpty(vec8(0x01n), pureError(ioError({ message: 'stream failed' })))
            const [state, [t, result]] = virtual(emptyState)(writeFromStream('hello', chunks))
            assert(t === 'error', result)
            assertIoMessage(result, 'stream failed')
            assert(state.root.hello === undefined, state.root)
        },
    },
    // What both runners read a response's framing from. The predicates live here
    // rather than in each runner because a gate the two answer differently is a
    // request a program cannot be proven against.
    framing: {
        // A header name is matched the way Node matches one. `Headers` is a
        // `StringMap`, so a listener may spell `Content-Length` a dozen ways and
        // Node reads all of them; a runner comparing the key exactly would find no
        // length on a response that declares one.
        headerValue: () => {
            assertEq(headerValue({ 'content-length': '7' }, 'content-length'), '7')
            assertEq(headerValue({ 'Content-Length': '7' }, 'content-length'), '7')
            assertEq(headerValue({ 'CONTENT-LENGTH': '7' }, 'content-length'), '7')
            assertEq(headerValue({}, 'content-length'), null)
            assertEq(headerValue({ 'content-type': 'text/plain' }, 'content-length'), null)
            // HTTP folds a name's case in ASCII alone: `'\u212a'`, the Kelvin
            // sign, is no `k`, though `toLowerCase()` makes it one.
            assertEq(headerValue({ '\u212aeep-alive': 'timeout=5' }, 'keep-alive'), null)
            // A name that is **there with no value** is a name that names nothing.
            // `StringMap` admits it — every value can be missing — and Node's own
            // `req.headers` produces such entries, so the branch is a fixture
            // rather than a hypothetical.
            assertEq(headerValue({ 'content-length': undefined }, 'content-length'), null)
            // **And the scan does not stop there.** The entries a runner forwards
            // are the defined ones, so a name present with no value is not the
            // answer to a name present with one further along. Reading the first
            // *spelling* rather than the first defined entry made this response
            // declare no length at all, and on Node 23.11.0 it went out under
            // `content-length: 2` with the pump counting against nothing.
            assertEq(headerValue({ 'Content-Length': undefined, 'content-length': '2' }, 'content-length'), '2')
            assertEq(headerValue({ 'content-length': undefined, 'Content-Length': '2' }, 'content-length'), '2')
        },
        // The declared length, which is what the runner counts against. A header
        // it cannot read is **no declaration** for either the gate or the count:
        // treating it as a number would put the count against a value the runner
        // invented.
        declaredLength: () => {
            assertEq(declaredLength({ 'content-length': '0' }), 0)
            assertEq(declaredLength({ 'Content-Length': '131072' }), 131_072)
            // A parser reads `00007` as seven, and so does this.
            assertEq(declaredLength({ 'content-length': '00007' }), 7)
            assertEq(declaredLength({}), null)
            assertEq(declaredLength({ 'content-length': '' }), null)
            assertEq(declaredLength({ 'content-length': 'seven' }), null)
            assertEq(declaredLength({ 'content-length': '-1' }), null)
            assertEq(declaredLength({ 'content-length': '1.5' }), null)
            assertEq(declaredLength({ 'content-length': ' 7' }), null)
            assertEq(declaredLength({ 'content-length': '1e3' }), null)
            // Digits a `number` cannot hold exactly. `Number` answers a value for
            // them, and counting bytes against that value would be counting
            // against a rounding — so it is no declaration either.
            assertEq(declaredLength({ 'content-length': '99999999999999999999' }), null)
        },
        // The set is the host's, not the RFC's: `205` forbids a body too and Node
        // sends one anyway, so a guard written from the specification would
        // suppress a body the host was about to send.
        carriesNoBody: () => {
            assert(carriesNoBody('HEAD', 200))
            assert(carriesNoBody('GET', 204))
            assert(carriesNoBody('GET', 304))
            assert(carriesNoBody('GET', 100))
            assert(carriesNoBody('GET', 199))
            assert(!carriesNoBody('GET', 200))
            assert(!carriesNoBody('GET', 205))
            assert(!carriesNoBody('GET', 206))
            assert(!carriesNoBody('POST', 200))
        },
        // The four gates, and the order they are asked in — the same function
        // both runners call, so the order is the design's rather than each
        // runner's.
        responseGate: () => {
            /** @type {(gate: _Gate) => string} */
            const named = gate => gate[0] === 'pump' ? `pump ${gate[1]}` : gate[0]
            // Nothing fires, and the pump runs with the declared length.
            assertEq(named(responseGate('GET', true, 200, { 'content-length': '7' })), 'pump 7')
            // A request the host will frame chunked needs no length.
            assertEq(named(responseGate('GET', true, 200, {})), 'pump null')
            // Gate 1, and before gate 2: the response is malformed whatever body
            // this particular request would have carried.
            assertEq(named(responseGate('GET', true, 200, { 'transfer-encoding': 'chunked' })), 'framingHeader')
            assertEq(named(responseGate('HEAD', true, 200, { 'transfer-encoding': 'chunked' })), 'framingHeader')
            // Gate 2, and before gate 3: a `HEAD` is a complete answer whatever
            // framing the body it does not carry would have had, so the other
            // order refuses a request this server can satisfy exactly.
            assertEq(named(responseGate('HEAD', true, 200, { 'content-length': '7' })), 'noBody')
            assertEq(named(responseGate('HEAD', false, 200, {})), 'noBody')
            assertEq(named(responseGate('GET', false, 304, {})), 'noBody')
            // Gate 3: a body with no length the runner can read, on a request the
            // host will not frame chunked.
            assertEq(named(responseGate('GET', false, 200, {})), 'unframed')
            assertEq(named(responseGate('GET', false, 200, { 'content-length': 'seven' })), 'unframed')
            // And the same request with a length it can read is served.
            assertEq(named(responseGate('GET', false, 200, { 'content-length': '7' })), 'pump 7')
            // **Gate 3 on a chunked-capable request too, where the length is
            // present and unreadable.** `chunkedResponse` is an escape only for a
            // response that declares no length at all: the header's presence is
            // what takes Node's chunked framing away, whatever it says. Measured
            // on Node 23.11.0, a listener answering `content-length: '1 '` with a
            // two-byte body put the padded value on the wire verbatim, sent no
            // `Transfer-Encoding`, and left the socket in the keep-alive pool — so
            // the pump would have run unbounded against a frame the host had
            // already given up, and the surplus byte is the next response's status
            // line.
            assertEq(named(responseGate('GET', true, 200, { 'content-length': '1 ' })), 'unframed')
            assertEq(named(responseGate('GET', true, 200, { 'content-length': 'seven' })), 'unframed')
            // A header present with no value is a header that names nothing, and
            // it reaches the wire the same way.
            assertEq(named(responseGate('GET', true, 200, { 'content-length': '' })), 'unframed')
            // Gate 2 still comes first, so a `HEAD` is answered rather than
            // refused however unreadable the length it does not carry is.
            assertEq(named(responseGate('HEAD', true, 200, { 'content-length': '1 ' })), 'noBody')
            // **Gate 4: a length declared twice is no length either.** Node keeps
            // its pending headers under lower-cased names, so the later value
            // replaces the earlier one and a runner reading the first would count
            // against a number the client never sees. Measured on Darwin with Node
            // 23.11.0, `{ 'Content-Length': '1', 'content-length': '2' }` and a
            // one-byte body put `content-length: 2` and one byte on the wire and
            // left the socket in the keep-alive pool.
            assertEq(named(responseGate('GET', true, 200, { 'Content-Length': '1', 'content-length': '2' })), 'doubledLength')
            // Either way round, since neither value is the one to count against.
            assertEq(named(responseGate('GET', true, 200, { 'content-length': '2', 'Content-Length': '1' })), 'doubledLength')
            // On the request that has no chunking too: the doubling is the
            // response's, not this request's.
            assertEq(named(responseGate('GET', false, 200, { 'Content-Length': '1', 'content-length': '2' })), 'doubledLength')
            // Asked **last**, so each gate above keeps the answer it already had.
            // A `HEAD` is suppressed rather than refused, for the reason gate 2
            // comes before gate 3 at all — the body a doubled length would
            // mis-frame is one Node never carries, and gate 2 already lets an
            // unreadable length stand on a `HEAD`.
            assertEq(named(responseGate('HEAD', true, 200, { 'Content-Length': '1', 'content-length': '2' })), 'noBody')
            // Gate 1 still first: the response is malformed whatever it declares.
            assertEq(named(responseGate('GET', true, 200, { 'transfer-encoding': 'chunked', 'Content-Length': '1', 'content-length': '2' })), 'framingHeader')
            // And gate 3 catches the response that is doubled *and* unreadable,
            // with a blunter message that is true of it as well.
            assertEq(named(responseGate('GET', true, 200, { 'Content-Length': 'one', 'content-length': 'two' })), 'unframed')
            // A name present with no value is not a second declaration: the entries
            // a runner forwards are the defined ones, so this response declares its
            // length once, and it is the one Node emits.
            assertEq(named(responseGate('GET', true, 200, { 'Content-Length': undefined, 'content-length': '2' })), 'pump 2')
            // Two spellings of a name the runner never counts against are no
            // concern of the gate's: Node collapses them and the response is framed
            // exactly as the single length says.
            assertEq(named(responseGate('GET', true, 200, { 'content-length': '1', 'Content-Type': 'text/a', 'content-type': 'text/b' })), 'pump 1')
        },
        // Every plain-text answer: the length is measured from the bytes, a
        // multi-byte message included, and the connection is left to the runner.
        plainTextResponse: () => {
            const { status, headers, body } = plainTextResponse(404, 'не найдено')
            assertEq(status, 404)
            assertEq(utf8ToString(body[0]), 'не найдено\n')
            assertEq(`${headers['content-type']}`, 'text/plain; charset=utf-8')
            assertEq(`${headers['content-length']}`, '20')
            assertEq(headers.connection, undefined)
        },
        // The frame a refusal goes out as, shared so that the two runners spell it
        // alike: a refusal a program is proven against is the refusal it meets.
        runnerResponse: () => {
            const { status, headers, body } = runnerResponse(refusedStatus, framingHeaderMessage)
            assertEq(status, 500)
            assertEq(utf8ToString(body[0]), `${framingHeaderMessage}\n`)
            assertEq(`${headers['content-length']}`, `${byteLength(body[0])}`)
            assertEq(`${headers.connection}`, 'close')
            // The plain-text frame and the close, nothing else: the rest is
            // `plainTextResponse`'s, so a listener's plain-text answer and a
            // runner's refusal differ only in the connection.
            assertStructurallySame(
                headers,
                { ...plainTextResponse(refusedStatus, framingHeaderMessage).headers, connection: 'close' })
            assertEq(refusalMessage(['framingHeader']), framingHeaderMessage)
            assertEq(refusalMessage(['unframed']), unframedBodyMessage)
            assertEq(refusalMessage(['doubledLength']), doubledLengthMessage)
        },
        // The decision both pumps take each pulled cell by, at every edge of a
        // declared length and with none declared.
        pumpCell: () => {
            /** @type {EffectList<NodeOp, Vec, IoChannel>} */
            const tail = listEmpty()
            /** @type {(first: Vec) => Result<Next<NodeOp, Vec, IoChannel>, IoChannel>} */
            const cell = first => ok({ first, tail })
            /** @type {Result<Next<NodeOp, Vec, IoChannel>, IoChannel>} */
            const end = ok(undefined)
            // A take's cell is the producer's own, so only its tag and count are
            // compared by shape.
            /** @type {(step: _PumpStep<NodeOp>) => unknown} */
            const shape = step => step[0] === 'take' ? ['take', step[1]] : step
            const two = vec(16n)(0x0102n)
            // No length declared: every chunk is taken, and any end is clean.
            assertStructurallySame(shape(pumpCell(null, 0, cell(two))), ['take', 2])
            assertStructurallySame(shape(pumpCell(null, 5, end)), ['stop', null])
            // A chunk that brings the count to the length exactly is taken, and the
            // end after it is clean.
            assertStructurallySame(shape(pumpCell(3, 1, cell(two))), ['take', 3])
            assertStructurallySame(shape(pumpCell(3, 3, end)), ['stop', null])
            // One byte past the length takes none of the chunk.
            assertStructurallySame(shape(pumpCell(3, 2, cell(two))), ['stop', ['overrun', 3]])
            // An end short of the length.
            assertStructurallySame(shape(pumpCell(3, 2, end)), ['stop', ['underrun', 3]])
            // The bytes counted are the bytes the host sends, partial ones padded:
            // one bit is one byte, nine bits are two.
            assertStructurallySame(shape(pumpCell(1, 0, cell(vec(1n)(1n)))), ['take', 1])
            assertStructurallySame(shape(pumpCell(0, 0, cell(vec(1n)(1n)))), ['stop', ['overrun', 0]])
            assertStructurallySame(shape(pumpCell(1, 0, cell(vec(9n)(1n)))), ['stop', ['overrun', 1]])
            // An empty chunk adds nothing, so it never runs past a length.
            assertStructurallySame(shape(pumpCell(0, 0, cell(empty))), ['take', 0])
            // A failed cell stops on the producer's own failure.
            const failure = ioError({ message: 'stream failed' })
            assertStructurallySame(shape(pumpCell(3, 1, error(failure))), ['stop', failure])
            // And a take hands back the cell it was given, tail and all.
            const node = { first: two, tail }
            const taken = pumpCell(null, 0, ok(node))
            assert(taken[0] === 'take' && taken[2] === node)
        },
    },
    exists: {
        file: () => {
            const [, r] = virtual(emptyState)(ioStep(writeFile('a', vec8(1n)), () => exists('a')))
            assertStructurallySame(r, ok(true))
        },
        missing: () => {
            const [, r] = run(exists('a'))
            assertStructurallySame(r, ok(false))
        },
        // A file where a directory was meant, and a link cycle, name nothing.
        notADirectory: () =>
            assertStructurallySame(existsWhen(error(ioError({ code: 'ENOTDIR', message: 'not a directory' }))), ok(false)),
        loop: () =>
            assertStructurallySame(existsWhen(error(ioError({ code: 'ELOOP', message: 'too many symbolic links' }))), ok(false)),
        // The path may be there and the host will not say: the failure is kept.
        permission: () => {
            const denied = ioError({ code: 'EACCES', message: 'permission denied' })
            assertStructurallySame(existsWhen(error(denied)), error(denied))
        },
    },
}
