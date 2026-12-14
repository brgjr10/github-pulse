/**
 * Trending tenure: how long each repo has been on the trending list.
 *
 * Derived entirely from the daily snapshot files in .data/snapshots
 * (one JSON array per day, written by update.js). The frontend never has
 * to ship or scan history itself: update.js attaches the results to each
 * repo before publishing trending.json, so the page loads exactly one
 * data file and the tenure math stays in the scheduled job.
 *
 * Definitions, kept deliberately plain:
 * - firstSeenAt    first snapshot date the repo appeared (midnight UTC ISO)
 * - appearances    number of snapshots containing the repo, including today
 * - streakDays     consecutive snapshots up to today containing the repo
 * - daysSinceFirstSeen  calendar span from firstSeenAt to today
 * - bestRank       best (lowest) rank ever seen, including today
 * - rankDelta      previous snapshot rank minus today's rank
 *                  (positive = climbed, negative = fell, null = not in prev)
 * - isNew          first appearance inside the tracked window is today
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_FILE_RE = /^(\d{4}-\d{2}-\d{2})\.json$/;

export function snapshotDateFromFilename(filename) {
  const match = SNAPSHOT_FILE_RE.exec(filename || '');
  return match ? match[1] : null;
}

function dateToMs(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function daysBetween(fromDateStr, toDateStr) {
  const from = dateToMs(fromDateStr);
  const to = dateToMs(toDateStr);
  if (from === null || to === null) return 0;
  return Math.max(0, Math.floor((to - from) / DAY_MS));
}

const keyOf = (repo) => `${repo.owner}/${repo.name}`;

/**
 * Build the per-repo index from snapshot files, oldest first.
 *
 * @param {Array<{date: string, repos: Array}>} snapshots
 *   date is 'YYYY-MM-DD'; each repo needs at least owner/name, and
 *   stars for the history series. Rank is the array position (1-based),
 *   which is the ordering the snapshots were saved in.
 * @returns {{byKey: Map<string, Object>, dates: string[]}}
 */
export function buildTenureIndex(snapshots) {
  const byKey = new Map();
  const dates = [];

  const sorted = [...snapshots]
    .filter((s) => s && s.date && Array.isArray(s.repos))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (const snapshot of sorted) {
    dates.push(snapshot.date);
    snapshot.repos.forEach((repo, i) => {
      if (!repo || !repo.owner || !repo.name) return;
      const key = keyOf(repo);
      const rank = typeof repo.rank === 'number' ? repo.rank : i + 1;
      let entry = byKey.get(key);
      if (!entry) {
        entry = {
          firstSeenDate: snapshot.date,
          appearances: 0,
          bestRank: rank,
          seenOn: new Set(),
          history: [],
        };
        byKey.set(key, entry);
      }
      entry.appearances += 1;
      entry.bestRank = Math.min(entry.bestRank, rank);
      entry.seenOn.add(snapshot.date);
      entry.history.push({
        date: snapshot.date,
        rank,
        stars: typeof repo.stars === 'number' ? repo.stars : null,
      });
    });
  }

  return { byKey, dates };
}

/**
 * Attach tenure fields to the current repo list.
 *
 * Mutates and returns the same array for convenience in update.js.
 * `today` is 'YYYY-MM-DD' of the current run. Rank today is the repo's
 * position in the array as passed in, so attach AFTER final ordering.
 */
export function attachTenure(repos, index, today, { historyCap = 12 } = {}) {
  const { byKey, dates } = index;
  const prevDate = dates.length ? dates[dates.length - 1] : null;
  const todayMs = dateToMs(today);

  repos.forEach((repo, i) => {
    const key = keyOf(repo);
    const rank = i + 1;
    const entry = byKey.get(key);

    if (!entry) {
      repo.firstSeenAt = todayMs === null ? null : new Date(todayMs).toISOString();
      repo.appearances = 1;
      repo.daysSinceFirstSeen = 0;
      repo.streakDays = 1;
      repo.bestRank = rank;
      repo.previousRank = null;
      repo.rankDelta = null;
      repo.isNew = true;
      repo.starsHistory = [typeof repo.stars === 'number' ? repo.stars : null].filter((v) => v !== null);
      repo.rankHistory = [rank];
      repo.trendDates = [today];
      return;
    }

    const history = entry.history.slice(-(historyCap - 1));
    const starsHistory = history.map((h) => h.stars);
    const rankHistory = history.map((h) => h.rank);
    const trendDates = history.map((h) => h.date);
    starsHistory.push(typeof repo.stars === 'number' ? repo.stars : null);
    rankHistory.push(rank);
    trendDates.push(today);

    // Streak: today plus consecutive snapshots walking backwards from the
    // most recent one. A repo missing from the latest snapshot starts at 1.
    let streak = 1;
    for (let d = dates.length - 1; d >= 0; d--) {
      if (!entry.seenOn.has(dates[d])) break;
      streak += 1;
    }

    const prevEntry = prevDate
      ? entry.history.find((h) => h.date === prevDate)
      : undefined;
    const previousRank = prevEntry ? prevEntry.rank : null;

    repo.firstSeenAt = new Date(dateToMs(entry.firstSeenDate)).toISOString();
    repo.appearances = entry.appearances + 1;
    repo.daysSinceFirstSeen = daysBetween(entry.firstSeenDate, today);
    repo.streakDays = streak;
    repo.bestRank = Math.min(entry.bestRank, rank);
    repo.previousRank = previousRank;
    repo.rankDelta = previousRank === null ? null : previousRank - rank;
    repo.isNew = false;
    repo.starsHistory = starsHistory.slice(-historyCap);
    repo.rankHistory = rankHistory.slice(-historyCap);
    repo.trendDates = trendDates.slice(-historyCap);
  });

  return repos;
}

/**
 * Repos present in the latest snapshot but gone today — the ones about
 * to fall off the list. Purely informational for the "what's moving" UI.
 */
export function droppedOff(index, currentRepos, limit = 20) {
  const { byKey, dates } = index;
  if (!dates.length) return [];
  const prevDate = dates[dates.length - 1];
  const currentKeys = new Set(currentRepos.map(keyOf));
  const dropped = [];

  for (const [key, entry] of byKey) {
    if (currentKeys.has(key)) continue;
    const last = entry.history.find((h) => h.date === prevDate);
    if (!last) continue;
    const [owner, name] = key.split('/');
    dropped.push({
      owner,
      name,
      stars: last.stars,
      rank: last.rank,
      url: `https://github.com/${owner}/${name}`,
    });
  }

  return dropped
    .sort((a, b) => (b.stars || 0) - (a.stars || 0))
    .slice(0, limit);
}
