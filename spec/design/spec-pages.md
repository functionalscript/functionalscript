# Writing a Specification Page

A page of the specification is a directory under `spec/` with a `README.md`. It is
read in three places, and they show it differently:

- **The production site** (`functionalscript.com`) publishes `README.md` and nothing else.
- **The dev site** (`fjs.dev`) shows `README.md`, then `README.dev.md` if the directory
  has one, as one page.
- **GitHub** shows each file as a file.

So a page may be two files with the same stem, and what goes in each is a rule, not a
taste.

## `README.md`: what a reader of the language needs

What the feature is and the exact form accepted; the examples; the **Reference** to
ECMA-262 and MDN. Say what the compiler does *today*: where a feature is not supported
yet, say "not supported yet", not "a follow-up" and not a link to the issue.

It says what the language accepts, not what it refuses. What is refused, and what to
write instead, goes in the dev file ([below](#what-is-refused)). Where a refusal is
needed to read the rest, say what is accepted instead: "`Number()` and `Number(x)` are
all the call shapes it has", not a list of the shapes that fail.

It links to other pages of the specification and to outside standards, and to nothing
in the repository: no source file, no `todo/` or `design/` document, no link on
`fjs.dev` or GitHub. A reader of the public site could not follow such a link to
anything it publishes, and the production site refuses one when it renders the
page: the build fails and names the file and the link.

It does not mention the demo. The compiler demo appears beside a page on the dev site
only, so "the demo below shows what it prints" points a public reader at something that
is not there. Say what the compiler prints in the text: "`String(42n)` is `"42"`." The description
of the demo itself, its Run button and the outputs it lists, goes in the dev file.

A page that has a runnable example keeps the example's code in the public file, as one of
its `js` blocks, and names each input the demo calls it with, in backticks, next to the
result: "Called with `1` it returns `2`." `fjs/nanvm/demos/samples/proof.mjs` checks both.

## `README.dev.md`: what the people who maintain the language need

Everything that is about how the page came to be or where it is implemented: the
`**Status:**` label, the row of the register of refused constructs, links to the
implementation, the demo's sources and the issues in `todo/`, design notes, the
authorization of a feature and the history of a decision, and a proposal such as the
message the compiler should print.

The dev file is **appended** to the page, so it opens with `## Development notes`, keeps
its own sections below that as `###`, and does not repeat the public text. A heading of
the dev file may not be one the page has. Its relative links are read from the same
directory.

### What is refused

Valid JavaScript that the compiler refuses by design is the dev file's: what is
refused, the compiler's message, and what to write instead, under a `### What Is
Refused` heading. Say that a construct is valid JavaScript refused by design where it
is one; an output that refuses to write a value is listed there too. A refused
construct with a page of its own is a page in the chapter's `dev/` folder
([below](#when-to-split)).

## Only under `spec/`

The dev site appends `README.dev.md` to a page of the specification, a directory under
`spec/`. In any other directory the file is an ordinary file. The production site never
reads it: its walk of `spec/` does not treat it as a page.

## When to split

A page with nothing for the dev site has no dev file. A page whose prose carries a
dev link or a sentence for the maintainers is split: the public file is rewritten to
stand alone, and what it lost goes into the dev file. Do not copy a paragraph into both.

A page in a `dev/` folder is not split. The production site leaves out every `dev/`
folder, so the page is for the dev site alone: it is one `README.md`, with its
development notes (`## Development notes`) after the text and no `README.dev.md`. A chapter lists
its `dev/` pages in its own `README.dev.md`, since the chapter's `README.md` is public.
