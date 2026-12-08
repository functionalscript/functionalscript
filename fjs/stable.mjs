#!/usr/bin/env node

/** Stable FunctionalScript CLI entry point. @module */

import { run } from './effects/node/module.mjs'
import { main } from './stable.f.js'

await run(main)
