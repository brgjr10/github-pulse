import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Sun,
  Moon,
  Github,
  LayoutGrid,
  List,
  Sparkles,
  TrendingUp,
  Flame,
  Clock,
  SearchX,
  RefreshCw,
  Bell,
  Rss,
} from 'lucide-react';
import { compact, int, timeAgo, fmtDate } from './lib/format.js';
import {
  keyOf,
  SORTS,
  sortRepos,
  filterRepos,
  languageCounts,
  backendRankMap,
  newTrending,
  totalStarsToday,
  hasTenure,
} from './lib/repos.js';
import { RepoCard, RepoListRow } from './components/RepoCard.jsx';
import RepoDrawer from './components/RepoDrawer.jsx';
import StatsView from './components/StatsView.jsx';

const PAGE_SIZE = 30;
const TABS = [
  { id: 'trending', label: 'Trending' },
  { id: 'stats', label: 'Stats' },
  { id: 'feed', label: 'Activity' },
];
const THIS_REPO = 'https://github.com/brgjr10/github-pulse';
const UPSTREAM_REPO = 'https://github.com/furkankoykiran/awesome-trending-repos';

function paramValue(name, allowed, fallback) {
  const value = new URLSearchParams(window.location.search).get(name);
  return allowed.includes(value) ? value : fallback;
}

function BrandMark({ className = 'h-9 w-9' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent ${className}`}
    >
      <TrendingUp className="h-5 w-5" />
    </span>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
        active ? 'bg-btn text-btnink' : 'text-muted hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function StatStrip({ repos, meta, tracking }) {
  const newCount = repos.filter((repo) => repo.isNew).length;
  const stats = [
    { label: 'Tracking today', value: int(repos.length), sub: 'repositories' },
    { label: 'Stars today', value: `+${compact(totalStarsToday(repos))}`, sub: 'across the whole list' },
    { label: 'New today', value: int(newCount), sub: 'first time trending' },
    {
      label: 'Trending history',
      value: tracking ? `${meta.snapshotsTracked} days` : 'Collecting',
      sub: tracking ? `tracked since ${fmtDate(meta.historyFrom)}` : 'tenure builds day by day',
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="bg-surface px-4 py-3.5">
          <div className="text-[11px] font-semibold tracking-wide text-faint uppercase">{stat.label}</div>
          <div className="mt-1 text-2xl font-black tracking-tight tabular-nums text-ink">{stat.value}</div>
          <div className="truncate text-xs text-muted">{stat.sub}</div>
        </div>
      ))}
    </div>
  );
}

function SkeletonGrid() {
  return (
    <div className="pt-8" aria-label="Loading trending repositories">
      <div className="h-9 w-72 max-w-full animate-pulse rounded-lg bg-surface2" />
      <div className="mt-3 h-4 w-[28rem] max-w-full animate-pulse rounded bg-surface2" />
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-surface px-4 py-3.5">
            <div className="h-3 w-24 animate-pulse rounded bg-surface2" />
            <div className="mt-2 h-7 w-20 animate-pulse rounded bg-surface2" />
            <div className="mt-2 h-3 w-28 animate-pulse rounded bg-surface2" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="aspect-video animate-pulse bg-surface2" />
            <div className="space-y-3 p-4">
              <div className="h-4 w-1/2 animate-pulse rounded bg-surface2" />
              <div className="h-3.5 w-full animate-pulse rounded bg-surface2" />
              <div className="h-3.5 w-4/5 animate-pulse rounded bg-surface2" />
              <div className="h-3.5 w-2/5 animate-pulse rounded bg-surface2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const App = () => {
  const [data, setData] = useState(null);
  const [feed, setFeed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [tab, setTab] = useState(() => paramValue('tab', TABS.map((t) => t.id), 'trending'));
  const [sort, setSort] = useState(() => paramValue('sort', SORTS.map((s) => s.id), 'growth'));
  const [view, setView] = useState(() => paramValue('view', ['grid', 'list'], 'grid'));
  const [language, setLanguage] = useState(
    () => new URLSearchParams(window.location.search).get('lang') || 'All'
  );
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [newOnly, setNewOnly] = useState(
    () => new URLSearchParams(window.location.search).get('new') === '1'
  );
  const [selectedKey, setSelectedKey] = useState(
    () => new URLSearchParams(window.location.search).get('repo') || null
  );
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [theme, setTheme] = useState(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const searchRef = useRef(null);
  const sentinelRef = useRef(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [trendingRes, feedRes] = await Promise.all([
        fetch('./data/trending.json'),
        fetch('./data/feed.json').catch(() => null),
      ]);
      if (!trendingRes.ok) throw new Error(`Request failed (HTTP ${trendingRes.status})`);
      const trendingJson = await trendingRes.json();
      let feedJson = [];
      try {
        if (feedRes && feedRes.ok) feedJson = await feedRes.json();
      } catch {
        feedJson = [];
      }
      setData(trendingJson);
      setFeed(Array.isArray(feedJson) ? feedJson : []);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Keep relative timestamps ("updated 2h ago") honest while the page sits open.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Theme: CSS variables do the work; only the attribute flips.
  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.dataset.theme = 'light';
    } else {
      delete document.documentElement.dataset.theme;
    }
    try {
      localStorage.setItem('gp-theme', theme);
    } catch {
      // storage unavailable — theme still applies for this visit
    }
  }, [theme]);

  // URL as shareable state: tab, search, filters, sort, view, open repo.
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (tab !== 'trending') params.set('tab', tab);
      if (query) params.set('q', query);
      if (language !== 'All') params.set('lang', language);
      if (sort !== 'growth') params.set('sort', sort);
      if (view !== 'grid') params.set('view', view);
      if (newOnly) params.set('new', '1');
      if (selectedKey) params.set('repo', selectedKey);
      const qs = params.toString();
      const next = qs ? `?${qs}` : window.location.pathname;
      if (next !== `${window.location.pathname}${window.location.search}`) {
        window.history.replaceState(null, '', next);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, query, language, sort, view, newOnly, selectedKey]);

  useEffect(() => {
    const onPop = () => {
      setTab(paramValue('tab', TABS.map((t) => t.id), 'trending'));
      setSort(paramValue('sort', SORTS.map((s) => s.id), 'growth'));
      setView(paramValue('view', ['grid', 'list'], 'grid'));
      setLanguage(new URLSearchParams(window.location.search).get('lang') || 'All');
      setQuery(new URLSearchParams(window.location.search).get('q') || '');
      setNewOnly(new URLSearchParams(window.location.search).get('new') === '1');
      setSelectedKey(new URLSearchParams(window.location.search).get('repo') || null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // "/" focuses search from anywhere (unless already typing).
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '/') return;
      const tag = document.activeElement?.tagName || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, language, sort, newOnly, tab, view]);

  const repos = data?.repos ?? [];
  const meta = data?.meta ?? {};
  const tracking = hasTenure(meta);

  const rankMap = useMemo(() => backendRankMap(repos), [repos]);
  const languages = useMemo(() => languageCounts(repos), [repos]);
  const filtered = useMemo(
    () => sortRepos(filterRepos(repos, { query, language, newOnly }), sort),
    [repos, query, language, newOnly, sort]
  );
  const visible = filtered.slice(0, visibleCount);
  const fresh = useMemo(() => newTrending(repos, 8), [repos]);
  const selectedRepo = selectedKey
    ? repos.find((repo) => keyOf(repo) === selectedKey) || null
    : null;

  // A deep-linked ?repo= that no longer exists: drop it from the URL bar.
  useEffect(() => {
    if (selectedKey && data && !selectedRepo) setSelectedKey(null);
  }, [selectedKey, data, selectedRepo]);

  // Incremental rendering: 30 cards at a time, more as the sentinel nears.
  // The payload is one static JSON file either way — this keeps the DOM
  // (and off-screen README images) from bogging down the page.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((count) => (count >= filtered.length ? count : count + PAGE_SIZE));
        }
      },
      { rootMargin: '700px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [filtered.length, tab, view, loading]);

  const openRepo = useCallback((repo) => setSelectedKey(keyOf(repo)), []);
  const clearFilters = () => {
    setQuery('');
    setLanguage('All');
    setNewOnly(false);
  };
  const activeFilterCount = (language !== 'All' ? 1 : 0) + (newOnly ? 1 : 0) + (query ? 1 : 0);
  const showRail = tab === 'trending' && !query && language === 'All' && !newOnly && fresh.length > 0;

  const goToLanguage = (lang) => {
    setLanguage(lang);
    setTab('trending');
    setNewOnly(false);
    window.scrollTo({ top: 0 });
  };

  const tabs = (
    <>
      {TABS.map((t) => (
        <TabButton key={t.id} active={tab === t.id} onClick={() => setTab(t.id)}>
          {t.label}
        </TabButton>
      ))}
    </>
  );

  return (
    <div className="min-h-[100dvh] bg-bg text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-[60px] max-w-[1400px] items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setTab('trending');
              window.scrollTo({ top: 0 });
            }}
            className="flex shrink-0 items-center gap-2.5"
            aria-label="GitHub Pulse — back to trending"
          >
            <BrandMark />
            <span className="text-[17px] font-extrabold tracking-tight whitespace-nowrap">
              GitHub<span className="text-accent"> Pulse</span>
            </span>
          </button>
          <span className="hidden text-sm text-faint xl:block">What’s popping on GitHub</span>

          <nav className="mx-auto hidden items-center gap-1 rounded-full border border-line bg-surface p-1 md:flex" aria-label="Sections">
            {tabs}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            {data?.date ? (
              <span className="hidden items-center gap-1.5 text-xs whitespace-nowrap text-faint lg:inline-flex" title={fmtDate(data.date)}>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Updated {timeAgo(data.date, nowMs)}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:text-ink"
            >
              {theme === 'light' ? (
                <Moon className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <Sun className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>
            <a
              href={THIS_REPO}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="This site’s source code on GitHub"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:text-ink"
            >
              <Github className="h-4.5 w-4.5" aria-hidden="true" />
            </a>
          </div>
        </div>
        <nav className="scrollbar-none flex gap-1 overflow-x-auto px-4 pb-2.5 md:hidden" aria-label="Sections">
          {tabs}
        </nav>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-4 sm:px-6">
        {loading && !data ? (
          <SkeletonGrid />
        ) : loadError && !data ? (
          <div className="mx-auto max-w-lg pt-24 pb-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface">
              <RefreshCw className="h-6 w-6 text-muted" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Couldn’t load the trending snapshot</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              The page reads one static file (<code className="font-mono text-[13px]">./data/trending.json</code>)
              that the updater refreshes on a schedule. Check your connection and try again.
            </p>
            <p className="mt-2 font-mono text-xs text-faint">{loadError.message}</p>
            <button
              type="button"
              onClick={fetchData}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-btn px-4 py-2 text-sm font-bold text-btnink transition-opacity hover:opacity-85"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry
            </button>
          </div>
        ) : (
          <>
            {tab === 'trending' && (
              <>
                <div className="flex flex-wrap items-end justify-between gap-4 pt-8 pb-5">
                  <div>
                    <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Trending on GitHub</h1>
                    <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted sm:text-[15px]">
                      Everything climbing right now — fastest today, brand-new entrants, and how long
                      each repo has been on the list.
                    </p>
                  </div>
                  {data?.date ? (
                    <p className="text-xs text-faint">
                      Updated {timeAgo(data.date, nowMs)} · {fmtDate(data.date)} · {int(repos.length)} repos
                    </p>
                  ) : null}
                </div>

                <StatStrip repos={repos} meta={meta} tracking={tracking} />

                {showRail && (
                  <section className="mt-8" aria-label="New on trending today">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
                        <Sparkles className="h-4.5 w-4.5 text-amberish" aria-hidden="true" />
                        Just landed on trending
                      </h2>
                      <span className="text-xs text-faint">{fresh.length} new entrant{fresh.length === 1 ? '' : 's'}</span>
                    </div>
                    <div className="scrollbar-none snap-x snap-mandatory -mx-4 flex gap-3 overflow-x-auto px-4 pt-3 pb-2 sm:mx-0 sm:px-0">
                      {fresh.map((repo) => (
                        <button
                          key={keyOf(repo)}
                          type="button"
                          onClick={() => openRepo(repo)}
                          className="w-[280px] shrink-0 snap-start rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-line2"
                        >
                          <span className="block truncate text-sm font-bold text-ink">
                            <span className="font-medium text-muted">{repo.owner}/</span>
                            {repo.name}
                          </span>
                          <span className="mt-1.5 line-clamp-2 block min-h-[2.5rem] text-[13px] leading-relaxed text-muted">
                            {repo.description || 'No description yet.'}
                          </span>
                          <span className="mt-2.5 flex items-center justify-between text-xs">
                            <span className="text-faint">{repo.language || 'Unknown'}</span>
                            <span className="font-bold tabular-nums text-accent">
                              +{compact(repo.starsToday)} today
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <div className="mt-6 rounded-2xl border border-line bg-surface p-3 md:sticky md:top-[72px] md:z-30">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative min-w-[190px] flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden="true" />
                      <input
                        ref={searchRef}
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search name, owner, topic…"
                        aria-label="Search repositories"
                        className="w-full rounded-lg border border-line bg-surface2 py-2 pr-9 pl-9 text-sm text-ink placeholder:text-faint"
                      />
                      {query ? (
                        <button
                          type="button"
                          onClick={() => setQuery('')}
                          aria-label="Clear search"
                          className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-faint hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[10px] font-semibold text-faint md:block">
                          /
                        </kbd>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setNewOnly((value) => !value)}
                      aria-pressed={newOnly}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                        newOnly
                          ? 'border-amberish/40 bg-amberish/10 text-amberish'
                          : 'border-line bg-surface2 text-muted hover:text-ink'
                      }`}
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      New only
                    </button>

                    <label className="sr-only" htmlFor="sort-select">
                      Sort repositories
                    </label>
                    <select
                      id="sort-select"
                      value={sort}
                      onChange={(event) => setSort(event.target.value)}
                      className="rounded-lg border border-line bg-surface2 px-2.5 py-2 text-sm font-medium text-ink"
                    >
                      {SORTS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex rounded-lg border border-line bg-surface2 p-0.5" role="group" aria-label="View mode">
                      <button
                        type="button"
                        onClick={() => setView('grid')}
                        aria-pressed={view === 'grid'}
                        aria-label="Grid view"
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                          view === 'grid' ? 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)]' : 'text-faint hover:text-muted'
                        }`}
                      >
                        <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setView('list')}
                        aria-pressed={view === 'list'}
                        aria-label="List view"
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                          view === 'list' ? 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)]' : 'text-faint hover:text-muted'
                        }`}
                      >
                        <List className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="scrollbar-none mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter by language">
                    <button
                      type="button"
                      onClick={() => setLanguage('All')}
                      aria-pressed={language === 'All'}
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                        language === 'All'
                          ? 'border-transparent bg-btn text-btnink'
                          : 'border-line bg-surface2 text-muted hover:text-ink'
                      }`}
                    >
                      All · {int(repos.length)}
                    </button>
                    {languages.map(({ language: lang, count }) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setLanguage(lang)}
                        aria-pressed={language === lang}
                        className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                          language === lang
                            ? 'border-transparent bg-btn text-btnink'
                            : 'border-line bg-surface2 text-muted hover:text-ink'
                        }`}
                      >
                        {lang} · {count}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs text-faint">
                    <span>
                      {int(filtered.length)} {filtered.length === 1 ? 'repo' : 'repos'}
                      {activeFilterCount > 0
                        ? ` · ${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} on`
                        : ''}
                    </span>
                    {activeFilterCount > 0 ? (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="inline-flex items-center gap-1 font-semibold text-muted transition-colors hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear all
                      </button>
                    ) : null}
                  </div>
                </div>

                {filtered.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-line2 px-6 py-16 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface2">
                      <SearchX className="h-5.5 w-5.5 text-muted" aria-hidden="true" />
                    </div>
                    <h2 className="mt-3 text-lg font-bold tracking-tight">Nothing matches those filters</h2>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                      No trending repo fits the current search. Try a shorter query or a different language.
                    </p>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-4 rounded-lg bg-btn px-4 py-2 text-sm font-bold text-btnink transition-opacity hover:opacity-85"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : view === 'grid' ? (
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {visible.map((repo, i) => (
                      <RepoCard
                        key={keyOf(repo)}
                        repo={repo}
                        rank={rankMap.get(keyOf(repo))}
                        tracking={tracking}
                        priority={i < 6}
                        index={i}
                        onOpen={openRepo}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
                    {visible.map((repo) => (
                      <RepoListRow
                        key={keyOf(repo)}
                        repo={repo}
                        rank={rankMap.get(keyOf(repo))}
                        tracking={tracking}
                        onOpen={openRepo}
                      />
                    ))}
                  </div>
                )}

                <div ref={sentinelRef} className="h-px" aria-hidden="true" />
                {filtered.length > visible.length ? (
                  <div className="mt-6 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                      className="rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink transition-colors hover:border-line2"
                    >
                      Show more repos
                    </button>
                    <p className="mt-2 text-xs text-faint">
                      Showing {int(visible.length)} of {int(filtered.length)} — keep scrolling and more load automatically.
                    </p>
                  </div>
                ) : filtered.length > PAGE_SIZE ? (
                  <p className="mt-6 text-center text-xs text-faint">
                    Showing all {int(filtered.length)} matching repos.
                  </p>
                ) : null}
              </>
            )}

            {tab === 'stats' && (
              <>
                <div className="pt-8 pb-5">
                  <h1 className="flex items-center gap-2.5 text-3xl font-extrabold tracking-tight sm:text-4xl">
                    <TrendingUp className="h-8 w-8 text-accent" aria-hidden="true" />
                    Stats
                  </h1>
                  <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted sm:text-[15px]">
                    The shape of today’s list — language mix, velocity leaders, and the longest-running
                    repos on trending.
                  </p>
                </div>
                <StatsView repos={repos} meta={meta} onOpen={openRepo} onLanguage={goToLanguage} />
              </>
            )}

            {tab === 'feed' && (
              <>
                <div className="pt-8 pb-5">
                  <h1 className="flex items-center gap-2.5 text-3xl font-extrabold tracking-tight sm:text-4xl">
                    <Bell className="h-8 w-8 text-accent" aria-hidden="true" />
                    Activity
                  </h1>
                  <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted sm:text-[15px]">
                    What each scheduled snapshot brought in.
                  </p>
                </div>

                {feed.length ? (
                  <ol className="max-w-3xl">
                    {feed.map((item, i) => (
                      <li key={item.id ?? i} className="flex gap-3.5">
                        <div className="flex flex-col items-center">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface">
                            <Bell className="h-4 w-4 text-accent" aria-hidden="true" />
                          </span>
                          {i < feed.length - 1 ? <span className="mt-1 w-px flex-1 bg-line" aria-hidden="true" /> : null}
                        </div>
                        <div className="mb-4 flex-1 rounded-2xl border border-line bg-surface p-4">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="text-[15px] font-bold tracking-tight">{item.title}</h2>
                            <time dateTime={item.date} className="text-xs whitespace-nowrap text-faint">
                              {fmtDate(item.date)} · {timeAgo(item.date, nowMs)}
                            </time>
                          </div>
                          {item.summary ? <p className="mt-1 text-sm leading-relaxed text-muted">{item.summary}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="max-w-3xl rounded-2xl border border-dashed border-line2 px-6 py-14 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface2">
                      <Rss className="h-5.5 w-5.5 text-muted" aria-hidden="true" />
                    </div>
                    <h2 className="mt-3 text-lg font-bold tracking-tight">No activity recorded yet</h2>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                      Each scheduled update appends an entry here. The feed fills in as snapshots land.
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-[1400px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandMark className="h-8 w-8" />
              <span className="text-base font-extrabold tracking-tight">
                GitHub<span className="text-accent"> Pulse</span>
              </span>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
              One place to see what’s popping on GitHub: today’s fastest climbers, repos that just
              landed on trending, and how long each one has been there.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-bold tracking-tight">Explore</h3>
            <div className="mt-3 flex flex-col items-start gap-2.5 text-sm">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    window.scrollTo({ top: 0 });
                  }}
                  className="font-medium text-muted transition-colors hover:text-ink"
                >
                  {t.label === 'Trending' ? 'Trending now' : t.label === 'Stats' ? 'Stats' : 'Activity feed'}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold tracking-tight">About</h3>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              A fork of{' '}
              <a href={UPSTREAM_REPO} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline decoration-line2 underline-offset-4 hover:decoration-ink">
                furkankoykiran/awesome-trending-repos
              </a>{' '}
              — original concept, scraper pipeline, and MIT license by Furkan Köykıran. This fork adds
              the interface overhaul, trending-tenure tracking, and per-repo enrichment.
            </p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
              <a href={THIS_REPO} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-muted transition-colors hover:text-ink">
                <Github className="h-4 w-4" aria-hidden="true" /> Source code
              </a>
              <a href="https://github.com/trending" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-muted transition-colors hover:text-ink">
                <Flame className="h-4 w-4" aria-hidden="true" /> github.com/trending
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-faint sm:px-6">
            <span>MIT · Original © Furkan Köykıran · Data refreshed automatically from GitHub Trending</span>
            {data?.date ? <span>Last snapshot {timeAgo(data.date, nowMs)}</span> : null}
          </div>
        </div>
      </footer>

      {selectedRepo ? (
        <RepoDrawer
          repo={selectedRepo}
          rank={rankMap.get(keyOf(selectedRepo))}
          tracking={tracking}
          onClose={() => setSelectedKey(null)}
        />
      ) : null}
    </div>
  );
};

export default App;
