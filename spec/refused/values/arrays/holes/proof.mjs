/**
 * Host proof of the page's files ([`hostProof`](../../../../../fjs/compiler/refused_demo/host.mjs)):
 * `sample.mjs` is no FunctionalScript, so no FunctionalScript module imports
 * it; this host proof does.
 *
 * @module
 */

import { hostProof } from '../../../../../fjs/compiler/refused_demo/host.mjs'
import sample from './sample.mjs'
import { answer, sample as sampleText, suggestion } from './demo.f.js'

export const proof = hostProof(import.meta.url, sample, { answer, sample: sampleText, suggestion })
