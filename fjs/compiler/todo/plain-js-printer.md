## Emit plain JavaScript directly for compiler files

**Priority:** P3
**Status:** wip

The CLI writes JavaScript source for `.js` and `.mjs`, while the browser
needs token kinds for highlighting the same source. The Rust printer also
asks the JavaScript serializer for a plain function body for
`Function.prototype.toString`. These paths currently generate tags and
decode them into text. [JavaScript serializer](../../js/ast/serializer/module.f.js) ·
[Compiler writer](../serializer/module.f.js)

- Select plain or tagged token rendering when constructing the JavaScript
  printer. Share identifier resolution, escaping, operator spacing, and
  source diagnostics across both modes.
- Use plain rendering for file output and embedded JavaScript function
  text. Keep the marked output available to the browser and library callers.
- Check byte parity for interpreted and linked-graph outputs, including
  adjacent plus and minus operators, captures, and escaped literals.
  Measure plain and marked rendering on the same input.
