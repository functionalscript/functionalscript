## Comment markers for text the public site leaves out

**Priority:** P4
**Status:** open — needs a decision

A `spec/` page is written for two kinds of reader. The public site shows what
the language does; the dev site and GitHub also show the records of who
approved a feature, a page's status, and notes on how it came to be. The
production site now tells the two apart by name:
[`publicBlocks`](../../../website/production-site/specification/module.f.js) drops
a leading `**Status:**` paragraph and the sections headed `Approval`,
`Design approval` and `Implementation evidence`. That works for a section and
fails for anything smaller. A sentence in the middle of a paragraph, a table
row, a list item or a single link cannot be marked by a heading, so the
sentence stays in the prose or moves to a section at the end of the page. The
names are also a convention nothing checks: a section headed `Approvals` is
published.

The parser refuses what could mark text instead. `<!-- … -->`, the one
construct GitHub and every Markdown renderer hide, is `raw HTML`, so a page
that holds one does not build, on the dev site or the production site.

### Proposal

Admit one pair of comments as markers, written on lines of their own:

```md
<!-- internal -->
The language designer approved this in the working session.
<!-- /internal -->
```

- **The markers are invisible, the text between them is not.** GitHub and the dev
  site show the sentence and hide the comments. The production site drops the
  blocks between the markers, so the pair is a mark, not a way to hide text
  from everyone.
- **Only these two comments are admitted.** Any other comment stays `raw HTML`:
  [refuse what you cannot handle](../../../../doc/DESIGN.md#10-refuse-what-you-cannot-handle).
- **The dev site ignores the markers and renders what is between them.** Its
  README renderer and the production site's share the parser, so the parser
  returns the markers as a block, `['internal', Blocks]`, and each renderer
  chooses.
- **An unclosed or stray marker is an error,** like a code fence that is never
  closed.
- **Block level first.** A marker is on its own line, between blocks, with a blank
  line either side so that GitHub reads it as an HTML block and not as the start
  of the paragraph. Marking inside a paragraph is a separate question.

### Decide first

- Whether a second mechanism is worth it beside the headings. The markers cover
  what the headings cannot; the headings need no new syntax. Keeping both means
  a page can say the same thing two ways.
- The name: `internal`, `dev`, or one marker per audience.
- Whether a marker may nest, and whether a heading inside one ends it.
- Whether to move the sentences now in `## Approval` sections back into the
  prose they came from, between markers.

### Alternatives

- **Keep the headings** and put every record in a section at the end of the
  page. No parser change; the record sits apart from what it justifies.
- **Move the records to `spec/design/`,** which the site does not render. Nothing
  is hidden; the page no longer carries its own record.
- **A visible callout** (GitHub's `> [!NOTE]`). The dev site would show it and
  the production site could drop it, but it is also visible on GitHub as a
  styled box, and the parser has no alerts.

No implementation is included in this task.

Related: [PR #4541](https://github.com/functionalscript/functionalscript/pull/4541),
the filter and the sections it skips;
[what the public site shows](../../../../spec/design/README.md#what-the-public-site-shows).
