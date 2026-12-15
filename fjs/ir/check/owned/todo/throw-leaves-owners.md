## A throw leaves owners unchecked

**Priority:** P3
**Status:** open — found by the O2 adversarial matrix (#4654), 2026-12-15

### Problem

The owned check treats every term of type `never` as `trap` does: what is
alive at it is abandoned, with no refusal. A call that answers `never`,
such as `Functions.throw`, is not a trap: its frame unwinds to a catcher
and the program goes on, so an owned value left alive there leaks. The
lifetime pass does drop what the function owns before such a call
([lifetime](../../../lifetime/module.f.js), "a call that answers `never`,
as a throw does"), but the owned check does not verify that it did. So a
mistake of the pass on a throw path is a leak, not a refusal, against the
rule that the owned stage checks what the pass wrote.

Witness, owned stage written by hand, accepted:

```js
fn([own('v', any), own('e', any)], any, (v, e) => throw_(e)) // v is never dropped
```

The same holds for a linear type, where the pass refuses the plain stage
(`v is left over, and token is linear: nothing drops it`), but the owned
check accepts the hand-written owned stage.

### Proposal

In the owned check, tell a call that answers `never` (it may throw) from
a `trap`: at such a call, refuse an owned local still alive that the call
does not take over, as at the end of a function. Keep `trap` abandoning
everything.
