/**
 * Upload the production site, which `npm run production-site` wrote to `_production-site/`,
 * to the `fjs` Cloudflare Worker, served at functionalscript.com.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { uploadArgs } from './cloudflare/module.f.js'
import { outputDirectory } from './production-site/module.f.js'
import { runWrangler } from './github-preview.mjs'
import { commentPreview, uploadPreview } from './github-preview-comment.mjs'

try {
    const mode = process.argv[2]
    const dryRun = mode === '--dry-run'
    const preview = mode === '--preview'
    if (process.argv.length > 3 || (mode !== undefined && !dryRun && !preview)) {
        throw new Error('Usage: node fjs/website/deploy-production-site.mjs [--dry-run|--preview]')
    }
    if (!dryRun && !process.env.CLOUDFLARE_API_TOKEN) {
        throw new Error('Set CLOUDFLARE_API_TOKEN before deploying.')
    }
    const accountId = dryRun ? undefined
        : JSON.parse(await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8')).account_id
    const assetsDirectory = fileURLToPath(new URL(`../../${outputDirectory}`, import.meta.url))

    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'production-site-'))
    try {
        const config = join(temporaryDirectory, 'wrangler.json')
        await writeFile(config, JSON.stringify({
            name: 'fjs',
            account_id: accountId,
            compatibility_date: '2026-02-04',
            workers_dev: true,
            preview_urls: true,
            routes: [{ pattern: 'functionalscript.com', custom_domain: true }],
            assets: { directory: assetsDirectory },
        }))
        const args = /** @type {readonly string[]} */ ([
            ...uploadArgs(preview ? 'preview' : 'production', process.env.WORKERS_CI_BRANCH ?? ''),
            '--config', config,
            ...(dryRun ? ['--dry-run'] : []),
        ])
        const websitePreviewUrl = process.env.WEBSITE_PREVIEW_URL
        process.exitCode = preview && process.env.GITHUB_ACTIONS === 'true'
            ? await uploadPreview(args, productionPreviewUrl => commentPreview(websitePreviewUrl ?? '', {
                productionPreviewUrl,
                token: process.env.GITHUB_TOKEN ?? '',
                eventPath: process.env.GITHUB_EVENT_PATH ?? '',
            }))
            : await runWrangler(args)
    } finally {
        await rm(temporaryDirectory, { recursive: true, force: true })
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : 'Production site deployment failed.')
    process.exitCode = 1
}
