## Evaluate to host values, a function to its description

**Priority:** P2
**Status:** wip — chosen by the language designer over the two smaller options; built as a stack of pull requests beside the present values, which it replaces completely

### Problem

An evaluated value is an EDAG node ([`../value/types.ts`](../value/types.ts),
`EdagValue`): an array is `['[]', items]`, an object `['{}', properties]`,
`undefined` is `['undefined']`, and a function is `['=>', length, captures,
body]`. Everything the interpreters do is done on that representation, and
three costs follow from it.

- **A reference map is a list.** The interpreters hold a map as the calls
  that set its keys ([`FilledRefMap`](../value/types.ts)), searched newest
  first with `===`, where the
  [contract](../../../spec/built-ins/reference-map/README.md) asks
  `O(log n)`. [`fjs/types/map`](../../types/map/module.f.js) is built on the
  reference map, and the analysis and sharing passes are built on that map,
  so the compiler run through an interpreter pays it everywhere. A program
  that sets `n` distinct keys and reads each back, interpreted by
  [`memo`](../memo/README.md) at `2ae0f18`
  (`fjs compile` to a `.data.js`, start-up of about 2 s included):

  | `n` | time |
  | --- | --- |
  | 1,000 | 8.6 s |
  | 2,000 | 31.4 s |
  | 4,000 | 122.5 s |
  | 8,000 | 477.1 s |
  | 4,000, the same loops without the map | 1.8 s |

- **Every operation is an emulation.** A property read, a spread and an
  addition each take a tagged tuple apart and build another.
- **A call walks a graph.** A function's body is an expression evaluated node
  by node at each call.

### Where the time goes

One evaluation, profiled: `fjs/ci/module.f.js` interpreted whole by
[`memo`](../memo/README.md) at `2ae0f18`, about 48 s, with Node's CPU
profiler and with a count of each interpreted function's calls and time.
It ran 2,501,232 calls of 493 different functions.

| what | share |
| --- | --- |
| copying a function's body where a closure is made (`func`, [`../value/function`](../value/function/module.f.js)) | 21% |
| garbage collection | 17% |
| the values a call keeps by node, in `memo` | 8% |
| the interpreted reference map | 165 calls, 3 ms |

- **The reference map is nothing here.** It costs what the table above
  says where a program uses it heavily, and this program does not: its
  module initialization does not run the compiler's analysis. No evaluation
  that does has been profiled, the whole compiler's included.
- **The largest single cost was a copy.** A closure's body was copied every
  time the closure was made, so that two functions from one arrow shared no
  node: 760,195 copies for those 493 functions. It followed from a value
  being EDAG, where a node is its identity. The copy is now made where a
  value is analysed or written
  ([`ownBodies`](../value/function/module.f.js)), and the same evaluation
  takes about 17 s where it took about 29 s on the tree before it. The
  shares in the table are of the run before that change.
- **The rest is spread.** No operation of the interpreter stands out beyond
  these, so what emulation costs is not one figure this profile gives. One
  interpreted function, the binary search of
  [`fjs/types/function/compare`](../../types/function/compare/module.f.js),
  is over a third of the interpreted time by itself: it is the program's
  work, made slow by the calls and closures it is written with.

### What the representation costs today

The same evaluation profiled again at `a3b09ec`, before any interpreter
answers host values: `fjs compile ./fjs/ci/module.f.js` to a `.data.js`
under Node's CPU profiler, 21.3 s of samples, self time by module.

| where | share |
| --- | --- |
| the dispatcher, [`../operations`](../operations/module.f.js) | 21.9% |
| [`../memo`](../memo/module.f.js) | 15.5% |
| the value operations, everything under [`../value`](../value/README.md) | 6.5% |
| garbage collection | 5.5% |
| the rest of `fjs/edag`, `fjs/js` and `fjs/compiler` | 7.6% |
| everything else | 43.1% |

"Everything else" is `fjs/types`, `fjs/ebnf` and the like: the compiler's
own parsing and analysis, which no interpreter runs here, and the helpers
the interpreter calls, of which
[`entry`](../../types/object/entry/module.f.js) alone is 5.1%.

- **The representation is the small part.** What host values remove is the
  work under `../value` and the share of the dispatcher and of the garbage
  collector that builds and takes apart tagged tuples. The first is 6.5%;
  the other two are not separated by a profile of self time, and are less
  than the 27.4% the dispatcher and the collector take together.
- **Walking the graph is the large part.** The dispatcher and `memo` are
  37.4% between them. `memo` stays as it is under host values, and so does
  the dispatcher's walk, less the part of it above: it is the third cost
  of the problem above, which `compiled` answers and this proposal does
  not.
- **This program does not use the reference map**, as before, so the
  figure says nothing of the first cost, which is measured above and is
  the one that grows without bound.

What is measured and what is not. Measured: 6.5% of this run is value
operations, which host values replace. Not measured: how much of the
dispatcher's 21.9% and the collector's 5.5% is the representation's, so
the speedup on this program is somewhere between the 6.5% and those added
to it, and no figure here says where. `memo`'s 15.5% is untouched either
way. The move is therefore not decided on speed: its case is the reference
map, the memory a tagged tuple for every array, object and property takes,
and the code that goes. An object's property read also goes from a scan of
its properties to the host's own, which a program of small objects, as
this one is, does not show.

### Both stacks measured

The host stack run beside the present one at `651edec`, each program
interpreted whole by both loaders in one process
(the host loader, then `compiler/transpiler/host`, and the present
[`../../compiler/transpiler`](../../compiler/transpiler/module.f.js)),
under the package's runtime, on Node 26.14. The two answers, the root's
export object as evaluated EDAG, were compared with sharing followed, and
are the same for every program both stacks ran.

**The reference map.** A function that sets `n` keys, each a new array,
then reads each back and adds what it reads. It is not the program of the
table under [Problem](#problem), whose times are of an older tree, so the
two tables are not to be read against each other.

| `n` | present | host |
| --- | --- | --- |
| 1,000 | 0.2 s | 0.2 s |
| 2,000 | 0.3 s | 0.2 s |
| 4,000 | 0.6 s | 0.3 s |
| 8,000 | 1.4 s | 0.4 s |
| 16,000 | 6.2 s | 0.6 s |
| 32,000 | 25.5 s | 1.1 s |
| 64,000 | 91.9 s | 1.7 s |
| 256,000 | not run | 7.2 s |

The present stack's time goes up four times where `n` doubles, and the
host stack's with `n`: the first cost is gone.

**Two programs that hardly use the map.**

| program | present | host |
| --- | --- | --- |
| `fjs/ci/module.f.js` | 21.5 s | 21 s |
| the whole compiler, `fjs/module.f.js` | 437.6 s | 413.4 s |

Reading and parsing the sources is in both figures and is neither
stack's: about 9 s of the first row, where the linker's walk of the same
program, which interprets nothing, takes 9.3 s. The first row is several
runs, each stack in a process of its own, between 20.1 s and 21.9 s for
the host stack and 21.3 s and 21.7 s for the present one: no difference
this measurement shows. The second is one run, the host stack first, and
is 6% less. Peak resident memory on the whole compiler was 399 MB after
the host stack's run and 483 MB after both.

The first program profiled under each stack, self time by module:

| where | present | host |
| --- | --- | --- |
| the dispatcher | 22.1% | 21.5% |
| `memo` | 16.0% | 14.8% |
| the value operations, `../value` and the rest of `../host` | 6.4% | 3.7% |
| [`entry`](../../types/object/entry/module.f.js) | 4.9% | 7.6% |
| garbage collection | 6.3% | 6.5% |

- **Host values are not a speedup of ordinary interpretation.** What went
  with the tagged values is under three points, and a property read, now
  the host's own through `entry`, took most of it back. This is the lower
  end of what [the profile before](#what-the-representation-costs-today)
  allowed, and below it.
- **A call still walks a graph.** The dispatcher and `memo` are 36% of the
  run under host values, as they were 38% before, and neither stack does
  anything about it. That is what a `compiled` body would answer, and the
  figure is large enough for an issue of its own; none is filed here.
- **The case for the move stands as it was made**: the reference map, and
  the code that goes. Memory is less on the one figure taken, and that
  figure is not a measurement of the representation.

### Options

This one is chosen. The other two stay written down only until the switch
to it is done, and are deleted with the present stack.

| | what a value is | reference map | the other two costs |
| --- | --- | --- | --- |
| Host values, this issue | the host's own; a function is its description | the host's map itself | emulation goes; a call still walks a graph |
| [A map as a value of its own](./reference-map-value.md) | `EdagValue`, with one form more | the host's map inside the value, with its pairs beside it | stay |
| [A store beside the values](./reference-map-store.md) | `EdagValue`, unchanged | the pairs in the value, an index outside it | stay |

The last two keep `EdagValue` and answer the first cost alone. They differ
in where the index is: in the value, which then is no EDAG until it is
normalized, or outside it, where it has to last across invocations and be
found again for an older map. Only the first cost is measured, so the
smaller options also say, once one is timed, how much the other two costs
are.

### Proposal

A value is the host's own value, except a function.

- A primitive, an array and an object are what they are in the host. Their
  identity is the host's, so a reference map is
  [`fjs/types/ref_map`](../../types/ref_map/module.f.js) itself, with its
  bound, and no store is threaded anywhere.
- A function is a host function of no arguments that answers its description,
  along the lines of

  ```js
  () => ({ length, frame, edag })
  ```

  the three parts a closure has today
  (`['=>', length, captures, body]`). `frame` is the array of its captured values,
  host values each, ready as it stands for the body's `['frame', index]`
  nodes to read by index; `edag` is its body, unevaluated. A call evaluates
  `edag` over `frame` and the arguments, as a call does today, with nothing
  converted on the way in, and the function can still be written out from the three. The
  description is behind a call so that a function value is told from data by `typeof`, and is one
  reference, which is its identity.

  A member of a function group is the exception, found while porting the
  dispatcher and decided by the language designer. Inside member `a`,
  `['self', 1]` has to answer the function the outside holds for `b`, and
  `b` has to reach `a` the same way: as host functions that is a cycle of
  closures, and FunctionalScript builds none (the compiler refuses the
  `const` that would tie it). So two host functions may answer one
  `['fn', group, index]`, and a member is identified by its group and
  index, as it is in evaluated EDAG today. Every comparison of two values
  in the host stack, `===`, SameValue, the array searches and ordered
  equality, asks the host first and compares two functions' descriptions
  only where the host says they differ
  ([`same`](../host/semantics/module.f.js)); a reference map keys a member
  by its own `[length, body]` tuple in its group, which the group node
  makes once for each member. A closure and a static function stay one host
  function each.

  **A call is a change of frame.** The interpreter holds the frame it is
  evaluating over. To run a function's `edag` it puts that frame on a stack
  of its own and takes the function's `frame` in its place; when the body
  has answered, it takes the old one back. The stack is the interpreter's
  data, not the host's, so a call nested in a call does not enter the
  evaluator again, which is what
  [non-tail calls](../value/call/todo/non-tail-recursion.md) ask for. A call
  in tail position puts nothing on it.

  The description may later hold a fourth field, `compiled`: a host function
  built once where the function value is made, which takes the arguments and
  answers the result, so that a call does not walk the body. It is not part
  of this proposal. Without it the third cost above stays, and the first two
  go.

- An interpreter answers `Result<Value, unknown>`, where `Value` is the new
  type, replacing `EdagValue`: host data and function descriptions. What is
  thrown is `unknown`.
- A value the interpreter made is serialized back to EDAG. The interpreter's
  answer is not where the work ends: the linker and every output are
  written over EDAG, so the walk from a value to the graph it is, with a
  value shared by identity written once, is part of the proposal and not an
  option.

This is the model NaNVM already has, real values and functions
(`Any<A>` in `nanvm/lib`), so the interpreters and the VM would agree on what
a value is.

### What a design has to settle

- **Functions that are no closure.** What the entry helpers, intrinsics and
  static functions (`EntryFunction`, `Intrinsic`, `Static`) answer as
  descriptions: they have no captures and no body, only the node that names
  them.
- **A reference map is a host function too.** `typeof` alone no longer tells
  a description from a map. Either a map is wrapped in a description whose
  `edag` is the `['refMap']` node and which the interpreter calls as the
  host's map, or the two are told apart another way.
- **What the stack holds.** The old frame alone does not say where to go
  on: an entry also needs the caller's arguments, the node whose operand the
  call was, and the values that invocation has already computed. What an
  entry is, and how an operation with several operands is taken up again
  part-way.
- **`undefined`.** It is tagged today so that an absent value and an
  `undefined` one are never confused inside the interpreter
  ([`../value/README.md`](../value/README.md)). With the host's `undefined`
  as the value, every place that relies on the tag needs another way to say
  "absent".
- **Objects.** An evaluated object is a list of properties with no
  prototype to read through. A host object has one, and `__proto__` is a key
  a program may write; the operations have to read own enumerable
  properties only, as they do now.
- **Serializing back to EDAG.** Shared values are found by identity, which
  the reference map gives. Whether the answer is the old `EdagValue` form,
  so that what reads one today is unchanged, or another. A map that was
  used holds what cannot be enumerated: it is refused, or the fold over the
  empty map is kept beside it
  ([the store's third question](./reference-map-store.md)).
- **Types.** `EdagValue` is checked to be a subset of `Exp`
  (`_Subset`), and the value serializer and the function-text renderer rely
  on it. What `Value` is as a type, when a function in it is a host function
  told from a reference map only by what it answers, and what replaces the
  check.
- **Failure.** An operation answers `Result<EdagValue, EdagValue>` today.
  The error side becomes `unknown`: whether that is every value a program
  can throw and nothing else, or also the interpreter's own failures.

### Proposed answers

Answers to the questions above, proposed and not decided: the option itself
is not chosen, and each answer stands until the design or the measurement
says otherwise.

- **Every function value is `() => description`, and the description is a
  tagged union.** A closure, a group member, an intrinsic, a static
  function, `entry`, `hasEntry`, `structEq` and a reference map are its
  cases. A closure holds `length`, `frame` and `edag`; a group member the
  group's shared frame, its members and an index, so that no function is
  held by the frame it reads; the functions that are no closure hold the
  node that names them. `typeof` then stays the only test a value needs,
  and what kind of function it is is read from what it answers, a map
  included.
- **A reference map keeps the write that made it beside the host's map.**
  The host's map has no iteration
  ([`fjs/types/ref_map`](../../types/ref_map/module.f.js)), so it cannot be
  written out from itself. A map's description holds the host's map, which
  answers every call, and for a map holding entries the map it was made
  from, the key and the value: the fold over the empty map that
  [`FilledRefMap`](../value/types.ts) is today, one write a map, never
  searched. `toEdag` writes that fold, so a used map is written as it is
  now and none is refused.
- **`undefined` is the host's, and "absent" is said where it is meant.** A
  place that relies on the tag today answers an option or a `Result`
  instead. No sentinel value stands for absence.
- **One module reads and builds objects.** Every read is of an own
  enumerable property and every construction makes `__proto__` a data key,
  and no operation outside that module writes `o[k]`: one such read answers
  through the prototype, silently. The host already enumerates in language
  order, so the normalization an evaluated object has today goes.
- **The serialized form is `EdagValue`, unchanged.** A total
  `toEdag: Value => EdagValue` is the walk, used where the linker and an
  output take a value and nowhere inside an interpreter, so the emitters,
  the value serializer and the function-text renderer read what they read
  today. [`ownBodies`](../value/function/module.f.js) stays at that
  boundary, where it already is.
- **`toEdag` replaces `_Subset`.** `Value` is host data and
  `() => Description`, with no relation to `Exp` to assert; that every
  value has an EDAG is what the total function says, and its proof checks.
- **The error side is `Value`, not `unknown`.** What a program throws is a
  language value. `unknown` would admit an interpreter's own failure into
  the channel a program's `throw` uses, and those keep their own channels
  ([`../values.md`](../values.md)).

### Risks

- **A description that reaches the host is a wrong value, not a failure.**
  A host that calls one is answered a description where it expected a
  result. [`to_unknown`](../value/to_unknown/module.f.js) therefore still
  walks every value and converts each function; it is the identity only on
  a value that holds none.
- **The case for speed is measured in one part of three.** Only the
  reference map has figures. What emulation costs is spread over the
  profile with no figure of its own, and a call still walks a graph. What
  is certain without a measurement is what goes: normalization, the tagged
  `undefined`, `FilledRefMap` and the conversion of data.

### Scope

`EdagValue` is named in about thirty modules: all of `fjs/edag/value`,
`fjs/edag/operations`, both interpreters, `fjs/compiler/transpiler`,
`fjs/compiler/source`, `fjs/compiler/serializer/value` and `fjs/nanvm`.
[`to_unknown`](../value/to_unknown/module.f.js), which converts an evaluated
value to a host one, becomes the identity on data.

### Tasks

- [x] Land value-taking constructors first: `array`, `object`, `func`,
  `prepare` and `call` in [`../value`](../value/README.md) take evaluated
  values, so the move carries no thunk types and no wrapping sites.
- [x] Settle the descriptions of functions that are no closure, and how a
  map is told from a function: `Description` in
  [`../host/types.ts`](../host/types.ts), as the proposed answers have it.
- [x] Write a host value out as EDAG, with sharing kept: `toEdag` in
  [`../host`](../host/module.f.js). It comes before the measurement because
  an interpreter over host values is checked by writing its answers out and
  comparing them with what the interpreters answer today.
- [ ] Settle `undefined` and the object rules, where the operations are
  moved: "absent" said by an option, and one module reading and building
  objects. Done for data: equality, spreads and the primitive operators
  are in [`../host`](../host/README.md), and need neither, since the host
  builds an object and [`entry`](../../types/object/entry/module.f.js)
  reads one. Property reads of a function, coercion, the methods and calls
  follow with the interpreter.
- [x] Bound what the representation costs without porting an interpreter:
  the profile under "What the representation costs today".
- [x] Decide, on that figure, between carrying on here and one of the two
  smaller options. Decided by the owner: `EdagValue` is replaced
  completely. The aims are the reference map, which at `O(n)` a call
  cannot get worse, less memory and less collection, and whatever speed
  follows; the profile bounds the last and does not weigh against the
  first two.
- [x] Build the rest of the host stack beside the present one, so that
  nothing that runs today changes until it is switched:
  - [x] calls, property reads and coercion
    ([`../host`](../host/README.md));
  - [x] the methods: `Object.entries`, the array methods and member
    dispatch through the runtime; `at` and `slice` are the host's own;
  - [x] identity: a group member by its group and index
    ([`same`](../host/semantics/module.f.js));
  - [x] the dispatcher ([`../host/operations`](../host/operations/module.f.js)),
    its reference map keying a group member by its tuple in the group. Its proof
    is the cases of [`../operations`](../operations/proof.f.js) run over
    host values, each answer written out with `toEdag` and compared with
    what the present dispatcher is proved to answer; that copy goes when
    the present dispatcher does;
  - [x] `amnesia` ([`../host/amnesia`](../host/amnesia/module.f.js)),
    proved with the cases of [`../amnesia`](../amnesia/proof.f.js) over
    host values;
  - [x] `memo` ([`../host/memo`](../host/memo/module.f.js)), proved with
    the cases of [`../memo`](../memo/proof.f.js) over host values, each
    beside the host Amnesia's answer;
  - [x] precomputation ([`../host/precompute`](../host/precompute/module.f.js)),
    proved with the cases of [`../precompute`](../precompute/proof.f.js).
    The reduction of a body is one for both stacks: `reduceWith` in
    [`../precompute`](../precompute/module.f.js) asks nothing of what a
    value is, and moves with `single` when the present walk is deleted;
  - [x] the module loader
    (built as `compiler/transpiler/host`, now
    [`../../compiler/transpiler`](../../compiler/transpiler/module.f.js)):
    `interpret`, answering the root's export object written out with
    `toEdag`. Its proof ran each program through both loaders and
    compared the answers, the runtime's `map`, `concat`, `reduce` and
    `reduceRight` bodies among them; it went with the present loader, which
    this one replaced in place.
- [x] Check the host interpreters against the present ones on the programs
  the proofs already run: each answer written out with `toEdag` and
  compared. The host proofs are the present proofs' cases with their
  expectations, the loader's proof compares the two loaders directly, and
  the whole compiler interpreted by both is one answer
  ([both stacks measured](#both-stacks-measured)). This check exists only
  while both stacks do, and is the reason to build beside and not convert
  in place.
- [x] Measure where both run: a reference-map program, and the whole
  compiler evaluated (`fjs/module.f.js`)
  ([both stacks measured](#both-stacks-measured)). The map's cost is gone
  and nothing else moved: a call still walks a graph, which is 36% of a
  run, so `compiled` is worth an issue of its own.
- [ ] Switch the consumers one at a time, `toEdag` where a linker or an
  output takes the value:
  - [x] the compiler's module loader
    ([`../../compiler/transpiler`](../../compiler/transpiler/module.f.js))
    and the runtime it is given: `RuntimeLoad` answers a host object, and
    so do `runtimeAt`, the embedded runtime and NaNVM's `load`. `interpret`
    still answers evaluated EDAG, so no output changed;
  - [x] [`fjs/nanvm/values`](../../nanvm/values/module.f.js), the last
    module that is no proof: `computed` is the host value and `value`
    writes it out, to the same generated Rust;
  - [ ] the proofs that evaluate a graph themselves with the present
    `memo`, `amnesia` and the tagged-value operations, a directory at a
    time. Most ask an interpreter for data, and change two imports:
    `memo` for the host one and `toData` for
    [`toData`](../host/module.f.js) of a host value.
    - [x] `fjs/js/ast`, sixteen files;
    - [x] `fjs/compiler/parser`, twenty-nine, with the runtime its
      fixtures share, `_representedRuntime` of `fjs/js/runtime`'s proof,
      and that proof's other importer;
    - [x] the rest of `fjs/compiler`, sixteen. A proof that hands what it
      evaluated to an output, or back into a graph, writes it out with
      `toEdag` first; the transpiler's proof reads the written module
      itself, where sharing shows, and calls a written function as a
      graph;
    - [x] `fjs/nanvm`'s proof. Its corpus proof and the
      WebAssembly parity proof stopped evaluating anything when the
      loader switched, and the proofs of `expected` and `values` name
      only types of the serialized form, which stays;
    - [x] `fjs/edag`'s own, which the list above had missed: fourteen
      proofs under `from_fast` and `to_fast`, the demo, and the runtime
      fixtures they share with five more and with `fjs/js/ast/returns`.
      What still evaluates on the present interpreters is their own
      proofs and those of the tagged-value operations, which go with
      them.
- [x] Make the host modules hold what they borrowed, so that the deletion
  removes files and changes none: the primitive operators, the text of a
  function, `ToIntegerOrInfinity`, the runtime-only set and the reduction
  of a body, which `fjs/edag/precompute` now reads from the host module.
  `fjs/nanvm/expected` reads a module's default export itself.
- [ ] Then delete the present dispatcher and
  interpreters, the two smaller options' issues, and what in
  `fjs/edag/value` only they use: the operations over tagged values. What
  the serialized form needs stays, since `toEdag` answers it and the
  outputs read it: `EdagValue` and its types, `ownBodies`, and the checks
  a boundary accepting EDAG data makes (`metadata`, `closure`). Whether
  they stay under that name is that pull request's to say.
- [ ] Delete [the store issue](./reference-map-store.md) with the pull
  request that makes the map the real one.

### Related

- [A map as a value of its own](./reference-map-value.md) and
  [a store for reference maps](./reference-map-store.md) — the two options
  that keep `EdagValue`.
- [Reference map](../../../spec/built-ins/reference-map/README.md) and its
  [design record](../../../spec/design/object-identity.md#reference-map).
- [`../values.md`](../values.md) — the contracts values keep today.
- [Non-tail interpreter calls](../value/call/todo/non-tail-recursion.md) —
  the host stack a nested call takes today, which the frame stack replaces.
- [`fjs/types/ref_map`](../../types/ref_map/module.f.js) — the map with the
  bound, which the host gives.
