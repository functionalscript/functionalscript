# Command Line

```sh
fjs compile <input> <output>
fjs compile
```

`fjs compile` reads the input and resolves every module it imports into one
program. Both file names are part of the command:

- the **input extension names the input language**;
- the **output extension names the output format**.

With no arguments, it checks every `.f.js` instead ([the check](checking/README.md)).

## Why

Configuration data can move between the two languages without a bespoke tool at
either end:

```sh
fjs compile legacy.json config.f.js    # adopt a legacy configuration
fjs compile config.f.js  config.json   # produce JSON for a JSON-only consumer
fjs compile config.f.js  bundle.f.js   # inline every import into one module
```

A legacy configuration can be read as JSON and converted to `.f.js`, where it
gains comments, shared constants and imports. A `.f.js` configuration can be
compiled back to `.json` for a consumer that speaks only JSON.

## What Each Output Evaluates

| Output | Evaluates the program | Writes |
|--------|-----------------------|--------|
| `.json`, `.data.js` (value outputs) | yes | the exported value |
| FunctionalScript, Rust (code outputs) | yes | the value with its functions |
| EDAG (graph output) | no | the program itself |

So a module whose evaluation fails, such as `const c = null.x; export default 1;`,
or one that imports it:

- compiles to no value output: the error is `module initialization failed`,
  naming the failing module;
- compiles to a code output that is a `throw` of what the module failed with, so
  it fails when it runs, as the module does in JavaScript.

See [output](output/README.md).

## File Names

The two file names are filesystem paths, taken literally rather than as import
specifiers, so `%41`, `?` and `#` are ordinary characters in them.

An extension is matched exactly, case included:

| Name | Is |
|------|----|
| `out.JSON` | no output format: refused |
| `out.Data.js` | a FunctionalScript name, not a DataJS one |
| `in.JSON` | an input read by the module parser |

### Argument Count

The command takes these two names, or none. Any other count fails, naming no file:

| Arguments | Error |
|-----------|-------|
| one | `Error: Requires 2 arguments` |
| more than two | the first one it does not read, such as `Error: unexpected argument --tree`, rather than succeed without it |

## Success and Failure

| Outcome | Output file | Report | Exit code |
|---------|-------------|--------|-----------|
| success | written, its parent directories created recursively | | `0` |
| failure | nothing written | the error, on `stderr` | `1` |

```text
/project/config.f.js:3:18 - error: __proto__ requires the computed key form
```

### Which File an Error Names

An error names the file it belongs to, which is the input only when the failure
is there:

| Failure | Names |
|---------|-------|
| a failure of the program | the module it happens in, the input or any module it imports, by the path the host loaded it from (on Node: absolute, symlinks resolved) |
| an import that cannot be resolved | the module importing it |
| a missing selected export, or a module that is not what its import attribute declares | that module |
| a circular dependency | the module met again |
| an input that cannot be resolved at all | the spelling given on the command line |
| a refusal of the output: an extension naming no format, a value JSON cannot spell, a callable in the selected data, a node the FunctionalScript or Rust writer has no spelling for | the output, as given, since the module itself is sound |
| a failure to create a directory or write the output: a parent that is a file, a name that is a directory | the affected path, in the host's own words: `EISDIR: illegal operation on a directory, open 'out/config.json'` |

A value output reports an initialization failure as `module initialization failed`,
and says to run the file as JavaScript, which shows where it fails and why.
The interpreter keeps the evaluated thrown payload for API consumers; the CLI
diagnostic does not expose it as a language-level observation.

### Error Locations

| Error | Location |
|-------|----------|
| a parse error | the token's `path:line:column`, as above |
| a lexical error: a character no token begins with, a string or block comment the input ends inside, or one holding a character or escape it may not | a span from where its token began to where the input ends: `path:line:column-column` within one line, `path:line:column-line:column` across lines |
| a malformed number | the character that spoils it: `08` at its `8` |
| a malformed `.json` document, the input or an import | the UTF-16 code-unit offset reading failed at, counted from 0: `/project/e.json - error: unexpected symbol at 19`; or `unexpected end` when the text runs out |

A file holding only `export default @;` is reported at `/project/bad.f.js:1:16-18`,
or at `1:16-2:1` when a newline ends it.

- Lines and columns count from 1.
- A column counts UTF-16 code units, so a tab is one and a character beyond
  U+FFFF two.
- A line ends where JavaScript ends one: at a newline
  ([whitespace](../lexical/whitespace/README.md)), and at a U+2028 or U+2029 inside
  a string. A CRLF ends one line, not two.
- The JSON reader tracks no lines.

`fjs compile` is one of several `fjs` commands.

## Pages

- [Checking Every `.f.js`](./checking/README.md)
- [Source Text](./source-text/README.md)
- [File Types](./file-types/README.md)
- [JSON Input](./json-input/README.md)
- [Output](./output/README.md)
