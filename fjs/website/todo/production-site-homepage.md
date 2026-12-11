## Production site homepage

**Priority:** P3
**Status:** open

### Problem

The homepage of `functionalscript.com` is the root
[`README.md`](../../../README.md): its introduction and `## Getting Started`
section, rendered by `homeContent` in
[`../production-site/`](../production-site/module.f.js). That was the MVP's
choice ("Reuse, don't rewrite" in
[production-site-mvp](production-site-mvp.md)).

The README is written for GitHub and npm readers and for contributors, so the
homepage carries contributor-level detail: the kinds of compiler output and
their limits, a table of mostly preview commands, and links that
`siteHref` sends to the dev site, `fjs.dev`. A developer who does not know
FunctionalScript yet does not learn from it what the language is, why it is
useful, or how to try it.

### Proposal

The new version of the site owns its homepage content: the homepage is
written for the site, not copied from the README. For the homepage, this
supersedes the MVP's "Reuse, don't rewrite".

**Constraints**

- **Content and source only, not a redesign.** Keep the page shell: the
  header, navigation, footer, typography and styles (`siteShell`,
  [`../page/`](../page/module.f.js), [`../style/`](../style/module.f.js)).
  Keep the generated "Where next" section.
- **Its own source.** The homepage text lives in a site-only file, for
  example `fjs/website/production-site/home.md`, rendered as READMEs are
  rendered. `homeContent` reads that file instead of the root README, which
  stays as it is: GitHub, npm and `fjs.dev` keep showing it.
- **Short and introductory.** Each concept gets one or two sentences and a
  link to where it is covered in full. Detail goes to the Specification,
  Tools and Demos sections.
- **Links stay on the public site.** Site routes (`/specification/…`,
  `/tools/`, `/demos/`) and external URLs only; never `fjs.dev`, and never a
  plain repository path, which `siteHref` sends to the dev site. Every link
  in the rendered page resolves on `functionalscript.com`.
- **No visible placeholders.** Where a public page does not exist yet, the
  link is omitted and listed in the pull request description.
- **No overclaiming.** Nothing implies that the language removes all
  security risks or implements planned features. The compiler's outputs are
  described without "any" or "every" ("`fjs compile` writes a module as JS,
  JSON, DataJS, EDAG or Rust", not "compile any module to …"), since some
  outputs refuse some programs
  ([output](../../../spec/command-line/output.md)). Nothing claims that graph
  sharing makes execution faster.

**Content**

1. **What FunctionalScript is.** A strict subset of JavaScript: familiar
   syntax, and every module is already a JavaScript module that runs
   without a build step. Pure functions: the same result for the same inputs
   whenever a computation terminates. No side effects, so code is easier to
   analyze and transform. Suggested wording:

   > FunctionalScript (FJS) is a safe, purely functional programming
   > language and a strict subset of JavaScript. It uses familiar JavaScript
   > syntax while restricting side effects, making computations predictable
   > and easier to analyze and transform. A pure computation produces the
   > same result for the same inputs whenever it terminates.

   Link the specification. The README's two background articles may be
   linked if they read well for a newcomer.
2. **Try it.** A prominent "Try FunctionalScript in your browser" link to
   `/demos/`, linked, not embedded. The install command,
   `npm install -g functionalscript`, and the `npx` commands for stable
   (`npx functionalscript help`) and preview
   (`npx --package=functionalscript fjs-preview help`).
3. **One example.** The shared-reference example: `output.data.js` keeps a
   shared array shared, `output.json` duplicates it. Around it: FJS modules
   are already JavaScript modules, so nothing has to be compiled to run
   them, and

   > `fjs compile` turns a module into another form: its computed **data**
   > (JSON, DataJS), the **program** with its computations done ahead of time
   > (FunctionalScript, Rust), or its expression **graph** (EDAG).

   Link the output formats page for the full list. Follow
   [output](../../../spec/command-line/output.md): value outputs
   (`.json`, `.data.js`), code outputs (`.js`, `.rs`), which evaluate the
   module too, and the graph output (`.edag.data.js`), which evaluates
   nothing.

   At their first mention:

   - **DataJS:** a JavaScript-based data format that can preserve shared
     references, unlike JSON's tree representation.
   - **EDAG:** a graph representation of a program's expressions and their
     relationships, suitable for inspecting and transforming programs.

   Neither has a public page yet
   ([production-site-specification-page](production-site-specification-page.md)),
   so neither is linked until it has one.
4. **Tools.** A short list of what the `fjs` CLI offers, preview commands
   marked, not the README's full command table; links to the Tools page and
   `/specification/cli/`. Where CAS is mentioned:

   > CAS (content-addressable storage) identifies stored data by an
   > identifier derived from its content rather than a file name, so
   > identical content is stored once and reused.

   Where MCP or Evo is mentioned, one sentence each: MCP connects AI clients
   to tools; Evo tracks subjects and their revisions on top of CAS
   ([`fjs/cas`](../../cas/README.md), [`fjs/mcp`](../../mcp/README.md)).
5. **Where next.** Unchanged.

**Out of scope:** the root README, public pages for DataJS, EDAG or CAS, the
CLI reference's documentation links
([production-cli-documentation-links](production-cli-documentation-links.md)),
embedded or new demos, and layout, navigation or style changes. A Use Cases
section waits for [website-use-cases](website-use-cases.md).

### Tasks

- [ ] Give the homepage its own source and render it in place of the root
      README's introduction and Getting Started.
- [ ] Write its content, as above, checking every technical statement
      against the specification and the implementation.
- [ ] Check that every link in the rendered homepage resolves on
      `functionalscript.com`, and that the page shell is unchanged.
- [ ] Update the module documentation of
      [`../production-site/`](../production-site/module.f.js), which says Home
      is "the root README's introduction and Getting Started", and the
      [production-site-mvp](production-site-mvp.md) issue.

### Related

- [Production site MVP](production-site-mvp.md): the parent issue, whose
  home-page task rendered the README.
- [Website use cases](website-use-cases.md): the homepage's later Use Cases
  section.
