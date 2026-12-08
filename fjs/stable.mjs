#!/usr/bin/env node

/** Stable FunctionalScript CLI entry point. @module */

import { dispatch } from './cli/module.f.js'
import { run } from './effects/node/module.mjs'
import { commands } from './module.f.js'

await run(dispatch(commands.filter(({ names }) => names[0] === 'compile')))
