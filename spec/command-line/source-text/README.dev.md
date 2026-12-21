## Development notes

**Status:** implemented

### Demo

No programs yet: this page's accepted and refused examples are a follow-up.

### What Is Refused

- **A byte order mark,** valid in JavaScript, refused by design: a JavaScript host
  strips it, but `EF BB BF` decodes to U+FEFF, which is not whitespace here, so a
  module or a `.json` document beginning with one is an error, as a DataJS
  document with one is.

### Links

- A DataJS document refuses a byte order mark too: [DataJS encoding](../../datajs/README.md#encoding).
