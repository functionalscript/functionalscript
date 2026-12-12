/**
 * Type-level API for rendering a README on a page.
 *
 * @module
 */

/**
 * What a README's link points at, from the directory the README is in,
 * before any site decides its URL:
 *
 * - `href`: an address that stays as written, an absolute link or a
 *   `#fragment` of the README itself;
 * - `page`: a repository path with a page of its own, and the fragment the
 *   link carries, `''` where it carries none;
 * - `file`: any other repository path, and its fragment.
 */
export type Target =
    | readonly ['href', string]
    | readonly ['page', string, string]
    | readonly ['file', string, string]
