# whatisparadox.com

Static site served by a Cloudflare assets-only Worker. No framework, no runtime dependencies.
Schema and rules: `claude/sema.md` in the "What is Paradox?" Project (the Project doc wins if this repo disagrees).

## Layout
- `content/cards/<slug>.json` — one card per paradox (machine copy of the Project docs)
- `content/site.json` — tagline, badge blurbs, About and Calendar copy (both still `draft: true`)
- `scripts/build.mjs` — validates cards, writes `dist/`
- `public/_headers` — security headers, copied into `dist/`
- `wrangler.jsonc` — assets-only Worker, custom domain `whatisparadox.com`

## Commands
- `npm run check` — validate only
- `npm run build` — production build: only `status: "yayında"` cards, fails if any is incomplete
- `npm run build:preview` — includes drafts, `noindex` everywhere. **Never deploy this output.**
- `npm run preview` — preview build, then `wrangler dev`
- `npm run deploy` — production build, then `wrangler deploy`

## Turkish layer (dormant)
English is the only live language. The build already supports an optional Turkish layer; without Turkish content the output is identical to English-only.
- Card: optional `tr` block in `content/cards/<slug>.json`: `status`, `title`, `badge_reason`, `frames[7]` (`alt`, `text_site`, `text_ig`, optional `svg_ig`), `engagement` (`question`, `alt`, optional `svg_ig`), `ig_caption`, optional `hashtags`. Art (`svg`), sources, badge, category and slot are shared with the English record.
- Site: optional `tr` block in `content/site.json`: `enabled`, `tagline`, `intro`, `badges` (label, blurb), `categories` (name, blurb per slug), optional `ui` strings, optional `about` / `calendar`.
- Production shows `/tr/...` only when `site.tr.enabled` is true and the card and its `tr.status` are both `yayında`. Preview shows every card that has a `tr` block.
- Turkish word limits are in `TR_LIMITS` in `scripts/build.mjs` (proposal: same as English, 40-50 site / 30 Instagram); to be confirmed.
- English and Turkish pages link to each other (language switch, `hreflang`) only where both exist.

## Publish gate
A card marked `yayında` must have: 7 frames, each with `svg` (viewBox 0 0 1080 1080, no script or external links), `alt`, `text_site` of 40-50 words and `text_ig` of at most 30 words; plus `badge_reason`, `sources`, at most 5 hashtags. Otherwise the build stops. `risk_notes` and ⚠ items never go into JSON that gets rendered.

## Deploy
1. Push to GitHub, then Cloudflare dashboard → Workers & Pages → Create → Import a repository.
2. Build command: leave empty or `npm run build`; deploy command: `npx wrangler deploy`. `wrangler.jsonc` runs the build itself before every deploy, because `dist/` is not committed (without it Wrangler stops with "assets.directory does not exist").
3. The custom domain in `wrangler.jsonc` attaches on first deploy (domain and DNS are already in this Cloudflare account). If the dashboard shows a conflict, remove the empty placeholder DNS record it names, then redeploy.
4. `www.whatisparadox.com` is not routed yet; decide on a redirect later.
