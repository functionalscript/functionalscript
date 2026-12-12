## Substitute a native answer for the `in` node

**Priority:** P4
**Status:** open — taken when a measurement asks for it

### Problem

A compiled `"k" in o` calls the runtime's `in` body through the runtime
value: `Any::call` of the function `dot(rt, "in")` reads, with the key and
the value. That is the naive spelling DESIGN.md §13 keeps, correct by
construction since the body is the definition, and it costs a property
read, a call and a frame. For comparison, `instanceof Array` matches the
`Any::Array` variant directly. The cost of the `in` call is unmeasured.

The shortcut of one implementation for the operator and the helper is
closed: `hasEntry` lists what `Object.entries` lists, enumerable entries
alone, where `in` reads `length` too, as the read does, so the two answer
differently by design and the node keeps a body of its own
([the `in` record](../../../spec/todo/2346-in-operator.md)).

### Proposal

A substitution rule keyed on the EDAG's `in` node, as `vm/lambda` is for
the chain nodes: `Any::in_(key, value)` matching on `Any`, `has_entry` of an
object, an array or a function and the `TypeError` of a primitive, and the
Rust writer (`fjs/rust/serializer`) printing it in place of the call. The
naive emission stays, and the harness runs the corpus's `in_x` and `in_0`
groups both ways and diffs the answers, which is the proof of the rule.
Take it after a measurement on a program that asks `in` often enough to
show, never before.

### Related

- [`spec/todo/2346-in-operator.md`](../../../spec/todo/2346-in-operator.md) — the operator and its runtime body.
- [DESIGN.md §13](../../../doc/DESIGN.md#13-one-source-of-truth-optimize-by-substitution) — optimize by substitution.
