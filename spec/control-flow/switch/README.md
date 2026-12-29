# Switch

```js
export default node => {
    switch (node[0]) {
        case "array": case "object": { return "container"; }
        case "string": { return "text"; }
        default: { throw ["unknown", node[0]]; }
    }
};
```

`switch (discriminant) { case label: block … default: block }` is a statement of
a block body, standing where a `const` may. The compiler reads it as a chain of
guards over one shared value ([bodies and guards](../guards/README.md)).

## The Form

- **Braces** around every case block.
- **At least one case.** A case is one or more labels, each `case`, any expression
  and `:`, then a block.
- **No fallthrough** from a block into the next case.
- **`default:`** is optional and last, a clause of its own with no label stacked on
  it.
- **No `;`** follows the `}`, as none follows a guard's.
- **Where:** in a function body or a loop body.

Outside loops, a case block is the guard's own: any number of statements, then one
of the statements every block ends with:

- a `return`;
- a `throw`;
- a [terminal unconditional loop](../loops/README.md#a-terminal-unconditional-loop);
- a switch with a `default`, whose every branch ends so in turn;
- a `break`, which leaves the switch. It may also stand in a nested conditional.

So every case path ends explicitly, and none falls through into the next.

## Evaluation

- **The discriminant** is any expression, evaluated once, eagerly, where the
  statement stands, as JavaScript evaluates it before any label.
- **The labels** are evaluated where they stand, in source order, each only when
  every label before it did not match, as JavaScript evaluates them.
- **A match is strict equality,** `===`, as JavaScript's is: `NaN` matches no
  label, and an object matches itself alone.
- **The first match wins.** Duplicate labels, `case 1: … case 1: …`, are allowed,
  as JavaScript allows them; the second is unreachable.
- **`default`'s block** runs when no label matched.

### What Runs After the Switch

| Switch | Outside loop bodies |
|--------|---------------------|
| with a `default`, and no `break` that leaves it | the body's terminating statement: nothing after it runs |
| without a `default` | the statements after it, up to and including the body's own terminator, run when no label matched, as the statements after a guard run when its condition is falsy |
| with a `break` that leaves it | the statements after it also run after that `break`, with the outer variables as the case left them |

```js
export default (x, y) => {
    switch (x) {
        case 1: {
            if (y) { break; }
            return 3;
        }
    }
    return 2;
};
```

Called with `1` and `0` it returns `3`; with `1` and `1`, `2`.

## Sugar Over Conditionals

The terminating form outside loop bodies, with no `break`, is syntactic sugar, and adds no node:

```js
switch (e) { case a: case b: B1  case c: B2 } rest
```

denotes

```js
d === a || d === b ? (() => B1)() : d === c ? (() => B2)() : (() => rest)()
```

- **`d` is the discriminant's value,** shared as a body `const` is: one node
  however many labels read it, evaluated where the statement stands whether or not
  a label is reached. So `switch (null.x) { case 1: { return 2; } }` throws here as
  in JavaScript.
- **Each block, and the statements after the switch,** are the body of a
  parameterless function called where it stands, inlined as a guard's arms are.
- **A `default` block** is the last alternate, in place of `rest`.
- **The `||` over a stacked group** evaluates the second label only when the first
  did not match, which is JavaScript's order.
- **The `?:` chain** nests as a chain of guards nests.

So these are the same graph and the same hash:

| Spelling | Example |
|----------|---------|
| the switch | `switch (e) { case a: case b: B1 case c: B2 } rest` |
| guards over a `const` | `const d = e; if (d === a \|\| d === b) { B1 } if (d === c) { B2 } rest` |
| one case and one label, spelled as a conditional | `e === a ? 1 : 2`, the discriminant one node read once |

The `===`, `||` and `?:` nodes are the operators the language has. Nothing is added
to the EDAG, its validators, interpreters or hash.

## In the Outputs

The writers never spell `switch`:

| Output | Writes |
|--------|--------|
| FunctionalScript | the conditional; a `const` of the discriminant where more than one test reads it; an arm that holds a `const` or a `throw` as the block opened at the operand |
| EDAG | conditionals |
| Rust | the discriminant compared with `Any::eq`, or with `strict_eq` where labels are joined, using the shared conditional and loop preparation |

Round-tripping through the writer keeps the graph, not the text, as a guard's
round trip does.

## Scoping

Scoping is the guard's. A case block, and the `default` block, is a block of
JavaScript's own: it may bind what the body has bound or read, shadowing it. The
statements after a switch without `default` are the body's one block with the
ones before it ([bodies and guards](../guards/README.md)).

## Inside Loop Bodies

Inside loop bodies and their conditional arms, a case may also finish with
`continue`, and with `break` as anywhere, also from a nested conditional:

| Transfer | Effect |
|----------|--------|
| `break` | exits that switch; the following statements resume with the case's current outer variable values |
| `continue` | retests the nearest enclosing loop |
| `return` | finishes the owning function |
| `throw` | propagates, as elsewhere |

- Nested switches own their breaks; nested loops own both transfers.
- Every path in a case exits explicitly.
- An unmatched switch without `default` resumes normally with unchanged state.
- Statements after a switch with `default` are allowed in loop bodies, since a
  case may break.
- The discriminant, label order, stacked-label short circuit and case scopes
  follow the same rules as terminating switches.
- All source checks still run after an exit, while its following computations are
  skipped.
- This also applies inside module loops.

See [loops](../loops/README.md) for an executable example.

## Not Supported Yet

- A `switch` directly at module level. Switches inside module loops use the
  loop-body rules above.
- A brace-less single `return`, `case 1: return 1;`.
- A label stacked with the `default`, admitted as the `default` whose block the
  label's test shares.
- A switch with no case, or with a `default` alone, admitted as the block it
  abbreviates.

## Examples

```js
const kinds = ["array", "object", "string"];
export default (...a) => {
    switch (kinds[Number(a[0])]) {
        case "array": case "object": { return "container"; }
        case "string": { return "text"; }
        default: { throw ["unknown", a[0]]; }
    }
};
```

Called with `0` and `1` it returns `"container"`; called with `2`, `"text"`; called with `3` it throws `["unknown", 3]`.

## Reference

- ECMA-262: [The switch statement](https://tc39.es/ecma262/#sec-switch-statement)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/switch>
