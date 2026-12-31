/**
 * Host proof of the boundaries between the aspects of `fjs/ir`, over the
 * tree as it stands. The effect is reading the tree: every module under
 * `fjs/ir` is read from the file system and parsed by the compiler's front
 * end ([`sources`](./module.f.js)). The imports that cross a boundary are
 * the listed ones, [`known`](./module.f.js), and no other: a new crossing
 * fails here, and so does a listed one that is gone, until its line is
 * taken away.
 *
 * Prefer `node --test` for this file
 * ([fjs/AGENTS.md §1.6](../../AGENTS.md#16-a-host-proof-is-for-an-effect-and-for-nothing-else)).
 */

import { fileURLToPath } from 'node:url'
import { assertEq, assertOk } from '../../asserts/module.f.js'
import { runNodeEffect } from '../../effects/node/module.mjs'
import { toPosix } from '../../path/module.f.js'
import { crossings, known, sources } from './module.f.js'

export const proof = {
    tree: async () => {
        // the URL of a directory ends with a separator, and so does its path
        const root = toPosix(fileURLToPath(new URL('..', import.meta.url))).slice(0, -1)
        const found = crossings(assertOk(await runNodeEffect(sources(root))))
        assertEq(found.toSorted().join('\n'), known.toSorted().join('\n'))
    },
}
