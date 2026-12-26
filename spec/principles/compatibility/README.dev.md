## Development notes

**Status:** normative

### Links

The valid JavaScript the compiler refuses is catalogued in
[refused constructs](../../todo/refused-constructs.md), each marked as refused by design,
planned or undecided.

### Pattern recognition: implementation

- The compiler recognizes a pattern only after the parser has built the
  statement and expression structure, including JavaScript's line-terminator
  restrictions, and after it has checked the bindings.
- Recognition works on that parsed structure. It never reinterprets source
  tokens, joins statements or repairs syntax.
- A protected operation, such as a `__proto__` key or a reserved global, is
  admitted only as part of a complete whitelisted pattern. Recognizing part of
  a pattern never admits it on its own.
