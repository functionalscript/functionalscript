## Development notes

**Status:** implemented

### Demo

The compiler demo offers the programs `entries` in [`module.f.js`](../module.f.js), each with its real output.

The demo on this page runs [`sample.f.js`](./sample.f.js), this page's
example as a function of one number — reading an entry at run time: one that
exists, and one that does not — with every output `fjs compile` makes of it:
the expression graph (EDAG), the Rust and the WebAssembly that Rust builds
to. Its Run button calls the default export with `0` and `1`, as JavaScript
and as WebAssembly, and shows what each call returned or threw.

### Links

- The helpers are spelled once in [`fjs/types/object/entry`](../../../fjs/types/object/entry/module.f.js).
- The graph is described in [`fjs/edag`](../../../fjs/edag/README.md).
- The reasons for refusing a key computed at run time are recorded in [property-accessor](../../todo/2330-property-accessor.md).

### Why two helpers

The language first answered both questions with one helper, the option
`[value]` or `[]`, chosen for one scan per question: value, presence, or a
default that respects an entry holding `undefined`, each one call, where
the pair spends two scans on the third. That argument held until the
runtime's dispatcher, `dot`, was written in the language
([runtime-members](../../../fjs/js/todo/runtime-members.md),
[DESIGN.md §13](../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution)),
and the language designer decided for the pair:

- **The common read has no tail.** `entry(a, b)` is the value, as `a[k]`
  is, where the option made every read `entry(a, b)[0]`.
- **Nothing is built on a member call.** `dot` reads the receiver and
  then the member table, and with the option each read built a
  one-element array to carry one bit, on the path of every compiled
  `a.map(f)`; with the pair, `hasEntry(self, key) ? entry(self, key)`
  then the body, it allocates nothing.
- **The shape is in the source, not in a rule.** A backend could print
  the option's presence test without the array, but that is a
  substitution keyed on a body's text, which §13 says is a sign the
  source should expose the shape instead. `hasEntry` is the shape.
- **The floor is simpler.** The core of the runtime may not use what it
  defines, and with the option it read `[0]` of `entry`'s answer, a
  property read, to get at the value. With the pair presence is a
  boolean and the value is the value.

The price: two scans where presence and value are both wanted on a
receiver that owns the key, each one lookup, against the option's one
lookup and one allocation — which of the two is dearer is not measured,
and the decision does not rest on it; an own `undefined` invisible to
`entry` alone, which `hasEntry` tells apart, as JavaScript's `in` and
`Object.hasOwn` callers do; and two recognized bodies, two nodes and two
native answers on each executor where the option had one of each. The
option stays available as an ordinary function over the two,
`hasEntry(a, b) ? [entry(a, b)] : []`, for a caller that wants it. The
decision was recorded in `spec/todo/2345-has-entry.md`, its three tasks
done by #3037, #3038 and #3031.

### What Is Refused

- In a function that departs from either helper by a step, `Object` is refused
  at the word, as everywhere but `Object.is`. The body that returned the option,
  `x?.enumerable ? [x.value] : []`, is such a departure now.
- JSON and DataJS output refuse selecting a helper itself, as a function value.
