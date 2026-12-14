export const keyOf = (repo) => `${repo.owner}/${repo.name}`;

export const SORTS = [
  { id: 'growth', label: 'Fastest today' },
  { id: 'stars', label: 'Most stars' },
  { id: 'forks', label: 'Most forks' },
  { id: 'tenure', label: 'Longest trending' },
  { id: 'new', label: 'Newest first' },
  { id: 'az', label: 'Name A–Z' },
];

const num = (value) => (typeof value === 'number' && !Number.isNaN(value) ? value : 0);

export function sortRepos(repos, sort) {
  const list = [...repos];
  switch (sort) {
    case 'stars':
      return list.sort((a, b) => num(b.stars) - num(a.stars));
    case 'forks':
      return list.sort((a, b) => num(b.forks) - num(a.forks));
    case 'tenure':
      return list.sort(
        (a, b) => num(b.appearances) - num(a.appearances) || num(b.starsToday) - num(a.starsToday)
      );
    case 'new':
      return list.sort((a, b) => String(b.firstSeenAt || '').localeCompare(String(a.firstSeenAt || '')));
    case 'az':
      return list.sort((a, b) => a.name.localeCompare(b.name));
    case 'growth':
    default:
      return list.sort((a, b) => num(b.starsToday) - num(a.starsToday) || num(b.stars) - num(a.stars));
  }
}

export function filterRepos(repos, { query = '', language = 'All', newOnly = false } = {}) {
  const q = query.trim().toLowerCase();
  return repos.filter((repo) => {
    if (language !== 'All' && (repo.language || 'Unknown') !== language) return false;
    if (newOnly && !repo.isNew) return false;
    if (!q) return true;
    const haystack = [
      repo.name,
      repo.owner,
      keyOf(repo),
      repo.description,
      repo.language,
      ...(repo.topics || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}

/** [{language, count}] sorted by count desc. Missing language buckets as Unknown. */
export function languageCounts(repos) {
  const counts = new Map();
  for (const repo of repos) {
    const language = repo.language || 'Unknown';
    counts.set(language, (counts.get(language) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count);
}

/** Position in the backend-ordered list: the canonical "today's rank". */
export function backendRankMap(repos) {
  return new Map(repos.map((repo, i) => [keyOf(repo), i + 1]));
}

export function newTrending(repos, limit = 8) {
  return repos
    .filter((repo) => repo.isNew)
    .sort((a, b) => num(b.starsToday) - num(a.starsToday))
    .slice(0, limit);
}

export function fastestToday(repos, limit = 5) {
  return [...repos]
    .sort((a, b) => num(b.starsToday) - num(a.starsToday))
    .slice(0, limit);
}

export function longestTrending(repos, limit = 5) {
  return [...repos]
    .filter((repo) => num(repo.appearances) > 0)
    .sort((a, b) => num(b.appearances) - num(a.appearances) || num(b.starsToday) - num(a.starsToday))
    .slice(0, limit);
}

export const totalStarsToday = (repos) =>
  repos.reduce((sum, repo) => sum + num(repo.starsToday), 0);

/** True when the payload carries tenure fields (snapshotsTracked > 1). */
export const hasTenure = (meta) => meta && meta.snapshotsTracked > 1;
