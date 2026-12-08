#!/usr/bin/env node

/** Stable FunctionalScript CLI entry point. @module */

import { dispatch } from './cli/module.f.mjs'
import { run } from './effects/node/module.mjs'
import { commands } from './module.f.mjs'

await run(dispatch(commands.filter(({ names }) => names[0] === 'compile')))
