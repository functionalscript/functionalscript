## Production site MVP

**Priority:** P3
**Status:** open

### Problem

`functionalscript.com` is the project's production site, and each of its
sections is a placeholder ([`../production-site/`](../production-site/module.f.js),
deployed by [`../deploy-production-site.mjs`](../deploy-production-site.mjs)). The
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
- **Specification**: the language, with its interactive examples, and the
  documentation of its tools.
- **Tools**: FunctionalScript's own tools, the compiler's command line.
- **Demos**: the online compiler.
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

- [x] The foundation: the layout, navigation and a placeholder page per
      section ([`../production-site/`](../production-site/module.f.js),
      [The production site](../README.md#the-production-site)).
- [x] The home page: the root README's introduction and Getting Started,
      since replaced by an introduction written for the site,
      [`../production-site/home.md`](../production-site/home.md)
      ([The production site](../README.md#the-production-site)).
- [ ] [Production site specification page](production-site-specification-page.md):
      the specification, the CLI reference and the output formats are
      published; its demos, EDAG and DataJS remain.
- [x] The tools page: the CLI's README and links to its reference
      ([The production site](../README.md#the-production-site)).
- [x] The demos page: the online compiler, run by the dev site's demo
      runtime ([The production site](../README.md#the-production-site)).

What remains is the specification's demos, EDAG and DataJS, refusing a
repository link on a public page
([production-site-refuse-repository-links](production-site-refuse-repository-links.md)),
and whether the CLI's documentation links belong on the site
([production-cli-documentation-links](production-cli-documentation-links.md)).

### Related

- [functionalscript/functionalscript#4374](https://github.com/functionalscript/functionalscript/pull/4374):
  separated the two domains, with `fjs.dev` as the dev site and
  `functionalscript.com` as the production site.
- [Generate website](generate-website.md): the dev site's own roadmap.
- [Website use cases](website-use-cases.md): a Use Cases section for the
  home page, once its examples are verified.
