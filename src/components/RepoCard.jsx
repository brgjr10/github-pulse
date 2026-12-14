import { useState } from 'react';
import {
  Star,
  GitFork,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  Flame,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { compact, int, fmtDateShort, repoAge } from '../lib/format.js';
import { getLangColor, languageLabel } from '../lib/lang.js';

/**
 * Owner avatar from GitHub's CDN patterns — no API call, just an <img>.
 * Falls back to an initials tile if the image fails to load.
 */
export function Avatar({ owner, className = 'h-6 w-6' }) {
  const [failed, setFailed] = useState(false);
  if (failed || !owner) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-surface2 text-[10px] font-bold text-muted ${className}`}
      >
        {(owner || '?').slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={`https://github.com/${owner}.png?size=64`}
      alt=""
      width="24"
      height="24"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full ${className}`}
    />
  );
}

/**
 * README screenshot for one repo card.
 *
 * The card grid never waits on images. This slot paints the moment its own
 * file arrives instead of holding the page for the whole batch, so a slow
 * or dead README image costs one tile rather than the whole view.
 *
 * - The slot is reserved up front (aspect-video), so a late image does not
 *   reflow the grid around it.
 * - `loading="lazy"` keeps off-screen screenshots off the network until
 *   scrolled near; the first row asks for high priority.
 * - `onError` collapses the slot entirely. Hiding only the <img> would
 *   leave the reserved frame behind as a permanent empty rectangle.
 */
export function RepoScreenshot({ repo, priority = false }) {
  const [status, setStatus] = useState('loading');
  if (!repo.readmeImage || status === 'error') return null;

  return (
    <div className="relative aspect-video w-full overflow-hidden border-b border-line bg-surface2">
      {status === 'loading' && (
        <div className="absolute inset-0 animate-pulse bg-surface2" aria-hidden="true" />
      )}
      <img
        src={repo.readmeImage}
        alt={`${repo.owner}/${repo.name} screenshot from its README`}
        className={`h-full w-full object-cover transition-all duration-500 ${
          status === 'ready' ? 'opacity-100' : 'opacity-0'
        }`}
        loading="lazy"
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => setStatus('ready')}
        onError={() => setStatus('error')}
      />
    </div>
  );
}

function RankDelta({ repo }) {
  if (repo.isNew) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amberish/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amberish">
        <Sparkles className="h-3 w-3" aria-hidden="true" /> New
      </span>
    );
  }
  if (typeof repo.rankDelta !== 'number' || repo.rankDelta === 0) return null;
  const up = repo.rankDelta > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
        up ? 'bg-accent/10 text-accent' : 'bg-danger/10 text-danger'
      }`}
      title={up ? `Up ${repo.rankDelta} since last snapshot` : `Down ${Math.abs(repo.rankDelta)} since last snapshot`}
    >
      {up ? (
        <TrendingUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <TrendingDown className="h-3 w-3" aria-hidden="true" />
      )}
      {Math.abs(repo.rankDelta)}
    </span>
  );
}

/** "12d on trend · since 4 Mar" with a streak flame on runs of 7+ days. */
export function TenureLine({ repo }) {
  if (repo.isNew || repo.appearances === 1) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amberish/10 px-2.5 py-1 text-xs font-semibold text-amberish">
        <Flame className="h-3.5 w-3.5" aria-hidden="true" />
        New on trending today
      </span>
    );
  }
  if (!repo.appearances) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 text-xs font-semibold text-muted">
        <Flame className="h-3.5 w-3.5 text-amberish" aria-hidden="true" />
        <span className="tabular-nums">{repo.appearances}d on trend</span>
        {repo.firstSeenAt ? (
          <span className="font-normal text-faint">since {fmtDateShort(repo.firstSeenAt)}</span>
        ) : null}
      </span>
      {repo.streakDays >= 7 ? (
        <span className="text-xs font-semibold text-amberish">
          <span className="tabular-nums">{repo.streakDays}d</span> streak
        </span>
      ) : null}
    </span>
  );
}

function LanguageTag({ language }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted">
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: getLangColor(language) }}
        aria-hidden="true"
      />
      {languageLabel(language)}
    </span>
  );
}

function Stat({ icon: Icon, label, value, valueClass = 'text-ink', title }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5" title={title}>
      <Icon className="h-3.5 w-3.5 shrink-0 translate-y-px text-faint" aria-hidden="true" />
      <span className="sr-only">{label}: </span>
      <span className={`truncate text-sm font-bold tabular-nums ${valueClass}`}>{value}</span>
    </span>
  );
}

const FALLBACK_DESCRIPTION =
  'No description provided by the maintainers yet — open the repo to see what it does.';

export function RepoCard({ repo, rank, tracking, priority = false, index = 0, onOpen }) {
  const open = () => onOpen(repo);
  return (
    <article
      onClick={open}
      style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
      className="reveal group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-line2"
    >
      <RepoScreenshot repo={repo} priority={priority} />

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <span className="text-sm font-bold tabular-nums text-faint">#{rank}</span>
            <RankDelta repo={repo} />
          </span>
          <LanguageTag language={repo.language} />
        </div>

        <div className="min-w-0">
          <h3 className="flex min-w-0 items-center gap-2">
            <Avatar owner={repo.owner} />
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                open();
              }}
              title={`${repo.owner}/${repo.name}`}
              className="truncate text-[15px] font-bold tracking-tight text-ink hover:text-accent"
            >
              <span className="font-medium text-muted">{repo.owner}/</span>
              {repo.name}
            </button>
          </h3>
        </div>

        <p className="line-clamp-3 min-h-[3.75rem] text-sm leading-relaxed text-muted">
          {repo.description || FALLBACK_DESCRIPTION}
        </p>

        {tracking ? <TenureLine repo={repo} /> : null}

        {repo.topics?.length ? (
          <div className="flex flex-wrap gap-1">
            {repo.topics.slice(0, 3).map((topic) => (
              <span
                key={topic}
                className="rounded-md bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent"
              >
                {topic}
              </span>
            ))}
            {repo.topics.length > 3 ? (
              <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-medium text-faint">
                +{repo.topics.length - 3}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="flex min-w-0 items-center gap-4">
            <Stat
              icon={Star}
              label="Stars"
              value={compact(repo.stars)}
              title={`${int(repo.stars)} stars`}
            />
            <Stat
              icon={TrendingUp}
              label="Stars today"
              value={`+${compact(repo.starsToday)}`}
              valueClass="text-accent"
              title={`${int(repo.starsToday)} stars today`}
            />
            <Stat
              icon={GitFork}
              label="Forks"
              value={compact(repo.forks)}
              title={`${int(repo.forks)} forks`}
            />
          </div>
          <span className="inline-flex shrink-0 items-center gap-1">
            {repo.createdAt ? (
              <span className="hidden text-[11px] text-faint xl:inline">{repoAge(repo.createdAt)}</span>
            ) : null}
            <a
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              aria-label={`Open ${repo.owner}/${repo.name} on GitHub`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface2 text-muted transition-colors hover:border-line2 hover:text-ink"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </span>
        </div>
      </div>
    </article>
  );
}

export function RepoListRow({ repo, rank, tracking, onOpen }) {
  const open = () => onOpen(repo);
  return (
    <div
      onClick={open}
      className="group flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-surface2 sm:gap-4 sm:px-5"
    >
      <span className="w-10 shrink-0 text-right text-sm font-bold tabular-nums text-faint">
        #{rank}
      </span>
      <span className="hidden w-16 shrink-0 sm:block">
        <RankDelta repo={repo} />
      </span>
      <Avatar owner={repo.owner} className="hidden h-8 w-8 sm:inline-flex" />

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            open();
          }}
          title={`${repo.owner}/${repo.name}`}
          className="block max-w-full truncate text-left text-sm font-bold text-ink hover:text-accent"
        >
          <span className="font-medium text-muted">{repo.owner}/</span>
          {repo.name}
        </button>
        <p className="line-clamp-1 text-xs text-muted sm:line-clamp-2 sm:text-[13px]">
          {repo.description || FALLBACK_DESCRIPTION}
        </p>
        <span className="mt-1 flex flex-wrap items-center gap-2 sm:hidden">
          <LanguageTag language={repo.language} />
          {tracking ? <TenureLine repo={repo} /> : null}
        </span>
      </div>

      <span className="hidden w-32 shrink-0 lg:block">
        <LanguageTag language={repo.language} />
      </span>
      <span className="hidden w-44 shrink-0 xl:block">
        {tracking ? <TenureLine repo={repo} /> : null}
      </span>

      <span className="flex w-24 shrink-0 flex-col items-end sm:w-28">
        <span className="inline-flex items-center gap-1 text-sm font-bold tabular-nums text-ink" title={`${int(repo.stars)} stars`}>
          <Star className="h-3.5 w-3.5 text-faint" aria-hidden="true" />
          {compact(repo.stars)}
        </span>
        <span className="text-xs font-semibold tabular-nums text-accent" title={`${int(repo.starsToday)} stars today`}>
          +{compact(repo.starsToday)} today
        </span>
      </span>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-muted"
        aria-hidden="true"
      />
    </div>
  );
}
