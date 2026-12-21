# JSON Input

```json
{
    "a": null,
    "b": [-42.5, false, "hello"]
}
```

| File | Read by |
|------|---------|
| a `.json` input | the JSON reader, as a JSON document |
| an imported `.json` file, with `with { type: "json" }` ([importing](../../modules/imports/README.md)) | the JSON reader, as a JSON document |
| anything else | the module parser, as a FunctionalScript module |

## A JSON Document Is Not a Module

A module is a sequence of statements, and no statement begins with a value. As
JavaScript:

| Text | As a module |
|------|-------------|
| `{"a":1}` | does not parse |
| `[1,2]` | an expression statement that exports nothing |

Reading such a text as a module would give it a meaning no JavaScript engine gives
it, against principle 2.

What the two languages share is *values*, not texts. Every JSON value is a
FunctionalScript value, so a JSON document compiles into a module denoting the
same value, with one key spelled differently on the way
([`__proto__`](../../values/objects/README.md#the-__proto__-key)).

## A `.json` File Is JSON and Nothing More

Two readers also means a `.json` file is JSON and nothing more. These belong to
the module language, and a `.json` input using any of them is an error:

- comments;
- `bigint` and `undefined`;
- identifier keys and computed keys;
- trailing commas.

## The Extension Is a Declaration

The extension is a declaration, not a guess about the content. JavaScript decides
the same way: `import` takes a module's type from the extension (or, in a browser,
from the response MIME type) together with an import attribute,
`with { type: "json" }`, and never from the text. A `.js` file holding JSON is
JavaScript there, and stating `type: "json"` for it is an error rather than a
reinterpretation.

### The Root

For the root, the declaration is the name on the command line. The root is
resolved to its real file as an import is, symlinks followed
([host profile](../../modules/imports/README.md)):

| Root named | Resolves to | Read |
|------------|-------------|------|
| `.json` | any file | by the JSON reader, whatever the file is called |
| anything else | a file named `.json` | refused, as an import of that file without `with { type: "json" }` is: `a JSON module needs the import attribute with { type: "json" }`, since the command line has no attribute to state that type with |
