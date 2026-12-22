## Development notes

**Status:** implemented

### Demo

No programs yet: this page's accepted and refused examples are a follow-up.

### Links

- Split out of the [module structure](../README.md) page.
- [DataJS](../../datajs/README.md), whose `;` rule the page compares.
- The reader that checks where a line begins is [`fjs/compiler/parser`](../../../fjs/compiler/parser/README.md).

### Grammar

The grammar admits an omitted `;` by making the `;` optional and looking no
further, which one symbol of lookahead still decides: `;` begins no statement
and no statement's continuation. Whether the token after an omitted `;` begins a
line is a fact the token carries, and the reader checks it there.

### What Is Refused

- **An empty statement.** `;;` is valid JavaScript, refused by design: one `;`
  ends one statement ([an empty statement is refused](../dev/empty-statements/README.md)).
  It is all FunctionalScript refuses from JavaScript among DataJS's statement
  shapes.
- **Two statements on one line with no `;`.** `const a = 1 export default a;` is an
  error in both languages, reported at `export`, exactly as it was when the `;`
  was required.
