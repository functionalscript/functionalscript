## Production CLI documentation links

**Priority:** P3
**Status:** open — needs a decision

### Problem

On the dev site, each command of the CLI reference ends with a "Complete
documentation" link to the command's README in the repository
(`commandSection` in [`../cli/`](../cli/module.f.js)). The production site
shows the same reference at `/specification/cli/` without those links,
because it does not serve the repository: a root-relative link opened a
missing page, and a link to `fjs.dev` leads into the dev site, from a page
written for users.

The Tools page has the same question in the CLI's README it renders
(`fjs/README.md`): its Commands table has a Documentation column linking
each command's README on `fjs.dev`, and its introduction links the dev
site's CLI reference at its `workers.dev` address rather than the
production site's `/specification/cli/`.

Whether the production site needs these links at all is not decided.

### Proposal

Decide one of:

- **Leave them out.** The reference's usage, examples and notes are what a
  user needs; the READMEs are written for contributors.
- **Link the dev site.** Each command's README on `fjs.dev`, the build's
  own dev site (`origin(branch)` in [`../origin/`](../origin/module.f.js)),
  so a preview links its own dev preview. Depends on the domain swap being
  done.
- **Render them on the production site.** Each command's user-facing
  documentation as a page of its own, beside the Specification section's
  panel, as the specification is rendered.

### Tasks

- [ ] Decide which.
- [ ] Implement it in `pages` in [`../production-site/`](../production-site/module.f.js),
      which passes `cliMain` no `docHref` today, and for the Tools page's
      Commands table.
- [ ] Point the CLI README's link to the website CLI reference at the
      production site's, once the domains are swapped.

### Related

- [Production site links to the dev site](production-site-dev-links.md):
  the same question for every page of the site.
- [Production site MVP](production-site-mvp.md): the parent issue.
- [The production site](../README.md#the-production-site): the Tools page
  renders the CLI's README, with the same links.
