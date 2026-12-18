## Development notes

**Status:** implemented

### Links

- Split out of the [property access](../README.md) page, whose text this page continues.
- The reason for refusing a key computed at run time is recorded in [property-accessor](../../todo/2330-property-accessor.md).

### What Is Refused

Each key below is valid JavaScript, and FunctionalScript refuses it by design.
Anything else in the brackets is a compilation error,
`computed key is not Number(...)`, at the token it begins with:

| Source | Write instead |
|--------|---------------|
| `a[i]`, a key whose type the compiler does not know | `entry(a, i)` ([reading an entry at run time](../entries/README.md)) |
| `a[-1]` | `a["-1"]` |
| `a[NaN]` | `a["NaN"]` |
| `a[(0)]`, `a[("x")]`, a grouped literal | `a[0]`, `a["x"]` |
