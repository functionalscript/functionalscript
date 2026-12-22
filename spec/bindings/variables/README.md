# Variables

```js
export default (...a) => {
    let n = a[0];
    let [sum, count] = [0, 0];
    sum = sum + n;
    count = count + 1;
    if (n < 0) { sum = -sum; return [sum, count]; }
    n = n * 2;
    return [sum, count, n];
};
```

A `let` declares a **variable**: a name an assignment, `x = value;`, may rebind.
Otherwise it is a `const` under the other keyword
([constants](../constants/README.md)):

- it stands where a `const` stands: in a module, a function body, a guard's or a
  case's block, and a loop's block;
- it binds a name or a pattern ([destructuring](../destructuring/README.md)) to
  the value of its initializer;
- the initializer is evaluated as its own statement, whether or not anything
  reads it;
- it takes the same binding names as a `const`;
- a reference from a nested function is a capture.

A parameter is a variable too, fixed or rest.

## Declarations Without Initializers

A named `let` may omit its initializer. `let x;` initializes `x` to the primitive
`undefined` when execution reaches the declaration, exactly as
`let x = undefined;` does:

```js
export default () => {
    let x;
    const before = x;
    x = 2;
    return [before, x];
};
```

This returns `[undefined, 2]`.

- No definite-assignment analysis asks for an assignment on each path, or any
  later assignment at all.
- A conditional arm that leaves the variable unchanged keeps its preceding value,
  `undefined` included.
- The declaration supplies that primitive value directly; it does not resolve a
  source identifier named `undefined`.
- The declaration still establishes the binding at its written position.
- A declaration inside a loop body starts again on each reached iteration.
- A named declaration in a classic `for` header may also omit its initializer. It
  runs once before the first condition test and keeps the header's lexical scope.

A `const` or a destructuring declaration still has an initializer. A declaration
pattern initializes each of its bindings once; defaults and destructuring do not
count as assignments.

### Not Supported Yet

Destructuring assignment without a declaration, such as `[a, b] = values;`, is a
separate language extension.

## Assignments and Scope

### An Assignment Rebinds for What Follows

An assignment, `x = value;`, rebinds the variable for the statements after it, in
order, as JavaScript reads them:

```js
let r = 0;
r = r + n;
r = r * 2;
return r; // (0 + n) * 2
```

- It is a statement, ended as every statement is, and no value of the language.
- Only a variable is assigned.
- The value is established for what it does, as a `const`'s is, even where the
  next assignment overwrites it before any read: `r = null.x; r = 1;` throws.

### A Variable Is a Sequence of Values, Not a Cell

Each assignment establishes a fresh immutable value, and a read is a read of the
latest. No node of the graph holds a variable, so the graph outputs write the
values: `let r = 0; r = r + n; return r;` is the graph `n + 0` is.

- A terminating guard never rejoins its returning arm.
- A [conditional join](../../control-flow/guards/README.md#normally-completing-conditionals)
  may assign one outer binding across its arms. Following statements read the
  selected arm's latest version, or the incoming version when that arm leaves it
  unchanged.
- A returning path supplies no normal result and skips the following
  continuation, keeping its original function owner. The one-outer-binding limit
  counts writes on returning paths too.
- Branch-local declarations stay local.
- A loop ([loops](../../control-flow/loops/README.md)) can carry several variables
  read or assigned by its condition and body.

### Captures

A function nested in the variable's scope, held as a value (a `const`, an item,
an argument, a value returned, a condition), reads only variables that nothing in
that scope assigns. JavaScript's closure sees a variable's last value, where a
function's capture holds the value it had when the function was made. Two
spellings say what is meant, and read the same in both languages:

| Spelling | Example | Reads |
|----------|---------|-------|
| a function called where it is written | `r = (() => r + 1)();` | the value of that moment, through any depth of such functions |
| a snapshot | `const s = r; return () => s;` | what the capture would hold, as a `const` does |

An immediate call that normalizes to an expression block may also assign the
variable: the block returns the updated binding versions to its continuation
([expression block assignments](#expression-block-assignments)).

A variable never assigned is captured as a `const` is: a `let` nothing assigns
and a parameter nothing assigns are a `const` by another spelling. A function that
is a variable's whole value names itself, as a `const`'s does:

```js
let f = n => n ? f(n - 1) : 0;
```

### The Scope Is the Block

- `let` is not hoisted.
- A module's `let` is a variable of the module, which is a function
  ([module structure](../../modules/README.md)), under every rule above.
- A loop can step several variables, at module level as well as in a function
  body ([loops](../../control-flow/loops/README.md)).

## Compound Assignments

A compound assignment is an assignment statement to a mutable identifier, under
the same declaration, capture and statement-termination rules as `=`.

### Arithmetic and Bitwise Forms

They reuse the corresponding binary operation:

```js
let n = 8n;
n >>= 1n; // n = n >> 1n
n += 2n;  // n = n + 2n
```

The eager forms are `+=`, `-=`, `*=`, `/=`, `%=`, `**=`, `<<=`, `>>=`, `>>>=`,
`&=`, `^=` and `|=`. Each one:

1. reads the current target value;
2. evaluates the right operand once;
3. applies the existing binary operator;
4. establishes the new value.

Existing string, Number and BigInt semantics and failures apply without new
coercions: `+=` can concatenate strings, and `>>>=` still does not shift a BigInt.

### Logical Forms

Logical assignments read the target before deciding whether to evaluate the right
operand and write:

| Form | Evaluate and assign the right operand when |
| --- | --- |
| `a &&= b` | `a` is truthy |
| `a \|\|= b` | `a` is falsy |
| `a ??= b` | `a` is `null` or `undefined` |

- The skipped path evaluates no right operand and writes nothing, keeping the
  existing value and identity.
- On the selected path, the right operand's value is assigned without converting
  it to a boolean.
- `a ??= b` differs from `a = a ?? b`, which always writes; likewise for `&&=` and
  `||=`.

Targets remain mutable identifiers, even where a logical write would be skipped.
Every source operand is checked before desugaring, an unreachable right operand
included.

### Lowering

Source desugaring expands compound syntax into the existing binary operations and
immutable binding versions, with conditional regions for the logical forms. No
compound-assignment node reaches EDAG or the VM, and a serializer may write the
expanded spelling.

## Capture Compatibility

General bindings replace the earlier treatment of a loop's final variable as an
implicit `const`. A binding reassigned anywhere in its source scope stays mutable
for capture admission, including after its last assignment or loop. These source
facts are checked before optimization.

Capture an explicit snapshot instead:

```js
export default n => {
    let value = 0;
    while (value < n) { value = value + 1; }
    const snapshot = value;
    return () => snapshot;
};
```

- A snapshot holds the same value without cloning an object.
- A never-reassigned `let` or parameter stays capturable.
- A function called where it is written can read a reassigned binding, through
  nested immediate calls as well.
- A direct call that normalizes to an expression block can also write an
  enclosing binding.

### Not Supported Yet

Object-content mutation.

## Expression Block Assignments

An expression block runs in its surrounding execution region. An assignment
inside it establishes the latest value for later reads, both inside the block and
after the expression has completed:

```js
export default n => {
    const result = (() => { n = n + 1; return n; })();
    return [result, n];
};
```

With `n` equal to `2`, this returns `[3, 3]`.

### Which Calls Are Blocks

A plain direct immediate call normalizes to a block when it has:

- no arguments;
- no parameter or rest declarations;
- no internal return that needs an ordinary function boundary.

A terminal return supplies the block's value.

### Order

Operand evaluation stays ordered:

| Expression | Elements |
|------------|----------|
| `[n, (() => { n = n + 1; return n; })(), n]` | the first holds the incoming value, the last two the updated value |

- A skipped conditional, logical or optional operand makes no assignment.
- A reached loop condition may update a variable even when its result ends the
  loop.

### Output

The compiler may write an expression block as an immediately invoked arrow
function, assignments included when needed. It may instead spell the same
immutable versions with fresh `const` names. Recompiling the output keeps the
result, required evaluations and shared identities.

## Normalization

Write and capture analysis uses resolved binding identities throughout the source
scope before optimization.

- A binding is mutable when it is reassigned after initialization, including a
  write in an unreachable branch or nested function.
- A shadowed name has its own write classification.
- Destructured parameters and locals follow the same rules as ordinary bindings.
- Source declaration legality is checked before declaration kinds are discarded:
  the shared `isMutable` fact does not authorize an assignment to a source
  `const`.

After source admission, normalization maps each resolved source binding to its
current immutable FAST value:

- an assignment establishes a fresh value and updates that map;
- an omitted named `let` initializer enters the same path with primitive
  `undefined`, and adds no FAST or EDAG operation;
- required initializers and assignment computations stay required even when a
  later write overwrites their values;
- admitted conditional regions pass the selected current values to their normal
  continuation. An arm that leaves a binding unchanged supplies its incoming
  value, and an abrupt arm supplies no normal result.

The [loop normalization contract](../../control-flow/loops/README.md#normalization-and-output)
defines ordered branch and loop signatures.

Value-producing regions also pass their expression result and updated outer
bindings explicitly. Normalization sequences these updates before later operands
and statements; lazy paths join their selected versions. This happens in
AST-to-FAST normalization, before graph construction, and adds no shared mutable
cell in FAST or EDAG.

## Examples

This page's example is a function of one number — two `let`s, one with a pattern, and assignments in the body and in a guard's block, to the `let`s and to a parameter:

```js
export default (...a) => {
    let n = a[0];
    let [sum, count] = [0, 0];
    sum = sum + n;
    count = count + 1;
    if (n < 0) { sum = -sum; return [sum, count]; }
    n = n * 2;
    return [sum, count, n];
};
```

For `3` this returns `[3, 1, 6]`; for `-2` it returns `[2, 1]`.

## Reference

- ECMA-262: [Let and const declarations](https://tc39.es/ecma262/#sec-let-and-const-declarations),
  [Assignment operators](https://tc39.es/ecma262/#sec-assignment-operators)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let>
