## Production site links to the dev site

**Priority:** P3
**Status:** open — needs a decision

### Problem

Pages of `functionalscript.com` link `fjs.dev`, the dev site, from text
written for users. The site's link rule (`siteHref` in
[`../production-site/specification/`](../production-site/specification/module.f.js))
sends a link to a page of the Specification section there, a link to any
other repository *directory* to its page on `fjs.dev`, and a link to any
other *file* to GitHub at the build's commit.

A build of the site with a commit id, as the deployed one has, linked
`fjs.dev` 48 times from 19 of its 92 pages (December 2026):

- the Tools page, from the CLI README's Commands table
  ([production-cli-documentation-links](production-cli-documentation-links.md));
- the Specification overview and 17 specification pages, from links in
  `spec/` to the implementation — `fjs/compiler`, `fjs/edag`, `fjs/js`,
  `nanvm/lib` and others — and to the parts of `spec/` the section leaves
  out: `spec/datajs` (12 of the 48), `spec/design` and `spec/undecided`.

On `main` the home page adds its own, from the root README's CLI table.

The same build linked 297 files on GitHub, most of them `spec/todo/` issues
and specification samples: not the dev site, but the development material
the [MVP](production-site-mvp.md) leaves out of the production site.

Whether a page written for users should link the dev site at all is not
decided.

### Proposal

Decide one of:

- **Keep them.** A reader who follows a link into the implementation or the
  design wants the repository, and `fjs.dev` is the repository served. The
  link leaves the production site, as GitHub's does.
- **Remove them.** A link into the repository is written as its text, with
  no link, on the production site, and stays a link on the dev site and on
  GitHub. A page loses nothing a user needs.
- **Link GitHub instead.** A directory opens on GitHub at the build's
  commit, as a file already does, so the production site never names the
  dev site.

Whatever is decided, publishing what a page links removes the question for
that page: `spec/datajs` is a task of
[production-site-specification-page](production-site-specification-page.md),
and the homepage gets content of its own in
[functionalscript/functionalscript#4495](https://github.com/functionalscript/functionalscript/pull/4495).

Decide too whether the decision covers the GitHub links to `spec/todo/`
issues.

### Tasks

- [ ] Decide which.
- [ ] Implement it in `siteHref`, one rule for every page, and record it in
      [The production site](../README.md#the-production-site).
- [ ] Settle [production-cli-documentation-links](production-cli-documentation-links.md)
      the same way, or close it as part of this.

### Related

- [Production CLI documentation links](production-cli-documentation-links.md):
  the same question for the CLI reference and the Tools page.
- [Production site MVP](production-site-mvp.md): "No development material".
- [Production site specification page](production-site-specification-page.md):
  publishes `spec/datajs`.
