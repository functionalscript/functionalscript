## Runtime semantic contracts

**Priority:** P3
**Status:** wip

### Problem

Runtime composition needs more than matching import signatures. The current
Heap knows FJS value layouts and legacy crossing state; ordinary Any drop
and recovery traverse references through different code. External ownership
also needs a contract distinct from computation-scoped recovery marks.

### Proposal

Investigate semantic boundaries, without implementing another composition
mechanism or changing executable code. Coordinate with #4463 (composition),
#4462 (host inventory) and #4452 (independent resource proofs).
Record findings and alternatives in
[the runtime contracts note](../../../doc/sasha-gil/ir/runtime-contracts.md).

### Tasks

- [x] Read the host inventory and identify recovery/retention questions.
- [x] Trace normal release and recovery traversal, including host resources.
- [x] Separate representation, storage, ownership and recovery obligations.
- [ ] Compare compile-time specialization with shared traversal helpers.
- [x] Review D1–D10 and identify owner decisions and proof obligations.
- [ ] Coordinate recommendations with active programming tasks.
- [x] Obtain owner agreement on architectural direction R1–R5.
- [ ] Audit construction and partial initialization at recoverable boundaries.
- [ ] Obtain owner agreement on concrete contracts before implementation.

No executable changes in this investigation. Do not merge without owner approval.
