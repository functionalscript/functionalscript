## Production site foundation

**Priority:** P3
**Status:** open

### Problem

The production site at `functionalscript.com` is one static page
([`../production-site/index.html`](../production-site/index.html)). Each
page of the [Production site MVP](production-site-mvp.md) needs a layout,
navigation and somewhere to put its content before it can be written.

### Proposal

Build the site's skeleton from the dev site's parts, with no content yet:

- **Layout.** The dev site's document shell, header, footer, stylesheet,
  logo, favicon and typography (`shell`, `header` and `footer` in
  [`../page/`](../page/module.f.js), [`../style/`](../style/module.f.js)), so
  both sites look like one project. The footer is the dev site's as it is;
  the link to the other site is added to both after the foundation lands
  ([Link the two sites from their footers](link-sites-from-footers.md)).
- **Navigation.** Home, Specification, Tools, Demos, and GitHub
  as an external link, marked as leaving the site the way the dev site's
  GitHub link is. The header takes its links as a parameter, so each site
  passes its own list to one `header` and nothing is copied.
- **Placeholder pages.** One page per section, each linked from the
  navigation and linking back.

Questions this task answers, because every page builds on the answers:

- **How the site is built.** Today `production-site/` is deployed as it
  stands. The site will need a generator, either beside the dev site's
  ([`../module.f.js`](../module.f.js)) or as a second program over the same
  modules, and its output has to replace the deployed directory in
  [`../deploy-production-site.mjs`](../deploy-production-site.mjs).
- **Where its pages say they are.** [`../origin/`](../origin/module.f.js)
  gives the dev site's origin and its preview alias on the
  `functionalscript` Worker. The production site is the `fjs` Worker at
  `functionalscript.com`, and needs its own origin if its pages carry
  `og:url` and cards.
- **What a demo page needs served.** A demo imports its modules in the
  browser, so the production site has to serve those modules too: for the
  online compiler, the compiler itself. The
  foundation decides how, and the [demos page](production-site-demos-page.md)
  then fills it.

### Tasks

- [ ] The shared layout, header, footer and styles, reused from the dev site.
- [ ] `header` takes its navigation links as a parameter, and the dev site
      passes its current list unchanged.
- [ ] The production site's navigation: Home, Specification, Tools, Demos,
      and GitHub as an external link.
- [ ] A placeholder page for each section, with working navigation between
      them.
- [ ] Deploy the generated site through `deploy-production-site.mjs`,
      keeping production and PR previews.
- [ ] Record the build and layout decisions in [`../README.md`](../README.md).

### Related

- [Production site MVP](production-site-mvp.md): the parent issue.
