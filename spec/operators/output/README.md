# Operators in the Outputs

```js
export default 1 + 2 * 3;
```

Each output treats the operators as follows
([output](../../command-line/output/README.md)).

| Output | What it does with an operator |
|--------|-------------------------------|
| EDAG | `&&`, `\|\|` and `??` are nodes of their own, their right operand lazy. Other operators are nodes too, over numbers as well (`1 + 2`, `~1`). |
| Rust | Spells every operator, running a lazy operand or an arm only where JavaScript would, and calls an object's own `valueOf` or `toString` when conversion requires it. |
| JSON and DataJS | Evaluate the operators through the represented EDAG interpreter, then check whether the selected result belongs to the data format. |
| FunctionalScript (`.js`) | Spells canonical operators ([below](#the-functionalscript-writer)). |

Graph output retains the operation, while value output retains its result.
`export default 1 + 2 * 3;` is:

| Output | Text |
|--------|------|
| FunctionalScript | `export default 1+2*3;` |
| DataJS | `export default 7;` |
| JSON | `7` |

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
and associativity ask for and no more. A source comes back as written, less the
spaces:

| Source | Written |
|--------|---------|
| `1 + 2 * 3` | `1+2*3` |
| `(1 + 2) * 3` | `(1+2)*3` |
| `(1 + 2) + 3` | `1+2+3` |

- Logical source operators return as themselves, and a conditional as a
  conditional, `a ? a : b` included.
- A prefix or a negative number on the left of `**` is grouped: `(-2)**2`.
- A `-` before a text opening with `-` takes a space: `1- -2`.
- A function under an operator, and an operator's text under an access, stand
  in a group: `-(()=>1)` and `(1+2).x`.
- A value shared under one lazy operand alone is written in a block of the
  operand's own ([functions](../../functions/README.md)).
- A comma's discarded operand is the `const` of the block it is anchored in
  ([comma](../comma/README.md)).

Read back, that text is the graph it was written from.

## Reference

- ECMA-262: [ECMAScript language: expressions](https://tc39.es/ecma262/#sec-ecmascript-language-expressions)
- MDN: <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators>
