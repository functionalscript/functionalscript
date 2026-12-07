## Link the production site to the dev site

**Priority:** P3
**Status:** blocked
**Blocked by:** [Production site foundation](production-site-foundation.md)

### Problem

The production site at `functionalscript.com` leaves out the project's
development material: the repository structure, `todo/` issues, pull
requests and proof reports
([Production site MVP](production-site-mvp.md)). All of that is on the dev
site at `fjs.dev`. A contributor, or a user who wants to see what is in
progress, has no way from the production site to the dev site except
through GitHub.

### Proposal

**Reuse the dev site's footer and add a link to the development site.**
Every production-site page closes with the dev site's footer
(`footer` in [`../page/`](../page/module.f.js)), with the same funding links,
plus a link to `https://fjs.dev`, labelled as the development site and
marked with the arrow that every link leaving the site carries. The link
goes in the footer rather than the navigation, so the navigation keeps the
five user sections.

Today `footer` takes only the funding channels, and writes nothing when
there are none. It takes the extra link as a parameter, as `header` takes
its navigation links ([Production site foundation](production-site-foundation.md)),
so both sites share one `footer` and nothing is copied. A footer with a link
to the dev site is written even when there are no funding channels.

**Link back from the dev site.** A reader who lands on `fjs.dev` from a
search should find the user-facing site as easily, through one link to
`https://functionalscript.com` in the dev site's header or footer.

**One home for both addresses.** The dev site's origin is in
[`../origin/`](../origin/module.f.js). The production site's origin should
sit beside it, and both links should read the two from there, so neither
site writes the other's domain out by hand.

### Tasks

- [ ] `footer` takes extra links as a parameter, and the dev site keeps
      what it writes today.
- [ ] Every production-site page's footer links to the development site.
- [ ] The dev site links to the production site.
- [ ] Both links read the sites' origins from one module.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [Production site foundation](production-site-foundation.md): reuses the
  dev site's layout, and decides the production site's origin.
