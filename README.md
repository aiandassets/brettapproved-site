# brettapprovedscents.com

Brett Approved's affiliate hub: 12 fragrances with a locked Brett score, plus every product in the
[@brettapproved0](https://www.tiktok.com/@brettapproved0) TikTok Shop Showcase. Static site on GitHub Pages,
served from `main` (`CNAME` = brettapprovedscents.com, `.nojekyll` keeps Pages from running Jekyll).

No framework, no dependencies, no trackers, no third-party requests. Node 18+ is the only tool needed.

## How it works

```
data/showcase-products.json   raw capture of the Showcase (order, pid, full title, seller, stock). Never hand-edited.
products.json                 the source of truth the site is built from (edit this)
src/site.css, src/site.js     styles and the small search/filter script (inlined into the pages at build time)
build.mjs                     validates products.json, then writes index.html, disclosure.html, privacy.html, 404.html, sitemap.xml
scripts/import-showcase.mjs   refreshes products.json from a new capture, keeping scores, categories and photos
fonts/                        self-hosted Fraunces (SIL Open Font License, see fonts/OFL.txt)
img/                          photos (AVIF + WebP)
```

Every page is pre-rendered HTML, so all products are crawlable and the site works with JavaScript off.
The script only hides and shows cards for search, category filters, mood filters and "Show more".

## Everyday tasks

Change something, then rebuild and commit the output:

```bash
node build.mjs
```

CI (`.github/workflows/validate.yml`) runs `node build.mjs --check` on every pull request. It fails if
`products.json` is invalid or if the committed HTML was not rebuilt.

**New Showcase capture:** replace `data/showcase-products.json`, then:

```bash
node scripts/import-showcase.mjs
```

```bash
node build.mjs
```

The import keeps everything matched by `pid`. A product that is new in the capture has no category yet,
so the import stops and lists it. Add it to `CATEGORY_FOR_NEW` in the script (or to products.json) and run it again.

**Add a photo for any product:** put the file in `img/` and set `"image": "img/showcase/36.webp"`.
If you name files `name-400.webp`, `name-800.webp` (and `.avif` twins), the build finds every size and writes a srcset.

**Score a product:** add `slug`, `short`, `rank`, `score`, `mood`, `notes`, `heads_up` and `image` to it. Ranks run 1..N
in score order. Only Brett adds scores.

## products.json fields

| field | required | meaning |
|---|---|---|
| `idx` | yes | position in the Showcase (from the capture) |
| `name` | yes | display name. Unscored: the seller title up to its first separator, sale tags removed. Scored: Brett's name |
| `details` | no | the rest of the seller's title, shown as a two-line description |
| `seller` | yes | shop name on TikTok |
| `category` | yes | one of the ids in `categories` |
| `in_stock` | yes | `false` hides it from the grid and lists it under "Out of stock right now" |
| `pid` | yes | TikTok Shop product id. The button links to `https://shop.tiktok.com/us/pdp/<pid>` |
| `title` | yes | the full seller title, unchanged, for reference |
| `image` | no | path to a photo; without one the card shows a category placeholder |
| `slug`, `short`, `rank`, `score`, `mood`, `notes`, `heads_up` | scored only | Brett's score card. Any of these on an unscored product is an error |

The build fails loud and writes nothing when a required field is missing, a field name is misspelled, a pid
is duplicated, a photo file is missing, or an unscored product carries opinion fields. It also refuses to
write a page that contains a `$` price or a percentage, or a TikTok Shop link without `rel="sponsored noopener"`.

## House rules

- No prices, discounts, stock counts or commission figures anywhere. They change daily and commissions are private.
- No reviews, ratings or opinions on products Brett hasn't scored.
- The affiliate disclosure stays visible at the top and bottom of every page.
- Links go out to TikTok only. This is not a store.
