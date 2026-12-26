## A site's link rule is a function of the target

**Priority:** P4
**Status:** open

### Problem

`resolveTarget` in [`readme`](../module.f.js) is the one reading of a
link: a page, a file, or an address that stays as written. Each site then
says what URL a target gets, and that second step is written three times
with the first step's plumbing around it: `resolveHref` in `readme`, and
`siteHref` and `publicHref` in
[`production-site/specification`](../../production-site/specification/module.f.js).
All three open the same way,

```js
// resolveHref, siteHref and publicHref
const targetFrom = resolveTarget(isPage)
return dir => {
    const targetOf = targetFrom(dir)
    return href => {
        const [tag, target] = targetOf(href)
        if (tag === 'error') { return error(target) }
        const [kind, path, fragment] = target
```

and differ only in what follows: the rule. A rule is the part a reader
wants to compare between sites, and it is the part the plumbing hides.

### Proposal

`readme` exports the composition once,

```js
/** @type {(isPage: (path: string) => boolean) => (rule: (target: Target, href: string) => Result<string, string>) => (dir: string) => (href: string) => Result<string, string>} */
export const hrefBy = isPage => rule => ...
```

and each site is its rule alone: `resolveHref` a rule that never
refuses, `siteHref` the dev rule with the section's route first, and
`publicHref` the one that refuses a maintainer host and a target outside
the section. `href` is handed to the rule for its messages, which quote
the link as written.

### Tasks

- [ ] `hrefBy` in `readme`, with its proof.
- [ ] `resolveHref`, `siteHref` and `publicHref` as rules over it.

### Related

- [Production site specification page](../../todo/production-site-specification-page.md)
  — where `publicHref`'s rule is decided.
