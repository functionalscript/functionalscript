# Operators in the Outputs

```js
export default 1 + 2 * 3;
```

Each output treats the operators as follows
([output](../../command-line/output/README.md)).

| Output | What it does with an operator |
|--------|-------------------------------|
| EDAG | `&&`, `\|\|` and `??` are nodes of their own, their right operand lazy. Other operators are nodes too, over numbers as well (`1 + 2`, `~1`). |
| Rust | Spells every operator a function keeps, running a lazy operand or an arm only where JavaScript would, and calls an object's own `valueOf` or `toString` when conversion requires it. |
| JSON and DataJS | Evaluate the operators through the represented EDAG interpreter, then check whether the selected result belongs to the data format. |
| FunctionalScript (`.js`) | Writes the result of what the module's initialization computes, and spells the canonical operators a function keeps ([below](#the-functionalscript-writer)). |

The graph output retains the operation, while the value and code outputs retain its
result. `export default 1 + 2 * 3;` is:

| Output | Text |
|--------|------|
| EDAG | `export default ["{}",[[":","default",["+",1,["*",2,3]]]]];` |
| FunctionalScript | `export default 7;` |
| DataJS | `export default 7;` |
| JSON | `7` |

In a function, an operator that reads an argument is kept, and one that reads none
is computed: `export default a => a + 2 * 3;` is written as
`export default ($0)=>$0+6;`.

## Folding

Unary `-` folds over an operand that lowers to a number or a `bigint`, exact and
total arithmetic ([numbers](../../values/numbers/README.md)).

`+` would need `ToPrimitive` to decide number or string, and folding the rest
while leaving `+` a node would draw an inconsistent line: fold what is exact,
and leave what needs an assumption to the readers that want a value.

## The Lazy Operators in the EDAG

Where a pass needs the right operand as a region of its own, it establishes the
left operand once in a binding `t` and uses the conditional the operator
selects with:

```js
t && b    // t ? b : t
t || b    // t ? t : b
t ?? b    // (t === null ? true : t === undefined) ? b : t
```

The `undefined` is the primitive value even when source code shadows its name.
Every occurrence of `t` shares the same established value; the selected arm
alone runs.

## The FunctionalScript Writer

The `.js` output spells canonical operators, with the parentheses its precedence
and associativity ask for and no more. A function's operators over its arguments
come back as written, less the spaces. The writer gives the arguments names of its
own, `$0` and on; the table keeps the source's:

| Source | Written |
|--------|---------|
| `a + b * c` | `a+b*c` |
| `(a + b) * c` | `(a+b)*c` |
| `(a + b) + c` | `a+b+c` |

- Logical source operators return as themselves, and a conditional as a
  conditional, `a ? a : b` included.
- A prefix or a negative number on the left of `**` is grouped: `(-a)**2`.
- A `-` before a text opening with `-` takes a space: `a- -2`.
- A function under an operator, and an operator's text under an access, stand
  in a group: `-(()=>a)` and `(a+b).x`.
- A value shared under one lazy operand alone is written in a block of the
  operand's own ([functions](../../functions/README.md)).
- A comma's discarded operand is the `const` of the block it is anchored in
  ([comma](../comma/README.md)).

Read back, that text is the function it was written from.

## Reference

- ECMA-262: [ECMAScript language: expressions](https://tc39.es/ecma262/#sec-ecmascript-language-expressions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators>
