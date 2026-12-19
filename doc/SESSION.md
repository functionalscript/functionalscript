# One task, one session

For whoever takes one task from its `todo/` to the last pull request merged —
an agent session or a person at a keyboard, the word *session* covers both. What
a pull request owes on arrival is
[CONTRIBUTING.md](../CONTRIBUTING.md#opening-a-pull-request); what to do with
the comments it gets is [REVIEW.md](./REVIEW.md); the principles are
[DESIGN.md](./DESIGN.md).

**Nothing is decided alone.** The session proposes; the task owner decides.
At every step below, a question or a proposal is the expected output, and a
decision made silently is the one thing this document forbids. A question is
not a delay: the work that does not depend on the answer goes on, and the
answer, once given, is written where it survives — the `todo/`, the design
document, the pull request description — never only in the thread
([REVIEW.md](./REVIEW.md)).

A task ships as a **stack**: small pull requests, each on top of the previous,
each reviewable on its own and merged in order. One session carries the whole
stack, from the `todo/` to its deletion —
[#1925](https://github.com/functionalscript/functionalscript/pull/1925) and
[#1927](https://github.com/functionalscript/functionalscript/pull/1927) are two
steps of one, and the open stacks in the tree at any time show the shape.

## Maintain open pull requests first

Maintenance outranks new feature work. At session start or resume, before
starting another step or opening a PR, after each push or long-running check,
and before handing back to the owner, inspect every open PR the session owns
or is assigned to maintain, drafts included. Check CI on the current head,
conflicts, approvals and merge readiness. Read all three feedback surfaces:
inline review comments and threads, review bodies (including approvals and
comment-only reviews), and PR conversation comments. An empty unresolved
thread list does not mean all feedback has been addressed. Check recently
merged members for outstanding comments as well.

- Work from the lowest affected PR upward. Investigate failures, fix defects,
  answer review comments on their original PRs, and propagate fixes through
  the stack. Follow [REVIEW.md](./REVIEW.md); do not resolve a thread merely
  to clear a queue. Every actionable finding needs a fix, a reasoned response,
  or an explicitly reported blocker, regardless of where it was posted.
- Maintenance means acting, not merely reporting. Apply unambiguous fixes
  within the session's authority immediately, answer review comments, and
  resolve threads once their findings are addressed. Do not wait for the
  owner to repeat an instruction already given by these documents. Report
  completed actions and remaining blockers, not plans for actions that can
  be completed now. Ask the owner only when a decision, permission, or
  missing prerequisite genuinely requires their involvement.
- Count unresolved threads using the field the API actually returns. A filter
  over a missing field can silently report zero: `is_resolved` is not
  `isResolved` (GraphQL `reviewThreads`) or `resolved`. Verify that the
  request succeeded, all pages were retrieved, and every thread has a boolean
  resolution field before counting. For example, with GraphQL thread nodes,
  use `jq -e 'all(.[]; (.isResolved | type) == "boolean")'` before filtering.
  If validation fails, report the count as unknown, not zero. Cross-check
  against the PR page when in doubt.
- Treat a merge conflict as actionable maintenance even when CI and review
  are green. Re-check affected PRs after their base changes, a lower PR
  merges or is retargeted, or a branch is rewritten. Read the actual
  mergeability status exposed by the API; if it has not been computed or
  is unavailable, report it as unknown and re-check, not as conflict-free.
  A branch merely behind its base does not itself require a push.
  Fetch the current base and remote head, merge into the lowest affected
  branch, resolve each conflict against both changes, and propagate upward.
  Run the scoped checks and push once per review round. Do not choose one
  side by a blanket rule, rebase a shared branch, or overwrite a remote
  head advanced by another writer.
- Distinguish passing, failing, pending and unavailable checks. Read failing
  job logs; do not assume an infrastructure failure or rerun blindly.
- If action requires the owner, another branch writer, or unavailable tools,
  report the exact blocker and PR. Do not silently bypass it or edit another
  session's branch without agreement.
- Do not start new feature work or extend the stack while actionable
  maintenance remains. If all remaining work is waiting on CI, review or an
  owner decision, propose the next step and obtain the owner's agreement
  before extending the stack. Otherwise hand back a concise status of the
  outstanding PRs. Respect the owner's queue and stack-depth limits.

Repeat this gate during long sessions at natural checkpoints; do not rely on
notifications or the owner to discover failures. Do not busy-wait for CI or
claim to monitor while the session is inactive. Resume with a fresh inspection.

## Claim the task

Before any work, **check that nobody else holds the task**: search the open
pull requests, drafts included, for the `todo/` file's path and its slug
(`is:pr is:open <slug>` — GitHub's search covers drafts and matches titles
and descriptions, not diffs). Every pull request that works on a `todo/`
names the file's path in its description, which is what makes this search
find it. A match is a question for the owner, not a race: stop, name the
pull request, and ask whether to take the task over, join it, or leave it.

Then **claim it with a draft pull request, at once** — before the design is
written, before any code. The draft is how everyone else's search finds the
task taken, so the first commit is only whatever gives the branch a diff:
setting the `todo/`'s `**Status:**` to `wip`, or filing the `todo/` when the
task has none. Open it as step 1's pull request, with the `todo/` path in
the description, and grow it in place. It leaves draft — marked ready for
review — once it carries its step and the checks it calls for pass. A draft
does not relax what each push owes: the checks the change touches still pass
before every commit and push ([AGENTS.md](../AGENTS.md)).

## The loop

1. **A small pull request with the tasks.** File the `todo/` for the task, or
   grow the one that exists: the problem, the proposal as far as it is known,
   and a **Tasks** list of concrete steps
   ([todo/README.md](../todo/README.md#issue-format)). The step is the unit
   of the list and the pull request is the unit of landing: a pull request
   takes one or more steps, one feature's worth, and a step that is only a
   check — `tsc` clean, the suite passing — lands with the step it checks,
   never alone. This is the design increment
   ([DESIGN.md §3](./DESIGN.md#3-design-before-implementation)), and it
   carries no implementation — a prototype only where nobody yet knows
   whether the design works, and then marked as one
   ([REVIEW.md](./REVIEW.md#designs)). That is §3's preference, not a rule
   it lacks: where the design change is a one-line correction the code makes
   obvious, and splitting costs more than it returns, the first pull request
   is the implementation with the correction in it, and its description says
   both are there. It is opened against `main`, and it is where the first
   questions go: what the
   `todo/` leaves open, and which of those the owner wants settled before code
   is written.
2. **The next pull request, on top.** First pass the maintenance gate above.
   Branch from the previous pull request's
   branch and open the pull request **against that branch**, not `main`, so
   its diff shows only its own step, and open it as a draft as soon as the
   branch has a commit, as the claim above does. It takes the next step or
   steps from the list — one feature, minimal change, every check passing —
   and its description starts with what it stands on: `Stacked on #NNNN`,
   then the `todo/` path. It ticks what it took in the `todo/`; the pull
   request that takes the last step deletes the file ([AGENTS.md §1](../AGENTS.md#1-workflow)). Before starting
   it, propose: which steps next, and whether the list is still right now that
   the previous pull request is built — a step it made unnecessary is removed,
   one it revealed is added, and both are the owner's call.
3. **Update the branches and answer the comments, for every pull request in
   the stack.** Merge upward in the push that answers a review, or
   when there is a conflict or a branch needs what its base gained — a fix on
   a lower pull request included — and not merely because `main` moved:
   `main` into the lowest branch, then each branch into the one above it, in
   order. Merge commits only — a rebase would rewrite what a reviewer
   has already read and what the lower pull request is about to land
   ([CONTRIBUTING.md](../CONTRIBUTING.md#commit-messages)). Comments are
   answered per [REVIEW.md](./REVIEW.md), on the pull request where they were
   made: a fix on a lower branch reaches the ones above through the merge, and
   is never made twice. Do both in one push per pull request: merge first,
   then the fixes, so each round costs one CI run
   ([REVIEW.md](./REVIEW.md#one-push-per-round)). **If a pull request has already merged with comments
   still unaddressed, address them in the next pull request**, following
   [REVIEW.md](./REVIEW.md). Check the merged pull request's comments before
   starting the next step, and link each carried comment in the next pull
   request's description so its answer can be traced. Keep each pull request
   to one improvement: if addressing a comment would add a separate improvement
   to the next feature pull request, make a focused follow-up against `main`
   the next pull request to land, even when the stack is nonempty. Land it
   through step 4, then merge `main` upward through the remaining stack before
   resuming it. If the stack is empty, open a follow-up against `main` for
   the remaining comments. Blocking findings cannot be deferred under
   [REVIEW.md](./REVIEW.md#deferring-a-defect).
   A comment on a lower pull request that changes the design changes the
   `todo/` first, and every pull request above it is
   re-read against the new text before anything else is pushed — this is the
   step where a stack most needs the owner: say what the comment changes for
   the steps above, and ask before rebuilding them.
4. **The lowest pull request is approved: queue it.** When the lowest pull
   request is approved and green, add it to the merge queue — CI runs on
   `merge_group` for this ([`fjs/ci`](../fjs/ci/README.md)) — and do not merge
   any other. Once it lands, retarget the pull request above it to `main`: its
   base was the merged branch, and since merged branches are kept, GitHub does
   not retarget it by itself. Its diff should still show only its own step,
   which the merge commits guarantee; if it does not, something above was
   built on a lower branch that then changed, and that is a question for the
   owner, not a force-push.
5. **Maintain the stack first: repeat steps 3 and 4 before returning to step 2.**
   While tasks remain, return to step 2 only when the maintenance gate permits it.
   Otherwise continue steps 3 and 4 until every pull request is merged.
   The last task's pull request is not the end: the stack above the merged
   one still has branches to update, comments to answer, and a lowest member
   to queue, and steps 3 and 4 repeat
   until it is empty. The task is done when its last pull request, the one
   that deletes the `todo/`, has landed and no review comments remain
   unaddressed, including on merged pull requests. It is also done when the
   owner says so; and it pauses, rather than guesses, when the next step needs
   a decision nobody has made.

## What is a decision

Anything the `todo/` leaves open where two implementers would not produce the
same observable behavior and the same API
([REVIEWING.md](./REVIEWING.md#designs-and-todo-files)): a name in the API,
the shape of a type a consumer will see, the order of tasks where the order
matters, whether to deviate from the design and how, how the steps are cut
into pull requests, and whether a corner case is refused, handled, or filed.
Also anything a review reopens, and any choice about the stack itself — its
order, its depth, what is queued — that this document leaves open.

Not a decision: what the documents already say, and what nobody can observe.
Code rules, the proof requirement, the pull request format, and the design
principles are settled, and asking about them is noise
([DESIGN.md §9](./DESIGN.md#9-maximize-signal-to-noise)); an implementation
choice that changes neither behavior nor API is the implementer's room
([REVIEWING.md](./REVIEWING.md#designs-and-todo-files)), and asking about it
is the same noise.

## How to ask

Where the owner will read it and where the answer will survive: the pull
request description for what the step decided and what it left open, a
comment on the `todo/` line for a task in question, and the session itself for
anything that blocks the next step. Propose, do not only ask — one option the
session would take, and the alternatives it would not, with the reason —
and put the answer into the document it settles.
