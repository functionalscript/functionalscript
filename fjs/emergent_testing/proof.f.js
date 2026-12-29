/**
 * @import { RunInstance } from '../effects/mock/types.ts'
 * @import { Effect, NotImplemented } from '../effects/types.ts'
 * @import { IoResult, Module, NodeProgramOptions, OpResult, Sandbox, Write } from '../effects/node/types.ts'
 * @import { JsModule } from '../effects/node/virtual/types.ts'
 * @import { Part, Reporter } from './types.ts'
 * @import { All, Await, Catch, Import, Readdir, Test, TestContext } from '../effects/node/types.ts'
 * @import { Ts } from '../rtti/ts/types.ts'
 */

import { exitCode } from '../effects/node/module.f.js'
import { log } from '../effects/node/module.f.js'
import { defaultNodeProgramOptions, virtualAt } from '../effects/node/virtual/module.f.js'
import { assert, assertEq, todo, assertNotNullish, assertStructurallySame } from '../asserts/module.f.js'
import { fgGreen, fgRed, reset } from '../text/sgr/module.f.js'
import {
    testAll, runEntries, zeroState, fmtPath, fmtImport, fmtResult, ghEscape,
    registerModule, parseTestSet,
    addResult, defaultReporter, defaultTest, formatDuration, main, register, registerOne, testModules, testResult, text, zeroTotals,
} from './module.f.js'
import { run as mockRun, runAll } from '../effects/mock/module.f.js'
import { isAuthored, isHostProof, shouldLoad } from '../dev/module.f.js'
import { parse as parseJson, toJson } from '../media/json/module.f.js'
import { number as rttiNumber, or, string as rttiString } from '../rtti/module.f.js'
import { parse as rttiParse } from '../rtti/parse/module.f.js'
import { error, ok, unwrap } from '../types/result/module.f.js'
import { pureError, pureOk, step, unreadableThrownValue } from '../effects/module.f.js'
import { nameOf } from '../types/object/name/module.f.js'
import { last } from '../types/array/module.f.js'
import { fromEntries } from '../types/object/module.f.js'
import { cmp } from '../types/string/module.f.js'

/**
 * The mock reporter's stdout lines. A schema rather than a hand-written type:
 * the events round-trip through JSON, and this is what turns a line back into
 * a typed value without an `as` cast — a shape change fails at the parse
 * instead of silently at an assertion.
 *
 * `Reporter.result` also receives the test's `SandboxResult`, which is not
 * written: no assertion here reads it, and its `undefined` payloads have no
 * JSON representation to round-trip through anyway.
 */
const event = or(
    /** @type {const} */ (['start', rttiString, rttiString]),
    /** @type {const} */ (['result', rttiString, rttiString]),
    /** @type {const} */ (['summary', rttiNumber, rttiNumber, rttiNumber]),
)

const parseEvent = rttiParse(event)

/** @type {(e: Ts<typeof event>) => Effect<Write, void, NotImplemented>} */
const writeEvent = e => log(toJson(e))

/** @type {(stdout: string) => readonly Ts<typeof event>[]} */
const parseEvents = stdout =>
    stdout === '' ? [] : stdout.trimEnd().split('\n')
        .map(line => unwrap(parseEvent(unwrap(parseJson(line)))))

/** @type {() => Reporter<Sandbox | Write>} */
const makeReporter = () => ({
    // The leaf-landed event arrives with the shared `TestResult` already
    // built, so what this writes — and what the proofs below assert on — is
    // the record's own `module` and formatted `path`, not a spelling of the
    // mock's own.
    start: id => writeEvent(['start', id.module, id.path]),
    result: (t, _r, _throws) => writeEvent(['result', t.module, t.path]),
    summary: ({ totals: { passed, failed, duration } }) => writeEvent(['summary', passed, failed, duration]),
    test: defaultTest,
})

/** @type {(initCwd: string, github?: boolean) => NodeProgramOptions} */
const options = (initCwd, github = false) => ({
    ...defaultNodeProgramOptions,
    env: { INIT_CWD: initCwd, ...(github ? { GITHUB_ACTIONS: 'true' } : {}) },
})

/** @type {() => unknown} */
const ok0 = () => ({ result: /** @type {const} */ (['ok', undefined]), duration: 0 })
/** @type {() => unknown} */
const fail0 = () => ({ result: /** @type {const} */ (['error', 'oops']), duration: 0 })
// A failing leaf whose thrown value says which one it is, so the deferred
// report can be read for order rather than only for length.
/** @type {(v: string) => () => unknown} */
const failWith = v => () => ({ result: /** @type {const} */ (['error', v]), duration: 0 })
/** @type {() => unknown} */
const ok1 = () => ({ result: /** @type {const} */ (['ok', undefined]), duration: 1 })

/** @type {(dir: Record<string, JsModule>, initCwd?: string) => readonly [readonly Ts<typeof event>[], number]} */
const run = (dir, initCwd = '.') => {
    const reporter = makeReporter()
    const [finalState, code] = virtualAt(dir)(testAll(reporter)(options(initCwd)))
    return [parseEvents(finalState.stdout), exitCode(code)]
}

// Runs the `fjs t` entry point (`main`) and returns its captured stdout/stderr
// so the terminal and GitHub output formats can be asserted directly.
/** @type {(dir: Record<string, JsModule>, github?: boolean) => readonly [string, string, number]} */
const runMain = (dir, github = false) => {
    const opts = options('.', github)
    const [finalState, code] = virtualAt(dir)(main(opts))
    return [finalState.stdout, finalState.stderr, exitCode(code)]
}

// flat object: two passing tests
export const flat = () => {
    const [events, exit] = run({
        'a.proof.f.ts': () => ({ proof: { a: ok0, b: ok1 } }),
    })
    assertEq(exit, 0)
    // Each leaf is announced before it is reported, and no other leaf's events
    // come between the two: the pairing the start event exists to make
    // readable.
    const [e0, e1, e2, e3, e4] = events
    assert(e0[0] === 'start' && e0[2] === '.a')
    assert(e1[0] === 'result' && e1[2] === '.a')
    assert(e2[0] === 'start' && e2[2] === '.b')
    assert(e3[0] === 'result' && e3[2] === '.b')
    assert(e4[0] === 'summary')
    const [, pass, fail] = e4
    assertEq(pass, 2)
    assertEq(fail, 0)
}

// nested object: leaf tests carry the full path including the sub-tree key
export const nested = () => {
    const [events, exit] = run({
        'n.proof.f.ts': () => ({ proof: { math: { add: ok0, sub: ok0 } } }),
    })
    assertEq(exit, 0)
    const [e0, e1, e2, e3, e4] = events
    assert(e0[0] === 'start' && e0[2] === '.math.add')
    assert(e1[0] === 'result' && e1[2] === '.math.add')
    assert(e2[0] === 'start' && e2[2] === '.math.sub')
    assert(e3[0] === 'result' && e3[2] === '.math.sub')
    assert(e4[0] === 'summary')
    const [, pass, fail] = e4
    assertEq(pass, 2)
    assertEq(fail, 0)
}

// throw key: tests inside 'throw' pass on error result
export const throwKey = () => {
    const [events, exit] = run({
        't.proof.f.ts': () => ({ proof: { throw: { a: fail0 } } }),
    })
    assertEq(exit, 0)
    const [e0, e1, e2] = events
    assert(e0[0] === 'start' && e0[2] === '.throw.a')
    assert(e1[0] === 'result' && e1[2] === '.throw.a')
    assert(e2[0] === 'summary')
    const [, pass, fail] = e2
    assertEq(pass, 1)
    assertEq(fail, 0)
}

// A throw-test's thrown value is never walked as a sub-tree, even when it is
// shaped like one: the run path reads what a leaf *returned*, and a throw
// returned nothing.
export const throwKeyTreeShapedErrorNotWalked = () => {
    const thrown = () => ({ result: /** @type {const} */ (['error', { inner: ok0 }]), duration: 0 })
    const [events, exit] = run({
        't.proof.f.ts': () => ({ proof: { throw: { a: thrown } } }),
    })
    assertEq(exit, 0)
    assertEq(events.length, 3)
    const [e0, e1, e2] = events
    assert(e0[0] === 'start' && e0[2] === '.throw.a')
    assert(e1[0] === 'result' && e1[2] === '.throw.a')
    assert(e2[0] === 'summary')
    const [, pass, fail] = e2
    assertEq(pass, 1)
    assertEq(fail, 0)
}

// throw key fails when test does not throw (returns ok in throw context)
export const throwKeyFail = () => {
    const [events, exit] = run({
        't.proof.f.ts': () => ({ proof: { throw: { a: ok0 } } }),
    })
    assertEq(exit, 1)
    const [e0, e1, e2] = events
    assert(e0[0] === 'start')
    assert(e1[0] === 'result')
    const [, pass, fail] = e2
    assertEq(pass, 0)
    assertEq(fail, 1)
}

// mixed pass/fail updates summary counts
export const mixedPassFail = () => {
    const [events, exit] = run({
        'm.proof.f.ts': () => ({ proof: { good: ok0, bad: fail0 } }),
    })
    assertEq(exit, 1)
    const summary = assertNotNullish(last(events))
    assert(summary[0] === 'summary')
    const [, pass, fail] = summary
    assertEq(pass, 1)
    assertEq(fail, 1)
}

// return-value sub-tree: passing test's return value is walked
export const returnValueSubTree = () => {
    /** @type {() => unknown} */
    const inner = () => ({ result: /** @type {const} */ (['ok', undefined]), duration: 0 })
    const [events, exit] = run({
        'r.proof.f.ts': () => ({
            proof: {
                outer: () => ({
                    result: /** @type {const} */ (['ok', { inner }]),
                    duration: 0,
                }),
            }
        }),
    })
    // outer passes, then inner (from return value) also passes
    assertEq(exit, 0)
    const passEvents = events.filter(e => e[0] === 'result')
    assertEq(passEvents.length, 2)
    const [p0, p1] = passEvents
    assertEq(p0[2], '.outer')
    assertEq(p1[2], '.outer().inner')
}

// integer-indexed array keys appear as numeric path segments
export const arrayKeys = () => {
    const [events, exit] = run({
        'a.proof.f.ts': () => ({ proof: { arr: [ok0, ok0] } }),
    })
    assertEq(exit, 0)
    const passEvents = events.filter(e => e[0] === 'result')
    assertEq(passEvents.length, 2)
    assertEq(passEvents[0][2], '.arr[0]')
    assertEq(passEvents[1][2], '.arr[1]')
}

// non-proof files are skipped: plain `.ts` is not loaded; `.f.ts` without
// a `proof` export is loaded but produces no events
export const nonTestFilesSkipped = () => {
    const [events, exit] = run({
        'helper.ts': () => ({ a: ok0 }),                // not loaded (plain .ts)
        'module.f.ts': () => ({ someExport: ok0 }),     // loaded, no proof → skipped
        'b.proof.f.ts': () => ({ proof: { x: ok0 } }), // loaded, has proof → runs
    })
    assertEq(exit, 0)
    const results = events.filter(e => e[0] === 'result')
    assertEq(results.length, 1)
    assertEq(results[0][1], './b.proof.f.ts')
}

// multiple test files each produce result events
export const multipleFiles = () => {
    const [events, exit] = run({
        'a.proof.f.ts': () => ({ proof: { x: ok0 } }),
        'b.proof.f.ts': () => ({ proof: { y: ok0 } }),
    })
    assertEq(exit, 0)
    const results = events.filter(e => e[0] === 'result')
    assertEq(results.length, 2)
    const [, pass, fail] = assertNotNullish(last(events))
    assertEq(pass, 2)
    assertEq(fail, 0)
}

// A function's inferred name does not change the expectation of its tree path.
export const throwExpectationUsesStructuralKeys = () => {
    const named = /** @type {const} */ ({ throw: () => fail0() })
    const parsed = parseTestSet(false, named.throw)
    assert(!(parsed instanceof Array))
    assertEq(parsed.fn, named.throw)
    assertEq(parsed.throws, false)
    const [events, exit] = run({
        't.proof.f.ts': () => ({ proof: { here: named.throw, throw: { alias: named.throw } } }),
    })
    assertEq(exit, 1)
    const results = events.filter(e => e[0] === 'result')
    assertEq(results.length, 2)
    assertEq(results[0][2], '.here')
    assertEq(results[1][2], '.throw.alias')
    assertStructurallySame(assertNotNullish(last(events)).slice(0, 3), ['summary', 1, 1])
}

// only the `proof` export is used; other module properties are ignored
export const namedExports = () => {
    const [events, exit] = run({
        'e.proof.f.ts': () => ({ proof: { a: ok0, b: ok0 }, other: ok0 }),
    })
    assertEq(exit, 0)
    const passEvents = events.filter(e => e[0] === 'result')
    assertEq(passEvents.length, 2) // `other` is ignored
    assertEq(passEvents[0][2], '.a')
    assertEq(passEvents[1][2], '.b')
}

const resultId = /** @type {const} */ ({ module: 'a.f.mjs', path: '.proof', name: 'a.f.mjs.proof()' })

const fmtResultProofs = /** @type {const} */ ({
    passed: () => assertEq(
        fmtResult({ ...resultId, status: 'passed', duration: 1.25 }, false),
        `a.f.mjs.proof(): ${fgGreen}ok${reset}, 1.2500 ms`,
    ),
    failed: () => assertEq(
        fmtResult({ ...resultId, status: 'failed', duration: 1_250 }, false),
        `a.f.mjs.proof(): ${fgRed}error${reset}, 1.2500 s`,
    ),
    expectedThrow: () => assertEq(
        fmtResult({ ...resultId, status: 'passed', duration: 0 }, true),
        `a.f.mjs.proof(): ${fgGreen}ok${reset}, 0.0000 ms # EXPECTED TO THROW`,
    ),
    failedExpectedThrow: () => assertEq(
        fmtResult({ ...resultId, status: 'failed', duration: 2 }, true),
        `a.f.mjs.proof(): ${fgRed}error${reset}, 2.0000 ms`,
    ),
})

/** A program with its proofs in it reports them as one that discovers them does. */
export const compiledIn = () => {
    const opts = options('.')
    const modules = /** @type {const} */ ([['./a.proof.f.js', { x: ok0 }], ['./b.proof.f.js', { y: fail0 }]])
    const [state, code] = virtualAt({})(testModules(modules)(opts))
    const [expected, expectedCode] = virtualAt(fromEntries(modules.map(([k, proof]) => [k.slice('./'.length), () => ({ proof })])))(main(opts))
    assertEq(state.stdout, expected.stdout)
    assertStructurallySame(code, expectedCode)
    assertStructurallySame(code, ['error', 1])
}

// the default (non-GitHub) reporter formats module/pass/summary lines on stdout
export const defaultReporterOutput = () => {
    const [stdout, stderr, exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { x: ok0 } }),
    })
    assertEq(exit, 0)
    assertEq(stderr, '')
    assertEq(
        stdout,
        'import("./a.proof.f.mjs").proof.x(): '
        + 'ok, 0.0000 ms\n'
        + 'Number of tests: pass: 1, fail: 0, total: 1\n'
        + 'Time: 0.0000 ms\n',
    )
}

// A leaf over a millisecond: the terminal's four decimals, still in milliseconds.
export const defaultReporterOutputLargeDuration = () => {
    const [stdout, , exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { x: ok1 } }),
    })
    assertEq(exit, 0)
    assertEq(
        stdout,
        'import("./a.proof.f.mjs").proof.x(): '
        + 'ok, 1.0000 ms\n'
        + 'Number of tests: pass: 1, fail: 0, total: 1\n'
        + 'Time: 1.0000 ms\n',
    )
}

/**
 * A failure is written to `stdout`, in among the tests it happened between:
 * the pass/fail line as the leaf lands, and the value it failed with
 * afterwards.
 *
 * `stderr` stays empty, and the assertion on it is the point rather than
 * incidental thoroughness. The two streams are not ordered against each other,
 * so a report split across them cannot be read back as a sequence — where a
 * failure sat among the tests around it is exactly what a reader is asking.
 * `stderr` is left for a runner crash, which is the tail's to write once there
 * is no longer a run to correlate anything with.
 */
export const defaultReporterFailOutput = () => {
    const [stdout, stderr, exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { bad: fail0 } }),
    })
    assertEq(exit, 1)
    assertEq(stderr, '')
    assertEq(
        stdout,
        'import("./a.proof.f.mjs").proof.bad(): '
        + 'error, 0.0000 ms\n'
        + 'import("./a.proof.f.mjs").proof.bad()\n'
        + 'oops\n'
        + 'Number of tests: pass: 0, fail: 1, total: 1\n'
        + 'Time: 0.0000 ms\n',
    )
}

/**
 * Every failure's *detail* lands after every leaf has run, in the order the
 * leaves failed — the property this whole arrangement exists for.
 *
 * The assertion is the exact stream, and the exactness is what makes it a
 * proof: with the details inline, `one`'s value would follow `one`'s line and
 * `three`'s would follow `three`'s, so a run of two failures reads the same
 * lines in a different order. Asserting only that the details are present, or
 * that they are in order among themselves, would pass either way — the two
 * blocks are the observation.
 *
 * `two` passes and writes to stdout, so it is absent here; its presence in the
 * run is what makes the two failures non-adjacent.
 */
export const defaultReporterFailuresAtEnd = () => {
    const [stdout, , exit] = runMain({
        'a.proof.f.mjs': () => ({
            proof: { one: failWith('first'), two: ok0, three: failWith('second') },
        }),
    })
    assertEq(exit, 1)
    assertEq(
        stdout,
        'import("./a.proof.f.mjs").proof.one(): '
        + 'error, 0.0000 ms\n'
        + 'import("./a.proof.f.mjs").proof.two(): '
        + 'ok, 0.0000 ms\n'
        + 'import("./a.proof.f.mjs").proof.three(): '
        + 'error, 0.0000 ms\n'
        + 'import("./a.proof.f.mjs").proof.one()\n'
        + 'first\n'
        + 'import("./a.proof.f.mjs").proof.three()\n'
        + 'second\n'
        + 'Number of tests: pass: 1, fail: 2, total: 3\n'
        + 'Time: 0.0000 ms\n',
    )
}

// Failures are collected across modules, in the order the modules ran — the
// walk threads one state through all of them rather than one per module.
export const defaultReporterFailuresAcrossModules = () => {
    const [stdout, , exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { x: failWith('from-a') } }),
        'b.proof.f.mjs': () => ({ proof: { y: failWith('from-b') } }),
    })
    assertEq(exit, 1)
    assertEq(
        stdout,
        'import("./a.proof.f.mjs").proof.x(): '
        + 'error, 0.0000 ms\n'
        + 'import("./b.proof.f.mjs").proof.y(): '
        + 'error, 0.0000 ms\n'
        + 'import("./a.proof.f.mjs").proof.x()\n'
        + 'from-a\n'
        + 'import("./b.proof.f.mjs").proof.y()\n'
        + 'from-b\n'
        + 'Number of tests: pass: 0, fail: 2, total: 2\n'
        + 'Time: 0.0000 ms\n',
    )
}

// A leaf expected to throw that *did* throw is a pass, so it contributes
// nothing to the report — the expectation is applied before a failure is
// collected, not after.
export const defaultReporterExpectedThrowNotReported = () => {
    const [stdout, , exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { throw: { x: fail0 } } }),
    })
    assertEq(exit, 0)
    assert(!stdout.includes('oops'), stdout)
}

/**
 * A leaf's *own* output lands between its two records and leaves both intact —
 * the reason the terminal format is two complete lines rather than one line
 * completed in place.
 *
 * Under the sequential traversal no other leaf runs in that gap, but the leaf
 * itself does, and purity is a convention the sandbox does not enforce: a
 * proof that logs at runtime, or a node
 * warning on the same stream, writes here. Were the start record an unfinished
 * line, that output would be appended to it and the later `ok` would attach to
 * whatever the leaf said.
 *
 * The writer is the reporter's own `test`, which is where a leaf's execution
 * is dispatched from, so what it writes lands exactly where a leaf's own
 * writing would.
 */
export const defaultReporterOutputDuringATest = () => {
    const opts = options('.')
    const reporter = defaultReporter(opts)
    /** @type {typeof reporter} */
    const noisy = {
        ...reporter,
        test: (file, path, entry) =>
            step(log('a line from inside the test'), () => reporter.test(file, path, entry)),
    }
    const [finalState, code] = virtualAt({ 'a.proof.f.ts': () => ({ proof: { x: ok0 } }) })(testAll(noisy)(opts))
    assertEq(exitCode(code), 0)
    assertEq(
        finalState.stdout,
        'import("./a.proof.f.ts").proof.x(): '
        + 'a line from inside the test\n'
        + 'ok, 0.0000 ms\n'
        + 'Number of tests: pass: 1, fail: 0, total: 1\n'
        + 'Time: 0.0000 ms\n',
    )
}

/**
 * A run that dies mid-test leaves the running test's name behind — the case
 * the start event exists for.
 *
 * Before it, the last line printed was the last test that *succeeded*, so the
 * one that actually broke was the one thing the log did not contain. Here the
 * second leaf's execution fails outright, which ends the run: `y` is announced
 * and never reported, and that unmatched start is the name a reader — or a
 * controller reading the stream — needs.
 *
 * The failure is dispatched through `test` because that is what running a leaf
 * goes through; what kills the process in the field (a panic, an
 * out-of-memory) leaves the same trace for the same reason, and cannot be
 * staged inside a proof that has to survive it.
 */
export const startSurvivesARunThatDies = () => {
    const opts = options('.')
    const reporter = defaultReporter(opts)
    /** @type {typeof reporter} */
    const dying = {
        ...reporter,
        test: (file, path, entry) =>
            last(path) === 'y'
                ? pureError(/** @type {const} */ (['ioError', { message: 'the run died here' }]))
                : reporter.test(file, path, entry),
    }
    const [finalState, code] = virtualAt({ 'a.proof.f.ts': () => ({ proof: { x: ok0, y: ok0 } }) })(testAll(dying)(opts))
    assertEq(exitCode(code), 1)
    // No result for `y`, and no summary: the run stopped inside it. The name is
    // there anyway.
    assertEq(
        finalState.stdout,
        'import("./a.proof.f.ts").proof.x(): '
        + 'ok, 0.0000 ms\n'
        + 'import("./a.proof.f.ts").proof.y(): \n',
    )
}

/**
 * A run that dies does not take the failures it had already collected with it.
 *
 * Deferring the details created this hazard and the fix is the reason
 * `RunState` carries `aborted` rather than throwing it: the walk used to
 * short-circuit, `summary` was never reached, and every collected failure died
 * with it — so a run that died after a test had failed printed that test's
 * name and never its error. Losing diagnostics exactly when something went
 * wrong is the opposite of what deferring them is for.
 *
 * `bad` fails normally; `later` cannot be dispatched at all. The whole stream
 * is asserted, so it pins all three halves of the answer: `oops` survives, the
 * summary's *counts* do not appear — a `pass/fail/total` line for a walk that
 * stopped early would read as a finished run — and the crash itself is the
 * one thing on `stderr`, written by the tail once there is no run left to
 * correlate it with.
 */
export const failuresSurviveARunThatDies = () => {
    const opts = options('.')
    const reporter = defaultReporter(opts)
    /** @type {typeof reporter} */
    const dying = {
        ...reporter,
        test: (file, path, entry) =>
            last(path) === 'later'
                ? pureError(/** @type {const} */ (['ioError', { message: 'runner gave up' }]))
                : reporter.test(file, path, entry),
    }
    const root = { 'a.proof.f.ts': () => ({ proof: { bad: fail0, later: ok0 } }) }
    const [finalState, code] = virtualAt(root)(testAll(dying)(opts))
    assertEq(exitCode(code), 1)
    assertEq(
        finalState.stdout,
        'import("./a.proof.f.ts").proof.bad(): '
        + 'error, 0.0000 ms\n'
        + 'import("./a.proof.f.ts").proof.later(): \n'
        + 'import("./a.proof.f.ts").proof.bad()\n'
        + 'oops\n',
    )
    assertEq(finalState.stderr, 'runner gave up\n')
}

/**
 * The leaf whose *own report* fails is not lost either.
 *
 * A sibling case to the one above, and it needed its own fix: the leaf has
 * already run by the time `result` is called, so a reporter that cannot write
 * its line must not also erase the test underneath it. `bad` is folded into the
 * state before the failure is recorded, so the summary still describes what it
 * failed with — through a `summary` that is *not* broken, which is the
 * configuration that makes the loss observable rather than moot.
 *
 * There is no `bad(): error` line because writing that line is exactly what
 * failed. The name is still on the log, from the announcement.
 */
export const aLeafSurvivesItsOwnReportFailing = () => {
    const opts = options('.')
    const reporter = defaultReporter(opts)
    /** @type {typeof reporter} */
    const mute = {
        ...reporter,
        result: () => pureError(/** @type {const} */ (['ioError', { message: 'cannot report' }])),
    }
    const root = { 'a.proof.f.ts': () => ({ proof: { bad: fail0 } }) }
    const [finalState, code] = virtualAt(root)(testAll(mute)(opts))
    assertEq(exitCode(code), 1)
    assertEq(
        finalState.stdout,
        'import("./a.proof.f.ts").proof.bad(): \n'
        + 'import("./a.proof.f.ts").proof.bad()\n'
        + 'oops\n',
    )
    assertEq(finalState.stderr, 'cannot report\n')
}

/**
 * Nothing runs after a run has been abandoned — not the leaves that remain,
 * and not the modules.
 *
 * Carrying the failure in the state rather than throwing it is what makes this
 * a thing to state: the walk keeps going structurally, and only the skip in
 * `one` and in the module fold stops it doing any work. `b` is never announced,
 * which is the observable form of "its `proof` export was never even
 * enumerated" — enumerating one runs user code, and a run that has given up
 * has no business running any more of it.
 */
export const nothingRunsAfterARunIsAbandoned = () => {
    const opts = options('.')
    const reporter = defaultReporter(opts)
    /** @type {typeof reporter} */
    const dying = {
        ...reporter,
        test: (file, path, entry) =>
            last(path) === 'stop'
                ? pureError(/** @type {const} */ (['ioError', { message: 'runner gave up' }]))
                : reporter.test(file, path, entry),
    }
    const root = {
        'a.proof.f.ts': () => ({ proof: { stop: ok0, after: ok0 } }),
        'b.proof.f.ts': () => ({ proof: { never: ok0 } }),
    }
    const [finalState, code] = virtualAt(root)(testAll(dying)(opts))
    assertEq(exitCode(code), 1)
    assertEq(finalState.stdout, 'import("./a.proof.f.ts").proof.stop(): \n')
}

// the GitHub reporter emits an `::error` annotation with a percent-encoded
// title (the JSON path) and message, in the same deferred position
export const githubReporterOutput = () => {
    const [stdout, stderr, exit] = runMain({
        's.proof.f.mjs': () => ({ proof: { 'a:b,c%d': fail0 } }),
    }, true)
    assertEq(exit, 1)
    // The annotation goes to `stdout` with everything else: a workflow log
    // collects both streams, so nothing is gained by splitting them and the
    // ordering against the surrounding records is lost.
    assertEq(stderr, '')
    assert(
        stdout.includes(
            '::error file=./s.proof.f.mjs,line=1,title=import("./s.proof.f.mjs").proof["a%3Ab%2Cc%25d"]()::oops\n'),
        stdout)
}

// A reporter that cannot write neither panics nor reports success. The failed
// `result` line short-circuits its own leaf, and the sequential fold carries
// that failure out of the walk rather than running the remaining leaves into
// the same wall: the summary is skipped and the program tail answers exit `1`.
//
// `write` fails for every stream here, including the one `errorExit` reports
// the failure on, so the exit code rather than a message is what is observable:
// a run that cannot say anything at all still says it failed.
export const reporterWriteFailure = () => {
    /** @typedef {All | Catch | Import | Readdir | Sandbox | Write} _FailOps */
    /** @type {RunInstance<_FailOps, undefined>} */
    const runner = runAll(/** @type {Parameters<typeof runAll<_FailOps, undefined>>[0]} */ ({
        readdir: (_path, _o) => s => [s, ok([{ name: 'a.proof.f.ts', parentPath: '.', isFile: true, isDirectory: false }])],
        import: _path => s => [s, ok({ proof: { x: () => { } } })],
        sandbox: (/** @type {() => unknown} */ f) => (/** @type {undefined} */ s) =>
            [s, ok({ result: ok(f()), duration: 0 })],
        // Benign, like the virtual runner's: this proof is about a reporter
        // that cannot write, and its fixture's tree reads cleanly.
        catch: (/** @type {() => unknown} */ f) => (/** @type {undefined} */ s) =>
            [s, ok(ok(f()))],
        write: (_stream, _data) => s => [s, error(['notImplemented', 'write'])],
    }))
    const [, code] = runner(undefined)(
        /** @type {Effect<_FailOps, 0, number>} */(main(options('.'))))
    assertEq(exitCode(code), 1)
}

/**
 * A `TestContext` that is never invoked. Every mock runner below intercepts the
 * `test` *effect* and reads the context as data, so `test` here exists only to
 * satisfy the type — and it panics rather than answering, so an accidental call
 * fails loudly instead of resolving quietly. A throw is also what lets a pure
 * module satisfy `TestFn` at all: the body's type is `never`, which is
 * assignable to the `Promise<void>` the signature demands, with no `Promise`
 * constructed and no cast.
 *
 * @type {TestContext}
 */
const registerNoopCtx = { test: (_n, _o, _f) => { throw 'registerNoopCtx is data, not a runner' } }

/**
 * Builds a synchronous mock runner for `registerModule`'s `Test`/`All`/`Await`
 * effect operations. Only the `test` op varies between call sites (whether it
 * invokes the registered callback), so `await` is shared here and `all` is
 * `runAll`'s.
 *
 * `testOp` is the `test` op body for a `registerModule` mock; `runner` is
 * threaded in explicitly (rather than closed over) so it can recurse into
 * sub-effects returned by `fn`.
 */
/** @type {(testOp: (
 *     runner: RunInstance<Test | All | Await, readonly string[]>,
 *     ctx: TestContext,
 *     name: string,
 *     expectFailure: boolean,
 *     fn: (t: TestContext) => Effect<Test | All | Await, void, never>,
 * ) => (s: readonly string[]) => readonly [readonly string[], OpResult<void>]
 * ) => RunInstance<Test | All | Await, readonly string[]>} */
const makeRegisterRunner = testOp => {
    /** @typedef {readonly string[]} _RegisterMockState */
    /** @typedef {Test | All | Await} _RegisterMockOps */
    /** @typedef {RunInstance<_RegisterMockOps, _RegisterMockState>} _RegisterRunner */
    /** @type {_RegisterRunner} */
    const runner = runAll(/** @type {Parameters<typeof runAll<_RegisterMockOps, _RegisterMockState>>[0]} */ ({
        test: (ctx, name, xf, fn) => (s, run) => testOp(run, ctx, name, xf, fn)(s),
        await: p => s => /** @type {const} */ ([s, ok([p])]),
    }))
    return runner
}

// Registration supplies the same names to every host-selected context, with
// expected failure kept as data for the adapter or native framework to honor.
export const registerNamesAndExpectations = () => {
    const runner = makeRegisterRunner((_runner, _ctx, name, xf, _fn) => s => {
        assertEq(xf, name === 'import("./a.f.ts").proof.throw.a()')
        return [[...s, name], ok(undefined)]
    })

    const proof = /** @type {const} */ ({
        ok: () => {},
        throw: { a: () => { throw 'expected' } },
    })

    const [names, count] = runner([])(registerModule(registerNoopCtx, './a.f.ts', proof))
    assertEq(names.length, 2)
    assertEq(unwrap(count), 2)
    assertEq(names[0], 'import("./a.f.ts").proof.ok()')
    assertEq(names[1], 'import("./a.f.ts").proof.throw.a()')
}

// The registered callback panics when its own effects cannot be dispatched.
// `Test` hands the body to an external framework that reads a throw and
// nothing else, so a body that could not run must not be reported as a pass —
// which is why `registerOne` ends in a `catchStep` that throws rather than in
// a channel nobody reads.
const registerBodyPanicsOnUndispatchableEffect = () => {
    /** @typedef {readonly string[]} _RegisterMockState */
    /** @typedef {Test | All | Await} _RegisterMockOps */
    /** @typedef {RunInstance<_RegisterMockOps, _RegisterMockState>} _RegisterRunner */
    /** @type {_RegisterRunner} */
    const runner = runAll(/** @type {Parameters<typeof runAll<_RegisterMockOps, _RegisterMockState>>[0]} */ ({
        test: (ctx, _name, _xf, fn) => (s, run) => [run(s)(fn(ctx))[0], ok(undefined)],
        // The runner has no `await`, which is what the body's channel carries.
        await: _p => s => [s, error(['notImplemented', 'await'])],
    }))
    // The leaf's value never needs to be a promise: `registerOne` routes every
    // leaf through the `await` effect unconditionally, and this runner's
    // handler ignores the payload and answers `notImplemented` regardless.
    const proof = /** @type {const} */ ({ a: () => undefined })
    runner([])(registerModule(registerNoopCtx, './a.f.ts', proof))
}

// A `throw`-tagged test whose function completes without throwing (the
// external framework, not this module, is responsible for turning that into
// a failure via `expectFailure`). registerModule's own callback must still
// short-circuit before walking the returned value for sub-tests: it invokes
// the callback and returns without recursing, rather than treating the
// returned object as a sub-tree.
export const registerThrowsWithoutThrowing = () => {
    // Unlike registerNamesAndExpectations' mock, this invokes the registered
    // callback so registerOne's inner `.step` body runs, and asserts the
    // callback is registered with `expectFailure: true`.
    const runner = makeRegisterRunner((runner, ctx, name, xf, fn) => s => {
        assert(xf)
        const [ns] = runner(s)(fn(ctx))
        return [[...ns, name], ok(undefined)]
    })

    // Returns a sub-tree that would register more tests if it were walked.
    const proof = /** @type {const} */ ({ throw: { a: () => ({ sub: () => {} }) } })

    const [names] = runner([])(registerModule(registerNoopCtx, './a.f.ts', proof))
    // Only the throw-test itself is registered; `sub` is never reached.
    assertEq(names.length, 1)
    assertEq(names[0], 'import("./a.f.ts").proof.throw.a()')
}

// registerModule with an empty proof object registers zero tests and
// returns without invoking the mock's `test` op at all.
export const registerEmptyProof = () => {
    const runner = makeRegisterRunner((_runner, _ctx, name, _xf, _fn) => s => [[...s, name], ok(undefined)])
    const [names, count] = runner([])(registerModule(registerNoopCtx, './a.f.ts', {}))
    assertEq(names.length, 0)
    assertEq(unwrap(count), 0)
}

// register (the NodeProgram entry point) against an empty virtual root: no
// modules to register means registerModuleMap short-circuits before ever
// calling the selected TestContext's `test` op, so this reaches that branch
// without hitting the virtual harness's `test: todo` stub.
export const registerEmptyModuleMap = () => {
    const [, code] = virtualAt({})(register(options('.')))
    assertEq(exitCode(code), 0)
}

/**
 * Runs `register` (the `NodeProgram` entry point) with `testContext` over a
 * flat directory of `files`, each import answered by `load`, and answers the
 * `test` calls it made: the context, the name, and whether a throw was
 * expected. With `invoke` set, each registered body is also run, which is how
 * a proof reaches what a registered test does when the framework runs it.
 *
 * @type {(
 *     testContext: TestContext,
 *     files: readonly string[],
 *     load: (path: string) => IoResult<Module>,
 *     invoke: boolean,
 *     select?: (path: string) => boolean,
 *     single?: boolean,
 *     part?: Part,
 * ) => readonly (readonly [TestContext, string, boolean])[]}
 */
const runRegister = (testContext, files, load, invoke, select, single = false, part) => {
    /** @typedef {Test | All | Await} _RegisterMockOps */
    /** The `test` calls made so far, in order. @typedef {readonly (readonly [TestContext, string, boolean])[]} _Calls */
    /** @type {RunInstance<_RegisterMockOps | Readdir | Import, _Calls>} */
    const runner = runAll(/** @type {Parameters<typeof runAll<_RegisterMockOps | Readdir | Import, _Calls>>[0]} */ ({
        readdir: (_path, _o) => s => [s, ok(files.map(name => ({ name, parentPath: '.', isFile: true, isDirectory: false })))],
        import: path => s => [s, load(path)],
        await: p => s => [s, ok([p])],
        test: (ctx, name, xf, fn) => (s, run) => {
            const after = invoke ? run(s)(fn(ctx))[0] : s
            return [[...after, [ctx, name, xf]], ok(undefined)]
        },
    }))
    /** @type {NodeProgramOptions} */
    const opts = {
        ...defaultNodeProgramOptions, env: {}, testContext,
    }
    return runner([])(/** @type {Effect<_RegisterMockOps | Readdir | Import, 0, number>} */ (
        single ? registerOne(opts) : register(opts, select, part)))[0]
}

/**
 * A module whose import succeeds, with one passing leaf.
 *
 * @type {() => IoResult<Module>}
 */
const loadsOk = () => ok({ proof: { ok: () => {} } })

/**
 * A module whose import fails, as a module-level `assert` makes it fail.
 *
 * @type {() => IoResult<Module>}
 */
const loadFails = () => error(['ioError', { message: 'load-time failure' }])

/** Single-directory registration includes every authored sibling proof. */
export const registerOneSiblings = () => {
    /** @type {readonly string[]} */
    const files = ['module.f.js', 'proof.f.mjs', 'split.proof.f.mjs', 'demo.f.mjs',
        'proof.mjs', 'old.f.ts', 'ordinary.mjs']
    const calls = runRegister(registerNoopCtx, files, path => {
        assert(isAuthored(path), path)
        return loadsOk()
    }, false, undefined, true)
    assertEq(calls.map(([, name]) => name).join(','), [
        'import("./demo.f.mjs").proof.ok()',
        'import("./module.f.js").proof.ok()',
        'import("./proof.f.mjs").proof.ok()',
        'import("./split.proof.f.mjs").proof.ok()',
    ].join(','))
}

/** Missing and inert proof values cannot pass as a zero-test native suite. */
export const registerOneRejectsEmpty = () => {
    const [, emptyCode] = virtualAt({})(registerOne(options('elsewhere')))
    assertEq(exitCode(emptyCode), 1)
    for (const value of [undefined, {}, { data: 7 }, { takesArgument: (/** @type {number} */ x) => x }]) {
        const [state, code] = virtualAt({ 'module.f.js': () => ({ proof: value }) })(registerOne(options('elsewhere')))
        assertEq(exitCode(code), 1)
        assert(state.stderr.includes('No runnable proofs'), state.stderr)
    }
}

/** A failed import remains a failing registered proof, not an absent module. */
export const registerOneLoadFailure = () => {
    const calls = runRegister(registerNoopCtx, ['module.f.js'], loadFails, false, undefined, true)
    assertEq(calls.length, 1)
    assertEq(calls[0][1], 'import("./module.f.js").proof()')
}

// Discovery passes the supplied context through unchanged. The synthetic
// runner records context identity without invoking the virtual `test: todo`.
export const registerUsesSuppliedContext = () => {
    /** @type {TestContext} */
    const firstCtx = { test: todo }
    /** @type {TestContext} */
    const secondCtx = { test: todo }

    for (const ctx of [firstCtx, secondCtx]) {
        const calls = runRegister(ctx, ['a.proof.f.ts'], loadsOk, false)
        assertEq(calls.length, 1)
        assert(calls[0][0] === ctx)
        assertEq(calls[0][1], 'import("./a.proof.f.ts").proof.ok()')
    }
}

// A module that will not load is registered as a test of its own, named for
// its proof and not expected to throw, beside the modules that did load. It
// used to fail discovery instead, and `all.test.mjs` does not read the exit
// code that failure produced, so the external runner reported a pass.
export const registerLoadFailure = () => {
    const calls = runRegister(
        registerNoopCtx,
        ['a.f.ts', 'b.proof.f.ts'],
        path => path.endsWith('a.f.ts') ? loadFails() : loadsOk(),
        false)
    assertEq(
        toJson(calls.map(([, name, xf]) => [name, xf])),
        toJson([
            ['import("./a.f.ts").proof()', false],
            ['import("./b.proof.f.ts").proof.ok()', false],
        ]))
}

// What makes that registered test fail: its body throws when the framework
// runs it, which is the one thing an external framework reads as a failure.
const registeredLoadFailureThrows = () => {
    runRegister(registerNoopCtx, ['a.f.ts'], loadFails, true)
}

/**
 * `fjs t` counts a module that will not load as a failed test, describes it
 * with the run's other failures, and still runs the modules beside it.
 *
 * `'a.f.ts': []` is content, not a module, so the virtual `import` refuses it
 * — the virtual stand-in for a module whose evaluation throws. The leaf that
 * stands for it throws when run, which the virtual `sandbox` cannot trap, so
 * this reporter's `test` answers that leaf's outcome itself;
 * `registeredLoadFailureThrows` is where the leaf is run.
 */
export const loadFailureIsAFailedTest = () => {
    /** @type {Reporter<Sandbox | Write>} */
    const reporter = {
        ...makeReporter(),
        test: (file, path, entry) => file === './a.f.ts'
            ? pureOk({ result: error('load-time failure'), duration: 0 })
            : defaultTest(file, path, entry),
    }
    const [finalState, code] = virtualAt({
        'a.f.ts': [],
        'b.proof.f.ts': () => ({ proof: { y: ok0 } }),
    })(testAll(reporter)(options('.')))
    assertEq(exitCode(code), 1)
    assertEq(
        toJson(parseEvents(finalState.stdout)),
        toJson([
            ['start', './a.f.ts', ''],
            ['result', './a.f.ts', ''],
            ['start', './b.proof.f.ts', '.y'],
            ['result', './b.proof.f.ts', '.y'],
            ['summary', 1, 1, 0],
        ]))
}

// direct unit tests for the pure path-format helpers
export const helpers = {
    shouldLoad: () => {
        // all .f.ts / .f.js — FJS modules are safe to bulk-load
        assert(shouldLoad('module.f.ts'))
        assert(shouldLoad('module.f.js'))
        assert(shouldLoad('a.proof.f.ts'))
        assert(shouldLoad('dir/module.f.ts'))
        // vanilla opt-in by filename
        assert(shouldLoad('proof.ts'))
        assert(shouldLoad('proof.js'))
        assert(shouldLoad('proof.mts'))
        assert(shouldLoad('proof.mjs'))
        assert(shouldLoad('math.proof.ts'))
        assert(shouldLoad('math.proof.js'))
        assert(shouldLoad('math.proof.mts'))
        assert(shouldLoad('dir/math.proof.ts'))
        // non-FJS, non-proof vanilla files are not loaded
        assert(!shouldLoad('helper.ts'))
        assert(!shouldLoad('module.ts'))
        assert(!shouldLoad('proof.tsx'))
    },
    fmtImport: () => {
        assertEq(fmtImport('./a.proof.f.ts', []), 'import("./a.proof.f.ts").proof()')
        assertEq(fmtImport('./a.proof.f.ts', ['math', 'add']), 'import("./a.proof.f.ts").proof.math.add()')
        assertEq(fmtImport('./a.proof.f.ts', ['users', '3']), 'import("./a.proof.f.ts").proof.users[3]()')
        assertEq(fmtImport('./a.proof.f.ts', ['x', 'hello world']), 'import("./a.proof.f.ts").proof.x["hello world"]()')
        assertEq(fmtImport('./a.proof.f.ts', ['outer', null, 'inner']), 'import("./a.proof.f.ts").proof.outer().inner()')
    },
    fmtPath: () => {
        assertEq(fmtPath([]), '')
        assertEq(fmtPath(['math', 'add']), '.math.add')
        assertEq(fmtPath(['users', '3', 'name']), '.users[3].name')
        assertEq(fmtPath(['x', 'hello world']), '.x["hello world"]')
        assertEq(fmtPath(['outer', null, 'inner']), '.outer().inner')
    },
    ghEscape: () => {
        assertEq(ghEscape('a%b'), 'a%25b')
        assertEq(ghEscape('a:b'), 'a%3Ab')
        assertEq(ghEscape('a,b'), 'a%2Cb')
        assertEq(ghEscape('a\r\nb'), 'a%0D%0Ab')
        assertEq(ghEscape('a%b:c,d'), 'a%25b%3Ac%2Cd')
    },
    parseTestSet: {
        nullReturnsEmpty: () => {
            const result = parseTestSet(false, null)
            assert(result instanceof Array, result)
            assertEq(result.length, 0)
        },
        functionWithParamsReturnsEmpty: () => {
            const result = parseTestSet(false, (/** @type {number} */ _x) => _x)
            assert(result instanceof Array, result)
            assertEq(result.length, 0)
        },
    },
}

// a passing throw-test emits '# EXPECTED TO THROW' in its output line
const defaultReporterExpectedToThrow = () => {
    // fail0 returns a SandboxResult indicating an error; in a throw context
    // defaultTest inverts it to ok, so defaultReporter.result sees s==='ok' and throws===true
    const [stdout, , exit] = runMain({
        'a.proof.f.mjs': () => ({ proof: { throw: { x: fail0 } } }),
    })
    assertEq(exit, 0)
    assert(stdout.includes('# EXPECTED TO THROW'), stdout)
}

/**
 * `testResult` is where every runner decides what a leaf is called and whether
 * it passed, so these pin both.
 *
 * The result it takes is the one *after* the throw expectation has been
 * applied, which is why an expected throw does not appear here: inverting is
 * `defaultTest`'s job and `invert`'s rule, and this reads whatever that
 * produced.
 */
const testResultProofs = {
    passes: () => {
        const t = testResult('./a.f.mjs', ['x'], { result: ok(1), duration: 0.5 })
        assertEq(t.status, 'passed')
        assertEq(t.duration, 0.5)
        assertEq(t.module, './a.f.mjs')
    },
    fails: () => {
        const t = testResult('./a.f.mjs', ['x'], { result: error('boom'), duration: 2 })
        assertEq(t.status, 'failed')
    },
    // The identity and the key chain come from the same two functions the
    // console runner formats its own output with, so a runner cannot spell
    // either of them its own way by building this record itself.
    namesTheLeaf: () => {
        const path = ['nested', null, 'a.b']
        const t = testResult('./a.f.mjs', path, { result: ok(undefined), duration: 0 })
        assertEq(nameOf(t), fmtImport('./a.f.mjs', path))
        assertEq(nameOf(t), 'import("./a.f.mjs").proof.nested()["a.b"]()')
        assertEq(t.path, fmtPath(path))
    },
}

/**
 * `addResult` is where every runner turns a stream of leaf results into the
 * run's totals — the summary line, the exit code and the browser report's
 * counts all read this fold — so the fold itself is pinned here, not only its
 * end-to-end effects.
 */
const runTotalsProofs = {
    startsEmpty: () => {
        assertEq(zeroTotals.passed, 0)
        assertEq(zeroTotals.failed, 0)
        assertEq(zeroTotals.duration, 0)
    },
    countsByTheSharedStatus: () => {
        const pass = testResult('./a.f.mjs', ['x'], { result: ok(1), duration: 0.5 })
        const fail = testResult('./a.f.mjs', ['y'], { result: error('boom'), duration: 2 })
        const totals = [pass, fail, pass].reduce(addResult, zeroTotals)
        assertEq(totals.passed, 2)
        assertEq(totals.failed, 1)
        assertEq(totals.duration, 3)
    },
}

/**
 * One duration rule for every renderer: milliseconds under a second, seconds
 * from there on, and only the precision is the caller's.
 */
const formatDurationProofs = {
    underASecond: () => assertEq(formatDuration(1)(82.34), '82.3 ms'),
    // From a second on, seconds: the root page's suite is minutes long.
    fromASecond: () => assertEq(formatDuration(1)(1_000), '1.0 s'),
    long: () => assertEq(formatDuration(1)(103_812.4), '103.8 s'),
    // The terminal's precision: a leaf is often well under a millisecond.
    fourDigits: () => {
        assertEq(formatDuration(4)(0), '0.0000 ms')
        assertEq(formatDuration(4)(0.00012), '0.0001 ms')
        assertEq(formatDuration(4)(1_500), '1.5000 s')
    },
}

/** Built-in discovery never imports excluded host or legacy files. */
export const mainSelectsAuthoredOnly = () => {
    const excluded = () => { assert(false, 'excluded module imported') }
    const [stdout, , code] = runMain({
        'a.f.mjs': () => ({ proof: { ok: ok0 } }),
        'b.f.js': () => ({ proof: { ok: ok0 } }),
        'proof.mjs': excluded,
        'old.f.ts': excluded,
        'old.f.mts': excluded,
    })
    assertEq(code, 0)
    assert(stdout.includes('pass: 2, fail: 0, total: 2'), stdout)
}

/** Selective registration shares adapters and excludes imports before evaluation. */
export const registerSelectsProofClass = () => {
    /** @type {readonly string[]} */
    const files = ['a.f.mjs', 'b.f.js', 'proof.mjs', 'old.f.ts', 'ordinary.mjs']
    for (const select of [isAuthored, isHostProof]) {
        const calls = runRegister(registerNoopCtx, files, path => {
            assert(select(path), path)
            return loadsOk()
        }, false, select)
        assertEq(calls.length, files.filter(select).length)
    }
}

/** Nine leaves in three files, one of them the failure of a file that does not load. @type {(path: string) => IoResult<Module>} */
const loadParts = path => path.endsWith('b.f.js') ? loadFails() : ok({ proof: { x: ok0, y: ok0, z: [ok0, ok0] } })

/** The leaves that one part of a small suite registers. @type {(part?: Part) => readonly string[]} */
const partNames = part =>
    runRegister(registerNoopCtx, ['a.f.js', 'b.f.js', 'c.f.js'], loadParts, false, undefined, false, part).map(([, name]) => name)

/** @type {(a: string, b: string) => number} */
const nameOrder = (a, b) => cmp(a)(b)

/** The parts of a suite hold each leaf once, a module that did not load included. */
export const registerParts = () => {
    const all = partNames()
    assertEq(all.length, 9)
    const parts = [0, 1, 2, 3].map(index => partNames({ index, count: 4 }))
    assertStructurallySame(parts.map(part => part.length), [3, 2, 2, 2])
    assertStructurallySame(parts.flat().toSorted(nameOrder), all.toSorted(nameOrder))
    // More parts than leaves: the last ones are empty.
    assertStructurallySame(partNames({ index: 9, count: 10 }), [])
}

/** An unreadable returned tree fails its producing leaf without aborting the run. */
const returnedTreeReadFailure = () => {
    const runner = mockRun(/** @type {Parameters<typeof mockRun<Catch, undefined>>[0]} */ ({
        catch: _read => state => [state, ok(error('unreadable returned tree'))],
    }))
    const effect = runEntries({
        start: () => pureOk(undefined),
        test: () => pureOk({ result: ok({}), duration: 7 }),
        result: (test, sandbox) => {
            assertEq(test.status, 'failed')
            assertEq(sandbox.result[0], 'error')
            assertEq(sandbox.duration, 7)
            return pureOk(undefined)
        },
    })('./fixture.f.mjs', [[['leaf'], { fn: () => undefined, throws: false }]])(zeroState)
    const [, result] = runner(undefined)(effect)
    const state = unwrap(result)
    assertEq(state.totals.failed, 1)
    assertEq(state.totals.passed, 0)
    assertEq(state.aborted, null)
}

/** Failure to read or dispatch a thrown value has one stable description. */
const textUnreadable = () => {
    for (const refused of [false, true]) {
        const runner = mockRun(/** @type {Parameters<typeof mockRun<Catch, undefined>>[0]} */ ({
            catch: _read => state => [state, refused
                ? error(['notImplemented', 'catch'])
                : ok(error('unreadable value'))],
        }))
        const [, result] = runner(undefined)(text(undefined))
        assertEq(unwrap(result), unreadableThrownValue)
    }
}

export const proof = {
    textUnreadable,
    registerOneSiblings,
    registerOneRejectsEmpty,
    registerOneLoadFailure,
    returnedTreeReadFailure,
    mainSelectsAuthoredOnly,
    registerSelectsProofClass,
    registerParts,
    testResult: testResultProofs,
    runTotals: runTotalsProofs,
    formatDuration: formatDurationProofs,
    fmtResult: fmtResultProofs,
    throw: {
        registerBodyPanicsOnUndispatchableEffect,
        registeredLoadFailureThrows,
    },
    flat,
    nested,
    throwKey,
    throwKeyTreeShapedErrorNotWalked,
    throwKeyFail,
    mixedPassFail,
    returnValueSubTree,
    arrayKeys,
    nonTestFilesSkipped,
    multipleFiles,
    throwExpectationUsesStructuralKeys,
    namedExports,
    defaultReporterOutput,
    compiledIn,
    defaultReporterOutputLargeDuration,
    defaultReporterFailOutput,
    defaultReporterFailuresAtEnd,
    defaultReporterFailuresAcrossModules,
    defaultReporterExpectedThrowNotReported,
    defaultReporterOutputDuringATest,
    startSurvivesARunThatDies,
    failuresSurviveARunThatDies,
    aLeafSurvivesItsOwnReportFailing,
    nothingRunsAfterARunIsAbandoned,
    githubReporterOutput,
    reporterWriteFailure,
    registerNamesAndExpectations,
    registerThrowsWithoutThrowing,
    registerEmptyProof,
    registerEmptyModuleMap,
    registerUsesSuppliedContext,
    registerLoadFailure,
    loadFailureIsAFailedTest,
    defaultReporterExpectedToThrow,
    helpers
}
