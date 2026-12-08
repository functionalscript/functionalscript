#!/usr/bin/env node

/** Stable FunctionalScript CLI entry point. @module */

import { run } from './effects/node/module.mjs'
import { stableMain } from './module.f.js'

await run(stableMain)
