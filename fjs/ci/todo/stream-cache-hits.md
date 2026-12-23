## Read large CI cache records

**Priority:** P2
**Status:** wip

On #4872 seven jobs passed but repeated in the merge queue. Reading a
manifest larger than 128 KiB failed during cache initialization, and the
workflow then skipped publishing the successful job.

### Tasks

- Verify cached manifests incrementally, including records larger than one vector.
- Keep whole-job reporting available after a failed per-check lookup.
- Cover large records and workflow conditions with regression tests.
