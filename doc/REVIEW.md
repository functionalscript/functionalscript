# Addressing review comments

For the author of a pull request under review. Opening one is
[CONTRIBUTING.md](../CONTRIBUTING.md#opening-a-pull-request); the principles are
[DESIGN.md](./DESIGN.md); the reviewer's side is [REVIEWING.md](./REVIEWING.md).

**Merge the knowledge.** A small step merged with what was learned written down
beats two hundred iterations of a pull request that never lands. Most comments
are simply right — fix them. For the rest the question is not "is this in scope"
but **where does this knowledge live once the pull request is merged?** In the
diff, in the design document, or in a `todo/` issue. Only "in the review thread"
is wrong: it is the one place the answer will not survive.

| The comment | The answer |
| ----------- | ---------- |
| A design document is asked for implementation detail | Answer it, or leave it to the implementer — either way in the document |
| An implementation is asked for another feature | Find or file a `todo/`, and reply with the link |
| One case is generalized into a rule | Answer with the case that breaks it, and record what the decision depends on |
| A defect is reported | Fix it, or defer it behind a `todo/` naming the input that breaks it |
| A corner case is raised | File a `todo/` naming the input, and reply with the link — not a fix. If the case answers wrong, refuse it first: that is silence |
| A bot finds "fresh evidence" in your last fix | After the second round: a `todo/` or an answer, not a push — unless it [blocks](./REVIEWING.md#what-to-raise) |
| A tighter type is asked for on a valid input | Keep the type simple: depth is a budget ([REVIEWING.md](./REVIEWING.md#type-level-computation)); a `todo/` if the check is wanted |

A pull request implements one feature, so "while you're here" is a second one.
And a rule generalized from one real case fails on the case the reviewer did not
have in view: who runs this code, which inputs are real, and what the `todo/`
tree holds are things the author is looking at and the reviewer is not.

## One push per round

Every push starts a CI run on every platform, and every commit stays in
`main`'s history through the merge. So a round of review is one push, and that
push is also the moment to update the branch:

- **Merge the base first.** Before touching the comments, merge the pull
  request's base — `main`, or the branch below it in a stack — into the branch,
  as a merge commit, never a rebase
  ([SESSION.md](./SESSION.md#the-loop)). The fixes are then written and
  checked against what the pull request will land on, and the update rides
  the CI run the fixes need anyway instead of costing one of its own.
- **Batch the fixes.** Read the whole round before answering any of it, and
  commit related fixes together: one commit per concern, not one per comment.
- **Push once.** Run the checks the diff calls for, then push the merge and the
  fixes together. A push per comment is a CI run per comment, most of them
  cancelled or wasted.

Outside a review round, a branch that is merely behind its base is left alone:
update it when there is a conflict, when the pull request needs something the
base gained, or with the next push that is being made anyway.

## Designs

A `todo/` may be as detailed as its author managed, or barely more than a
problem statement. Detail is not discouraged and neither state is wrong; what
differs is what comes next.

- **Overspecified.** The implementer is not bound by it. Deviating is fine,
  deviating silently is not: the reason goes into the document.
- **Underspecified.** The next person adds what is missing, in a pull request
  that need not implement anything — an increment like any other
  ([DESIGN.md §3](./DESIGN.md#3-design-before-implementation)). Nobody waits on
  it: an implementation may land against a thin design and say what it
  decided. Detail is missing where two implementers working from the design
  would not produce the same observable behavior and the same API.

Either way, prefer to land the design change and the implementation as separate
pull requests ([DESIGN.md §3](./DESIGN.md#3-design-before-implementation)).

Where nobody yet knows whether a design works, prototype it; pushing back is not
refusing to look. Record what the prototype *uncovered* — the gray area, the
constraint that turned out to be real, the approach that could not be made to
work — and say it came from a prototype and does not bind the implementation.
"We tried X, and Y stops working" is worth more than a document specifying X.

## Deferring a defect

Even a crash may be deferred: a pull request that grows a fix for every defect a
reviewer can name stops converging, and everything it learned goes with it.

How far depends on who runs the code and whether the input is real, never on
whether the crash is inside what the change claims to do. An internal script
that cannot read a file above 128 KB is a documented limit and a `todo/` — the
only people who can hand it a file are the people who maintain it, no such file
exists, and the day one does is the day the issue is picked up
([DESIGN.md §1](./DESIGN.md#1-simplicity-first)). A module in the published
package hands its input to someone we have never met: that raises the `todo/`'s
priority and is the reason to refuse the input now (below) — it is not a reason
to fix it in this pull request.

A corner case — a case the change did not set out to handle, which no real
input reaches today — is a `todo/` by default, not a fix. Whether it is needed
is decided later, on its own; the alternative is a pull request that answers
every "what if" and never lands.

Never deferrable: what [blocks](./REVIEWING.md#what-to-raise) — a
**regression**, **silence**, an unexplained API change, a broken
code rule.

## Refusing loudly

An unsupported input is refused, never answered with a plausible wrong value —
**rejected** as a `try*` returning `Nullable<T>` where a caller may legitimately
supply it, **panicked** on where it violates a precondition
([DESIGN.md §10](./DESIGN.md#10-refuse-what-you-cannot-handle)). An assert is
the fast form of either, in new code or in a defect found late: it stops the
wrong answers today, as long as the `todo/` says the rejection it still owes.
Refuse fast, file, then fix.

## When it cannot land

If the honest answer is "nowhere, because this pull request is never going to
merge", change what the pull request is: drop the code and keep what it taught —
a rewritten `todo/`, a recorded failure, a note in the module's `README.md`.
Landing three paragraphs nobody has to rediscover beats closing after a hundred
comments with no diff.
