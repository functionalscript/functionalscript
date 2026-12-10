/** GitHub Actions process boundary for pinned production and preview uploads. */

import { appendFile } from 'node:fs/promises'
import { uploadArgs } from './cloudflare/module.f.js'
import { runWrangler } from './github-preview.mjs'
import { uploadPreview } from './github-preview-comment.mjs'

try {
    const {
        CLOUDFLARE_API_TOKEN,
        WORKERS_CI_BRANCH = '',
    } = process.env
    if (!CLOUDFLARE_API_TOKEN) {
        throw new Error('Configure CLOUDFLARE_API_TOKEN before uploading.')
    }
    // Account is committed in wrangler.jsonc. keep_vars and Wrangler's version
    // upload preserve existing Worker variables and secrets without re-uploading.
    const mode = process.argv[2] ?? ''
    const args = uploadArgs(mode, WORKERS_CI_BRANCH)
    const output = process.env.GITHUB_OUTPUT
    process.exitCode = mode === 'preview' && output
        ? await uploadPreview(args, url => appendFile(output, `url=${url}\n`))
        : await runWrangler(mode === 'production' ? [...args, '--name', 'fjs'] : args)
} catch {
    console.error('Website upload or preview comment failed. Check CLOUDFLARE_API_TOKEN, Actions permissions, and the workflow output.')
    process.exitCode = 1
}
