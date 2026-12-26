# Function Text

FunctionalScript allows functions to be converted to strings, as JavaScript
does. However, the resulting string may differ from the original function's
source code.

```js
export default String((a, b) => { /* sum */ return a + b; });
```

`fjs compile` gives `"($0,$1)=>$0+$1"`. A JavaScript engine gives the source as
written, comment included.

## String Representation

On a FunctionalScript VM, the text of a function is rebuilt from the compiled
function, not copied from the source. Comments, formatting and names need not
survive.

Every way of turning a function into a string gives that same text:

| Source | Result for `f = (a) => a + 1` |
|--------|-------------------------------|
| `String(f)` | `"($0)=>$0+1"` |
| `` `${f}` `` | the same |
| `"" + f` | the same |
| `f.toString()` | the same |
| `[f].join()`, `[f].toString()` | the same |
| `{ [f]: 1 }` | the key `"($0)=>$0+1"` |

This holds for exported functions too.

## A Semantic Exception

A successful FunctionalScript program gives the same result as JavaScript
([compatibility with JavaScript](../compatibility/README.md)). Function text is
a semantic exception to that rule: the same source run directly on a JavaScript
engine gives that engine's text, and a JavaScript program that reads the text
of an exported function sees the engine's text too.

So a program that uses the text of a function, compares it, uses it as a key or
branches on it, may give different results in FunctionalScript and JavaScript.
The exception covers those differences and nothing else:

- calling a function, and everything else a program can observe about it, keeps
  its usual rules;
- converting any other value to a string keeps its usual rules;
- the exception adds no syntax and no API.

## Captured Values

The text describes the function's code, not the values it captures. A captured
value appears as a placeholder name, such as `$0`. So two functions made by the
same code have the same text, even when they capture different values:

```js
const make = x => () => x.value;

const f = make({ value: 1 });
const g = make({ value: 2 });

export default [
    f(),
    g(),
    String(f) === String(g)
];
```

The result is `[1, 2, true]`: both texts are `"()=>$0.value"`.

## Determinism

The same compiler always gives the same text for the same function. The text
is not a stable format: a later compiler version may spell it differently.
