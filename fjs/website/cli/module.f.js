/**
 * The static CLI reference, derived from the dispatcher's actual command table.
 * Importing the table constructs effects; it never runs any command handlers.
 * Every reference field belongs to the command definition beside its handler.
 *
 * @module
 *
 * @import { DocumentedCommands } from '../../cli/types.ts'
 * @import { NodeOp } from '../../effects/node/types.ts'
 * @import { Element } from '../../media/html/types.ts'
 * @import { Build } from '../page/types.ts'
 * @import { Entry } from './types.ts'
 */

import { commands } from '../../module.f.js'
import { commands as stableCommands } from '../../stable.f.js'
import { helpMeta, helpReference } from '../../cli/module.f.js'
import { cliDir, fileHref, pageHref, pageTitle, shell, siteDescription } from '../page/module.f.js'
import { codeBlock } from '../demo/code/module.f.js'

/**
 * Preorder command catalogue, including help at every declared table level.
 * Each descendant includes combinations of canonical and aliased parent names.
 * The canonical path remains first and supplies the stable section anchor.
 * @type {(table: DocumentedCommands<NodeOp>, parent?: readonly string[], parentPaths?: readonly (readonly string[])[]) => readonly Entry[]}
 */
export const catalogue = (table, parent = [], parentPaths = [parent]) => [
    ...table.flatMap(({ names: [name, ...aliases], description, handler, usage, examples, note, docs }) => {
        const path = [...parent, name]
        const spellings = parentPaths.flatMap(prefix => [name, ...aliases].map(n => [...prefix, n]))
        return [
            { path, aliases: spellings.slice(1).map(spelling => spelling.join(' ')), description, usage, examples, note, docs },
            ...(typeof handler === 'function' ? [] : catalogue(handler, path, spellings)),
        ]
    }),
    {
        path: [...parent, helpMeta.names[0]],
        aliases: parentPaths.flatMap(prefix => helpMeta.names.map(name => [...prefix, name].join(' '))).slice(1),
        description: helpMeta.description,
        ...helpReference(parent),
    },
]

/** Stable anchors from canonical path segments, encoded individually.
 * @type {(entry: Entry) => string}
 */
export const anchor = ({ path }) => path.map(encodeURIComponent).join('-')

/** The executable that provides the canonical command. @type {(entry: Entry) => string} */
const executable = ({ path: [name] }) => name === 'help' || stableCommands.some(command => command.names[0] === name)
    ? 'fjs' : 'fjs-preview'

/** A command's link to its complete documentation, at `href`.
 * @type {(href: string) => Element}
 */
const docLink = href => ['p', ['a', { href }, 'Complete documentation']]

/** An anchored detail section; all provider text goes through media/html.
 * Its documentation link goes where `docHref` sends the command's
 * documentation, a repository path: each site decides where a repository
 * file opens. With no `docHref`, the section has no documentation link: a
 * site that does not serve the repository leaves it out.
 * @type {(docHref: ((path: string) => string) | null) => (entry: Entry) => Element}
 */
export const commandSection = docHref => entry => ['section', { id: anchor(entry), 'data-cli-command': '' },
    ['h2', ['a', { href: `#${encodeURIComponent(anchor(entry))}` }, `${executable(entry)} ${entry.path.join(' ')}`]],
    ['p', entry.description],
    ['p', 'Aliases: ', entry.aliases.length === 0 ? 'none' : entry.aliases.map(alias => `${executable(entry)} ${alias}`).join(', ')],
    ['h3', 'Usage'],
    codeBlock(entry.usage, `Copy ${entry.path.join(' ')} usage`),
    ['p', entry.note],
    ['h3', 'Examples'],
    ...entry.examples.map(text => codeBlock(text, `Copy ${entry.path.join(' ')} example`)),
    ...(docHref === null ? [] : [docLink(docHref(entry.docs))]),
]

/** @type {(entry: Entry) => Element} */
const commandLink = entry => ['li',
    ['a', { href: `#${encodeURIComponent(anchor(entry))}`, 'data-cli-link': '', 'data-cli-search': [entry.path.join(' '), ...entry.aliases, entry.description].join(' ') },
        ['strong', `${executable(entry)} ${entry.path.join(' ')}`], ['span', entry.description]]]

/** The script the reference loads, root-relative. @type {string} */
export const cliRuntime = '/fjs/website/cli-runtime.mjs'

/** The reference itself, the page's `main`: readable without JavaScript, with
 * search, selection and copy controls enhanced by `cli-runtime.mjs`, which it
 * loads. The built-in command table requires all reference fields at the type
 * level.
 *
 * Exported for the production site, which shows the same reference in its
 * own frame ([`../production-site`](../production-site/module.f.js)): only
 * the stable commands (`preview` false), and without the documentation links
 * (`docHref`, as {@link commandSection} takes it), which only the dev site
 * serves.
 * @type {(site: { readonly preview: boolean, readonly docHref: ((path: string) => string) | null }) => Element}
 */
export const cliMain = ({ preview, docHref }) => {
    const entries = catalogue(preview ? commands : stableCommands)
    /** @type {readonly Element[]} */
    const install = preview ? [
        ['p', 'Install FunctionalScript to test and compile modules, manage content-addressable storage, and run local tools. Choose a command below for usage and documentation.'],
        ['h2', 'Install and run'],
        codeBlock('npm install -g functionalscript', 'Copy installation command'),
        codeBlock('npx functionalscript help', 'Copy stable help command'),
        codeBlock('npx --package=functionalscript fjs-preview help', 'Copy preview help command'),
        ['p', 'After installation, fjs provides compile and help. Use fjs-preview for the full command list. Replace angle-bracket placeholders with your values; square brackets mark optional arguments.'],
    ] : [
        ['p', 'Install FunctionalScript to compile modules. Choose a command below for usage.'],
        ['h2', 'Install and run'],
        codeBlock('npm install -g functionalscript', 'Copy installation command'),
        codeBlock('npx functionalscript help', 'Copy help command'),
        ['p', 'After installation, fjs provides compile and help. Replace angle-bracket placeholders with your values; square brackets mark optional arguments.'],
    ]
    return ['main', { 'data-cli': '' },
        ['h1', 'FunctionalScript CLI'],
        ...install,
        ['p', 'Examples execute locally. This website is a reference, not an online shell.'],
        ['div', { 'data-cli-explorer': '' },
            ['nav', { 'aria-label': 'CLI commands' },
                ['h2', 'Commands'],
                ['div', { 'data-cli-controls': '', hidden: '' },
                    ['label', { for: 'cli-search' }, 'Search commands'],
                    ['div', { 'data-cli-search-row': '' },
                        ['input', { id: 'cli-search', type: 'search', placeholder: 'Search commands…', autocomplete: 'off' }],
                        ['button', { type: 'button', 'data-cli-clear': '', 'aria-label': 'Clear search' }, 'Clear']],
                    ['p', { 'data-cli-count': '', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, '']],
                ['ul', { 'data-links': '' }, ...entries.map(commandLink)]],
            ['div', { 'data-cli-details': '' }, ...entries.map(commandSection(docHref))],
        ],
        ['script', { type: 'module', src: cliRuntime }],
    ]
}

/** The dev site's documentation link: the file, where the dev site's
 * catalogue opens it — on GitHub at the build's commit, or on this site.
 * @type {(build: Build) => (path: string) => string}
 */
export const devDocHref = build => fileHref(build.commit)('.')

/** The dev site's CLI page: {@link cliMain} in the dev site's frame.
 * @type {(build: Build) => string}
 */
export const cliPage = build => shell(build)({ href: pageHref(cliDir), title: pageTitle('CLI'), description: siteDescription })(cliMain({ preview: true, docHref: devDocHref(build) }))
