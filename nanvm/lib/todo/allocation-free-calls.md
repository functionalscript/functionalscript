## A function that creates no value should allocate nothing

**Priority:** P3
**Status:** open — fixed-arity Rust calls use borrowed slices

### Goal

A function that creates no new array, object, string or big integer runs
without allocating dynamic memory. With a module's constants held as
[static data](./static-constants.md), everything such a function reads is
already there, and what it computes is numbers, booleans and references.

### Problem

It does not hold today, for reasons that are not in the function's source.

- **Some calls allocate their arguments.** Rust emits a borrowed slice for
  ordinary fixed-arity calls. Spread, optional and member-call paths can
  still build an FJS array before dispatch.
- **A closure allocates.** A function value is its code and a frame of what
  it captured, built as an array where the function is made, and on the
  naive VM the function is an `Rc` of its own. A callback written inline,
  for `map` or `every`, is made each time the line runs.

Some operations create a value without the source showing a constructor: a
conversion to a string, a rest parameter, a spread, and a thrown value that
is no constant. These are creations, and the goal does not cover them.

### Parameters on a call

Generated functions borrow the caller's argument slots through `Values<'_>`.
Fixed-arity calls can lend a Rust slice. Calls that receive a VM array can
lend the array itself. A fixed parameter reads its slot or uses `undefined`
when omitted. A rest binding
creates an independent array from the remaining slots. Host code such as
the L0 ABI can observe the identity of an incoming arguments array and
retains an array-taking entry point.

### Closures

- A function has identity, and evaluating an arrow in a body makes a new
  one at each call
  ([names and identity](../../../spec/functions/names-and-identity/README.md)):
  under `const make = () => () => 1`, `make() === make()` is `false`,
  though the inner arrow captures nothing. So capturing nothing does not
  make a closure a constant. One made while the module initializes is one
  value and can be a static as any other. For one made in a body, what can
  be static is what it is made of, its code and an empty frame; the
  function value is still a new one each time, and what a new value costs
  when it holds nothing of its own is the question.
- One that captures values made at run time needs its frame somewhere.
  Whether a frame that does not outlive the call that made it can live on
  a stack, which asks what the compiler can say about a function value
  escaping.

### Tasks

- [ ] Count allocations in one compiled program, by cause: arguments,
  frames, functions, and values the source creates. The split says what is
  worth doing first.
- [x] Pass fixed argument lists to generated Rust calls as a borrowed slice.
- [ ] Evaluate an `Arguments<'a>` slice-or-array representation for large
  spreads and escaping rest parameters. Compare it with borrowing an immutable
  array's existing storage and measure the cost of materializing the rest.
- [ ] Propose what a closure that captures nothing, and one that does not
  escape, become.

### Related

- [Static constants](./static-constants.md) — what makes the goal
  reachable for everything a function reads.
- [Reduce `Rc` clones](./087-reduce-rc-clone.md).
- [Optimal NaNVM](./optimal-nanvm.md).
