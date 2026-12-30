# fjs — FunctionalScript CLI

The stable `fjs` executable supports `compile` (alias `c`) and built-in help.

All three package runners use the stable CLI by default.

```sh
npx functionalscript help
deno run npm:functionalscript help
bunx functionalscript help
```

Browse the [website CLI reference](https://functionalscript.com/specification/cli/)
for commands, aliases and copyable examples. Under Deno, `compile` reads and
writes files, so it asks for
`deno run --allow-read --allow-write npm:functionalscript compile`.

## `fjs compile` — compiling a module

```sh
fjs compile <input> <output>
```

The output is the language its extension declares, matched by the longest
suffix first:

|Output|What it holds|
|-|-|
|`.json`|a tree, a shared value written where each reference reaches it, refusing a value JSON cannot spell — `undefined`, a `bigint`, `NaN`, an infinity, a function — rather than approximate it|
|`.edag.data.js`, `.edag.data.mjs`|the program's [EDAG](edag/README.md), the graph of what it computes, as a DataJS document|
|`.data.js`, `.data.mjs`|the value as a [DataJS](../spec/datajs/README.md) module, sharing preserved by naming reused values as `const`s|
|any other `.js` or `.mjs`|the module initialized, as a FunctionalScript module: each constant the value it was given, each function kept|
|`.rs`|the module initialized, as a generated Rust module calling the `nanvm-lib` API|

The JavaScript names are nested rather than disjoint — a DataJS document is a
JavaScript module, and so is the EDAG's — so the longest suffix is what picks
the narrowest writer the name asks for, and `.f.js` needs no rule of its own:
it is a JavaScript module, and every output the compiler writes is
FunctionalScript. Any other extension is refused: it names no language, and
writing one the name does not declare is the silent substitution this route
exists to avoid.
Imports are resolved and inlined in every case. See
[compiler/README.md](compiler/README.md) for the accepted subset.

```sh
fjs compile
```

With no arguments the command is a check: every `.f.js` under the current
directory is read and linked with its imports, and nothing is evaluated or
written, so an authored `.f.js` — the extension that promises the current
compiler accepts it — is held to that promise. Each refused file is reported as a compile of it would
report it, then a count: `.f.js: 3 checked, 2 refused` and exit `1`, or
`.f.js: 3 checked` and exit `0`. CI runs it once per revision
([spec: checking every `.f.js`](../spec/command-line/checking/README.md)).

## Preview

`fjs-preview` (or `npm start --` in this repository) has the full command
list below. Select it explicitly with npm.

```sh
npx --package=functionalscript fjs-preview help
```

### Commands

| Command | Description | Documentation |
|---------|-------------|---------------|
| `test`   | Run the FunctionalScript test suite | [emergent_testing](emergent_testing/README.md) |
| `compile`| Compile a FunctionalScript module to JSON, DataJS, FunctionalScript, EDAG or Rust; with no arguments, check every `.f.js` | [compiler](compiler/README.md) |
| `deps`   | Export syntax-AST module dependencies to `_deps.json` | [deps](deps/README.md) |
| `cas`    | Content-addressable storage operations (`add`, `get`, `list`) | [cas](cas/README.md) |
| `mcp`    | Run an MCP server over stdio exposing the CAS and Evo as tools | [mcp](mcp/README.md) |
| `ci`     | Generate the GitHub Actions CI and npm publishing workflows | [ci](ci/README.md) |
| `web`    | Serve a directory over HTTP | [web](web/README.md) |
| `run`    | Run a FunctionalScript module as a program | [below](#fjs-preview-run--running-a-module-as-a-program) |
| `help`   | Print available commands | |

Some commands also accept a short alias (`fjs-preview t` for `fjs-preview test`, and so on).
`fjs-preview help` prints them; this documentation uses the full names throughout.

### `fjs-preview ci` — generating the standard workflows

```sh
fjs-preview ci
```

`fjs-preview ci` runs the built-in CI generator from `fjs/ci/module.f.js`, writing
`.github/workflows/gen.ci.yml` and `.github/workflows/gen.npm-publish.yml`. It is the
standard entry point for projects that want FunctionalScript's default
workflows. Projects with custom CI setup code should keep using
`fjs-preview run <custom-ci-module>`, so their module can call `ci(setup)` with its own
extra runtime steps.

### `fjs-preview web` — serving a directory

```
fjs-preview web [root] [port]
```

Serves `root` (default `.`) over HTTP on `port` (default `8080`), mapping each
request path to a file under it — enough to open the pages this repository
generates in a browser, where a `file://` URL has no origin. It binds loopback,
so what it serves stays on the machine it runs on. Both arguments are
positional; `port` becomes `--port`, and `--host` becomes possible at all, once
[`fjs/cli`](cli/module.f.js) has named options.

```
fjs-preview web            # serve the working directory on http://127.0.0.1:8080/
fjs-preview web docs 3000  # serve ./docs on http://127.0.0.1:3000/
```

Details, and the list of what it deliberately does not do, are in
[web](web/README.md).

### `fjs-preview run` — running a module as a program

```sh
fjs-preview run <module> [args...]
```

`fjs-preview run` dynamically imports `<module>`, checks its `main` export with `isMain`
and runs it through `dispatch`, both from [`cli`](cli/module.f.js):

```js
const { main } = r[1]
if (!isMain(main)) {
    return errorExit(`${file}: not a program — no exported \`main\` function or command table`)
}
return dispatch(main)({ ...options, args })
```

#### Convention: `export const main`

A module intended to be run with `fjs-preview run` must export a named `main` constant
of type `Main` (from [`cli/types.ts`](cli/types.ts)): either a `NodeProgram`
or a `Commands` table. A program is the simple case:

```js
/** @import { NodeProgram } from '../effects/node/types.ts' */

/** @type {NodeProgram} */
export const main = options => {
    // options.args — command-line arguments passed after the module path
    ...
}
```

A module whose interface is a set of subcommands exports the table itself, and
`fjs-preview run` routes the first argument to the command it names, with `help`
listing them — no `dispatch` wrapper needed:

```js
/**
 * @import { NodeOp } from '../effects/node/types.ts'
 * @import { Commands } from '../cli/types.ts'
 */

/** @type {Commands<NodeOp>} */
export const main = [
    { names: ['hello'], description: 'Say hello', handler: options => { ... } },
]
```

This mirrors:

- `export const proof` — the convention for proof/test modules.
- `main` entry-point naming from C, C++, and Rust.
- `fjs/module.f.js` itself, which uses `export const main`.

#### Passing arguments

Any arguments after `<module>` are forwarded to a program `main` via
`options.args`:

```sh
fjs-preview run ./my-tool.f.mjs foo bar   # options.args === ['foo', 'bar']
```

A command table consumes the first of them as the command name, and the
handler it names gets the rest:

```sh
fjs-preview run ./my-tool.f.mjs hello foo bar   # hello's options.args === ['foo', 'bar']
```


## Architecture

```
fjs/fjs.mjs           — stable Node.js entry point
fjs/fjs-preview.mjs   — preview Node.js entry point
fjs/module.f.js       — FunctionalScript command dispatcher (Commands list + dispatch)
fjs/cli/module.f.js   — generic dispatch primitive (Command/Commands types in fjs/cli/types.ts)
```
