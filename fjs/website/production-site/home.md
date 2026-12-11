# FunctionalScript

FunctionalScript (FJS) is a safe, purely functional programming language and
a strict subset of JavaScript. It uses familiar JavaScript syntax while
restricting side effects, making computations predictable and easier to
analyze and transform. A pure computation produces the same result for the
same inputs whenever it terminates.

Every FunctionalScript module is already a JavaScript module, so it runs as
JavaScript with no build step, and every JSON value is a FunctionalScript
value. [The specification](../../../spec/README.md) describes the language
the compiler accepts today.

Learn more about
[purely functional programming in JavaScript](https://blog.bitsrc.io/purely-functional-programming-in-javascript-91114b1b2dff?sk=5f7132e56902f38fcf4c6164bfa681ed)
and [FunctionalScript and I/O](https://medium.com/@sergeyshandar/functionalscript-5cf817345376?sk=30b32189a81d1a2dad16c2244f32328d).

## Getting Started

**[Try FunctionalScript in your browser](/demos/)** with the online compiler.

Install FunctionalScript via npm:

```bash
npm install -g functionalscript
```

or run the CLI without installing it, with `npx functionalscript help` for
stable or `npx --package=functionalscript fjs-preview help` for preview.

## Compiling a module

Nothing has to be compiled to run a module. `fjs compile` turns a module into
another form: its computed **data** (JSON, DataJS), the **program** with its
computations done ahead of time (FunctionalScript, Rust), or its expression
**graph** (EDAG).

- **DataJS** is JSON that can share a value: a document is a JavaScript
  module, and a value it names twice is one value, where JSON writes two
  copies. It also carries values JSON cannot, such as `undefined` and
  `bigint`.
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

## Tools

`fjs` is the stable command line; `fjs-preview` adds the commands still in
preview. Among them:

- `fjs compile`: compile a module, as above.
- `fjs-preview run`: run a module's `main` program.
- `fjs-preview test`: run the FunctionalScript test suite.
- `fjs-preview cas`: content-addressable storage (CAS), which identifies
  stored data by an identifier derived from its content rather than a file
  name, so identical content is stored once and reused.
- `fjs-preview mcp`: an [MCP](https://modelcontextprotocol.io/) server, which
  connects AI clients to tools: here the CAS, and Evo, which tracks subjects
  and their revisions on top of it.

[Tools](/tools/) describes the command line, and the
[CLI reference](/specification/cli/) every command.
