# FunctionalScript

FunctionalScript (FJS) is a safe, purely functional programming language and
a strict subset of JavaScript. It uses familiar JavaScript syntax while
restricting side effects, making computations predictable and easier to
analyze and transform. A pure computation produces the same result for the
same inputs whenever it terminates.

There are thousands of programming languages, and FunctionalScript is not
another one to learn. It takes the opposite approach: it removes from
JavaScript, the most popular and cross-platform language, everything that
makes it unsafe, insecure or less portable. Every FunctionalScript module is
already a JavaScript module, so it runs as JavaScript with no build step, and
every JSON value is a FunctionalScript value.
[The specification](../../../spec/README.md) describes the language the
compiler accepts today.

Learn more about
[purely functional programming in JavaScript](https://blog.bitsrc.io/purely-functional-programming-in-javascript-91114b1b2dff?sk=5f7132e56902f38fcf4c6164bfa681ed)
and [FunctionalScript and I/O](https://medium.com/@sergeyshandar/functionalscript-5cf817345376?sk=30b32189a81d1a2dad16c2244f32328d).

## What it looks like

FunctionalScript is the JavaScript you already write: constants, arrow
functions, objects and arrays.

```js
// greet.f.js
export const greet = name => `Hello, ${name}!`;
export default greet("World");
```

What it leaves out is what makes code unpredictable. The compiler refuses:

- changing a value in place, such as `array.push(x)`;
- reaching outside the module, such as `console.log` or `Math.random()`.

## What it's for

- **Pure logic in JavaScript applications.** JavaScript imports a
  FunctionalScript module as it is, with no build step:

  ```js
  // cart.f.js
  export const total = items => items.reduce((sum, { price, count }) => sum + price * count, 0);

  export default total([{ price: 3, count: 2 }, { price: 5, count: 1 }]);
  ```

  ```js
  // app.mjs
  import { total } from "./cart.f.js";
  console.log(total([{ price: 10, count: 3 }])); // 30
  ```

- **JSON with computations.** Write data together with the expressions that
  compute it, and `fjs compile` writes the result as JSON:
  `fjs compile cart.f.js cart.json` writes `11`.

## Getting Started

**[Try FunctionalScript in your browser](/demos/)** with the online compiler.

Install FunctionalScript via npm:

```bash
npm install -g functionalscript
```

or run the CLI without installing it, with `npx functionalscript help` for
stable or `npx --package=functionalscript fjs-preview help` for preview.

Then, in an empty folder:

1. Save `cart.f.js` and `app.mjs` from above.
2. Run `node app.mjs` with a current Node.js: it prints `30`.
3. Run `fjs compile cart.f.js cart.json`: `cart.json` holds `11`.

## Compiling a module

Nothing has to be compiled to run a module. `fjs compile` writes it as one of
three kinds of output:

- **Value outputs** (JSON, DataJS) run the module and write the data its
  default export computes. A function left in that data is refused.
- **Code outputs** (FunctionalScript, Rust) run the module's initialization
  and write the program: each constant as the value it was given, and each
  function kept as a function, with only the parts that read none of its
  arguments computed ahead of time.
- **The graph output** (EDAG) runs nothing and writes the program as written.

Two of these formats are FunctionalScript's own:

- **DataJS** is a JavaScript-based data format that preserves shared
  references and supports values JSON cannot represent, such as `undefined`
  and `bigint`.
- **EDAG**, an expression DAG, is the compiler's representation of a
  program: each expression is a node, and a subexpression used in several
  places is one shared node, which makes programs easy to inspect and
  transform.

```js
// m.f.js
export default ["text"];

// input.f.js
import c from "./m.f.js";
export default [c, { x: c }];
```

```bash
fjs compile input.f.js output.data.js       # DataJS
fjs compile input.f.js output.js            # FunctionalScript
fjs compile input.f.js output.json          # JSON
fjs compile input.f.js output.edag.data.js  # the program's EDAG
fjs compile input.f.js output.rs            # a generated nanvm-lib module
```

`c` is one array reached twice. `fjs compile input.f.js output.data.js`
keeps it shared:

```js
const $0=["text"];export default [$0,{"x":$0}];
```

`fjs compile input.f.js output.json` writes it where each reference reaches
it, as `JSON.stringify` does:

```json
[["text"],{"x":["text"]}]
```

[Output formats](../../../spec/command-line/output.md) lists every output,
what it writes, and what it refuses.

## The `fjs` CLI

| Command | Description | Documentation |
|---------|-------------|---------------|
| `fjs-preview test` | Run the FunctionalScript test suite | [test](/specification/cli/#test) |
| `fjs compile` | Compile a FunctionalScript module to JSON, DataJS, FunctionalScript, EDAG or Rust | [compile](/specification/cli/#compile) |
| `fjs-preview cas` | Content-addressable storage (`add`, `get`, `list`) | [cas](/specification/cli/#cas) |
| `fjs-preview mcp` | [MCP](https://modelcontextprotocol.io/) server over stdio, exposing the CAS and Evo as tools | [mcp](/specification/cli/#mcp) |
| `fjs-preview ci` | Generate the GitHub Actions CI and npm publishing workflows | [ci](/specification/cli/#ci) |
| `fjs-preview web` | Serve a directory over HTTP | [web](/specification/cli/#web) |
| `fjs-preview run` | Run a FunctionalScript module as a Node program | [run](/specification/cli/#run) |
| `fjs help` | Print the available commands | [help](/specification/cli/#help) |

- **CAS** (content-addressable storage) identifies stored data by an
  identifier derived from its content rather than a file name, so identical
  content is stored once and reused.
- **MCP** connects AI clients to tools. The `mcp` server exposes the CAS and
  **Evo**, which tracks subjects and their revisions on top of it.

Run `fjs-preview help` to print the available commands, or see the
[CLI reference](/specification/cli/) for every command. Commands also accept
short aliases, which `fjs-preview help` prints; the documentation spells them
out instead.
