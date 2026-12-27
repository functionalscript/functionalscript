/** Native-runner entry: part 2 of the host proofs. The four entries together run each proof once. */

import { isHostProof } from '../../dev/module.f.js'
import { runEffect } from '../../effects/node/module.mjs'
import { register } from '../module.f.js'

await runEffect(options => register(options, isHostProof, { index: 2, count: 4 }))
