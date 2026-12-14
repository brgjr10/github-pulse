import { TrendingUp, Flame, Sparkles, ExternalLink } from 'lucide-react';
import { compact, int, fmtDate } from '../lib/format.js';
import { getLangColor } from '../lib/lang.js';
import {
  languageCounts,
  fastestToday,
  longestTrending,
  newTrending,
  totalStarsToday,
  hasTenure,
} from '../lib/repos.js';
import { Avatar } from './RepoCard.jsx';

function Panel({ title, sub, children }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4">
        <h3 className="text-base font-bold tracking-tight text-ink">{title}</h3>
        {sub ? <p className="mt-0.5 text-sm text-muted">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

function LeaderRow({ repo, meta, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(repo)}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface2"
    >
      <Avatar owner={repo.owner} className="h-8 w-8" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-ink">
          <span className="font-medium text-muted">{repo.owner}/</span>
          {repo.name}
        </span>
        <span className="block truncate text-xs text-faint">
          {repo.language || 'Unknown'} · {compact(repo.stars)} stars
        </span>
      </span>
      <span className="shrink-0 text-right">{meta}</span>
    </button>
  );
}

export default function StatsView({ repos, meta, onOpen, onLanguage }) {
  if (!repos.length) {
    return (
      <p className="rounded-2xl border border-dashed border-line2 p-10 text-center text-sm text-muted">
        No repositories in the latest snapshot yet — stats appear after the next scheduled update.
      </p>
    );
  }

  const languages = languageCounts(repos).slice(0, 10);
  const maxLangCount = languages[0]?.count || 1;
  const fastest = fastestToday(repos, 5);
  const longest = longestTrending(repos, 6);
  const maxAppearances = longest[0]?.appearances || 1;
  const fresh = newTrending(repos, 6);
  const tracking = hasTenure(meta);
  const dropped = meta?.droppedOff || [];

  const summary = [
    { label: 'Tracking today', value: int(repos.length), sub: 'repositories' },
    { label: 'Stars today', value: `+${compact(totalStarsToday(repos))}`, sub: 'across the list' },
    {
      label: 'New today',
      value: int(repos.filter((repo) => repo.isNew).length),
      sub: 'first appearances',
    },
    {
      label: 'History window',
      value: tracking ? `${meta.snapshotsTracked}d` : '—',
      sub: tracking ? `since ${fmtDate(meta.historyFrom)}` : 'collecting…',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map((item) => (
          <div key={item.label} className="rounded-2xl border border-line bg-surface px-4 py-3.5">
            <div className="text-[11px] font-semibold tracking-wide text-faint uppercase">{item.label}</div>
            <div className="mt-1 text-2xl font-black tracking-tight tabular-nums text-ink">{item.value}</div>
            <div className="text-xs text-muted">{item.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Panel title="Languages" sub="Share of today’s trending list. Pick one to filter the list.">
          <div className="space-y-1">
            {languages.map(({ language, count }) => (
              <button
                key={language}
                type="button"
                onClick={() => onLanguage(language)}
                className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface2"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: getLangColor(language) }}
                  aria-hidden="true"
                />
                <span className="w-32 shrink-0 truncate text-left text-sm font-medium text-ink">{language}</span>
                <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface2">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(4, (count / maxLangCount) * 100)}%`,
                      backgroundColor: getLangColor(language),
                    }}
                  />
                </span>
                <span className="w-16 shrink-0 text-right text-sm tabular-nums text-muted">
                  {count} repos
                </span>
              </button>
            ))}
          </div>
        </Panel>

        <div className="lg:col-span-2">
          <Panel title="Fastest today" sub="Biggest star gains in the last snapshot.">
            <div className="-mx-2.5 space-y-0.5">
              {fastest.map((repo) => (
                <LeaderRow
                  key={`${repo.owner}/${repo.name}`}
                  repo={repo}
                  onOpen={onOpen}
                  meta={
                    <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-accent">
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      +{compact(repo.starsToday)}
                    </span>
                  }
                />
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Longest on trending"
          sub={tracking ? 'Most appearances across the tracked snapshots.' : 'Tenure appears once history builds up.'}
        >
          {longest.length ? (
            <div className="-mx-2.5 space-y-0.5">
              {longest.map((repo) => (
                <LeaderRow
                  key={`${repo.owner}/${repo.name}`}
                  repo={repo}
                  onOpen={onOpen}
                  meta={
                    <span className="block w-28">
                      <span className="block text-right text-sm font-bold tabular-nums text-ink">
                        {repo.appearances}d
                      </span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface2">
                        <span
                          className="block h-full rounded-full bg-amberish"
                          style={{ width: `${Math.max(6, (repo.appearances / maxAppearances) * 100)}%` }}
                        />
                      </span>
                    </span>
                  }
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No tenure data in this snapshot yet.</p>
          )}
        </Panel>

        <Panel title="New entrants" sub="First appearances in the latest snapshot.">
          {fresh.length ? (
            <div className="-mx-2.5 space-y-0.5">
              {fresh.map((repo) => (
                <LeaderRow
                  key={`${repo.owner}/${repo.name}`}
                  repo={repo}
                  onOpen={onOpen}
                  meta={
                    <span className="inline-flex items-center gap-1 rounded-md bg-amberish/15 px-1.5 py-0.5 text-xs font-bold text-amberish">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      NEW
                    </span>
                  }
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">No new entrants in the latest snapshot.</p>
          )}
        </Panel>
      </div>

      {dropped.length ? (
        <Panel title="Dropped off" sub="On the previous snapshot, gone today.">
          <div className="grid gap-1 sm:grid-cols-2">
            {dropped.map((repo) => (
              <a
                key={`${repo.owner}/${repo.name}`}
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface2"
              >
                <Avatar owner={repo.owner} className="h-8 w-8 opacity-70" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-muted">
                    {repo.owner}/{repo.name}
                  </span>
                  <span className="block text-xs text-faint">
                    was #{repo.rank} · {compact(repo.stars)} stars
                  </span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-faint group-hover:text-muted" aria-hidden="true" />
              </a>
            ))}
          </div>
        </Panel>
      ) : null}

      <p className="flex items-center gap-1.5 text-xs text-faint">
        <Flame className="h-3.5 w-3.5" aria-hidden="true" />
        Tenure counts daily snapshots
        {tracking ? ` from ${fmtDate(meta.historyFrom)}` : ''}; a repo is “on trend” for each day it appears.
      </p>
    </div>
  );
}
