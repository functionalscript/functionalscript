/** Deploy a built static site to a separate Cloudflare Worker. */

import { mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { uploadArgs } from './cloudflare/module.f.js'
import { runWrangler } from './github-preview.mjs'
import { commentPreview, uploadPreview } from './github-preview-comment.mjs'

try {
    const [name, directory, ...extra] = process.argv.slice(2)
    const dryRun = extra.length === 1 && extra[0] === '--dry-run'
    const preview = extra.length === 1 && extra[0] === '--preview'
    if (!name || !directory || (extra.length && !dryRun && !preview)) {
        throw new Error('Usage: node fjs/website/deploy-second-site.mjs WORKER_NAME ASSET_DIRECTORY [--dry-run|--preview]')
    }
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name) || name.endsWith('-') || name === 'functionalscript') {
        throw new Error('Choose a Worker name distinct from functionalscript, using lowercase letters, digits, or interior hyphens.')
    }
    if (!dryRun && !process.env.CLOUDFLARE_API_TOKEN) {
        throw new Error('Set CLOUDFLARE_API_TOKEN before deploying.')
    }
    // Both sites use the same account unless an explicit override is supplied.
    const accountId = dryRun ? undefined : process.env.CLOUDFLARE_ACCOUNT_ID
        || JSON.parse(await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8')).account_id
    const assetsDirectory = await realpath(directory)
    if (!(await stat(assetsDirectory)).isDirectory()) {
        throw new Error('ASSET_DIRECTORY must be the built site directory.')
    }

    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'second-site-'))
    try {
        const config = join(temporaryDirectory, 'wrangler.json')
        await writeFile(config, JSON.stringify({
            name,
            account_id: accountId,
            compatibility_date: '2026-02-04',
            workers_dev: true,
            assets: { directory: assetsDirectory },
        }))
        const args = [
            ...uploadArgs(preview ? 'preview' : 'production', process.env.WORKERS_CI_BRANCH ?? ''),
            '--config', config,
            ...(dryRun ? ['--dry-run'] : []),
        ]
        const websitePreviewUrl = process.env.WEBSITE_PREVIEW_URL
        process.exitCode = preview && process.env.GITHUB_ACTIONS === 'true'
            ? await uploadPreview(args, fjsPreviewUrl => commentPreview(websitePreviewUrl ?? '', {
                fjsPreviewUrl,
                token: process.env.GITHUB_TOKEN ?? '',
                eventPath: process.env.GITHUB_EVENT_PATH ?? '',
            }))
            : await runWrangler(args)
    } finally {
        await rm(temporaryDirectory, { recursive: true, force: true })
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : 'Second site deployment failed.')
    process.exitCode = 1
}
