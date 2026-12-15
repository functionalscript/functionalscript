## Refuse a repository link on a public Specification page

**Priority:** P3
**Status:** open

### Problem

The production site renders each page of `spec/` from its `README.md`. A link in that
file to anything that is not a page of the section (a file or page elsewhere in the
repository, a `todo/` issue, a `fjs.dev` or GitHub address) is not an error today:
`siteHref` in [`../production-site/specification/`](../production-site/specification/module.f.js)
sends it to the dev site, or to the file at the build's commit on GitHub. A page written
for someone who uses the language then leads into the maintainers' site.

Every public page is free of such links now, because [each page was split](../../../spec/design/spec-pages.md)
into a public `README.md` and a `README.dev.md` that only the dev site reads. Nothing
keeps it so: the next edit that adds a link into `todo/` or `fjs/` to a public file is
accepted, and the page is wrong again without a failure anywhere.

### Proposal

Make the Specification section refuse such a link when it renders a page, the way it
already refuses a link to a page that does not exist. The error names the source file and
the link.

A public page may link to:

- another page of the section, with or without a fragment;
- a fragment of its own page;
- an outside standard or reference, such as ECMA-262 and MDN.

It may not link to a file or page outside the section, or to `fjs.dev` or `github.com`.
Those links go in the page's `README.dev.md`, which the production site never reads.

The check covers the Specification section only. The home page and the Tools page link to
the dev site on purpose, and the header and footer are not page content.

### Tasks

- [ ] Decide which absolute addresses a public page may link: every address that is not
      the dev site or the repository, or only a short list of standards.
- [ ] Refuse the rest in the section's link resolution, with a proof for each case: a
      page of the section, a fragment, an outside standard, a file in the repository, a
      `todo/` page, `fjs.dev` and `github.com`.
- [ ] Check that the 88 pages still build.

### Related

- [Writing a page](../../../spec/design/spec-pages.md): what goes in each file.
- [The Specification section of the production site](production-site-specification-page.md).
- [Links to the CLI documentation](production-cli-documentation-links.md): the same
  question for the CLI reference.
