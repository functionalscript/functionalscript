# Control Flow

Function bodies support terminating `if` guards, conditional joins with
normal or owning-return arms and at most one assigned outer binding,
`return`, `throw`, `while`, classic `for`, declaration `for…of` loops and
terminating switches. Functions state
their result with a return or complete normally with `undefined`. Loops retain multiple state values and may contain
nested loops, conditional arms, `break`, `continue`, owning-function returns,
throws and switches with braced cases.

## Pages

- [Standalone Lexical Blocks](./blocks/README.md)
- [Bodies and Guards](./guards/README.md)
- [Loops](./loops/README.md)
- [Switch](./switch/README.md)

Refused by design, each page showing what `fjs compile` prints and what to write instead:

- [A `default` Before a `case` Is Refused](./switch/default-position/README.md)

## Reference

- ECMA-262: [Statements and Declarations](https://tc39.es/ecma262/#sec-ecmascript-language-statements-and-declarations); see each page.
