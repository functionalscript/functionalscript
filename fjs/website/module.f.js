/**
 * Static website generation program: a page per directory of the repository,
 * each carrying the proofs of its own subtree, and the one stylesheet they
 * all link.
 *
 * **Discovery is part of the program, not a script beside it.** Which modules
 * a browser can link is decided by reading their source, which
 * [`./browser-source`](./browser-source/module.f.js) answers, and reading a
 * tree is `readdir` and `readFile` — two operations that already existed. So
 * the whole generator is one effect, and a proof drives it against
 * `effects/node/virtual`'s in-memory tree: a directory of fixtures in, a site
 * out, no filesystem touched. What used to check this was running the command
 * and reading a `git diff`.
 *
 * **It cost 42 s where the script it replaced took 1.65 s; it costs about
 * 13 s now.** Reading a file through the operation decodes it with `text/utf8`'s
 * `utf8ToString`, at ~23 ms per module against ~1 ms for a native read — the
 * walk itself is 0.14 s and a bare read 0.1 s, so decode count was always the
 * whole story. It is recorded where it belongs, in
 * [`../text/todo/utf8-to-string-cost.md`](../text/todo/utf8-to-string-cost.md),
 * with the measurements and with why fanning the reads out does not help.
 *
 * Every authored module used to be decoded three times over: twice by two
 * near-identical folds, one asking whether it exports a `proof` and the
 * other a `demo`, and a third time when the import graph — needed to find
 * what would stop a browser linking it — was walked from an empty graph and
 * read the same module again just for its specifiers. {@link scan} asks
 * both export questions of one read and keeps the specifiers as a byproduct,
 * and {@link readGraph} is seeded with that, so it reads only what a
 * scan of the {@link isAuthored} modules alone could not already have answered
 * — a non-authored dependency, most often.
 *
 * **An empty page is probably a directory that no longer exists.** The
 * generator only ever writes: a page sits next to the source it describes, so
 * switching away from a branch that added a directory can leave its generated
 * `index.html` behind — git will not remove a directory that still holds a
 * file it does not track — and the next build walks that leftover directory
 * and gives it a page with nothing in it. This is a working-tree condition
 * only; a deploy builds from a fresh checkout, so no stale page ever ships.
 * `git clean -Xd` removes the leftover.
 *
 * @module
 *
 * @import { Access, All, Catch, Env, Import, Mkdir, Module, NodeProgramOptions, ReadFile, ReadWhole, Readdir, Rm, Write, WriteBytes, WriteFile, WriteUtf8File } from '../effects/node/types.ts'
 * @import { Effect, IoChannel, IoResult } from '../effects/types.ts'
 * @import { Result } from '../types/result/types.ts'
 * @import { StringSet } from '../types/string_set/types.ts'
 * @import { _DemoPaths, _Demos, _Graph, _Imports } from './private.ts'
 * @import { Header } from './issue/types.ts'
 * @import { OrderedMap } from '../types/ordered_map/types.ts'
 * @import { Build, Dir, PageDemo, Proof, Walked } from './page/types.ts'
 * @import { Element } from '../media/html/types.ts'
 * @import { Demo, DemoEvent } from './demo/types.ts'
 * @import { FetchText, Instantiate } from '../effects/browser/types.ts'
 * @import { MemOperationMap } from '../effects/mock/types.ts'
 * @import { Funding } from './funding/types.ts'
 */

import { entry } from '../types/object/entry/module.f.js'
import { toJson } from '../media/json/module.f.js'
import { codePoints } from '../text/ascii/module.f.js'
import { exists, exitStep, isNotFound, mkdir, readdir, readUtf8File, readWhole, writeChunks, writeUtf8File } from '../effects/node/module.f.js'
import { attemptStep, errorMessage, foldStep, forEachStep, history, historyStep, ioError, mapStep, pureError, pureOk, resultStep, step } from '../effects/module.f.js'
import { exportsDemo, exportsProof, local, specifiers } from './browser-source/module.f.js'
import { basename, concat as pathConcat, parent } from '../path/module.f.js'
import { resolve } from '../path/import/module.f.js'
import { at, empty as emptyMap, entries, setReplace } from '../types/ordered_map/module.f.js'
import { contains, empty as noPaths, set as addPath, values as paths } from '../types/string_set/module.f.js'
import { toArray } from '../types/list/alt/module.f.js'
import { catch_, import_, log } from '../effects/common/module.f.js'
import { run as runInMemory } from '../effects/mock/module.f.js'
import { indexPage, isVersion, releasePage, releasePath, releases } from './changelog/module.f.js'
import { tryParse, tryParseBlocks } from '../media/markdown/module.f.js'
import { devReadmeName, readmeName, readmeNodes, readmeSection, resolveHref, specDir } from './readme/module.f.js'
import { pageRefusal } from '../media/html/module.f.js'
import { error, ok } from '../types/result/module.f.js'
import { stylesheet } from './style/module.f.js'
import { cardContent, cardPage, cardPagePath, cardsPath } from './card/module.f.js'
import { changelogDir, cliDir, fileHref, page, pagePath, prsDir, subtree } from './page/module.f.js'
import { prsPage } from './prs/module.f.js'
import { cliPage } from './cli/module.f.js'
import { hexText, tryFromHexOf } from '../git/oid/module.f.js'
import { fundingPath, parse as parseFunding } from './funding/module.f.js'
import { isAuthored, isThirdParty } from '../dev/module.f.js'
import { header, isIssue } from './issue/module.f.js'
import { cargoDocDir, cargoDocHref, cargoDocPage, crateHref, crateOf, rustdocDir, withPageUrl } from './cargo-doc/module.f.js'
import { origin } from './origin/module.f.js'
import { nameOf } from '../types/object/name/module.f.js'

/**
 * Every directory under `dir`, itself first, with everything each one holds;
 * a directory {@link isThirdParty} names is not entered.
 *
 * This is not `fjs/dev`'s `walk`, which answers the flat list of files it
 * takes, a directory it descends not itself in the answer: a page is written
 * for every directory, an empty one included, so this answers a record per
 * directory. The two share the policy of what not to enter, not the recursion.
 *
 * A directory at a time rather than `readdir`'s own `recursive` option,
 * because recursion there cannot be pruned: it descends into everything and
 * hands back the whole listing to filter afterwards.
 *
 * **Names are sorted here, once.** Both consumers want a stable order — a
 * page whose proof list reordered itself between runs is a diff nobody made,
 * and so is one whose file list did — and the filesystem promises none.
 *
 * Exported for [`./production-site`](./production-site/module.f.js), which
 * resolves its links against the same tree; `_` because that is linkage,
 * not API.
 *
 * @type {(dir: string) => Effect<Readdir, readonly Walked[], IoChannel>}
 */
export const _walk = dir => step(readdir(dir, {}), entries => {
    // `isDirectory` and not `!isFile`: a symbolic link is neither, and
    // `readdir` on one fails with `ENOTDIR` — a build broken by a link
    // somebody left in the tree.
    const files = entries.filter(e => !e.isDirectory).map(nameOf).toSorted()
    const dirs = entries
        // The root PR route, the CLI reference and the Rust API reference
        // are generated output, not source directories. Excluding them
        // keeps consecutive builds' catalogues identical. The production
        // site's build is skipped by every walk (`isThirdParty`).
        .filter(e => e.isDirectory)
        .map(nameOf)
        .filter(name => !isThirdParty(name) && !(dir === '.' && (name === prsDir || name === cliDir || name === cargoDocDir)))
        .toSorted()
    return foldStep(
        pureOk(dirs),
        /** @type {readonly Walked[]} */ ([{ path: dir, files, dirs }]),
        name => found => mapStep(
            _walk(pathConcat(dir)(name)),
            inner => [...found, ...inner]))
})

/** @type {(walked: Walked) => (name: string) => string} */
const inDir = walked => name => pathConcat(walked.path)(name)

/**
 * Every file the walk found, by repository path.
 *
 * @type {(tree: readonly Walked[]) => readonly string[]}
 */
const allFiles = tree => tree.flatMap(walked => walked.files.map(inDir(walked)))

/**
 * Every authored module the walk found, in path order.
 *
 * @type {(tree: readonly Walked[]) => readonly string[]}
 */
const authoredModules = tree => allFiles(tree).filter(isAuthored).toSorted()

/**
 * The module a specifier in `from` leads to, or `null` where a browser could
 * not follow it: a bare package, a `node:` builtin, or a relative specifier
 * [`fjs/path/import`](../path/import/module.f.js)'s `resolve` refuses.
 *
 * That `resolve` is the one the compiler and the virtual host read imports
 * with, so a specifier means the same file here as there: `./x%20y.mjs` is
 * `x y.mjs`, as a browser's request for it is, and `./bad%` names nothing.
 *
 * @type {(from: string) => (specifier: string) => string | null}
 */
const target = from => specifier => local(specifier) ? resolve(from)(specifier) : null

/**
 * `path`'s own {@link _Imports} record: the modules the specifiers `source`
 * names lead to, and, as written, those that lead nowhere a browser can
 * follow and so would stop it linking whatever reaches them.
 *
 * @type {(path: string) => (source: string) => _Imports}
 */
const importsOf = path => source => {
    const found = specifiers(source).map(specifier => /** @type {const} */ ([specifier, target(path)(specifier)]))
    return {
        blockers: found.flatMap(([specifier, to]) => to === null ? [specifier] : []),
        local: found.flatMap(([, to]) => to === null ? [] : [to]),
    }
}

/**
 * Reads one module into the graph, and answers what it newly reaches.
 *
 * **A missing path leaves the graph alone.** The scan is textual, so a module
 * that emits source of its own — this file embeds the page's entry module —
 * offers up import lines that were never its own, and a relative specifier
 * naming no file is the ordinary result. That is the failure this expects, and
 * it is why the deleted `browser-prepare.mjs` swallowed read errors too.
 *
 * **Every other read failure is refused**, because the one that matters is not
 * benign: `readFile` caps a file at 128 KiB, so a module over that size would
 * otherwise read as importing nothing, and a proof reaching it would be
 * selected on the strength of a file nobody read — putting the page's failure
 * *while it links*, before the runner can publish a report, which is the
 * outcome this whole selection exists to prevent. So the generator refuses the
 * input it cannot handle rather than answering with a plausible proof list
 * ([DESIGN.md §10](../../doc/DESIGN.md#10-refuse-what-you-cannot-handle)), and its
 * message is the host's own, naming the file. Dropping such a module as a
 * *blocker* instead would keep the run going, but it costs a `stat` per module
 * and calls a host failure a property of the source. Nothing in the repository
 * is near the cap today, which is why this is a guard and not a chunked read.
 *
 * Not recording an absent path is also what keeps {@link blockersOf}'s "never
 * read" case a real one rather than a defensive branch nothing can reach. It
 * cannot loop: a module that was not read reaches nothing, so it adds nothing
 * to the frontier it would have to come back through.
 *
 * @type {(path: string) => (acc: readonly [_Graph, readonly string[]]) => Effect<ReadFile, readonly [_Graph, readonly string[]], IoChannel>}
 */
const readModule = path => ([graph, reached]) => step(
    attemptStep(readUtf8File(path)),
    read => {
        if (read[0] === 'error') {
            return isNotFound(read[1])
                ? pureOk(/** @type {const} */ ([graph, reached]))
                : pureError(read[1])
        }
        const imports = importsOf(path)(read[1])
        return pureOk(/** @type {const} */ ([
            setReplace(path)(imports)(graph),
            [...reached, ...imports.local],
        ]))
    })

/**
 * Reads every module reachable from `frontier`, one at a time, skipping what
 * the graph already holds — which is also what makes an import cycle
 * terminate.
 *
 * One module is read once however many others import it. That is the whole
 * reason the graph is built before it is asked any questions: the alternative,
 * walking each proof module's closure separately, re-reads the shared half of
 * this repository once per proof.
 *
 * @type {(frontier: readonly string[]) => (graph: _Graph) => Effect<ReadFile, _Graph, IoChannel>}
 */
const readGraph = frontier => graph => {
    const next = frontier.filter(path => at(path)(graph) === null)
    if (next.length === 0) { return pureOk(graph) }
    return step(
        foldStep(pureOk(next), /** @type {readonly [_Graph, readonly string[]]} */ ([graph, []]), readModule),
        ([read, reached]) => readGraph(reached)(read))
}

/**
 * Every module `paths` reach through their local imports, themselves
 * included and in the order they were read: what a page that loads them
 * needs served. A module that is not there is not answered, as
 * {@link readModule} skips it.
 *
 * Exported for [`./production-site`](./production-site/module.f.js), which
 * serves the scripts its pages load; `_` because that is linkage, not API.
 *
 * @type {(paths: readonly string[]) => Effect<ReadFile, readonly string[], IoChannel>}
 */
export const _reachable = paths => mapStep(readGraph(paths)(emptyMap), graph => toArray(entries(graph)).map(([path]) => path))

/**
 * The specifiers that would stop a browser linking `path`, gathered from its
 * whole reachable graph and deduplicated.
 *
 * A path the graph never recorded contributes nothing: it is a relative
 * specifier that named no file, which the textual scan produces and a browser
 * never sees.
 *
 * Empty means the module and everything it imports are plain relative ES
 * modules, which is exactly what a browser can load. Anything else is kept
 * out of what a page loads — and named on it with the blocker, so that an
 * empty list means "no proofs here" and nothing else. Loading it would fail
 * the page *while it links*, before the runner can publish a report, and a
 * proof module is valid FunctionalScript whether or not a browser can link
 * it.
 *
 * @type {(graph: _Graph) => (path: string) => readonly string[]}
 */
const blockersOf = graph => path => {
    /** @type {(frontier: readonly string[], visited: StringSet, found: StringSet) => StringSet} */
    const reach = (frontier, visited, found) => {
        const next = frontier.filter(p => !contains(p)(visited))
        if (next.length === 0) { return found }
        return reach(
            next.flatMap(p => at(p)(graph)?.local ?? []),
            next.reduce((set, p) => addPath(p)(set), visited),
            next.flatMap(p => at(p)(graph)?.blockers ?? [])
                .reduce((set, blocker) => addPath(blocker)(set), found))
    }
    return toArray(paths(reach([path], noPaths, noPaths)))
}

/**
 * The browser-realm proof the website ships: a smoke test that the page it
 * generated has a document at all.
 *
 * It is not authored FunctionalScript and the walk does not look for it, so
 * it is named here — as a proof of `fjs/website/`, which is what it is, so
 * that directory's page runs it and every page above runs it too.
 */
const websiteBrowserProof = 'fjs/website/browser.mjs'

/**
 * The browser proof, if this tree has one.
 *
 * Named rather than assumed: a page that lists a source no one can load fails
 * *while it links*, before the runner can publish a report, which is the
 * outcome the whole selection exists to prevent. A fixture tree has no
 * `fjs/website/`, and neither would a checkout of part of this one.
 *
 * @type {(tree: readonly Walked[]) => readonly string[]}
 */
const browserProofOf = tree =>
    allFiles(tree).includes(websiteBrowserProof) ? [websiteBrowserProof] : []

/**
 * Every proof module the site knows about, each with what stops a browser
 * linking it, in path order.
 *
 * The order is the paths' rather than the walk's, for three reasons that all
 * come from the same place: a directory listing is the filesystem's business,
 * and it differs between machines. Sorting makes two builds of one repository
 * produce identical files, gives every page a list a reader can scan, and
 * runs the proofs in the order `fjs t` runs them so the two reports line up.
 *
 * It is not what makes the slicing work — {@link subtree} filters by prefix
 * and would answer the same in any order. A sorted subtree happens to be a
 * contiguous run; nothing here depends on it.
 *
 * Demos are classified in the same pass, and from the same graph: a page
 * loads a demo the way it loads a proof, so what would stop one would stop the
 * other. They are answered separately because only proofs are listed.
 *
 * **`graph` is a starting point, not an empty one.** {@link scan} already read
 * every authored module once and built its `_Imports` entry as a byproduct of
 * deciding whether it exports a `proof` or a `demo`; seeding {@link readGraph}
 * with that is what lets its own "already in the graph" skip apply to every
 * proof and demo module too, rather than reading each a second time here.
 *
 * **The frontier also names each root's own local imports, not only
 * `proofs` and `demos` themselves — and only theirs.** `readGraph`
 * discovers a module's imports as the *result* of reading it — the one
 * thing seeding skips. A seeded root's own imports would otherwise never
 * reach the frontier at all: `readGraph` sees it is already in the graph,
 * stops there, and a `.mjs` dependency two hops from a proof — outside
 * `scan`'s reach over the {@link isAuthored} modules — is never read, never
 * refused if it cannot be, and never counted as a blocker either. Widening this to every
 * module `scan` touched, not just the selected roots, would pull in a
 * module that is neither a proof nor a demo nor reachable from one; if
 * such a module imports something `readFile` refuses — over the 128 KiB
 * cap, say — that refusal is not benign like a missing path is, and it
 * would abort the whole build over an import nothing here was going to
 * load anyway.
 *
 * @type {(proofs: readonly string[], demos: readonly string[]) => (graph: _Graph) => Effect<ReadFile, readonly [readonly Proof[], readonly Proof[]], IoChannel>}
 */
const classify = (proofs, demos) => graph => {
    const roots = [...proofs, ...demos]
    return step(
        readGraph([...roots, ...roots.flatMap(path => at(path)(graph)?.local ?? [])])(graph),
        graph => {
            /** @type {(paths: readonly string[]) => readonly Proof[]} */
            const classified = paths => paths
                .toSorted()
                .map(name => ({ name, blockers: blockersOf(graph)(name) }))
            return pureOk(/** @type {const} */ ([classified(proofs), classified(demos)]))
        })
}

/**
 * Says what will not run, and how much will.
 *
 * @type {(proofs: readonly Proof[]) => Effect<Write, void, IoChannel>}
 */
const reportClassification = proofs => {
    const blocked = proofs.filter(proof => proof.blockers.length !== 0)
    return step(
        forEachStep(pureOk(blocked), proof =>
            log(`skipped ${nameOf(proof)}: not linkable in a browser (${proof.blockers.join(', ')})`)),
        () => log(`browser proof modules: ${proofs.length - blocked.length} of ${proofs.length}`))
}

/**
 * Every authored module, read once: which export a `proof`, which export a
 * `demo`, both in the path order they were given, and each one's own
 * {@link _Imports} entry in the graph {@link classify} would otherwise read
 * it again to build.
 *
 * **One read, not two.** `exportsProof` and `exportsDemo` are the same
 * question with a different name — `exportsBinding`'s own doc says so — so
 * asking both of one already-read source costs nothing a second read would
 * not have cost twice.
 *
 * @type {(paths: readonly string[]) => Effect<ReadFile, readonly [readonly string[], readonly string[], _Graph], IoChannel>}
 */
const scan = paths => foldStep(
    pureOk(paths),
    /** @type {readonly [readonly string[], readonly string[], _Graph]} */ ([[], [], emptyMap]),
    path => ([proofs, demos, graph]) => mapStep(
        readUtf8File(path),
        source => /** @type {const} */ ([
            exportsProof(source) ? [...proofs, path] : proofs,
            exportsDemo(source) ? [...demos, path] : demos,
            setReplace(path)(importsOf(path)(source))(graph),
        ])))

/**
 * Whether a name is the generator's own output rather than a file a reader
 * would open. `index.html` and the `_`-prefixed files are written by this
 * program, and `.gitignore` keeps them out of the tree for the same reason a
 * page should keep them out of its listing.
 *
 * @type {(name: string) => boolean}
 */
const generatedName = name =>
    name === 'index.html' || name.startsWith('_') || name.startsWith('.')

/**
 * Each directory's demo, by directory, and what was refused.
 *
 * **Discovery is by export, as it is for a proof**: a module is a demo module
 * if and only if it exports `demo`, so the convention holds whether the demo
 * lives in `demo.f.mjs` or beside the implementation in `module.f.mjs`.
 *
 * **The decision is made once per directory, over all of its candidates.** It
 * was a fold with a nullable lookup standing in for a flag, and that could not
 * hold the rule: a stored `null` and a missing key read the same through `at`,
 * so a third demo in a directory was accepted after the second had refused it,
 * and a blocked demo recorded nothing at all, so a linkable one beside it won.
 * Grouping first makes the rule the shape of the code.
 *
 * **Two in one directory is refused, not resolved**, whether or not both could
 * run. A page has one demo section, and choosing between them — by order, or
 * by which happens to link — is exactly the silent precedence the rule exists
 * to prevent.
 *
 * **A demo a browser cannot link is no demo.** The page loads it as it loads a
 * proof, so the same analysis applies; unlike a proof it has nowhere on the
 * page to be listed with its blocker, so it is dropped and said on the console
 * instead.
 *
 * @type {(demos: readonly Proof[]) => readonly [_DemoPaths, readonly string[]]}
 */
const resolveDemos = demos => {
    /** @type {OrderedMap<readonly Proof[]>} */
    const byDir = demos.reduce(
        (map, demo) => {
            const dir = parent(nameOf(demo))
            return setReplace(dir)(/** @type {readonly Proof[]} */ ([...(at(dir)(map) ?? []), demo]))(map)
        },
        /** @type {OrderedMap<readonly Proof[]>} */ (emptyMap))
    return toArray(entries(byDir)).reduce(
        ([found, refused], [dir, candidates]) => {
            if (candidates.length > 1) {
                return /** @type {const} */ ([found, [...refused,
                    `skipped the demo in ${dir}: ${candidates.length} modules export one`
                    + ` (${candidates.map(nameOf).join(', ')})`]])
            }
            const only = candidates[0]
            if (only.blockers.length !== 0) {
                return /** @type {const} */ ([found, [...refused,
                    `skipped ${nameOf(only)}: a demo must link in a browser (${only.blockers.join(', ')})`]])
            }
            return /** @type {const} */ ([setReplace(dir)(`/${nameOf(only)}`)(found), refused])
        },
        /** @type {readonly [_DemoPaths, readonly string[]]} */ ([emptyMap, []]))
}

/**
 * How many times the build performs a demo's `start` at most: each time
 * with the files the times before asked for. A page's start fetches what it
 * shows, and a fetch that waits on an earlier one's answer asks one round
 * later.
 */
export const startRounds = 3

/**
 * A demo's state after its `start`, performed in memory with `files`, the
 * site's files read so far by root-relative path, as a thunk for `catch_`:
 * the paths it asked for that `files` does not hold, and the state, or why
 * there is none. A WebAssembly module is not instantiated, the page does
 * that; any other operation, which a start may perform only in the browser,
 * is a throw here, as is a module that exports no `demo`.
 *
 * @type {(module: Module, files: OrderedMap<IoResult<string>>) => () => readonly [readonly string[], Result<unknown, string>]}
 */
const startedWith = (module, files) => () => {
    const demo = /** @type {Demo<unknown, DemoEvent, FetchText | Instantiate | import('../effects/browser/types.ts').InstantiateIr>} */ (module.demo)
    // A demo with no `update` answers nothing, and starts as it is.
    if (typeof demo.update !== 'function') { return [[], ok(demo.init)] }
    /** @type {MemOperationMap<FetchText | Instantiate | import('../effects/browser/types.ts').InstantiateIr, readonly string[]>} */
    const map = {
        fetchText: path => asked => {
            const file = at(path)(files)
            return file === null ? [[...asked, path], error(ioError({ message: `${path}: not read yet` }))] : [asked, file]
        },
        instantiate: () => asked => [asked, error(ioError({ message: 'the module is instantiated in the browser' }))],
        instantiateIr: () => asked => [asked, error(ioError({ message: 'the IR module is instantiated in the browser' }))],
    }
    const [asked, state] = runInMemory(map)([])(demo.update(demo.init)({ kind: 'start' }))
    return [asked, state[0] === 'error' ? error(String(state[1])) : state]
}

/**
 * A demo's state after its `start`, which the build renders: a reader with
 * JavaScript sees it once the page has loaded what it shows. The build
 * performs the start ({@link startedWith}), reading each file it asks for
 * from the checkout, which is the site; so a page that fetches its source,
 * its Rust and its disassembly, or compiles a sample, carries them in its
 * markup, for a reader without JavaScript and a search engine as for the
 * runtime that takes the section over. Or why there is none: a start that
 * asks for anything but files, fails, or throws.
 *
 * @type {(module: Module) => Effect<Catch | ReadFile, Result<unknown, string>, IoChannel>}
 */
const startedState = module => {
    /** @type {(files: OrderedMap<IoResult<string>>, rounds: number) => Effect<Catch | ReadFile, Result<unknown, string>, IoChannel>} */
    const round = (files, rounds) => step(catch_(startedWith(module, files)), started => {
        if (started[0] === 'error') { return pureOk(error(String(started[1]))) }
        const [asked, state] = /** @type {readonly [readonly string[], Result<unknown, string>]} */ (started[1])
        if (asked.length === 0 || rounds <= 1) { return pureOk(state) }
        const read = foldStep(pureOk(asked), files, path => known => resultStep(readUtf8File(path.slice(1)),
            file => pureOk(setReplace(path)(/** @type {IoResult<string>} */ (file))(known))))
        return step(read, known => round(known, rounds - 1))
    })
    return round(emptyMap, startRounds)
}

/**
 * A demo module's view of `started`, its state after `start`, or of its
 * `init` where there is none, as a thunk for `catch_`: a module that exports
 * no `demo`, or a `view` that throws, is a throw here.
 *
 * @type {(module: Module, started: Result<unknown, string>) => () => unknown}
 */
const firstView = (module, started) => () => {
    const demo = /** @type {Demo<unknown, DemoEvent>} */ (module.demo)
    return demo.view(started[0] === 'ok' ? started[1] : demo.init)
}

/**
 * A demo with the first view the build rendered for it — the view of its
 * state after `start` ({@link startedState}), or `view(init)` where that
 * cannot be had — which the page shows until the runtime has loaded the
 * demo and takes it over.
 *
 * **The demo is imported, not read.** Rendering it means running it, and
 * `import` is the operation that loads a module's exports; the page's own
 * runtime imports the very same module.
 *
 * **A demo that cannot be rendered keeps its page.** One that will not import,
 * exports no `demo`, whose `view` throws, or whose view a page cannot hold
 * ({@link pageRefusal}) is said on the console, and its page
 * gets an empty root, which is what every page had before demos were
 * rendered: the runtime fills it, or shows why it cannot. The build does not
 * stop for one demo, and the reason is not lost.
 *
 * Exported for [`./production-site`](./production-site/module.f.js), whose
 * Demos page shows a demo as a directory's page does; `_` because that is
 * linkage, not API.
 *
 * @type {(path: string) => Effect<Import | Catch | ReadFile | Write, PageDemo, IoChannel>}
 */
export const _prerender = path => {
    /** @type {(reason: string) => Effect<Write, PageDemo, IoChannel>} */
    const skip = reason => mapStep(
        log(`skipped prerendering ${path.slice(1)}: ${reason}`),
        () => ({ path, view: null }))
    // Each link answers the view so far, or the reason there is none, so a
    // failure is carried down the chain rather than branching out of it.
    /** @type {Effect<Import, Result<Module, string>, IoChannel>} */
    const loaded = resultStep(import_(path.slice(1)), imported =>
        pureOk(imported[0] === 'error' ? error(errorMessage(imported[1])) : imported))
    /** @type {Effect<Import | Catch | ReadFile, Result<Element, string>, IoChannel>} */
    const viewed = step(loaded, imported => imported[0] === 'error'
        ? pureOk(imported)
        : step(startedState(imported[1]), started => mapStep(catch_(firstView(imported[1], started)), thrown => thrown[0] === 'error'
            ? error(String(thrown[1]))
            // `catch_` is generic, and the generic is lost on the way through
            // `do_`, so what `view` answers comes back as `unknown`.
            : ok(/** @type {Element} */ (thrown[1])))))
    return step(viewed, view => {
        if (view[0] === 'error') { return skip(view[1]) }
        // The runtime's builders refuse what a page would read otherwise, or
        // run; the page's serializer has no such check, so it is made here.
        const refused = pageRefusal(view[1])
        return refused === null ? pureOk({ path, view: view[1] }) : skip(refused)
    })
}

/**
 * Every demo, with its first view: {@link prerender}, one directory at a time.
 *
 * @type {(paths: _DemoPaths) => Effect<Import | Catch | ReadFile | Write, _Demos, IoChannel>}
 */
const prerenderDemos = paths => foldStep(
    pureOk(entries(paths)),
    /** @type {_Demos} */ (emptyMap),
    ([dir, path]) => demos => mapStep(_prerender(path), demo => setReplace(dir)(demo)(demos)))

/**
 * Whether a directory's contents belong on its parent's page rather than on
 * one of its own.
 *
 * `todo/` is the one such directory: its issues are the parent's open work,
 * and a page of its own would hold nothing else — no module, so no file list,
 * and no `todo/` of its own to list. It is therefore neither given a page nor
 * offered as a subdirectory link, so no link to a missing page can exist.
 *
 * **The whole subtree, not the directory whose own name is `todo`.** The
 * repository root's `todo/` holds four folders of its own, and `todo/demo/`
 * holds a fifth. Excluding only the folder named `todo` gave each of those
 * five a page whose breadcrumb linked `/todo/index.html`, the one page the
 * generator deliberately never writes — five broken links, and the only
 * broken links on the site. What makes an issue folder's contents its
 * parent's business does not stop applying one level down.
 *
 * @type {(path: string) => boolean}
 */
export const isTodoDir = path => path.split('/').includes('todo')

/**
 * Whether a demo lives at `path` or anywhere under it — what marks a
 * directory's entry on its parent's page.
 *
 * **A subtree is a prefix, and the test is on the separator**, as it is for
 * proofs: `fjs/types/` and not `fjs/types`.
 *
 * @type {(demos: _Demos) => (path: string) => boolean}
 */
const holdsDemo = demos => path => toArray(entries(demos))
    .some(([dir]) => dir === path || dir.startsWith(`${path}/`))

/**
 * The paths of the directories that hold a crate rustdoc documented: each has
 * a `Cargo.toml`, and {@link crateOf} its path is among `crates`. The root's
 * `Cargo.toml` is the workspace's, and `.` names no crate.
 *
 * @type {(tree: readonly Walked[]) => (crates: readonly string[]) => readonly string[]}
 */
const crateDirs = tree => crates => tree
    .filter(walked => walked.files.includes('Cargo.toml') && crates.includes(crateOf(walked.path)))
    .map(walked => walked.path)

/**
 * A file the build reads and parses with `parse`.
 *
 * **A file that does not parse stops the build**, naming the file, rather than
 * being listed without what it would say or left out — an issue without its
 * status, a release without its notes, a footer without a channel. The build's
 * channel is `IoChannel`, so the refusal is reported through it rather than
 * beside it: `exitStep` prints the message and exits 1, as it does for a file
 * that could not be read.
 *
 * @type {<T>(path: string, parse: (text: string) => Result<T, string>) => Effect<ReadFile, T, IoChannel>}
 */
const readParsed = (path, parse) => step(readUtf8File(path), text => {
    const [kind, value] = parse(text)
    return kind === 'error'
        ? pureError(ioError({ message: `${path}: ${value}` }))
        : pureOk(value)
})

/**
 * Every issue under a `todo/`, at any depth, with its header, in the walk's
 * order: a `todo/`'s own issues, then each subfolder's. An issue whose header
 * cannot be read stops the build ({@link readParsed}).
 *
 * @type {(tree: readonly Walked[]) => Effect<ReadFile, readonly { readonly path: string, readonly header: Header }[], IoChannel>}
 */
const readIssues = tree => foldStep(
    pureOk(tree.filter(walked => isTodoDir(walked.path)).flatMap(walked => walked.files.filter(isIssue).map(inDir(walked)))),
    /** @type {readonly { readonly path: string, readonly header: Header }[]} */ ([]),
    path => read => mapStep(readParsed(path, header), found => [...read, { path, header: found }]))

/**
 * What a page needs about one directory, from what the walk found in it and
 * in its `todo/`.
 *
 * **Every directory lists its files.** Listing them only where a
 * `module.f.mjs` sat was a guess at which directories hold something a reader
 * would open, and it was wrong on 42 of the 190 pages: `changelog/` has 104
 * release notes and rendered an empty page, `nanvm/lib/src/vm/array/` five
 * Rust sources, `fjs/types/option/` its `types.ts`. What a directory holds is
 * what the walk found in it, minus the generator's own output.
 *
 * **A crate's directory links its API reference, and the directory above it
 * links the reference's index** — `nanvm/lib` its crate, `nanvm` the list of
 * all three — so a reader finds the reference from either. `crates` is
 * {@link crateDirs}'s answer.
 *
 * **Its issues are every one under its `todo/`**, a subfolder's included, each
 * named by its path inside the `todo/`: `todo/blocked/` is issues like the
 * rest, and the folder is part of the name rather than a page of its own.
 *
 * @type {(issues: readonly { readonly path: string, readonly header: Header }[]) => (crates: readonly string[]) => (proofs: readonly Proof[]) => (demos: _Demos) => (walked: Walked) => Dir}
 */
const toDir = issues => crates => proofs => demos => walked => {
    const dirs = walked.dirs.filter(name => name !== 'todo')
    const todo = `${pathConcat(walked.path)('todo')}/`
    return {
        path: walked.path,
        files: walked.files.filter(name => !generatedName(name)),
        dirs,
        demoDirs: dirs.filter(name => holdsDemo(demos)(pathConcat(walked.path)(name))),
        todo: issues.flatMap(({ path, header }) =>
            path.startsWith(todo) ? [{ name: path.slice(todo.length), ...header }] : []),
        proofs: subtree(walked.path)(proofs),
        readme: [],
        demo: at(walked.path)(demos),
        api: crates.includes(walked.path) ? crateHref(crateOf(walked.path)) : null,
        apiIndex: dirs.some(name => crates.includes(pathConcat(walked.path)(name))) ? cargoDocHref : null,
    }
}

/**
 * A release file's version, or `null` for a file that is not one.
 *
 * The version is the file name, which is why no release file carries a
 * heading. `README.md` and `RELEASE.md` describe the format rather than
 * record a release, and are not versions.
 *
 * @type {(name: string) => string | null}
 */
const versionOf = name => {
    if (!name.endsWith('.md')) { return null }
    const version = name.slice(0, -'.md'.length)
    return isVersion(version) ? version : null
}

/**
 * The release index, and one page per release.
 *
 * **A release page is `_`-prefixed**, because `index.html` and the
 * `_`-prefixed names are the only two a generator may write here: the site
 * serves the repository folder itself, and `.gitignore` keeps exactly those
 * out of the tree. A release is not a directory and cannot take the first
 * name, so it takes the second, as `_main.css` does.
 *
 * **A file that does not parse stops the build** ({@link readParsed}), rather
 * than being skipped into a page that quietly lacks a release. The entry format is a convention
 * the repository keeps ([`changelog/README.md`](../../changelog/README.md)),
 * so a file that breaks it is a mistake to report, not a case to handle.
 *
 * `unreleased/` is not read. It is a directory rather than a release file,
 * so it is passed over by the same rule that passes over `README.md` —
 * nothing here assumes it exists, and nothing assumes it is gone.
 *
 * **The walk is what says which files are there**, rather than a second
 * `readdir` of the same directory. It has already listed them, it lists
 * only files — so `unreleased/`, a directory, is passed over without a rule
 * of its own — and a tree that holds no changelog at all simply is not in
 * it, which is how a build over one gets no release pages rather than no
 * build. The generator's own proofs run it over exactly such a tree.
 *
 * @type {(build: Build) => (tree: readonly Walked[]) => Effect<ReadFile | WriteUtf8File | Write, void, IoChannel>}
 */
const writeChangelog = build => tree => {
    const dir = tree.find(walked => walked.path === changelogDir)
    if (dir === undefined) { return pureOk(undefined) }
    const versions = dir.files.map(versionOf).filter(v => v !== null)
    return step(
        forEachStep(pureOk(releases(versions)), release => step(
            readParsed(`${changelogDir}/${release.version}.md`, tryParse),
            document => writeUtf8File(releasePath(release.version), releasePage(build)(release)(document)))),
        () => step(
            writeUtf8File(pagePath(changelogDir), indexPage(build)(versions)),
            () => log(`releases: ${versions.length}`)))
}

/**
 * One file of rustdoc's output, read whole from directory `from` and written
 * under the same name in `to`: byte for byte, but for a page's `og:url`
 * ({@link withPageUrl}), which only a page, an `.html` file, is given.
 *
 * @type {(base: string | null) => (from: string) => (to: string) => (name: string) => Effect<ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>}
 */
const copyRustdocFile = base => from => to => name => step(
    readWhole(`${from}/${name}`),
    chunks => writeChunks(`${to}/${name}`, name.endsWith('.html') ? withPageUrl(base)(`/${to}/${name}`)(chunks) : chunks))

/**
 * One directory of rustdoc's output, copied to the same place under
 * {@link cargoDocDir}. Whole and in chunks, because a rustdoc page outgrows
 * one `Vec`.
 *
 * @type {(base: string | null) => (dir: Walked) => Effect<Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, void, IoChannel>}
 */
const copyRustdocDir = base => dir => {
    const to = `${cargoDocDir}${dir.path.slice(rustdocDir.length)}`
    const made = mkdir(to, { recursive: true })
    return step(made, () => forEachStep(pureOk(dir.files), copyRustdocFile(base)(dir.path)(to)))
}

/**
 * The crates a walk of rustdoc's output documents: each top-level directory
 * with an `index.html`. The others — `static.files`, `src`, `trait.impl` —
 * are rustdoc's shared assets.
 *
 * @type {(tree: readonly Walked[]) => readonly string[]}
 */
const cratesOf = tree => tree
    .filter(dir => dir.files.includes('index.html') && parent(dir.path) === rustdocDir)
    .map(dir => basename(dir.path))

/** rustdoc's output walked, the walk kept for the steps after it. */
const rustdocWalked = history(_walk(rustdocDir))

/**
 * Every directory of rustdoc's output copied under {@link cargoDocDir},
 * answering the crates it documents.
 *
 * @type {(base: string | null) => Effect<Readdir | Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, readonly string[], IoChannel>}
 */
const copyRustdocTree = base => mapStep(
    historyStep(rustdocWalked, tree => forEachStep(pureOk(tree), copyRustdocDir(base))),
    ([, tree]) => cratesOf(tree))

/**
 * rustdoc's output, copied from {@link rustdocDir} to {@link cargoDocDir}
 * with each page's URL under `base`, the build's origin, answering the crates
 * it documents — or `null` when `cargo doc` was not run, which writes nothing
 * and links nothing.
 *
 * **Copied, not served from `target/`**, which holds build artifacts beside
 * the docs; and not produced here, because running `cargo` from the
 * generator is an external tool ([`AGENTS.md` §6](../../AGENTS.md#6-external-tools)).
 * Whoever builds the site runs `cargo doc --no-deps --workspace` first.
 *
 * **Absence is asked of `exists`, not of the walk's `readdir`**, whose
 * `ENOENT` the virtual file system the proofs run on does not yet report
 * ([virtual-error-codes](../effects/node/virtual/todo/virtual-error-codes.md)).
 * Any other failure of either stops the build.
 *
 * @type {(base: string | null) => Effect<Access | Readdir | Mkdir | ReadWhole | Rm | WriteBytes | WriteFile, readonly string[] | null, IoChannel>}
 */
const copyRustdoc = base => step(exists(rustdocDir), found =>
    found ? copyRustdocTree(base) : pureOk(null))

/**
 * The index page over the documented crates, answering them.
 *
 * @type {(build: Build) => (crates: readonly string[]) => Effect<WriteUtf8File | Write, readonly string[], IoChannel>}
 */
const writeCargoDocIndex = build => crates => {
    const written = writeUtf8File(pagePath(cargoDocDir), cargoDocPage(build)(crates))
    const logged = step(written, () => log(`rust crates: ${crates.length}`))
    return mapStep(logged, () => crates)
}

/**
 * The Rust API reference, when there is one: rustdoc's output and the index
 * page over it. Answers the documented crates, none when there is none.
 *
 * @type {(build: Build) => Effect<Access | Readdir | Mkdir | ReadWhole | Rm | WriteBytes | WriteFile | WriteUtf8File | Write, readonly string[], IoChannel>}
 */
const writeCargoDoc = build => step(copyRustdoc(origin(build.branch)), crates =>
    crates === null ? pureOk([]) : writeCargoDocIndex(build)(crates))

/**
 * What a specification directory's `README.dev.md` adds to its page, set
 * after a blank line, or nothing: the dev site shows a specification page
 * whole, and the production site only its `README.md`. Another directory's
 * `README.dev.md` is a file like any other.
 *
 * @type {(dir: Dir) => Effect<ReadFile, string, IoChannel>}
 */
const readDevNotes = dir => dir.files.includes(devReadmeName) && (dir.path === specDir || dir.path.startsWith(`${specDir}/`))
    ? step(readUtf8File(pathConcat(dir.path)(devReadmeName)), text => pureOk(`\n\n${text}`))
    : pureOk('')

/**
 * A directory's `README.md` as the top of its page, or nothing where it has
 * none ([`./readme`](./readme/module.f.js)).
 *
 * **A README the reader refuses is a note on its page, not a failed build.**
 * A release file's author can rewrite an entry the reader refuses; a README
 * is written for GitHub first, and its directory's page is still worth
 * having without it.
 *
 * @type {(commit: string | null) => (isPage: (path: string) => boolean) => (dir: Dir) => Effect<ReadFile, readonly Element[], IoChannel>}
 */
const readReadme = commit => isPage => dir => {
    if (!dir.files.includes(readmeName)) { return pureOk([]) }
    const readme = history(readUtf8File(pathConcat(dir.path)(readmeName)))
    const withNotes = historyStep(readme, () => readDevNotes(dir))
    return mapStep(withNotes, ([notes, text]) => {
        const blocks = tryParseBlocks(`${text}${notes}`)
        return readmeSection(fileHref(commit)(dir.path)(readmeName))(
            blocks[0] === 'error' ? blocks : readmeNodes(resolveHref(commit)(isPage)(dir.path))(blocks[1]))
    })
}

/**
 * Whether a walked directory gets a page of its own: every directory but a
 * `todo/` one, whose issues its parent's page lists, and the changelog,
 * whose page is the release index.
 *
 * @type {(walked: Walked) => boolean}
 */
const hasDirPage = walked => !isTodoDir(walked.path) && walked.path !== changelogDir

/**
 * Whether the site has a page at a repository path: a walked directory's,
 * the changelog's, the pull requests', the CLI reference's and, where
 * `cargo doc` documented `crates`, the Rust API reference's. A README's link
 * to such a path opens its page.
 *
 * Exported for [`./production-site`](./production-site/module.f.js), whose
 * links into the repository open on this site; `_` because that is linkage,
 * not API.
 *
 * @type {(tree: readonly Walked[]) => (crates: readonly string[]) => (path: string) => boolean}
 */
export const _isPage = tree => crates => {
    const pages = [...tree.filter(hasDirPage).map(walked => walked.path), changelogDir, prsDir, cliDir, ...(crates.length === 0 ? [] : [cargoDocDir])]
        .reduce(/** @type {(set: StringSet, path: string) => StringSet} */((set, path) => addPath(path)(set)), noPaths)
    return path => contains(path)(pages)
}

/**
 * One `index.html` per directory, so the tree is walkable from the root.
 *
 * The root's page is the site's own — it carries the heading and the test
 * runner — and every other directory's is {@link page}'s. Both write the same
 * catalogue.
 *
 * **A card page beside each page that has a card** — its README, and the
 * root's always ([`./card`](./card/module.f.js)) — and the list of them in
 * `_cards.json`, which the screenshot step ([`./cards.mjs`](./cards.mjs))
 * turns into the images the pages name.
 *
 * @type {(build: Build) => (tree: readonly Walked[]) => (crates: readonly string[]) => (proofs: readonly Proof[]) => (demos: _Demos) => Effect<ReadFile | WriteUtf8File | Write, void, IoChannel>}
 */
const writePages = build => tree => crates => proofs => demos => step(readIssues(tree), issues => {
    const dirs = tree
        .filter(hasDirPage)
        .map(toDir(issues)(crateDirs(tree)(crates))(proofs)(demos))
    const isPage = _isPage(tree)(crates)
    /** @type {(dir: Dir) => (cards: readonly string[]) => Effect<ReadFile | WriteUtf8File, readonly string[], IoChannel>} */
    const writeDir = dir => cards => step(readReadme(build.commit)(isPage)(dir), readme => {
        const written = writeUtf8File(
            pagePath(dir.path),
            page(build)({ ...dir, readme }))
        const content = cardContent(dir.path)(readme)
        return content === null
            ? mapStep(written, () => cards)
            : step(written, () => mapStep(writeUtf8File(cardPagePath(dir.path), cardPage(content)), () => [...cards, dir.path]))
    })
    return step(
        foldStep(pureOk(dirs), /** @type {readonly string[]} */([]), writeDir),
        cards => step(
            writeUtf8File(cardsPath, toJson(cards)),
            () => log(`directory pages: ${dirs.length}, cards: ${cards.length}, issues: ${issues.length}`)))
})

/**
 * The commit this build is of, as the lowercase hex GitHub links it by, or
 * `null` when the build does not say.
 *
 * **`WORKERS_CI_COMMIT_SHA` is Cloudflare's**, set by Workers Builds on every
 * build it runs, which is how the published site and every branch preview are
 * built. A local build has no such variable, so its links stay on the site it
 * is — which is also the only place its unpushed commits exist.
 *
 * **A value that is not a SHA-1 commit id is refused rather than trusted.** A
 * link built from one is broken on every page, and nothing would say so. The
 * check is `git/oid`'s own reading of an id at the width this repository uses,
 * and writing it back is what makes the spelling lowercase.
 *
 * @type {(env: Env) => string | null}
 */
const commitOf = env => {
    const value = env.WORKERS_CI_COMMIT_SHA
    if (value === undefined) { return null }
    const points = codePoints(value)
    // `tryFromHex` reads bytes and throws on anything wider; an environment
    // variable can hold any text, so a wider code point is refused before it
    // gets there.
    if (points.some(c => c > 0x7f)) { return null }
    const id = tryFromHexOf(20)(points)
    return id === null ? null : hexText(id)
}

/**
 * The branch this build is of, or `null` when the build does not say.
 *
 * **`WORKERS_CI_BRANCH` is Cloudflare's**, set by Workers Builds beside the
 * commit. It is shown as text and linked segment by segment, so any value is
 * safe to take as it is; an empty one names no branch.
 *
 * @type {(env: Env) => string | null}
 */
const branchOf = env => {
    const value = env.WORKERS_CI_BRANCH
    return value === undefined || value === '' ? null : value
}

/**
 * What the build says about where files link, so a deploy log answers it.
 *
 * @type {(env: Env) => (commit: string | null) => string}
 */
const linksNote = env => commit =>
    commit !== null ? `file links: GitHub at ${commit}`
        : env.WORKERS_CI_COMMIT_SHA === undefined ? 'file links: this site'
            : 'file links: this site, because WORKERS_CI_COMMIT_SHA is not a commit id'

/**
 * The funding channels in `funding.json`, which is there. A file that cannot
 * be linked stops the build ({@link readParsed}), so the published site never
 * quietly lacks a channel.
 *
 * @type {Effect<ReadFile, readonly Funding[], IoChannel>}
 */
const fundingRead = readParsed(fundingPath, parseFunding)

/**
 * The funding channels every page's footer links, read from `funding.json`.
 *
 * **A tree without the file gets no footer rather than no build** — every
 * fixture tree the generator's proofs build is one. Whether it is there is
 * asked of the file system, not of the walk, so a program that writes the
 * site's bars without walking the tree reads the same channels
 * ([`./rustdoc-bars`](./rustdoc-bars/module.f.js)).
 *
 * @type {Effect<Access | ReadFile, readonly Funding[], IoChannel>}
 */
const readFunding = step(exists(fundingPath), found =>
    found ? fundingRead : pureOk([]))

/**
 * What a build knows about itself: the commit and the branch the environment
 * names, and the funding channels.
 *
 * Exported for [`./rustdoc-bars`](./rustdoc-bars/module.f.js), which writes
 * the bars from the same build the pages get; `_` because that is linkage,
 * not API.
 *
 * @type {(env: Env) => Effect<Access | ReadFile, Build, IoChannel>}
 */
export const _readBuild = env => mapStep(readFunding, funding => ({ commit: commitOf(env), branch: branchOf(env), funding }))

/**
 * The whole build: the walk, then everything written from it.
 *
 * The {@link Build} is read once the tree has been walked
 * ({@link _readBuild}), so every page builder receives one whole record.
 *
 * @type {(env: Env) => (note: string) => Effect<Access | Readdir | ReadFile | ReadWhole | Rm | WriteBytes | WriteFile | WriteUtf8File | Write | All | Mkdir | Import | Catch, 0, number>}
 */
const program = env => note => exitStep(mapStep(
    step(log(note), () => step(_walk('.'), tree => step(_readBuild(env), build => {
        const authored = authoredModules(tree)
        // One graph over both: a page loads a demo the way it loads a proof,
        // so what would stop one would stop the other.
        const documented = history(writeCargoDoc(build))
        const scanned = historyStep(documented, () => scan(authored))
        return step(scanned, ([[foundProofs, foundDemos, graph], crates]) =>
            step(classify([...foundProofs, ...browserProofOf(tree)], foundDemos)(graph),
                ([proofs, demoProofs]) => {
                    const [demoPaths, refused] = resolveDemos(demoProofs)
                    const reported = step(reportClassification(proofs), () =>
                        forEachStep(pureOk(refused), log))
                    const prerendered = step(reported, () => prerenderDemos(demoPaths))
                    const pages = step(prerendered, demos => writePages(build)(tree)(crates)(proofs)(demos))
                    const changelog = step(pages, () => writeChangelog(build)(tree))
                    const prDirectory = step(changelog, () => mkdir(prsDir, { recursive: true }))
                    const prPage = step(prDirectory, () => writeUtf8File(pagePath(prsDir), prsPage(build)))
                    const cliDirectory = step(prPage, () => mkdir(cliDir, { recursive: true }))
                    const reference = step(cliDirectory, () => writeUtf8File(pagePath(cliDir), cliPage(build)))
                    return step(reference, () => writeUtf8File('_main.css', stylesheet))
                }))
    }))),
    () => undefined))

/** @type {(options: NodeProgramOptions) => Effect<Access | Readdir | ReadFile | ReadWhole | Rm | WriteBytes | WriteFile | WriteUtf8File | Write | All | Mkdir | Import | Catch, 0, number>} */
export const main = ({ env }) => program(env)(linksNote(env)(commitOf(env)))
