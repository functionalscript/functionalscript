# FunctionalScript

[![NPM Version](https://img.shields.io/npm/v/functionalscript)](https://www.npmjs.com/package/functionalscript)

FunctionalScript is a safe, purely functional programming language and a strict subset of
[ECMAScript](https://en.wikipedia.org/wiki/ECMAScript)/[JavaScript](https://en.wikipedia.org/wiki/JavaScript). It's inspired by

- [JSON](https://en.wikipedia.org/wiki/JSON) and [JSON5](https://json5.org/) as subsets of JavaScript values.
  JSON is also a subset of FunctionalScript values.
- [asm.JS](https://en.wikipedia.org/wiki/Asm.js) (a precursor of [WebAssembly](https://en.wikipedia.org/wiki/WebAssembly)),
  as a subset of JavaScript.
- [TypeScript](https://en.wikipedia.org/wiki/TypeScript), as a superset of JavaScript.

Its abbreviation is **FJS**.

[The FunctionalScript specification](./spec/README.md) describes the language
the compiler accepts today; features not implemented yet are in
[`spec/todo/`](./spec/todo/README.md).

Learn more about

- [Purely Functional Programming in JavaScript](https://blog.bitsrc.io/purely-functional-programming-in-javascript-91114b1b2dff?sk=5f7132e56902f38fcf4c6164bfa681ed),
- [FunctionalScript and I/O](https://medium.com/@sergeyshandar/functionalscript-5cf817345376?sk=30b32189a81d1a2dad16c2244f32328d).

## Getting Started

You need Node.js 22.1 or newer. In an empty folder, run:

```bash
npm init -y
npm pkg set type=module
npm install --save-dev functionalscript@latest
```

`type=module` makes Node.js load `.js` files as ES modules, which every
FunctionalScript module is. Save this as `cart.f.js`:

```js
/** @type {(items: readonly { price: number, count: number }[]) => number} */
export const total = items => items.reduce((sum, { price, count }) => sum + price * count, 0);

export default total([{ price: 3, count: 2 }, { price: 5, count: 1 }]);
```

JavaScript imports it with no build step, `import { total } from "./cart.f.js"`,
and `fjs` computes its default export:

```bash
npx fjs compile cart.f.js cart.json  # writes 11
npx fjs compile                      # checks every .f.js file, writes nothing
```

- **The compiler is the check.** Node.js runs a `.f.js` file whether or not the
  compiler accepts it, so run `npx fjs compile` in CI.
- **Types** are JSDoc comments, checked by TypeScript with `allowJs` and
  `checkJs`; `fjs` does not check them.

[The website](https://functionalscript.com/#getting-started) goes on from here:
an example with types, a refusal and CI, and a table of what to write instead of
the JavaScript that FunctionalScript leaves out.

The commands below are written `fjs …`; in this folder, run them as `npx fjs …`.
Without installing, run `npx functionalscript@latest help` for the stable CLI or
`npx --package=functionalscript@latest fjs-preview help` for preview.

### Compiling a module

A FunctionalScript module is already a JavaScript module, so nothing has to be
compiled to *run* it. `fjs compile` goes the other way: it resolves every
`import` and writes the language the output name declares. The value outputs,
`.json` and `.data.js`, initialize the complete module and its required
dependencies, then serialize only the default export as data. Calls and
operators can compute that data; a function remaining in the selected result
is refused.

The code outputs, `.js` and `.rs`, initialize the module too, and write its
value with its functions: what can be computed ahead of time is computed, so
`const f = x => x + 2; export default f(3);` is written
`export default 5;`, and a module that fails is written as a `throw` of what
it failed with. The graph output, `.edag.data.js`, evaluates nothing: it
writes the program as written, its functions, calls and operators as nodes.
See the [output contracts and limits](spec/command-line/output/README.md).

```js
// m.f.js
export default ["text"];

// input.f.js
import c from "./m.f.js";
const a = 1;
export default [a, a, c, { x: c }];
```

```bash
fjs compile input.f.js output.data.js       # DataJS
fjs compile input.f.js output.js            # FunctionalScript
fjs compile input.f.js output.json          # JSON
fjs compile input.f.js output.edag.data.js  # the program's EDAG
fjs compile input.f.js output.rs            # a generated nanvm-lib module
```

Each `.js` name has an `.mjs` twin — `.data.mjs`, `.mjs`, `.edag.data.mjs` —
for a file that must load as an ES module whatever the package's `"type"` says.

`c` is one array reached twice, so `output.data.js` keeps it shared:

```js
const $0=["text"];export default [1,1,$0,{"x":$0}];
```

JSON is a tree and carries no identity, so `output.json` writes the array
where each reference reaches it, as `JSON.stringify` does:

```json
[1,1,["text"],{"x":["text"]}]
```

[The specification](./spec/README.md) is the reference for what the compiler
accepts, and its [Output](spec/command-line/output/README.md) section says what each
output writes or refuses.

### The `fjs` CLI

| Command       | Description                                                    | Documentation                                          |
|---------------|----------------------------------------------------------------|--------------------------------------------------------|
| `fjs-preview test`    | Run the FunctionalScript test suite                            | [fjs/emergent_testing](fjs/emergent_testing/README.md) |
| `fjs compile` | Compile a FunctionalScript module to JSON, DataJS, FunctionalScript, EDAG or Rust | [fjs/compiler](fjs/compiler/README.md) |
| `fjs-preview cas`     | Content-addressable storage (`add`, `get`, `list`)             | [fjs/cas/README.md](fjs/cas/README.md)                 |
| `fjs-preview mcp`     | [MCP](https://modelcontextprotocol.io/) server over stdio, exposing the CAS and Evo as tools | [fjs/mcp/README.md](fjs/mcp/README.md) |
| `fjs-preview ci`      | Generate the GitHub Actions CI and npm publishing workflows    | [fjs/ci/README.md](fjs/ci/README.md)                   |
| `fjs-preview web`     | Serve a directory over HTTP                                    | [fjs/web/README.md](fjs/web/README.md)                 |
| `fjs-preview run`     | Run a FunctionalScript module as a Node program                | [fjs/README.md](fjs/README.md)                         |
| `fjs help`    | Print the available commands                                   | [fjs/README.md](fjs/README.md)                         |

Run `fjs-preview help` to print the available commands, or see
[fjs/README.md](fjs/README.md) for the full CLI reference. Commands also accept
short aliases, which `fjs-preview help` prints; the documentation spells them out
instead.

## Vision

We aim to create a safe, cross-platform programming language that can work in any JS platform without any build step. There are thousands of programming languages, and we don't want to create another one that others must learn. Instead, we take the opposite approach: we remove everything that makes the most popular and cross-platform language unsafe, insecure, or less portable.

## Applications

FunctionalScript code can be used:

- safely in any JavaScript/TypeScript application or library;
- as a JSON with expressions, see [DJS](https://medium.com/@sasha.gil/bridging-the-gap-from-json-to-javascript-without-dsls-fee273573f1b);
- as a query language;
- as a smart contract programming language in DeFi.

## Design Principles

In FunctionalScript:

- Any module is a valid JavaScript module. No additional build steps are required.
- Code should not have [side-effects](https://en.wikipedia.org/wiki/Side_effect_(computer_science)). Any JavaScript statement, expression, or function that has a side effect is not allowed in FunctionalScript. There are no exceptions to this rule, such as `unsafe` code, which can be found in Rust, C#, and other languages.
- A module can depend only on another FunctionalScript module.
- It also has no standard library. Only a safe subset of standard JavaScript API can be used without referencing other modules.

## Sponsors

- [KirillOsenkov](https://github.com/KirillOsenkov),
- [antkmsft](https://github.com/antkmsft),
- [Mark Heyman](https://opencollective.com/body-count).

## License

This repository is a [monorepo](https://en.wikipedia.org/wiki/Monorepo) and distributed under [MIT](LICENSE).
