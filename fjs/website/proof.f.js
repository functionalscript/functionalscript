/**
 * @import { Dir, State, _Entity } from '../effects/node/virtual/types.ts'
 * @import { Vec } from '../types/bit_vec/types.ts'
 * @import { Env } from '../effects/node/types.ts'
 * @import { Effect } from '../effects/types.ts'
 * @import { FetchText } from '../effects/browser/types.ts'
 */

import { exitCode } from '../effects/node/module.f.js'
import { _reachable, isTodoDir, main, startRounds } from './module.f.js'
import { defaultNodeProgramOptions, emptyState, virtualAt, virtualOperationMap } from '../effects/node/virtual/module.f.js'
import { nodeCommands } from '../effects/node/module.f.js'
import { partialRun } from '../effects/mock/module.f.js'
import { error, ok } from '../types/result/module.f.js'
import { ioError, mapStep, pureError, pureOk, resultStep, step } from '../effects/module.f.js'
import { fetchText, instantiate, instantiateIr } from '../effects/browser/module.f.js'
import { assert, assertEq, assertNotNullish, assertStructurallySame } from '../asserts/module.f.js'
import { utf8 } from '../text/module.f.js'
import { utf8ToString } from '../text/utf8/module.f.js'
import { maxLengthBytes, vec } from '../types/bit_vec/module.f.js'
import { repository } from './page/module.f.js'
import { productionSiteDir } from '../dev/module.f.js'
import { pageUrlMarker } from './cargo-doc/module.f.js'
import { devOrigin } from './origin/module.f.js'
import { hasEntry } from '../types/object/entry/module.f.js'
import { entry } from '../types/object/entry/module.f.js'

/**
 * A file in the virtual tree, from its text.
 *
 * @type {(text: string) => readonly Vec[]}
 */
const file = text => [utf8(text)]

/**
 * An issue in the virtual tree: a title and the header every issue carries.
 *
 * @type {(title: string) => readonly Vec[]}
 */
const issue = title => file(`## ${title}\n\n**Priority:** P3\n**Status:** open\n`)

/** @type {(entity: _Entity | undefined, name: string) => string} */
const textOf = (entity, name) => {
    assert(entity instanceof Array, `expected ${name} to be a file`)
    return entity.map(value => utf8ToString(/** @type {Vec} */ (value))).join('')
}

/**
 * Runs the whole generator over an in-memory tree — which is what moving
 * discovery into FunctionalScript bought: a directory of fixtures in, a site
 * out, no filesystem touched.
 *
 * `env` is the build's environment, empty unless a case is about what the
 * build was told.
 *
 * @type {(tree: Dir, env?: Env) => readonly [State, number]}
 */
const run = (tree, env = {}) => {
    const [generated, result] = virtualAt(tree)(
        main({ ...defaultNodeProgramOptions, env }))
    return [generated, exitCode(result)]
}

/**
 * The pages a successful run wrote, and what it said while writing them.
 *
 * @type {(tree: Dir, env?: Env) => { readonly root: Dir, readonly output: string }}
 */
const generate = (tree, env = {}) => {
    const [generated, code] = run(tree, env)
    assertEq(code, 0)
    return { root: generated.root, output: generated.stdout }
}

/**
 * {@link generate}, with `modules` as what `import` loads, by path.
 *
 * The virtual file system holds a file as either source or a module, and the
 * build needs both of a demo: the source to find it, the module to render it.
 * So the source stays in the tree and the module is answered here. A path
 * with no module fails as the virtual runner's own `import` would; `thrown`
 * is what this runner's `catch` answers instead of running its thunk, because
 * a pure runner cannot catch a throw.
 *
 * @type {(tree: Dir, modules: { readonly [path in string]?: unknown }, thrown?: unknown) => { readonly root: Dir, readonly output: string }}
 */
const generateWith = (tree, modules, thrown) => {
    const run = partialRun(nodeCommands)({
        ...virtualOperationMap,
        import: path => state => {
            const module = entry(modules, path)
            return [state, module === undefined ? error(ioError({ message: `no module ${path}` })) : ok({ demo: module })]
        },
        catch: f => state => [state, ok(thrown === undefined ? ok(f()) : error(thrown))],
    })
    const [generated, result] = run({ ...emptyState, root: tree })(main(defaultNodeProgramOptions))
    assertEq(exitCode(result), 0)
    return { root: generated.root, output: generated.stdout }
}

/**
 * The proof sources a page's own runner script loads, in its order.
 *
 * @type {(page: string) => readonly string[]}
 */
const listed = page => page
    .split('\n')
    .flatMap(line => line.startsWith("    './") ? [line.slice(7, -2)] : [])

/** @type {(root: Dir, path: readonly string[]) => string} */
const pageAt = (root, path) => textOf(
    path.reduce((at, name) => /** @type {Dir} */ (entry(at, name)), root)['index.html'],
    `the page for ${path.join('/')}`)

export const proof = {
    // The production site's build is not source: no walk enters it
    // (`isThirdParty`), so no page is written into it and the root lists none.
    skipsProductionSiteOutput: () => {
        const home = /** @type {const} */ ('<h1>home</h1>')
        assertEq(productionSiteDir, '_production-site')
        const { root } = generate({ '_production-site': { 'index.html': file(home) } })
        assertEq(textOf(/** @type {Dir} */ (entry(root, productionSiteDir))['index.html'], 'the production home page'), home)
        assert(!pageAt(root, []).includes(`/${productionSiteDir}/`), pageAt(root, []))
    },
    // Every module the entries reach through local imports, themselves
    // included; one that is not there is skipped, as the graph skips it.
    reachable: () => {
        const [, result] = virtualAt({
            'a.mjs': file("import { b } from './b.f.js'\nimport x from 'node:fs'\n"),
            'b.f.js': file("import c from './c.f.js'\nexport const b = 0\n"),
        })(_reachable(['a.mjs']))
        assertStructurallySame(result, ok(['a.mjs', 'b.f.js']))
    },
    isTodoDir: () => {
        assert(isTodoDir('spec/todo'))
        assert(isTodoDir('spec/todo/blocked'))
        assert(!isTodoDir('spec'))
        assert(!isTodoDir('spec/todo-list'))
    },
    cli: {
        page: () => {
            const { root } = generate({})
            const html = pageAt(root, ['cli'])
            assert(html.includes('<h1>FunctionalScript CLI</h1>'), html)
            assert(html.includes('id="cas-get"'), html)
            assert(html.includes('href="/_main.css"'), html)
            assert(pageAt(root, []).includes('href="/cli/">CLI</a>'), 'shared navigation')
        },
        repeatBuild: () => {
            const first = generate({ fjs: { cli: {}, website: { cli: {} } } })
            const second = generate(first.root)
            assertEq(pageAt(second.root, []), pageAt(first.root, []))
            assertEq(pageAt(second.root, ['cli']), pageAt(first.root, ['cli']))
            assert(pageAt(second.root, ['fjs']).includes('href="/fjs/cli/index.html"'), 'source CLI page remains')
            assert(!pageAt(second.root, []).includes('href="/cli/index.html" data-kind="dir"'), 'output is not discovered as source')
        },
        routeIsAFile: () => {
            const [, code] = run({ cli: file('occupied') })
            assert(code !== 0)
        },
    },
    rootCatalogue: () => {
        const { root } = generate({ a: {}, todo: { 'a.md': issue('issue') } })
        const html = pageAt(root, [])
        const asideStart = html.indexOf('<aside data-catalogue=""')
        const asideEnd = html.indexOf('</aside>')
        const contents = html.indexOf('<h2>Contents</h2>')
        const issues = html.indexOf('<h2>Issues</h2>')
        assert(asideStart >= 0 && contents > asideStart && contents < asideEnd, html)
        assert(issues > asideStart && issues < asideEnd, html)
        assert(html.indexOf('<h1>FunctionalScript</h1>') > asideEnd, html)
    },
    pullRequests: {
        page: () => {
            const { root } = generate({})
            const html = pageAt(root, ['prs'])
            assert(html.includes('<h1>Pull requests</h1>'), html)
            assert(html.includes('data-pr-refresh'), html)
            assert(html.includes('data-pr-rows'), html)
            assert(html.includes("'/fjs/website/prs-runtime.mjs'"), html)
            assert(pageAt(root, []).includes('href="/prs/index.html">PRs</a>'), pageAt(root, []))
        },
        // A generated route must not become source on the next build.
        repeatBuild: () => {
            const first = generate({ fjs: { website: { prs: {} } } })
            const second = generate(first.root)
            assertEq(pageAt(second.root, []), pageAt(first.root, []))
            assertEq(pageAt(second.root, ['prs']), pageAt(first.root, ['prs']))
            assert(pageAt(second.root, ['fjs', 'website']).includes('href="/fjs/website/prs/index.html"'), 'the module directory remains in the catalogue')
        },
        buildMetadata: () => {
            const { root } = generate({ 'funding.json': file('{"funding":{"channels":[{"description":"Support","address":"https://example.com/"}]}}') }, {
                WORKERS_CI_BRANCH: 'codex/pr-page',
                WORKERS_CI_COMMIT_SHA: '0123456789abcdef0123456789abcdef01234567',
            })
            const html = pageAt(root, ['prs'])
            assert(html.includes('Preview: '), html)
            assert(html.includes('Support FunctionalScript:'), html)
        },
        // A file occupying the reserved route is a failed build, not a
        // success that leaves its navigation link pointing nowhere.
        routeIsAFile: () => {
            const [, code] = run({ prs: file('occupied') })
            assert(code !== 0)
        },
    },
    /**
     * **rustdoc's output is published under `cargo.doc/` when `cargo doc` was
     * run**, with an index page of ours. Each documented crate's directory
     * links its reference, and the directory above it links the index.
     */
    cargoDoc: {
        published: () => {
            const { root, output } = generate({
                'Cargo.toml': file('[workspace]'),
                nanvm: {
                    lib: { 'Cargo.toml': file('[package]') },
                    other: { 'Cargo.toml': file('[package]') },
                },
                target: { doc: {
                    'crates.js': file('crates'),
                    'static.files': { 'main.css': file('css') },
                    nanvm_lib: { 'index.html': file('crate'), vm: { 'index.html': file('module') } },
                } },
            })
            const cargoDoc = /** @type {Dir} */ (root['cargo.doc'])
            assertEq(textOf(cargoDoc['crates.js'], 'crates.js'), 'crates')
            assertEq(textOf(/** @type {Dir} */ (cargoDoc['static.files'])['main.css'], 'main.css'), 'css')
            assertEq(textOf(/** @type {Dir} */ (/** @type {Dir} */ (cargoDoc.nanvm_lib).vm)['index.html'], 'a module page'), 'module')
            assert(pageAt(root, ['cargo.doc']).includes('<a href="/cargo.doc/nanvm_lib/index.html">nanvm_lib</a>'), pageAt(root, ['cargo.doc']))
            assert(pageAt(root, ['nanvm', 'lib']).includes('<a href="/cargo.doc/nanvm_lib/index.html">API documentation</a>'), pageAt(root, ['nanvm', 'lib']))
            assert(pageAt(root, ['nanvm']).includes('<a href="/cargo.doc/index.html">Rust API documentation</a>'), pageAt(root, ['nanvm']))
            // A crate rustdoc did not document is not linked, and neither is
            // the workspace's own `Cargo.toml`, nor the root, whose
            // subdirectory `nanvm` is not a crate.
            assert(!pageAt(root, ['nanvm', 'other']).includes('API documentation'), pageAt(root, ['nanvm', 'other']))
            assert(!pageAt(root, []).includes('API documentation'), pageAt(root, []))
            assert(output.includes('rust crates: 1'), output)
        },
        // Each page is copied with its own URL where the head's marker is;
        // the other files, and every page of a local build, byte for byte.
        pageUrl: () => {
            const doc = { target: { doc: {
                'search.js': file(pageUrlMarker),
                nanvm_lib: { 'index.html': file(`<head>${pageUrlMarker}</head>`) },
            } } }
            const published = /** @type {Dir} */ (generate(doc, { WORKERS_CI_BRANCH: 'main' }).root['cargo.doc'])
            assertEq(textOf(/** @type {Dir} */ (published.nanvm_lib)['index.html'], 'a crate page'),
                `<head><meta property="og:url" content="${devOrigin}/cargo.doc/nanvm_lib/index.html"></head>`)
            assertEq(textOf(published['search.js'], 'search.js'), pageUrlMarker)
            const local = /** @type {Dir} */ (generate(doc).root['cargo.doc'])
            assertEq(textOf(/** @type {Dir} */ (local.nanvm_lib)['index.html'], 'a crate page'), `<head>${pageUrlMarker}</head>`)
        },
        // The bars for rustdoc have one writer, `rustdoc-bars`, which runs
        // before `cargo doc`; the generator, which runs after it, does not.
        rustdocBarsNotHere: () => {
            const { root } = generate({})
            assertEq(root['_rustdoc-head.html'], undefined)
            assertEq(root['_rustdoc-header.html'], undefined)
            assertEq(root['_rustdoc-footer.html'], undefined)
            assertEq(root['_rustdoc.css'], undefined)
        },
        // Without `cargo doc`, nothing is written and nothing is linked.
        absent: () => {
            const { root, output } = generate({ nanvm: { lib: { 'Cargo.toml': file('[package]') } } })
            assertEq(root['cargo.doc'], undefined)
            assert(!pageAt(root, ['nanvm', 'lib']).includes('API documentation'), pageAt(root, ['nanvm', 'lib']))
            assert(!pageAt(root, ['nanvm']).includes('API documentation'), pageAt(root, ['nanvm']))
            assert(!output.includes('rust crates'), output)
        },
        // The copy is generated output: the next build does not list it.
        repeatBuild: () => {
            const first = generate({ target: { doc: { a: { 'index.html': file('a') } } } })
            const second = generate(first.root)
            assertEq(pageAt(second.root, []), pageAt(first.root, []))
            assert(!pageAt(second.root, []).includes('cargo.doc'), pageAt(second.root, []))
        },
        // A `target/doc` that cannot be read is a failed build, not one that
        // quietly publishes no reference.
        unreadable: () => {
            const [, code] = run({ target: { doc: file('not a directory') } })
            assert(code !== 0)
        },
    },
    main: () => {
        assertNotNullish(main(defaultNodeProgramOptions), 'expected a program effect')
    },
    /**
     * **A file links to GitHub when the build names its commit, and to this
     * site when it does not.** The commit comes from `WORKERS_CI_COMMIT_SHA`,
     * which Cloudflare's builds set; a local build has none, and its unpushed
     * commits would open nothing on GitHub anyway.
     */
    fileLinks: {
        withoutACommit: () => {
            const { root, output } = generate({ a: { 'x.md': file('# x') } })
            assert(pageAt(root, ['a']).includes('<a href="/a/x.md" data-kind="file">x.md</a>'), pageAt(root, ['a']))
            assert(output.includes('file links: this site'), output)
        },
        /**
         * **Linked at the commit, spelled lowercase.** Git reads either case
         * and GitHub's URLs are lowercase; the id is read and written back by
         * `git/oid`, which is what normalises it.
         */
        atTheCommit: () => {
            const sha = '0123456789ABCDEF0123456789ABCDEF01234567'
            const lower = sha.toLowerCase()
            const { root, output } = generate(
                { a: { 'x.md': file('# x'), todo: { 'open.md': issue('open') } } },
                { WORKERS_CI_COMMIT_SHA: sha })
            const page = pageAt(root, ['a'])
            assert(page.includes(`<a href="${repository}/blob/${lower}/a/x.md" data-kind="file">x.md</a>`), page)
            assert(page.includes(`<span data-priority="P3">P3</span> <a href="${repository}/blob/${lower}/a/todo/open.md" data-kind="issue" data-issue-status="open">open.md</a>`), page)
            assert(output.includes(`file links: GitHub at ${lower}`), output)
        },
        /**
         * **What a page loads stays on this site.** A proof and a demo are
         * imported by the browser, and GitHub would not serve them as
         * modules — only the links a reader follows move.
         */
        loadsStayHere: () => {
            const { root } = generate(
                { a: { 'proof.f.mjs': file('export const proof = []') } },
                { WORKERS_CI_COMMIT_SHA: '0123456789abcdef0123456789abcdef01234567' })
            assertStructurallySame(listed(pageAt(root, ['a'])), ['proof.f.mjs'])
        },
        /**
         * **A value that is not a commit id is refused, and the log says so.**
         * A link built from `main` or a truncated id would be broken on every
         * page and nothing would report it; a deploy log line does.
         */
        notACommit: () => {
            // `中` is wider than a byte, which is the input `git/oid` throws on
            // rather than refuses — so it is the one that proves the guard in
            // front of it is there. `é` fits a byte and is refused either way.
            for (const value of ['main', '0123456789abcdef', '', '0123456789abcdef0123456789abcdef0123456g', 'é'.repeat(40), '中'.repeat(40)]) {
                const { root, output } = generate({ a: { 'x.md': file('# x') } }, { WORKERS_CI_COMMIT_SHA: value })
                assert(pageAt(root, ['a']).includes('<a href="/a/x.md" data-kind="file">x.md</a>'), value)
                assert(output.includes('file links: this site, because WORKERS_CI_COMMIT_SHA is not a commit id'), output)
            }
        },
    },
    /**
     * **A preview says which branch and commit it is, on every page.** The
     * branch comes from `WORKERS_CI_BRANCH`, set by Cloudflare's builds
     * beside the commit; `main` is the published site, and says nothing.
     */
    preview: {
        everyPage: () => {
            const sha = '0123456789abcdef0123456789abcdef01234567'
            const { root } = generate(
                { a: { 'x.md': file('# x') }, changelog: { '0.1.0.md': file('') } },
                { WORKERS_CI_COMMIT_SHA: sha, WORKERS_CI_BRANCH: 'claude/x' })
            const line = `Preview: <a href="${repository}/tree/claude/x">claude/x</a>`
                + ` @ <a href="${repository}/commit/${sha}">0123456</a>`
            const changelog = /** @type {Dir} */ (root['changelog'])
            for (const [name, html] of [
                ['root', textOf(root['index.html'], 'the root page')],
                ['a', pageAt(root, ['a'])],
                ['releases', textOf(changelog['index.html'], 'the release index')],
                ['0.1.0', textOf(changelog['_0.1.0.html'], 'the release page')],
            ]) {
                assert(html.includes(line), name)
            }
        },
        // An empty branch names none, and the published site is `main`.
        notAPreview: () => {
            for (const branch of ['', 'main']) {
                const { root } = generate({ a: {} }, { WORKERS_CI_BRANCH: branch })
                assert(!pageAt(root, ['a']).includes('data-build'), branch)
            }
        },
    },
    selection: {
        // Every authored module, `.f.mjs` or `.f.js`, that exports a `proof`
        // and imports nothing a browser cannot resolve, in path order — and
        // nothing else in the tree: a `.mjs` is a host's, a `.js` is not
        // FunctionalScript, and `fjs t` runs neither.
        selectsProofModules: () => {
            const { root, output } = generate({
                a: {
                    'module.f.mjs': file('export const x = 1'),
                    'proof.f.mjs': file("export const proof = { t: () => {} }"),
                },
                'b.f.mjs': file('export const proof = []'),
                'c.mjs': file('export const proof = []'),
                'd.f.js': file('export const proof = []'),
                'e.js': file('export const proof = []'),
            })
            assertStructurallySame(listed(pageAt(root, [])), ['a/proof.f.mjs', 'b.f.mjs', 'd.f.js'])
            assert(output.includes('browser proof modules: 3 of 3'), output)
        },
        // A module a browser cannot link is dropped rather than emitted, with
        // the reason said out loud: emitting it would fail the page *while it
        // links*, before the runner can publish a report.
        dropsWhatABrowserCannotLink: () => {
            const { root, output } = generate({
                'a.f.mjs': file("import 'node:fs'\nexport const proof = []"),
                'b.f.mjs': file("import 'left-pad'\nexport const proof = []"),
            })
            assertStructurallySame(listed(pageAt(root, [])), [])
            assert(output.includes('skipped a.f.mjs: not linkable in a browser (node:fs)'), output)
            assert(output.includes('skipped b.f.mjs: not linkable in a browser (left-pad)'), output)
            assert(output.includes('browser proof modules: 0 of 2'), output)
        },
        /**
         * **A blocker is inherited through the whole import graph**, which is
         * the reason `readGraph` reads further than the modules that export a
         * `proof` or a `demo`: a page links a module's imports too, so a proof
         * that is clean on its own face and imports something that is not
         * cannot be loaded either.
         */
        blockersReachThroughImports: () => {
            const { root } = generate({
                'a.f.mjs': file("import './dep.f.mjs'\nexport const proof = []"),
                'dep.f.mjs': file("import 'node:fs'\nexport const x = 1"),
            })
            assertStructurallySame(listed(pageAt(root, [])), [])
        },
        /**
         * **A blocker reached only through a non-authored dependency still
         * counts.** `scan` reads only authored modules, `.f.mjs` and `.f.js`,
         * so a `.mjs` a proof imports has no entry in the graph it seeds —
         * `readGraph` has to discover and read it starting from the seeded
         * proof module's own `local` imports, not from a walk that starts as
         * if nothing were known yet.
         */
        blockerThroughANonAuthoredDependency: () => {
            const { root } = generate({
                'a.f.mjs': file("import './dep.mjs'\nexport const proof = []"),
                'dep.mjs': file("import 'node:fs'\nexport const x = 1"),
            })
            assertStructurallySame(listed(pageAt(root, [])), [])
        },
        // An import cycle terminates: a module already read is not read again,
        // which is the same skip that keeps one module read once however many
        // others import it.
        importCycleTerminates: () => {
            const { root } = generate({
                'a.f.mjs': file("import './b.f.mjs'\nexport const proof = []"),
                'b.f.mjs': file("import './a.f.mjs'\nexport const x = 1"),
            })
            assertStructurallySame(listed(pageAt(root, [])), ['a.f.mjs'])
        },
        /**
         * **A relative specifier naming no file is not a blocker.** The scan is
         * textual, so a module that emits source of its own — the website
         * generator embeds the page's entry module — offers up import lines
         * that were never its own. Nothing can be read at that path, and
         * nothing is what it contributes.
         */
        aSpecifierNamingNoFileIsDropped: () => {
            const { root } = generate({
                'a.f.mjs': file("import './gone.f.mjs'\nexport const proof = []"),
            })
            assertStructurallySame(listed(pageAt(root, [])), ['a.f.mjs'])
        },
        /**
         * **A specifier means what `fjs/path/import`'s `resolve` reads it
         * as** — the resolver the compiler and the virtual host share —
         * which is percent-decoded, as a browser's request for it is.
         * `./dep%20name.mjs` leads to `dep name.mjs`, so that module's
         * blocker is the proof's too.
         */
        anEncodedSpecifierIsDecoded: () => {
            const { root, output } = generate({
                dir: {
                    'main.f.mjs': file("import './dep%20name.mjs'\nexport const proof = []"),
                    'dep name.mjs': file("import 'node:fs'\nexport const x = 1"),
                },
            })
            assertStructurallySame(listed(pageAt(root, [])), [])
            assert(output.includes('skipped dir/main.f.mjs: not linkable in a browser (node:fs)'), output)
        },
        /**
         * **A relative specifier the resolver refuses is a blocker, as
         * written** — not a dropped edge, and not a path with `null` in it.
         * `./bad%` decodes to nothing, so no file is read for it: not even
         * the one literally named `bad%` beside it, whose own blocker never
         * shows. The page names the proof with the specifier, and loads
         * nothing.
         */
        aRefusedSpecifierIsABlocker: () => {
            const { root, output } = generate({
                dir: {
                    'main.f.mjs': file("import './bad%'\nexport const proof = []"),
                    'bad%': file("import 'node:fs'\nexport const x = 1"),
                },
            })
            const page = pageAt(root, ['dir'])
            assert(page.includes('./main.f.mjs — not linkable in a browser: ./bad%'), page)
            assertStructurallySame(listed(page), [])
            assert(output.includes('skipped dir/main.f.mjs: not linkable in a browser (./bad%)\n'), output)
        },
        // Inherited through the import graph, like any other blocker.
        aRefusedSpecifierIsInherited: () => {
            const { root, output } = generate({
                'a.f.mjs': file("import './dep.f.mjs'\nexport const proof = []"),
                'dep.f.mjs': file("import './bad%'\nexport const x = 1"),
            })
            assertStructurallySame(listed(pageAt(root, [])), [])
            assert(output.includes('skipped a.f.mjs: not linkable in a browser (./bad%)'), output)
        },
        /**
         * **A read that failed for any other reason stops the generator.** A
         * file over `readFile`'s 128 KiB cap is the one that matters: swallowed,
         * it reads as a module importing nothing, so its own blockers are
         * invisible and a proof reaching it is selected on the strength of a
         * file nobody read — and the page then fails while it links, which is
         * the outcome the selection exists to prevent.
         *
         * The oversized file here is a `.mjs`, because that is the case only
         * this guard catches: an oversized `.f.mjs` is walked, so `scan`
         * reads it and fails first.
         */
        anUnreadableModuleIsRefused: () => {
            const [generated, code] = run({
                'a.f.mjs': file("import './big.mjs'\nexport const proof = []"),
                // One chunk at the cap plus one byte over it: `readFile` refuses
                // the file rather than answering with part of it.
                'big.mjs': [vec(maxLengthBytes * 8n)(0n), vec(8n)(1n)],
            })
            assertEq(code, 1)
            // The operator is told which file broke the build, not merely that
            // one did: the message is the host's own and names the entry.
            assertEq(
                generated.stderr,
                `File size ${maxLengthBytes + 1n} exceeds maximum allowed size of ${maxLengthBytes} bytes: 'big.mjs'\n`)
        },
        /**
         * **An unreadable import is only the build's problem when something
         * selected can reach it.** `unrelated.f.mjs` exports neither a
         * `proof` nor a `demo`, and nothing that does import it, so its own
         * `big.mjs` is never on the frontier `classify` seeds — reading it
         * would refuse the whole build over a file this run was never going
         * to load, the same failure `anUnreadableModuleIsRefused` above
         * proves happens when a *selected* module reaches one.
         */
        anUnreadableImportOffAnyPathIsIgnored: () => {
            const { root } = generate({
                'a.f.mjs': file('export const proof = []'),
                'unrelated.f.mjs': file("import './big.mjs'\nexport const x = 1"),
                'big.mjs': [vec(maxLengthBytes * 8n)(0n), vec(8n)(1n)],
            })
            assertStructurallySame(listed(pageAt(root, [])), ['a.f.mjs'])
        },
        /**
         * **The browser proof takes its place in path order.** It is appended
         * after the walk's own findings rather than discovered among them, so
         * without a sort it lands last on every page that carries it — a list
         * in path order except for one entry, which is the diff nobody made.
         */
        theBrowserProofSortsIntoPlace: () => {
            const { root } = generate({
                fjs: {
                    website: { 'browser.mjs': file('export const proof = {}') },
                    'z.f.mjs': file('export const proof = []'),
                },
            })
            assertStructurallySame(listed(pageAt(root, [])),
                ['fjs/website/browser.mjs', 'fjs/z.f.mjs'])
        },
        // Where the sources are is the tree's business: a nested directory is
        // walked, and its path is what the root page loads it by.
        walksNestedDirectories: () => {
            const { root } = generate({
                fjs: { types: { list: { 'proof.f.mjs': file('export const proof = []') } } },
            })
            assertStructurallySame(listed(pageAt(root, [])), ['fjs/types/list/proof.f.mjs'])
        },
        /**
         * **Three directories are not this repository's source**, and the test
         * is by segment rather than by prefix — so a `node_modules` nested
         * anywhere is ignored too, which is exactly where one is found.
         */
        ignoresForeignDirectories: () => {
            const { root } = generate({
                node_modules: { 'a.f.mjs': file('export const proof = []') },
                target: { 'b.f.mjs': file('export const proof = []') },
                '.git': { 'c.f.mjs': file('export const proof = []') },
                fjs: {
                    node_modules: { 'd.f.mjs': file('export const proof = []') },
                    'e.f.mjs': file('export const proof = []'),
                },
            })
            assertStructurallySame(listed(pageAt(root, [])), ['fjs/e.f.mjs'])
        },
    },
    pages: {
        /**
         * **Every directory the walk visits gets a page**, so every
         * subdirectory link a page writes resolves. `a/` holds no
         * `module.f.mjs` and still has one — it is the directory that used to
         * be linked to a page nobody generated.
         */
        onePerDirectory: () => {
            const [generated] = run({
                a: { b: { 'module.f.mjs': file('export const x = 1') } },
            })
            const dir = /** @type {Dir} */ (generated.root['a'])
            assert(hasEntry(generated.root, 'index.html'), 'expected a root page')
            assert(hasEntry(dir, 'index.html'), 'expected a page for the module-less directory')
            assert(hasEntry(/** @type {Dir} */ (dir['b']), 'index.html'), 'expected a page for the module directory')
        },
        /**
         * **A file list only where a `module.f.mjs` is**, and the generator's
         * own output is never in it: a page that listed `index.html` or
         * `_main.css` would be listing itself and its stylesheet as source.
         */
        listsAuthoredFilesOnly: () => {
            const [generated] = run({
                a: {
                    'module.f.mjs': file('export const x = 1'),
                    'types.ts': file('export type X = 1'),
                    'notes.md': file('# notes'),
                },
            })
            const page = textOf(/** @type {Dir} */ (generated.root['a'])['index.html'], 'the page')
            assert(page.includes('>module.f.mjs</a>'), page)
            assert(page.includes('>types.ts</a>'), page)
            assert(page.includes('>notes.md</a>'), page)
            assert(!page.includes('>index.html</a>'), page)
            assert(!page.includes('>_main.css</a>'), page)
        },
        /**
         * **A directory lists its files whether or not a module sits among
         * them.** Requiring a `module.f.mjs` was a guess at which directories
         * hold something a reader would open, and it was wrong wherever the
         * content is not FunctionalScript — `changelog/`, with 104 release
         * notes, rendered an empty page.
         */
        listsFilesWithoutAModule: () => {
            const [generated] = run({
                a: { 'notes.md': file('# notes'), b: { 'module.f.mjs': file('export const x = 1') } },
            })
            const page = textOf(/** @type {Dir} */ (generated.root['a'])['index.html'], 'the page')
            assert(page.includes('>notes.md</a>'), page)
            assert(page.includes('<summary><h2>Contents</h2></summary>'), page)
        },
        /**
         * **`todo/` is a section of its parent, not a page.** Its issues are
         * the parent's open work, and a page of its own would hold nothing
         * else — so it is neither generated nor linked, and no link to a
         * missing page can exist.
         */
        todoIsTheParentsSection: () => {
            const [generated] = run({
                a: {
                    'module.f.mjs': file('export const x = 1'),
                    todo: { 'open.md': issue('open') },
                },
            })
            const dir = /** @type {Dir} */ (generated.root['a'])
            const page = textOf(dir['index.html'], 'the page')
            assert(page.includes('<span data-priority="P3">P3</span> <a href="/a/todo/open.md" data-kind="issue" data-issue-status="open">open.md</a>'), page)
            assert(!page.includes('>todo/</a>'), page)
            assert(!hasEntry(/** @type {Dir} */ (dir['todo']), 'index.html'), 'expected no page for todo/')
        },
        /**
         * **An issue is a markdown file.** A `todo/` may hold something else
         * — the repository root's holds `proof.f.mjs`, an authored module the
         * suite runs — and listing it as an issue said it was one.
         */
        issuesAreMarkdown: () => {
            const [generated] = run({
                a: {
                    'module.f.mjs': file('export const x = 1'),
                    todo: { 'open.md': issue('open'), 'proof.f.mjs': file('export const proof = []') },
                },
            })
            const page = textOf(/** @type {Dir} */ (generated.root['a'])['index.html'], 'the page')
            assert(page.includes('>open.md</a>'), page)
            assert(!page.includes('>proof.f.mjs</a>'), page)
        },
        /**
         * **A folder inside a `todo/` is skipped too.** Excluding only the
         * directory whose own name is `todo` gave its subdirectories pages,
         * and `ancestors` put `todo` in each breadcrumb — a link to the one
         * page the generator never writes. What makes an issue folder's
         * contents its parent's business does not stop applying one level
         * down.
         */
        todoSubdirectoriesAreSkippedToo: () => {
            const [generated] = run({
                todo: {
                    'open.md': issue('open'),
                    plan: { 'later.md': issue('later'), deep: { 'x.md': issue('x') } },
                },
            })
            const todo = /** @type {Dir} */ (generated.root['todo'])
            const plan = /** @type {Dir} */ (todo['plan'])
            assert(!hasEntry(todo, 'index.html'), 'expected no page for todo/')
            assert(!hasEntry(plan, 'index.html'), 'expected no page for todo/plan/')
            assert(!hasEntry(/** @type {Dir} */ (plan['deep']), 'index.html'),
                'expected no page for todo/plan/deep/')
        },
        /**
         * **A subfolder's issues are its `todo/`'s.** They are listed with
         * the rest, under the directory that owns the `todo/`, named by
         * their path inside it — `todo/blocked/` is issues like the rest.
         */
        subfolderIssuesAreListed: () => {
            const { root, output } = generate({
                todo: {
                    'open.md': issue('open'),
                    blocked: { 'later.md': issue('later'), deep: { 'x.md': issue('x') } },
                },
            })
            const page = pageAt(root, [])
            assert(page.includes('<span data-priority="P3">P3</span> <a href="/todo/open.md" data-kind="issue" data-issue-status="open">open.md</a>'), page)
            assert(page.includes('<span data-priority="P3">P3</span> <a href="/todo/blocked/later.md" data-kind="issue" data-issue-status="open">blocked/later.md</a>'), page)
            assert(page.includes('<span data-priority="P3">P3</span> <a href="/todo/blocked/deep/x.md" data-kind="issue" data-issue-status="open">blocked/deep/x.md</a>'), page)
            assert(output.includes('issues: 3'), output)
        },
        /**
         * **An issue is listed by the directory that owns its `todo/`, and
         * by no other.** The root's `todo/` is `todo/`, and another
         * directory's `todo/` holds that string too: matched anywhere in the
         * path rather than at its start, the root would list every issue in
         * the tree, each name cut at the wrong place.
         */
        issuesStayWithTheirDirectory: () => {
            const { root } = generate({
                todo: { 'root.md': issue('root') },
                a: { todo: { 'nested.md': issue('nested') } },
            })
            const rootPage = pageAt(root, [])
            assert(rootPage.includes('>root.md</a>'), rootPage)
            assert(!rootPage.includes('nested.md'), rootPage)
            const aPage = pageAt(root, ['a'])
            assert(aPage.includes('<span data-priority="P3">P3</span> <a href="/a/todo/nested.md" data-kind="issue" data-issue-status="open">nested.md</a>'), aPage)
            assert(!aPage.includes('root.md'), aPage)
        },
        /**
         * **A `README.md` documents its directory**, at any depth, and is
         * not listed as an issue — nor read as one, so it needs no header.
         */
        readmeIsNotAnIssue: () => {
            const { root } = generate({
                todo: {
                    'README.md': file('# Issues'),
                    'open.md': issue('open'),
                    demo: { 'README.md': file('# Demo') },
                },
            })
            const page = pageAt(root, [])
            assert(page.includes('>open.md</a>'), page)
            assert(!page.includes('README.md</a>'), page)
        },
        /**
         * **A directory's `README.md` is the top of its page**, its links
         * moved to the site; one the reader refuses stays a link, with why.
         */
        readmeIsRendered: () => {
            const { root } = generate({
                a: { 'README.md': file('# A\n\nSee [b](../b/README.md#x) and [c](c.md).\n') },
                b: { 'README.md': file('| t |\n') },
                c: { 'README.md': file('[up](../../x)\n') },
            })
            const a = pageAt(root, ['a'])
            assert(a.includes('<article data-readme=""><div data-linked-heading=""><h1 id="a">A</h1>'), a)
            assert(a.includes('</div><p>See <a href="/b/index.html#x">b</a> and <a href="/a/c.md">c</a>.</p></article>'), a)
            // The README's title is the page's heading, so the directory's
            // name is not one too.
            assert(!a.includes('<h1>a</h1>'), a)
            const b = pageAt(root, ['b'])
            // A README that is not rendered gives no title: the name does.
            assert(b.includes('</nav><h1>b</h1>'), b)
            assert(b.includes('<a href="/b/README.md">README.md</a> is not rendered here: line 1: a table.'), b)
            const c = pageAt(root, ['c'])
            assert(c.includes('is not rendered here: a link that leaves the repository: ../../x.'), c)
        },
        /**
         * **A specification README's `README.dev.md` is appended to its
         * page**, after a blank line, in the same rendering; another
         * directory's is only a file.
         */
        specificationDevNotes: () => {
            const { root } = generate({
                spec: {
                    'README.md': file('# S\n\nPublic.\n'),
                    'README.dev.md': file('## Development notes\n\nSee [S](./README.md).\n'),
                    a: { 'README.md': file('# A\n'), 'README.dev.md': file('## Hidden\n') },
                },
                b: { 'README.md': file('# B\n'), 'README.dev.md': file('## Not appended\n') },
            })
            const s = pageAt(root, ['spec'])
            assert(s.includes('<h1 id="s">S</h1>') && s.includes('<p>Public.</p>'), s)
            assert(s.includes('<h2 id="development-notes">Development notes</h2>'), s)
            assert(s.includes('<p>See <a href="/spec/index.html">S</a>.</p>'), s)
            const a = pageAt(root, ['spec', 'a'])
            assert(a.includes('<h2 id="hidden">Hidden</h2>'), a)
            const b = pageAt(root, ['b'])
            assert(b.includes('<h1 id="b">B</h1>') && !b.includes('Not appended'), b)
        },
        readmeGeneratedRoutes: () => {
            const { root } = generate({
                'README.md': file('[CLI](/cli/) and [PRs](/prs/) and [Rust](/cargo.doc/)'),
                target: { doc: { nanvm_lib: { 'index.html': file('crate') } } },
            }, { WORKERS_CI_COMMIT_SHA: '0123456789abcdef0123456789abcdef01234567' })
            const page = pageAt(root, [])
            for (const route of ['cli', 'prs', 'cargo.doc']) {
                assert(page.includes(`href="/${route}/index.html"`), page)
            }
        },
        /**
         * **An issue whose header cannot be read stops the build**, naming
         * the file, rather than being listed with a guess.
         */
        anUnreadableHeaderStopsTheBuild: () => {
            const [generated, code] = run({ a: { todo: { 'typo.md': file('## typo\n\n**Priority:** P3\n**Status:** opne\n') } } })
            assertEq(code, 1)
            assert(generated.stderr.includes('a/todo/typo.md: unknown status `opne`'), generated.stderr)
        },
        // The breadcrumb walks back to the root through pages that exist.
        breadcrumbReachesTheRoot: () => {
            const [generated] = run({ a: { b: { 'module.f.mjs': file('export const x = 1') } } })
            const page = textOf(
                /** @type {Dir} */ (/** @type {Dir} */ (generated.root['a'])['b'])['index.html'],
                'the page')
            assert(page.includes('<a href="/index.html">root</a>'), page)
            assert(page.includes('<a href="/a/index.html">a</a>'), page)
        },
        // An ignored directory is not walked, so it gets no page either.
        ignoredDirectoriesGetNoPage: () => {
            const [generated] = run({ node_modules: { a: { 'module.f.mjs': file('export const x = 1') } } })
            assert(
                !hasEntry(/** @type {Dir} */ (generated.root['node_modules']), 'index.html'),
                'expected no page inside node_modules')
        },
        /**
         * **A page runs the proofs of its own subtree**, named as `fjs t`
         * names them from that directory — one test, one name, however it is
         * reached.
         */
        aPageRunsItsSubtree: () => {
            const { root } = generate({
                a: {
                    'proof.f.mjs': file('export const proof = []'),
                    b: { 'proof.f.mjs': file('export const proof = []') },
                },
                c: { 'proof.f.mjs': file('export const proof = []') },
            })
            // Path order, which the page's slice keeps: `a/b/proof.f.mjs`
            // sorts before `a/proof.f.mjs`, on the root page and on `a`'s.
            assertStructurallySame(listed(pageAt(root, [])),
                ['a/b/proof.f.mjs', 'a/proof.f.mjs', 'c/proof.f.mjs'])
            assertStructurallySame(listed(pageAt(root, ['a'])),
                ['b/proof.f.mjs', 'proof.f.mjs'])
            assertStructurallySame(listed(pageAt(root, ['a', 'b'])), ['proof.f.mjs'])
        },
        // A directory that proves nothing has no suite section, so no button
        // promises a run that would do nothing.
        aDirectoryWithoutProofsHasNoSection: () => {
            const { root } = generate({ a: { 'notes.md': file('# notes') } })
            const page = pageAt(root, ['a'])
            assert(!page.includes('<summary><h2>Emergent Testing</h2>'), page)
            assert(!page.includes('data-test-run'), page)
        },
        /**
         * **A proof a browser cannot link is named on its page with the
         * blocker**, and left out of what the page loads: an empty list would
         * leave "nothing here" and "nothing that runs here" indistinguishable.
         */
        aBlockedProofIsNamedNotHidden: () => {
            const { root } = generate({
                a: { 'proof.f.mjs': file("import 'node:fs'\nexport const proof = []") },
            })
            const page = pageAt(root, ['a'])
            assert(page.includes('./proof.f.mjs — not linkable in a browser: node:fs'), page)
            assertStructurallySame(listed(page), [])
            // Nothing here can run, so nothing offers to run it: a run over an
            // empty source list would report a green verdict for a subtree
            // where nothing ran.
            assert(!page.includes('data-test-run'), page)
            assert(!page.includes('startBrowserTestSources'), page)
        },
    },
    /**
     * The release history, which is the one part of the site read out of a
     * directory rather than walked into one. A release is not a directory and
     * cannot take the `index.html` name, so it takes the other name a
     * generator may write here, as `_main.css` does.
     */
    changelog: {
        indexAndAPagePerRelease: () => {
            const { root } = generate({
                changelog: {
                    '0.2.0.md': file('- `a`: two\n'),
                    '0.10.0.md': file('- **BREAKING CHANGES:** `b`: ten (#7)\n'),
                },
            })
            const index = pageAt(root, ['changelog'])
            // Ordered by version, not by name: 0.10.0 follows 0.2.0 as text
            // and precedes it as a release.
            assert(index.indexOf('_0.10.0.html') < index.indexOf('_0.2.0.html'), index)
            const dir = /** @type {Dir} */ (root['changelog'])
            assert(textOf(dir['_0.2.0.html'], '0.2.0').includes('<code>a</code>: two'), '0.2.0')
            const ten = textOf(dir['_0.10.0.html'], '0.10.0')
            assert(ten.includes('<strong>BREAKING CHANGES:</strong>'), ten)
            // A bare reference becomes the link it names.
            assert(ten.includes('/pull/7">#7</a>'), ten)
            // Each page links the release before it by version, not by name:
            // 0.2.0 is 0.10.0's previous, and 0.10.0 is 0.2.0's next.
            assert(ten.includes('href="/changelog/_0.2.0.html" rel="prev"'), ten)
            assert(!ten.includes('rel="next"'), ten)
            const two = textOf(dir['_0.2.0.html'], '0.2.0')
            assert(two.includes('href="/changelog/_0.10.0.html" rel="next"'), two)
            assert(!two.includes('rel="prev"'), two)
        },
        // The version is the file name, so a file whose name is not one
        // describes the format rather than recording a release — and a file
        // that is not Markdown at all is not even that.
        skipsWhatIsNotARelease: () => {
            const { root } = generate({
                changelog: {
                    '0.2.0.md': file('- `a`: two\n'),
                    'README.md': file('# The format\n'),
                    'notes.txt': file('not markdown at all'),
                },
            })
            const index = pageAt(root, ['changelog'])
            assert(index.includes('_0.2.0.html'), index)
            assert(!index.includes('README'), index)
        },
        /**
         * **The landing page links the releases**, which is the last of the
         * four things the changelog issue asked for and was the one no proof
         * watched: deleting the link left the whole suite green. It is also
         * the only one a reader reaches the feature through at all.
         */
        theLandingPageLinksIt: () => {
            const { root } = generate({ changelog: { '0.2.0.md': file('- a: two\n') } })
            assert(pageAt(root, []).includes('href="/changelog/index.html"'), pageAt(root, []))
        },
        // A name that begins with a digit but is no version is not one.
        // Publishing it would put a release whose numbers include `NaN` in
        // the index, ordered against the rest as neither before nor after.
        skipsAMisspeltVersion: () => {
            const { root } = generate({
                changelog: {
                    '0.2.0.md': file('- `a`: two\n'),
                    '0.51.O.md': file('- `b`: a typo for a zero\n'),
                },
            })
            const index = pageAt(root, ['changelog'])
            assert(index.includes('_0.2.0.html'), index)
            assert(!index.includes('0.51.O'), index)
        },
        // An empty file records a release that shipped no notable change,
        // which the page says rather than showing an empty list.
        anEmptyReleaseSaysSo: () => {
            const { root } = generate({ changelog: { '0.3.0.md': file('') } })
            const page = textOf(/** @type {Dir} */ (root['changelog'])['_0.3.0.html'], '0.3.0')
            assert(page.includes('shipped no notable change'), page)
        },
        // `unreleased/` is a directory, so the walk lists it among the
        // directories and never among the files a release is read from.
        passesOverUnreleased: () => {
            const { root } = generate({
                changelog: {
                    '0.2.0.md': file('- `a`: two\n'),
                    unreleased: { '99.md': file('- `x`: pending\n') },
                },
            })
            const index = pageAt(root, ['changelog'])
            assert(index.includes('_0.2.0.html'), index)
            assert(!index.includes('_99.html'), index)
        },
        // A file that does not parse stops the build rather than being
        // skipped into an index that quietly lacks a release.
        anUnparsableReleaseStopsTheBuild: () => {
            const [, code] = run({ changelog: { '0.4.0.md': file('- `unclosed\n') } })
            assertEq(code, 1)
        },
    },
    /**
     * **Every page closes with the funding links from `funding.json`**, and
     * a tree without that file gets pages without a footer rather than no
     * build.
     */
    funding: {
        everyPage: () => {
            const { root } = generate({
                'funding.json': file('{"funding":{"channels":[{"address":"https://patreon.com/x","description":"Patreon"}]}}'),
                a: { 'x.md': file('# x') },
                changelog: { '0.1.0.md': file('') },
            })
            const link = '<a href="https://patreon.com/x">Patreon<span aria-hidden="true"> ↗</span></a></footer>'
            assert(pageAt(root, []).includes(link), pageAt(root, []))
            assert(pageAt(root, ['a']).includes(link), pageAt(root, ['a']))
            assert(pageAt(root, ['changelog']).includes(link), pageAt(root, ['changelog']))
            const release = textOf(/** @type {Dir} */ (root['changelog'])['_0.1.0.html'], 'the release page')
            assert(release.includes(link), release)
        },
        noFile: () => {
            const { root } = generate({ a: { 'x.md': file('# x') } })
            assert(!pageAt(root, []).includes('<footer'), pageAt(root, []))
        },
        // A file that is there and cannot be linked stops the build, so the
        // published site never quietly lacks a channel.
        aBadFileStopsTheBuild: () => {
            const [generated, code] = run({ 'funding.json': file('{"funding":{"channels":[{"address":"http://x"}]}}') })
            assertEq(code, 1)
            assert(generated.stderr.includes('funding.json: '), generated.stderr)
        },
    },
    demos: {
        /**
         * **A demo is found by its export, not its filename**, so it may live
         * in `demo.f.mjs` or beside the implementation, exactly as a proof may.
         */
        foundByExport: () => {
            const { root } = generate({
                a: { 'demo.f.mjs': file('export const demo = {}') },
                b: { 'module.f.mjs': file('export const x = 1\nexport const demo = {}') },
            })
            assert(pageAt(root, ['a']).includes('data-demo="/a/demo.f.mjs"'), pageAt(root, ['a']))
            assert(pageAt(root, ['b']).includes('data-demo="/b/module.f.mjs"'), pageAt(root, ['b']))
        },
        /**
         * **The page holds the demo's first view**, so the demo shows before
         * the runtime has loaded it: the build imports the demo and renders
         * `view(init)` into its root.
         */
        prerendered: () => {
            const { root } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}') } },
                { 'a/demo.f.mjs': { init: 'hi', view: (/** @type {string} */ s) => ['p', s] } })
            const page = pageAt(root, ['a'])
            assert(page.includes('<div data-demo="/a/demo.f.mjs" data-demo-scope="/a/demo.f.mjs"><p>hi</p></div>'), page)
        },
        /**
         * **The page holds the demo after its `start`**: the build performs
         * it, reading each file it fetches from the checkout, round after
         * round, so a fetch that waits on another's answer is read too.
         */
        prerenderedStarted: () => {
            /** @type {(path: string) => Effect<FetchText, string, never>} */
            const fetched = path => resultStep(fetchText(path), r => pureOk(r[0] === 'ok' ? r[1] : 'missing'))
            const demo = {
                init: 'loading',
                view: (/** @type {string} */ s) => ['p', s],
                // `/a/x.txt` names the next file, which is fetched once it arrives.
                update: () => () => step(fetched('/a/x.txt'), first => mapStep(fetched(first.trim()), second => `${first.trim()} then ${second.trim()}`)),
            }
            const { root } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}'), 'x.txt': file('/a/y.txt\n'), 'y.txt': file('two\n') } },
                { 'a/demo.f.mjs': demo })
            const page = pageAt(root, ['a'])
            assert(page.includes('<p>/a/y.txt then two</p>'), page)
        },
        // A chain longer than the rounds the build gives it stops at the last
        // round's state; a missing file and a module are answered as such.
        prerenderedRounds: () => {
            /** @type {(path: string) => Effect<FetchText, string, never>} */
            const fetched = path => resultStep(fetchText(path), r => pureOk(r[0] === 'ok' ? r[1].trim() : 'missing'))
            const demo = {
                init: 'loading',
                view: (/** @type {string} */ s) => ['p', s],
                update: () => () => step(fetched('/a/1'), one => step(fetched(one), two => step(fetched(two), three =>
                    step(fetched('/a/none'), none => resultStep(instantiate('/a/m.wasm'), wasm => pureOk(`${three} ${none} ${wasm[0]}`)))))),
            }
            const { root } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}'), '1': file('/a/2'), '2': file('/a/3'), '3': file('/a/4'), '4': file('four') } },
                { 'a/demo.f.mjs': demo })
            const page = pageAt(root, ['a'])
            assert(page.includes(`<p>missing missing error</p>`), page)
            assert(startRounds === 3)
        },
        // An IR instantiate during start is refused in the build, as Rust→WASM is.
        prerenderedIr: () => {
            const demo = {
                init: 'loading',
                view: (/** @type {string} */ s) => ['p', s],
                update: () => () => resultStep(
                    instantiateIr('/a/p.ir.wasm', 'run'),
                    ir => pureOk(ir[0])),
            }
            const { root } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}') } },
                { 'a/demo.f.mjs': demo })
            assert(pageAt(root, ['a']).includes('<p>error</p>'))
        },
        // A start that fails keeps the first view.
        prerenderedFailedStart: () => {
            const demo = { init: 'first', view: (/** @type {string} */ s) => ['p', s], update: () => () => pureError('no') }
            const { root } = generateWith({ a: { 'demo.f.mjs': file('export const demo = {}') } }, { 'a/demo.f.mjs': demo })
            assert(pageAt(root, ['a']).includes('<p>first</p>'))
        },
        /**
         * **A demo the build cannot render keeps its page**, with the empty
         * root the runtime fills, and the build says why. Here it will not
         * import: the virtual tree holds its source, not a module.
         */
        notImportedKeepsAnEmptyRoot: () => {
            const { root, output } = generate({ a: { 'demo.f.mjs': file('export const demo = {}') } })
            const page = pageAt(root, ['a'])
            assert(page.includes('<div data-demo="/a/demo.f.mjs" data-demo-scope="/a/demo.f.mjs"></div>'), page)
            assert(output.includes("skipped prerendering a/demo.f.mjs: 'demo.f.mjs' is not a JsModule"), output)
        },
        // A `view` that throws is the same: an empty root, and the reason.
        throwingViewKeepsAnEmptyRoot: () => {
            const { root, output } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}') } },
                { 'a/demo.f.mjs': {} },
                'broken')
            const page = pageAt(root, ['a'])
            assert(page.includes('<div data-demo="/a/demo.f.mjs" data-demo-scope="/a/demo.f.mjs"></div>'), page)
            assert(output.includes('skipped prerendering a/demo.f.mjs: broken'), output)
        },
        /**
         * **A view holding a `script` is not written into the page.** The
         * runtime's builders refuse one because it would run, and a page
         * would run it too.
         */
        scriptKeepsAnEmptyRoot: () => {
            const { root, output } = generateWith(
                { a: { 'demo.f.mjs': file('export const demo = {}') } },
                { 'a/demo.f.mjs': { init: null, view: () => ['div', ['script', 'alert(1)']] } })
            const page = pageAt(root, ['a'])
            assert(page.includes('<div data-demo="/a/demo.f.mjs" data-demo-scope="/a/demo.f.mjs"></div>'), page)
            assert(!page.includes('alert(1)'), page)
            assert(output.includes('skipped prerendering a/demo.f.mjs: media/html: a `script` element is refused'), output)
        },
        // A directory with no demo module has no demo section, like every
        // other empty section.
        omittedWithoutOne: () => {
            const { root } = generate({ a: { 'module.f.mjs': file('export const x = 1') } })
            const page = pageAt(root, ['a'])
            assert(!page.includes('<summary><h2>Demo</h2></summary>'), page)
            assert(!page.includes('<div data-demo='), page)
        },
        /**
         * **Two demos in one directory is refused, not resolved.** A page has
         * one demo section, and a precedence rule would decide silently which
         * of them a reader is looking at.
         */
        twoIsRefused: () => {
            const { root, output } = generate({
                a: {
                    'demo.f.mjs': file('export const demo = {}'),
                    'module.f.mjs': file('export const demo = {}'),
                },
            })
            assert(!pageAt(root, ['a']).includes('<div data-demo='), pageAt(root, ['a']))
            assert(output.includes(
                'skipped the demo in a: 2 modules export one (a/demo.f.mjs, a/module.f.mjs)'), output)
        },
        /**
         * **A third does not slip through behind a refusal.** The decision was
         * a fold that marked a refused directory with an absent value, and an
         * absent value reads the same as a directory never seen — so the third
         * demo found the slot free and took it.
         */
        threeAreRefused: () => {
            const { root, output } = generate({
                a: {
                    'demo.f.mjs': file('export const demo = {}'),
                    'module.f.mjs': file('export const demo = {}'),
                    'other.f.mjs': file('export const demo = {}'),
                },
            })
            assert(!pageAt(root, ['a']).includes('<div data-demo='), pageAt(root, ['a']))
            assert(output.includes('skipped the demo in a: 3 modules export one'), output)
        },
        /**
         * **A demo that cannot link does not hand the slot to its neighbour.**
         * Two modules export one, so the directory is ambiguous however few of
         * them could run: choosing the one that happens to link is the silent
         * precedence the rule exists to prevent.
         */
        aBlockedOneDoesNotYieldToItsNeighbour: () => {
            const { root, output } = generate({
                a: {
                    'demo.f.mjs': file("import 'node:fs'\nexport const demo = {}"),
                    'module.f.mjs': file('export const demo = {}'),
                },
            })
            assert(!pageAt(root, ['a']).includes('<div data-demo='), pageAt(root, ['a']))
            assert(output.includes('skipped the demo in a: 2 modules export one'), output)
        },
        /**
         * **A demo a browser cannot link is no demo.** The page loads it the
         * way it loads a proof, so the same analysis applies — and unlike a
         * proof it has nowhere on the page to be listed with its blocker, so
         * it is dropped and said out loud.
         */
        oneThatCannotLinkIsDropped: () => {
            const { root, output } = generate({
                a: { 'demo.f.mjs': file("import 'node:fs'\nexport const demo = {}") },
            })
            assert(!pageAt(root, ['a']).includes('<div data-demo='), pageAt(root, ['a']))
            assert(output.includes('skipped a/demo.f.mjs: a demo must link in a browser (node:fs)'), output)
        },
        // A specifier the resolver refuses stops a demo as it stops a proof.
        oneWithARefusedImportIsDropped: () => {
            const { root, output } = generate({
                a: { 'demo.f.mjs': file("import './bad%'\nexport const demo = {}") },
            })
            assert(!pageAt(root, ['a']).includes('<div data-demo='), pageAt(root, ['a']))
            assert(output.includes('skipped a/demo.f.mjs: a demo must link in a browser (./bad%)'), output)
        },
        /**
         * **A demo at the repository root belongs to the root page.** Its
         * path has no directory in it, which is the one case where a module's
         * own directory has to be named rather than sliced off.
         */
        oneAtTheRoot: () => {
            const { root } = generate({ 'demo.f.mjs': file('export const demo = {}') })
            assert(pageAt(root, []).includes('data-demo="/demo.f.mjs"'), pageAt(root, []))
        },
        /**
         * **A directory is marked when a demo is anywhere under it**, so the
         * marks lead from the root down to the demo: `a` on the root page,
         * `b` on `a`'s, and not `c`, which holds none.
         */
        markedOnTheWayDown: () => {
            const { root } = generate({
                a: {
                    b: { 'demo.f.mjs': file('export const demo = {}') },
                    c: { 'module.f.mjs': file('export const x = 1') },
                },
                ab: { 'module.f.mjs': file('export const x = 1') },
            })
            const top = pageAt(root, [])
            assert(top.includes('data-kind="dir" data-has-demo="">a</a>'), top)
            assert(top.includes('data-kind="dir">ab</a>'), top)
            const a = pageAt(root, ['a'])
            assert(a.includes('data-kind="dir" data-has-demo="">b</a>'), a)
            assert(a.includes('data-kind="dir">c</a>'), a)
        },
        // The path is root-relative and whole, because the runtime that imports
        // it is one module at a fixed depth and resolves nothing itself.
        pathIsRootRelative: () => {
            const { root } = generate({ a: { b: { 'demo.f.mjs': file('export const demo = {}') } } })
            const page = pageAt(root, ['a', 'b'])
            assert(page.includes('data-demo="/a/b/demo.f.mjs"'), page)
            assert(page.includes("import { startDemo } from '/fjs/website/demo-runtime.mjs'"), page)
        },
    },
    run: () => {
        /** @type {Dir} */
        const root = { '.github': { workflows: {} }, fjs: { website: { 'browser.mjs': file('export const proof = {}') } } }
        const [generated, result] = virtualAt(root)(main(defaultNodeProgramOptions))
        assertEq(exitCode(result), 0)
        const source = pageAt(generated.root, [])
        assert(source.includes('emergent-testing-in-javascript-e44760d71688'))
        assert(!source.includes('?sk='))
        // The page starts idle, not mid-run, and its only control is the
        // renamed `Run` — never the old `Run again` label.
        assert(source.includes('data-state="idle"'), source)
        assert(source.includes('>Run</button>'), source)
        assert(!source.includes('Run again'), source)
        assert(source.includes('<summary><h2>Contents</h2></summary>'), source)
        // The catalogue is above the suite: what the directory holds is what
        // the reader came for, and a run cannot move what is above it.
        assert(
            source.indexOf('<summary><h2>Contents</h2></summary>')
                < source.indexOf('<summary><h2 id="emergent-testing">Emergent Testing</h2>'),
            source)
        // The heading is the project; the suite is one section of its page.
        assert(source.includes('<h1>FunctionalScript</h1>'), source)
        // The root is the site itself, so its title is the name alone.
        assert(source.includes('<title>FunctionalScript</title>'), source)
        // The repository and the releases are the header's, as on every
        // other page, and not linked again in the root page's own frame.
        assert(source.includes('<body><header><nav aria-label="Site">'), source)
        assert(source.split(`href="${repository}"`).length === 2, source)
        assert(source.split('href="/changelog/index.html"').length === 2, source)
        // The root page carries the same favicon links every other page does.
        assert(source.includes('<link rel="icon" href="/favicon.ico" sizes="32x32">'), source)
        assert(source.includes('<link rel="icon" type="image/svg+xml" href="/fjs/website/favicon.svg">'), source)
        // The page ships the report's container empty: the runner fills it
        // with one group per module.
        assert(source.includes('<div data-test-results=""></div>'), source)
        /**
         * **The page runs its own proofs and starts nothing on load.** The
         * runner is imported by an absolute path, so a page at any depth
         * reaches the same module, and bound to the button rather than called.
         */
        assert(source.includes("import { startBrowserTestSources } from '/fjs/emergent_testing/browser/module.mjs'"), source)
        assert(source.includes("addEventListener("), source)
        assertStructurallySame(listed(source), ['fjs/website/browser.mjs'])
    },
}
