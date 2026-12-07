## Production site MVP

**Priority:** P3
**Status:** open

### Problem

`functionalscript.com` is the project's production site, and it serves a
placeholder ([`../production-site/`](../production-site/index.html), deployed
by [`../deploy-production-site.mjs`](../deploy-production-site.mjs)). The
full website moved to `fjs.dev` as the dev site: the repository served, with
its directory pages, `todo/` issues, pull requests, proofs and GitHub login
([GitHub Actions deployment](../README.md#github-actions-deployment)).

A reader who wants to learn and use FunctionalScript has no site of their
own. What they need is in the dev site, but mixed in with the project's
internal development.

### Proposal

A user-facing site at `functionalscript.com` for learning and using
FunctionalScript. It has five sections, each one entry in its navigation:

- **Home**: what FunctionalScript is, and Getting Started.
- **Documentation**: the language and its tools, for a user.
- **Tools & Libraries**: what the repository ships that a user can use.
- **Demos**: selected interactive demos.
- **GitHub**: an external link to the repository.

Requirements:

- **Reuse, don't rewrite.** Texts, documentation and demos come from the
  sources that already hold them: READMEs, the specification, the generated
  CLI reference, `demo.f.js` modules. A page selects and frames them, and
  rewrites only where the source talks to a contributor.
- **One look across both sites.** The production site follows the dev
  site's visual style and reuses its components: the header, footer, logo,
  favicon, typography and styles ([`../page/`](../page/module.f.js),
  [`../style/`](../style/module.f.js)), and the demo infrastructure
  ([`../demo/`](../demo/README.md), [`../demo-runtime.mjs`](../demo-runtime.mjs)).
  The navigation follows the five sections above.
- **Shared, not copied.** Where the production site needs a component the
  dev site has, the component takes what differs as a parameter. For
  example, `header` in [`../page/`](../page/module.f.js) hard-codes the dev
  site's links today. A copy would drift
  ([`AGENTS.md` §1](../../../AGENTS.md#1-workflow)).
- **No development material.** Leave out the repository structure,
  `todo/` issues, pull requests, proofs and test reports, development
  documents (`doc/`, `AGENTS.md` files) and GitHub login.

The content sources each subtask lists are suggestions. A subtask decides
what to take, and need not take every module or demo it names.

### Tasks

- [ ] [Production site foundation](production-site-foundation.md): the
      layout, navigation and a placeholder page per section.
- [ ] [Production site home page](production-site-home-page.md)
- [ ] [Production site documentation page](production-site-documentation-page.md)
- [ ] [Production site tools and libraries page](production-site-tools-and-libraries-page.md)
- [ ] [Production site demos page](production-site-demos-page.md)
- [ ] [Link the production site to the dev site](production-site-dev-site-link.md):
      the dev site's footer with a link to the development site added, and a
      link back.

The page subtasks and the link between the sites are independent of each
other, and each starts once the foundation has landed.

### Related

- [functionalscript/functionalscript#4374](https://github.com/functionalscript/functionalscript/pull/4374):
  separated the two domains, with `fjs.dev` as the dev site and
  `functionalscript.com` as the production site.
- [Generate website](generate-website.md): the dev site's own roadmap.
