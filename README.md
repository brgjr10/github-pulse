<div align="center">

# GitHub Pulse

**Everything trending on GitHub right now, in one place — fastest climbers, brand-new entrants, and how long each repo has been trending.**

[![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)
[![Docker](https://img.shields.io/badge/run%20with-Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)](docker-compose.yml)

</div>

<div align="center">
  <img src="docs/demo.gif" alt="GitHub Pulse demo — browsing trending repos, opening a repo detail drawer, the Stats view, and the light theme" width="960" />
</div>

> **Fork notice:** This repository is a fork of
> [**furkankoykiran/awesome-trending-repos**](https://github.com/furkankoykiran/awesome-trending-repos).
> The original concept, the GitHub Trending scraper pipeline, the accumulated
> daily snapshot history, and the MIT license are all Furkan Köykıran's work
> (© 2026 Furkan Köykıran — see [LICENSE](LICENSE)); the `upstream` git remote
> is kept pointing at that repo. This fork adds the interface overhaul,
> trending-tenure tracking ("first seen / days on trend"), per-repo metadata
> enrichment, and Docker-first deployment. It is a fork in lineage rather
> than a GitHub-native fork (the repo keeps its own name and history), but
> all credit for the foundation belongs upstream.

---

## What you get

One page that answers "what's popping on GitHub right now?" without opening
github.com/trending:

- **Trending list** — every repo from the latest snapshot with its README
  screenshot (auto-pulled), description, stars, today's gain, forks,
  language, topics, and repo age — in a card grid or a dense list view.
- **Trending tenure** — for each repo: when it *first* appeared on trending,
  how many days it has been on the list, its current streak, best rank, and
  rank movement since the previous snapshot (▲/▼ chips). Open any repo for
  its full tenure panel plus star-growth and rank sparklines.
- **Just landed rail** — repos that entered trending in the latest snapshot,
  so new projects don't slip past unnoticed.
- **Stats** — language mix (click a bar to filter), velocity leaders,
  longest-running repos, new entrants, and the repos that just dropped off.
- **Activity feed** — one entry per scheduled update.
- **Fast to use** — full-text search (name / owner / topic / language),
  language filters with counts, six sort orders (fastest today, most stars,
  most forks, longest trending, newest, A–Z), "new only" toggle, dark/light
  themes, and shareable URLs for every view (`?q=…&lang=Python&sort=tenure&repo=owner/name`).
  Press `/` to jump to search.

## Running it (Docker — the supported way)

The site is a static frontend served by nginx. There is no per-request
backend: a scheduled updater job inside the container scrapes GitHub,
enriches the results, and rewrites one JSON file
(`public/data/trending.json`) that the page loads once. That's why it stays
light no matter how many repos are on the list.

```bash
cp .env.example .env     # then set GITHUB_TOKEN to a read-only PAT
docker compose up --build
# → http://localhost:8080
```

Notes:

- **GITHUB_TOKEN is required in practice.** The enrichment pass spends API
  calls per repo (metadata + README screenshot for anything not already
  cached). Anonymous access caps at 60 requests/hour and a full run can't
  finish; a token raises that to 5,000/hour. The token lives only in `.env`
  (gitignored, dockerignored) and is passed to the updater, never to the
  browser.
- **Updates run every 6 hours** inside the container (`UPDATE_INTERVAL` in
  `docker-compose.yml`) and on boot, in the background while nginx serves.
  Cards, metadata, and screenshots fill in progressively during a run.
- **History persists** in the `gh-trend-data` named volume mounted at
  `/app/.data`. The image seeds it with the repo's tracked daily snapshots,
  and the updater appends to it — that's what the tenure numbers are
  computed from, and it survives container recreates.
- README screenshots are **reused from previous snapshots** when a repo was
  already trending yesterday, so most runs only pay API calls for genuinely
  new entrants.

A GitHub Actions workflow (`.github/workflows/update-trends.yml`) also
exists and can deploy the same build to GitHub Pages, but Docker is the
primary deployment path.

## How tenure works

`scripts/tenure.js` derives everything from the daily snapshot files in
`.data/snapshots/` (one JSON array per day, up to 365 days read per run,
400-day retention by filename date):

| Field | Meaning |
|---|---|
| `firstSeenAt` | First snapshot date the repo appeared |
| `appearances` | Days on trending within the tracked window (incl. today) |
| `streakDays` | Consecutive snapshots up to today containing the repo |
| `bestRank` / `rankDelta` | Best rank ever; movement vs. the previous snapshot |
| `starsHistory` / `rankHistory` | Last 12 appearances, for the drawer sparklines |
| `isNew` | First appearance inside the tracked window is today |

The UI shows the actual tracking window ("180 days · since 17 Mar 2026") so
tenure numbers are never presented as more than the data supports.

## Tech stack

- **Frontend:** React + Vite + Tailwind CSS v4. No chart/animation libraries
  — sparklines are hand-rolled SVG, motion is CSS. Cards render
  incrementally (30 at a time) with lazy-loaded images, and the JS payload
  is ~75 KB gzipped.
- **Updater:** Node.js scripts — GitHub Trending page scrape (per language)
  + GitHub Search API supplement + REST enrichment
  (`scripts/data-sources/`), batched and throttled, publishing atomic JSON
  snapshots (`scripts/update.js`).
- **Serving:** nginx with gzip and immutable caching for hashed assets;
  `trust` nothing per-request because there are no per-request handlers.

## Project structure

```text
github-pulse/
├── docker-compose.yml        # supported deployment (port 8080)
├── Dockerfile                # build → nginx + updater in one image
├── nginx.conf                # static serving, gzip, cache headers
├── entrypoint.sh             # nginx first, updater loop second
├── scripts/
│   ├── update.js             # scheduled job: fetch → tenure → enrich → publish
│   ├── tenure.js             # first-seen / streak / rank-delta derivation
│   ├── tenure.test.js        # unit tests (node --test)
│   ├── config.js  utils.js
│   └── data-sources/         # trending scrape, search API, enrichment, README images
├── src/
│   ├── App.jsx               # shell: nav, toolbar, tabs, URL state
│   ├── components/           # RepoCard, RepoDrawer, StatsView, Sparkline
│   └── lib/                  # formatting, language colors, repo queries
├── public/data/              # trending.json + feed.json (generated)
└── .data/
    ├── history.json          # recent snapshot ring for comparisons
    └── snapshots/            # one JSON per day — the tenure record
```

## Development

```bash
npm ci
npm run dev        # frontend dev server (reads ./public/data/*.json)
npm run build      # production build into dist/
npm test           # tenure unit tests (node --test, no network)
npm run update     # run the updater once (needs GITHUB_TOKEN for full enrichment)
```

---

<div align="center">

Released under the [MIT License](LICENSE) © Furkan Köykıran (original work).
This fork's changes are likewise MIT.

[Original project](https://github.com/furkankoykiran/awesome-trending-repos) · [Upstream author](https://github.com/furkankoykiran)

</div>
