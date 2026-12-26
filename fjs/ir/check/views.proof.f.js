/**
 * The proofs of [the rules of a scope](./scope/module.f.js), which ask the
 * checker through the views of a scope's locals and labels that it keeps:
 * they run here too, so that this folder's coverage counts what only they
 * reach in [the checker](./module.f.js).
 */

import { proof as scope } from './scope/proof.f.js'

export const proof = {
    scope,
}
