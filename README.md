# Stickers by Santi020k

A bilingual Astro gallery for `stickers.santi020k.com`. Browse El Culto's 44 stickers, preview a reaction in a light or dark chat, and download an individual WebP or a whole WhatsApp pack.

![El Dúo, El Consejo and Memes del parche](public/share.png)

| Pack             | Stickers | Spanish page               |
| ---------------- | -------: | -------------------------- |
| El Dúo           |        8 | `/packs/el-duo/`           |
| El Consejo       |       28 | `/packs/el-consejo/`       |
| Memes del parche |        8 | `/packs/memes-del-parche/` |

The El Consejo page also offers an eight-sticker add-on for people who already have the original 20. The full pack includes these eight. Downloads and the installation guide work without JavaScript. Favorites stay in local browser storage.

## Local development

Use the Node.js version in `.node-version` and the pnpm version in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm run dev
```

The Spanish gallery lives at `/`. Prefix a page with `/en/` for English. Press `/` to search, use the arrow keys to switch stickers in a preview and press Escape to close it. A link such as `/#sticker-tengo-otra-idea` opens the corresponding preview directly.

## Adding a collection

1. Place the original `<pack-id>.wastickers` archive in `public/downloads/`. The gallery reads the archive locally at build time. It needs no account, API key or access to another repository.
2. Add a pack entry in `src/data/packs.json`. Provide the project, name, descriptions in both languages, color, shared filter topics, two cover sticker IDs and the ordered sticker list. Use `null` for `extra` when there is no separate add-on.
3. Keep each sticker ID stable and unique across projects. Include both captions, chat prompts, searchable keywords and a mood. The order matches `001.webp`, `002.webp` and the remaining files in the archive. Use `src/lib/catalog.ts` to adjust the featured order independently.
4. Run `pnpm run test:assets` to validate archive metadata, cover art and images. Each pack contains 3 to 30 transparent 512 × 512 WebP files of at most 100,000 bytes each, a 96 × 96 PNG icon named `cover.png`, `title.txt` and `author.txt`.
5. Review both languages and add tests for any new behavior in `tests/gallery.spec.ts`.

## Checks and static hosting

```sh
pnpm run quality
pnpm run preview
```

The quality command runs Pawl, spelling and Astro checks, builds the site, tests the archives and browser interactions, runs Astro Doctor and audits dependencies. Run `pnpm run build` before a standalone `pnpm run test` or `pnpm run preview`.

Cloudflare Pages can serve the static `dist/` directory produced by `pnpm run build`. The build emits the public catalog at `/catalog.json` and the original sticker bytes at `/stickers/<id>.webp`. The file `public/_headers` configures downloads and caching. CI verifies the repository without deploying it.
