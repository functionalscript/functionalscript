/**
 * Type-level API for the production site's Specification section.
 *
 * @module
 */

import type { Element } from '../../../media/html/types.ts'

/**
 * One page of the section, rendered from its source.
 */
export type SpecPage = {
    /** The source's repository path: a directory with a README, or a document. */
    readonly path: string
    /** Where the page is on the site, under the section's route. */
    readonly route: string
    /** The source's `#` title, or its name where it has none. */
    readonly title: string
    /** The source, rendered as the dev site renders a README. */
    readonly article: readonly Element[]
    /** Every link the article's lists make, resolved, in document order: the order it gives its sections. */
    readonly links: readonly string[]
}
