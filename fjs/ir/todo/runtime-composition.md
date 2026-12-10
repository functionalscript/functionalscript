# Runtime component composition

**Status:** wip

## Problem

The FJS lowerer selects mutually compatible runtime implementations by construction. Make these dependencies explicit without requiring alternative implementations or changing core IR.

## Tasks

- [ ] Establish the current dependency inventory and behavior baseline.
- [ ] Extract runtime selection from lowering without changing behavior.
- [ ] Make component contracts and compatibility checks explicit.
- [ ] Separate representation definitions where justified.
- [ ] Verify composition and document the resulting architecture.
