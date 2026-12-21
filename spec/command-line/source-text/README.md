# Source Text

```js
export default "é中😀";
```

Every file `fjs compile` reads, the input and every module or document it imports
directly or not, is UTF-8 text, as a JavaScript host reads a module or a JSON
import. Every output is written in UTF-8.

## Characters Beyond ASCII

| Where | Characters beyond ASCII |
|-------|-------------------------|
| in a string | any, one beyond U+FFFF included, raw |
| in a comment | any but U+2028 and U+2029 ([comments](../../lexical/comments/README.md)) |
| everywhere else | none: the text is ASCII ([identifiers](../../lexical/identifiers/README.md), [whitespace](../../lexical/whitespace/README.md)) |

Each is the code point its bytes encode, exactly as JavaScript reads it:
`export default "é中😀";` is a string of three code points, four UTF-16 code
units.

## Bytes That Are Not UTF-8

Bytes that are not correct UTF-8 are not text. A file holding them anywhere, a
string or a comment included, is refused, naming the file:

```text
a.f.js - error: not UTF-8 text
```

Decoding them anyway would give a raw `FF` in a string U+00FF where a JavaScript
host reads U+FFFD, a different value.

## Reference

- ECMA-262: [Source text](https://tc39.es/ecma262/#sec-source-text)
