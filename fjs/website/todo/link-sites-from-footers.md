## Link the two sites from their footers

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
through GitHub. A reader who lands on `fjs.dev` from a search has no way to
the user-facing site at all.

### Proposal

**Each site's footer links to the other.** Every page on both sites closes
with a footer (`footer` in [`../page/`](../page/module.f.js)) made of two
parts:

- **The funding links, shared.** The part both sites have in common, as
  the dev site writes it today.
- **A link to the other site, per site.** The production site links to the
  development site at `https://fjs.dev`, and the dev site links to the
  production site at `https://functionalscript.com`. Each carries the arrow
  that every link leaving a site carries.

The links go in the footer rather than the header, so each site's
navigation stays its own: the production site's five user sections and the
dev site's current links.

Today `footer` takes only the funding channels, and writes nothing when
there are none. It takes the link to the other site as a parameter, as
`header` takes its navigation links
([Production site foundation](production-site-foundation.md)). Both sites
share one `footer`, and only the link differs. A footer with that link is
written even when there are no funding channels.

**One home for both addresses.** The dev site's origin is in
[`../origin/`](../origin/module.f.js). The production site's origin should
sit beside it, and both links should read the two from there, so neither
site writes the other's domain out by hand.

### Tasks

- [ ] `footer` takes the link to the other site as a parameter, beside the
      shared funding links.
- [ ] Every production-site page's footer links to the development site.
- [ ] Every dev-site page's footer links to the production site.
- [ ] Both links read the sites' origins from one module.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
- [Production site foundation](production-site-foundation.md): reuses the
  dev site's layout, and decides the production site's origin.
