#!/usr/bin/env node

/**
 * Awesome Trending Repos - Update Script
 *
 * Fetches trending repositories, compares with historical data,
 * enriches with insights, and updates README.md
 */

import { promises as fs } from 'fs';
import { resolve } from 'path';
import { fetchTrendingWithEnrichment } from './data-sources/github-trending.js';
import { searchTrendingRepos as searchGitHubTrending } from './data-sources/github-search.js';
import { fetchReadmeImage, fetchRepoMeta } from './data-sources/github-enrich.js';
import { buildTenureIndex, attachTenure, droppedOff, snapshotDateFromFilename, daysBetween } from './tenure.js';
import * as utils from './utils.js';
import { CONFIG, TRENDING_LANGUAGES } from './config.js';

// Data storage paths
const DATA_DIR = resolve('.data');
const HISTORY_FILE = resolve(DATA_DIR, 'history.json');
const SNAPSHOT_DIR = resolve(DATA_DIR, 'snapshots');
const PUBLIC_DATA_DIR = resolve('public', 'data');
const TRENDING_JSON = resolve(PUBLIC_DATA_DIR, 'trending.json');
const FEED_JSON = resolve(PUBLIC_DATA_DIR, 'feed.json');

/**
 * Write a data file so readers never see a half-written one.
 *
 * nginx serves these directly while an update runs, and a plain writeFile leaves
 * a window where a client can fetch a truncated file and blow up on JSON.parse.
 * Writing to a sibling temp file and renaming is atomic on the same filesystem,
 * so a request either sees the whole old snapshot or the whole new one.
 */
async function writeJsonAtomic(filePath, data) {
  const tempPath = `${filePath}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
}

/**
 * Build and publish the snapshot the frontend reads.
 *
 * Called repeatedly while README images are still resolving so cards appear as
 * each screenshot lands, instead of the site sitting on a stale snapshot with no
 * images until the very end of the run. The repo list is complete from the first
 * flush; only the readmeImage fields fill in over time, which the frontend
 * already handles by not drawing a slot for a repo that has none yet.
 */
async function publishSnapshot(repos, now, extraMeta = {}) {
  const insights = utils.generateInsights(repos);
  const fastest = repos.reduce(
    (max, repo) => ((repo.starsToday || 0) > (max?.starsToday || 0) ? repo : max),
    null
  );
  const longest = repos.reduce(
    (max, repo) => ((repo.appearances || 0) > (max?.appearances || 0) ? repo : max),
    null
  );
  const snapshot = {
    date: now.toISOString(),
    meta: {
      generatedAt: now.toISOString(),
      ...extraMeta
    },
    repos,
    insights: {
      risingStar: insights.risingStar,
      topLanguages: insights.topLanguages,
      totalStars: insights.totalStars,
      totalStarsToday: repos.reduce((sum, repo) => sum + (repo.starsToday || 0), 0),
      newToday: repos.filter((repo) => repo.isNew).length,
      fastestToday: fastest
        ? { owner: fastest.owner, name: fastest.name, starsToday: fastest.starsToday || 0 }
        : null,
      longestTrending: longest
        ? { owner: longest.owner, name: longest.name, appearances: longest.appearances || 1 }
        : null
    }
  };
  await writeJsonAtomic(TRENDING_JSON, snapshot);
  return snapshot;
}

/**
 * Update deployment feed
 */
async function updateFeed(snapshot) {
  try {
    let feed = [];
    try {
      const content = await fs.readFile(FEED_JSON, 'utf-8');
      feed = JSON.parse(content);
    } catch (e) {
      // Start new feed
    }

    const newEntry = {
      id: Date.now().toString(),
      date: snapshot.date,
      title: `Daily Update: ${snapshot.repos.length} repos curated`,
      summary: `${snapshot.insights.newToday || 0} new today · Fastest: ${snapshot.insights.fastestToday?.name || '—'} (+${snapshot.insights.fastestToday?.starsToday || 0} stars) · Top languages: ${snapshot.insights.topLanguages.map(l => l.language).join(', ')}.`,
      type: 'update'
    };

    feed.unshift(newEntry);
    // Keep last 20 entries
    feed = feed.slice(0, 20);
    
    await writeJsonAtomic(FEED_JSON, feed);
  } catch (error) {
    console.warn('  ⚠️ Could not update feed:', error.message);
  }
}

/**
 * Ensure data directory exists
 */
async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.mkdir(SNAPSHOT_DIR, { recursive: true });
    await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });
  } catch (error) {
    // Ignore if already exists
  }
}

/**
 * Load historical data
 */
async function loadHistory() {
  try {
    const content = await fs.readFile(HISTORY_FILE, 'utf-8');
    const history = JSON.parse(content);
    // Validate history structure
    if (!history.snapshots || !Array.isArray(history.snapshots)) {
      console.warn('  ⚠️ Invalid history format, starting fresh');
      return { snapshots: [], lastUpdate: null };
    }
    return history;
  } catch (error) {
    return { snapshots: [], lastUpdate: null };
  }
}

/**
 * Save historical data
 */
async function saveHistory(history) {
  await ensureDataDir();
  await fs.writeFile(HISTORY_FILE, JSON.stringify(history, null, 2), 'utf-8');
}

/**
 * Save daily snapshot
 */
async function saveSnapshot(repos, date) {
  await ensureDataDir();
  const filename = `${date.toISOString().split('T')[0]}.json`;
  const filepath = resolve(SNAPSHOT_DIR, filename);
  await fs.writeFile(filepath, JSON.stringify(repos, null, 2), 'utf-8');
}

/**
 * Load daily snapshot files for tenure derivation.
 *
 * Reads at most the last TENURE_MAX_FILES daily files. Today's file is
 * excluded when present (the 6h Docker loop saves one per run, and counting
 * it would double-count today). Entries are trimmed to the fields tenure
 * and image-seeding need, so a year of history parses in well under a second.
 */
const TENURE_MAX_FILES = 365;

async function loadSnapshotFiles(excludeDate) {
  try {
    const files = (await fs.readdir(SNAPSHOT_DIR))
      .filter((file) => snapshotDateFromFilename(file) && snapshotDateFromFilename(file) !== excludeDate)
      .sort()
      .slice(-TENURE_MAX_FILES);

    const snapshots = [];
    for (const file of files) {
      try {
        const parsed = JSON.parse(await fs.readFile(resolve(SNAPSHOT_DIR, file), 'utf-8'));
        if (!Array.isArray(parsed)) continue;
        snapshots.push({
          date: snapshotDateFromFilename(file),
          repos: parsed
            .filter((r) => r && r.owner && r.name)
            .map((r) => ({
              owner: r.owner,
              name: r.name,
              stars: typeof r.stars === 'number' ? r.stars : null,
              rank: typeof r.rank === 'number' ? r.rank : undefined,
              language: r.language || null,
              readmeImage: r.readmeImage || null
            }))
        });
      } catch {
        // One corrupt snapshot must not sink the whole run.
      }
    }
    return snapshots;
  } catch {
    return [];
  }
}

/**
 * Load snapshot for a specific date
 */
async function loadSnapshot(date) {
  const filename = `${date.toISOString().split('T')[0]}.json`;
  const filepath = resolve(SNAPSHOT_DIR, filename);
  try {
    const content = await fs.readFile(filepath, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    return null;
  }
}

/**
 * Clean up old snapshots.
 *
 * Retention is by the date in the filename, not the file mtime: a fresh
 * clone or Docker build stamps history files with a new mtime, so mtime
 * cleanup either never fires (CI) or wipes the seeded history on first run
 * (Docker). 400 days keeps a year+ of tenure context while bounding growth.
 */
async function cleanupOldSnapshots() {
  try {
    const files = await fs.readdir(SNAPSHOT_DIR);
    const todayStr = new Date().toISOString().split('T')[0];

    for (const file of files) {
      const date = snapshotDateFromFilename(file);
      if (!date) continue;
      if (daysBetween(date, todayStr) > 400) {
        await fs.unlink(resolve(SNAPSHOT_DIR, file));
      }
    }
  } catch (error) {
    console.warn('  ⚠️ Could not clean up old snapshots');
  }
}

/**
 * Main execution function
 */
async function main() {
  const startTime = Date.now();
  const now = new Date();
  console.log('🚀 Awesome Trending Repos - Update Script');
  console.log(`Started at: ${now.toISOString()}\n`);

  // Validate configuration
  const configValidation = utils.validateConfig(CONFIG);
  if (!configValidation.valid) {
    throw new Error('Invalid configuration');
  }

  let repos = [];
  let dataSource = '';

  try {
    // Step 0: Load historical data
    console.log('📂 Loading historical data...');
    const history = await loadHistory();
    const previousSnapshot = history.snapshots[0] || null;

    // Tenure index from the daily snapshot files (first-seen dates, streaks,
    // rank movement). Today's own file is excluded — see loadSnapshotFiles.
    const todayStr = now.toISOString().split('T')[0];
    const snapshotFiles = await loadSnapshotFiles(todayStr);
    const tenureIndex = buildTenureIndex(snapshotFiles);

    // Latest known README screenshot per repo, for reuse below.
    const prevImageByKey = new Map();
    for (const snap of [...snapshotFiles].reverse()) {
      for (const r of snap.repos) {
        const k = `${r.owner}/${r.name}`;
        if (r.readmeImage && !prevImageByKey.has(k)) prevImageByKey.set(k, r.readmeImage);
      }
    }
    if (previousSnapshot) {
      for (const r of previousSnapshot.repos || []) {
        const k = `${r.owner}/${r.name}`;
        if (r.readmeImage && !prevImageByKey.has(k)) prevImageByKey.set(k, r.readmeImage);
      }
    }
    if (snapshotFiles.length) {
      console.log(`  ℹ️ Tenure window: ${snapshotFiles.length} daily snapshots since ${snapshotFiles[0].date}\n`);
    }

    if (previousSnapshot) {
      const lastUpdate = new Date(previousSnapshot.date);
      const hoursAgo = Math.floor((now - lastUpdate) / (1000 * 60 * 60));
      console.log(`  ℹ️ Last update: ${hoursAgo} hours ago (${lastUpdate.toISOString()})`);
      console.log(`  ℹ️ Previous repos: ${previousSnapshot.repos.length}\n`);
    } else {
      console.log('  ℹ️ No previous data found - starting fresh\n');
    }

    // Step 1: Fetch trending repositories
    console.log('📡 Fetching trending repositories...');

    // Primary: GitHub trending page scraping
    console.log('  Using GitHub trending page scraping...');
    repos = await fetchTrendingWithEnrichment({ languages: TRENDING_LANGUAGES });
    dataSource = 'GitHub Trending';

    // Supplement with GitHub Search API if needed
    if (repos.length < CONFIG.maxRepos && CONFIG.fallbackToSearch) {
      console.log(`  Supplementing with GitHub Search API (${repos.length} found, target: ${CONFIG.maxRepos})...`);

      try {
        const searchResults = await searchGitHubTrending({
          languages: ['javascript', 'typescript', 'python', 'go', 'rust', 'java', 'c++', 'ruby', 'php'],
          resultsPerLanguage: 10
        });

        // Add unique repos from search results
        const currentKeys = new Set(repos.map(r => `${r.owner}/${r.name}`));
        for (const repo of searchResults) {
          const key = `${repo.owner}/${repo.name}`;
          if (!currentKeys.has(key) && repos.length < CONFIG.maxRepos) {
            repos.push({
              ...repo,
              starsToday: Math.floor((repo.stars || 10000) * 0.01), // Estimate growth
              growth: Math.floor((repo.stars || 10000) * 0.01),
              rank: repos.length + 1
            });
            currentKeys.add(key);
          }
        }

        if (searchResults.length > 0) {
          dataSource += ' + GitHub Search';
        }

        // Sort by starsToday (desc) then by total stars
        repos.sort((a, b) => (b.starsToday || 0) - (a.starsToday || 0) || b.stars - a.stars);
      } catch (searchError) {
        console.warn(`  ⚠️ Search API failed: ${searchError.message}`);
      }
    }

    if (repos.length === 0) {
      throw new Error('No repositories found from any data source');
    }

    console.log(`  ✅ Found ${repos.length} repositories from ${dataSource}\n`);

    // Step 2: Validate data
    console.log('🔍 Validating repository data...');
    const validation = utils.filterValidRepos(repos);
    repos = validation.valid;
    console.log(`  ✅ ${repos.length} valid repositories\n`);

    // Step 3: Filter by popular languages
    if (CONFIG.filterLanguages) {
      console.log('🏷️ Filtering by popular languages...');
      repos = utils.filterPopularLanguages(repos);
      console.log(`  ✅ ${repos.length} repositories after filtering\n`);
    }

    // Step 4: Augment with historical data if needed
    if (repos.length < CONFIG.maxRepos && history.snapshots.length > 0) {
      console.log(`📜 Augmenting with historical data (target: ${CONFIG.maxRepos})...`);

      const currentKeys = new Set(repos.map(r => `${r.owner}/${r.name}`));
      const historicalRepos = [];

      for (const snapshot of history.snapshots.slice(1)) {
        for (const repo of snapshot.repos) {
          const key = `${repo.owner}/${repo.name}`;
          if (!currentKeys.has(key) && repo.language) {
            historicalRepos.push({
              ...repo,
              starsToday: Math.floor((repo.starsToday || 0) * 0.5) || 0,
              growth: Math.floor((repo.starsToday || 0) * 0.5) || 0,
              isHistorical: true
            });
            currentKeys.add(key);
          }
        }

        if (repos.length + historicalRepos.length >= CONFIG.maxRepos) {
          break;
        }
      }

      historicalRepos.sort((a, b) => b.stars - a.stars);
      repos = [...repos, ...historicalRepos.slice(0, CONFIG.maxRepos - repos.length)];
      console.log(`  ✅ Augmented to ${repos.length} repositories\n`);
    }

    // Step 5: Enrichment - Skipped as requested (focus on Top Repos)

    // Step 6: Limit to top N
    console.log(`✂️ Limiting to top ${CONFIG.maxRepos} repositories...`);
    repos = repos.slice(0, CONFIG.maxRepos);
    console.log(`  ✅ Retained ${repos.length} repositories\n`);

    // Tenure: first-seen date, appearances, streak and rank movement from
    // the daily snapshot files. Attached before the first publish so even
    // the pre-enrichment snapshot already carries it.
    attachTenure(repos, tenureIndex, todayStr);
    const snapshotMeta = {
      historyFrom: snapshotFiles.length ? snapshotFiles[0].date : todayStr,
      snapshotsTracked: snapshotFiles.length,
      droppedOff: droppedOff(tenureIndex, repos)
    };
    console.log(`  🗓️ Tenure attached (${repos.filter((r) => r.isNew).length} new today)\n`);

    // Reuse README screenshots found in previous snapshots. Most repos on
    // today's list were on yesterday's, so this removes the bulk of the
    // image-pass API calls and keeps screenshots stable between runs.
    let reusedImages = 0;
    for (const repo of repos) {
      const cached = prevImageByKey.get(`${repo.owner}/${repo.name}`);
      if (!repo.readmeImage && cached) {
        repo.readmeImage = cached;
        reusedImages++;
      }
    }
    if (reusedImages) {
      console.log(`  🖼️ Reused ${reusedImages} README images from previous snapshots\n`);
    }

    // Publish the full repo list before enrichment. The enrichment pass is
    // the slow part of a run, and waiting for it would leave the site on its
    // previous snapshot. This puts every card up immediately, and the
    // flushes inside the enrichment loop fill meta + photos in live.
    await publishSnapshot(repos, now, snapshotMeta);

    // Step 5.5: Enrichment — repo meta (createdAt, topics, issues, license,
    // exact fork counts...) plus README screenshots for whatever is still
    // missing. Search-sourced repos already carry createdAt from the API
    // payload and skip the meta call. Batched, throttled, and published
    // after every batch so visitors see cards fill in progressively.
    console.log('✨ Enriching repositories (meta + README images)...');
    const toEnrich = repos.filter((repo) => !repo.createdAt || !repo.readmeImage);
    let metaCount = 0;
    let imageCount = 0;
    const batchSize = 6;
    const delayMs = 600;
    for (let i = 0; i < toEnrich.length; i += batchSize) {
      const batch = toEnrich.slice(i, i + batchSize);
      await Promise.allSettled(batch.map(async (repo) => {
        if (!repo.createdAt) {
          try {
            const meta = await fetchRepoMeta(repo.owner, repo.name);
            if (meta) {
              repo.createdAt = meta.createdAt;
              repo.pushedAt = meta.pushedAt;
              repo.updatedAt = meta.updatedAt;
              repo.openIssues = meta.openIssues;
              repo.watchers = meta.watchers;
              repo.sizeKb = meta.sizeKb;
              repo.license = meta.license;
              repo.homepage = meta.homepage;
              repo.isArchived = meta.isArchived;
              repo.isFork = meta.isFork;
              repo.defaultBranch = meta.defaultBranch;
              repo.topics = meta.topics;
              if (typeof meta.exactStars === 'number') repo.stars = meta.exactStars;
              if (typeof meta.exactForks === 'number') repo.forks = meta.exactForks;
              metaCount++;
            }
          } catch (error) {
            console.warn(`  ⚠️ Meta failed for ${repo.owner}/${repo.name}: ${error.message}`);
          }
        }
        if (!repo.readmeImage) {
          try {
            const imageUrl = await fetchReadmeImage(repo.owner, repo.name, { defaultBranch: repo.defaultBranch });
            if (imageUrl) {
              repo.readmeImage = imageUrl;
              imageCount++;
            }
          } catch (error) {
            console.warn(`  ⚠️ README image failed for ${repo.owner}/${repo.name}: ${error.message}`);
          }
        }
      }));
      console.log(`  📦 ${Math.min(i + batchSize, toEnrich.length)}/${toEnrich.length} enriched...`);
      await publishSnapshot(repos, now, snapshotMeta);
      if (i + batchSize < toEnrich.length) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
    console.log(`  ✅ Enriched ${metaCount} with meta, ${imageCount} new README images (${reusedImages} reused)\n`);

    // Step 7: Compare with historical data
    let historicalComparison = null;
    let trendAnalysis = null;

    if (previousSnapshot && CONFIG.includeHistoricalComparison) {
      console.log('📊 Comparing with previous data...');
      const previousRepos = previousSnapshot.repos;
      historicalComparison = utils.generateHistoricalComparison(repos, previousRepos);
      trendAnalysis = utils.generateTrendAnalysis(repos, previousRepos);
    }

    // Step 8: Generate insights
    const insights = utils.generateInsights(repos);
    console.log(`📊 Generated insights for ${repos.length} repos\n`);

    // Step 9: Save snapshot
    console.log('💾 Saving snapshot...');
    const snapshot = await publishSnapshot(repos, now, snapshotMeta);
    await saveSnapshot(repos, now);

    // Update history
    history.snapshots.unshift(snapshot);
    history.lastUpdate = now.toISOString();

    // Keep only recent history in memory file
    history.snapshots = history.snapshots.slice(0, CONFIG.historyDays);
    await saveHistory(history);
    await cleanupOldSnapshots();
    
    // Save for frontend (the snapshot was already published above)
    console.log('🌐 Saving public data for frontend...');
    await updateFeed(snapshot);
    
    console.log('  ✅ Snapshot saved\n');

    // Step 10: Summary
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('✨ Update completed successfully!');
    console.log(`⏱️ Elapsed time: ${elapsed}s`);
    console.log(`📦 Repositories processed: ${repos.length}`);
    console.log(`📝 public/data/trending.json updated`);

    return {
      success: true,
      reposCount: repos.length,
      dataSource,
      elapsed,
      historicalComparison
    };

  } catch (error) {
    console.error('\n❌ Error during update:');
    console.error(`  ${error.message}`);
    throw error;
  }
}

// CLI execution
if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then(result => {
      process.exit(result.success ? 0 : 1);
    })
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

export { main };
