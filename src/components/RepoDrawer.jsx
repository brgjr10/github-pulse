import { useEffect, useRef, useState } from 'react';
import {
  X,
  Star,
  GitFork,
  TrendingUp,
  ExternalLink,
  Globe,
  Link2,
  Check,
  Eye,
  Bug,
  Database,
  Scale,
  History,
  CircleDot,
} from 'lucide-react';
import { compact, int, fmtDate, timeAgo, repoAge, fmtSizeKb } from '../lib/format.js';
import { getLangColor, languageLabel } from '../lib/lang.js';
import { Avatar } from './RepoCard.jsx';
import Sparkline from './Sparkline.jsx';

function DrawerImage({ repo }) {
  const [status, setStatus] = useState('loading');
  if (!repo.readmeImage || status === 'error') return null;
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-surface2">
      <img
        src={repo.readmeImage}
        alt={`Screenshot from the README of ${repo.owner}/${repo.name}`}
        className="aspect-video w-full object-cover"
        loading="lazy"
        decoding="async"
        onLoad={() => setStatus('ready')}
        onError={() => setStatus('error')}
        style={{ opacity: status === 'ready' ? 1 : 0, transition: 'opacity .4s' }}
      />
    </figure>
  );
}

function StatCell({ icon: Icon, label, value, valueClass = 'text-ink', title }) {
  return (
    <div className="rounded-xl bg-surface2 px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-faint uppercase">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </div>
      <div className={`mt-1 truncate text-lg font-bold tabular-nums ${valueClass}`} title={title}>
        {value}
      </div>
    </div>
  );
}

function MetaRow({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-line py-2.5 text-sm first:border-t-0">
      <dt className="shrink-0 font-medium text-faint">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

export default function RepoDrawer({ repo, rank, tracking, onClose }) {
  const closeRef = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(repo.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const hasStarsHistory = repo.starsHistory?.length > 1;
  const hasRankHistory = repo.rankHistory?.length > 1;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`${repo.owner}/${repo.name} details`}>
      <button
        type="button"
        aria-label="Close details"
        onClick={onClose}
        className="backdrop-in absolute inset-0 bg-black/60"
      />
      <aside className="drawer-in absolute top-0 right-0 flex h-full w-full max-w-[580px] flex-col border-l border-line bg-surface shadow-2xl">
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <Avatar owner={repo.owner} className="mt-0.5 h-10 w-10" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg leading-tight font-bold tracking-tight text-ink">
              <span className="font-medium text-muted">{repo.owner}/</span>
              {repo.name}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="font-bold tabular-nums text-faint">#{rank} today</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: getLangColor(repo.language) }}
                  aria-hidden="true"
                />
                {languageLabel(repo.language)}
              </span>
              {repo.isNew ? (
                <span className="font-semibold text-amberish">New on trending</span>
              ) : null}
              {repo.isArchived ? <span className="font-semibold text-danger">Archived</span> : null}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface2 text-muted transition-colors hover:text-ink"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <DrawerImage repo={repo} />

          <div className="flex flex-wrap gap-2">
            <a
              href={repo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-btn px-4 py-2 text-sm font-bold text-btnink transition-opacity hover:opacity-85"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              View on GitHub
            </a>
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface2 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-line2"
            >
              {copied ? (
                <Check className="h-4 w-4 text-accent" aria-hidden="true" />
              ) : (
                <Link2 className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy link'}
            </button>
            {repo.homepage ? (
              <a
                href={repo.homepage}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface2 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-line2"
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
                Homepage
              </a>
            ) : null}
          </div>

          <p className="text-[15px] leading-relaxed text-muted">
            {repo.description ||
              'No description provided by the maintainers yet — open the repo to see what it does.'}
          </p>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <StatCell icon={Star} label="Stars" value={compact(repo.stars)} title={`${int(repo.stars)} stars`} />
            <StatCell
              icon={TrendingUp}
              label="Today"
              value={`+${compact(repo.starsToday)}`}
              valueClass="text-accent"
              title={`${int(repo.starsToday)} stars today`}
            />
            <StatCell icon={GitFork} label="Forks" value={compact(repo.forks)} title={`${int(repo.forks)} forks`} />
            {typeof repo.openIssues === 'number' ? (
              <StatCell icon={Bug} label="Open issues" value={compact(repo.openIssues)} title={`${int(repo.openIssues)} open issues`} />
            ) : null}
            {typeof repo.watchers === 'number' ? (
              <StatCell icon={Eye} label="Watchers" value={compact(repo.watchers)} title={`${int(repo.watchers)} watchers`} />
            ) : null}
            {typeof repo.sizeKb === 'number' ? (
              <StatCell icon={Database} label="Size" value={fmtSizeKb(repo.sizeKb)} />
            ) : null}
          </div>

          {tracking && repo.appearances ? (
            <section className="rounded-2xl border border-line p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                <History className="h-4 w-4 text-accent" aria-hidden="true" />
                Time on trending
              </h3>
              <dl className="mt-2">
                <MetaRow label="First seen trending">
                  {fmtDate(repo.firstSeenAt)}
                </MetaRow>
                <MetaRow label="Days on trending">
                  <span className="tabular-nums">{repo.appearances}</span>
                  {typeof repo.streakDays === 'number' ? (
                    <span className="text-faint"> · {repo.streakDays}d current streak</span>
                  ) : null}
                </MetaRow>
                {typeof repo.bestRank === 'number' ? (
                  <MetaRow label="Best rank">#{repo.bestRank}</MetaRow>
                ) : null}
                <MetaRow label="Rank today">
                  #{rank}
                  {typeof repo.rankDelta === 'number' && repo.rankDelta !== 0 ? (
                    <span className={repo.rankDelta > 0 ? 'text-accent' : 'text-danger'}>
                      {' '}
                      ({repo.rankDelta > 0 ? `up ${repo.rankDelta}` : `down ${Math.abs(repo.rankDelta)}`})
                    </span>
                  ) : null}
                </MetaRow>
              </dl>

              {hasStarsHistory ? (
                <div className="mt-3">
                  <div className="h-16">
                    <Sparkline
                      values={repo.starsHistory}
                      title={`${repo.owner}/${repo.name} star growth while trending: ${compact(repo.starsHistory[0])} to ${compact(repo.stars)} stars`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-faint">
                    Star growth while trending · {fmtDate(repo.trendDates?.[0])} → today
                  </p>
                </div>
              ) : null}
              {hasRankHistory ? (
                <div className="mt-3">
                  <div className="h-12">
                    <Sparkline
                      values={repo.rankHistory}
                      invert
                      stroke="var(--amberish)"
                      title={`${repo.owner}/${repo.name} rank while trending, best #${repo.bestRank}`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-faint">
                    Rank while trending (lower is better) · best #{repo.bestRank}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {repo.topics?.length ? (
            <section>
              <h3 className="text-sm font-bold text-ink">Topics</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {repo.topics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section>
            <h3 className="text-sm font-bold text-ink">About this repo</h3>
            <dl className="mt-1">
              {repo.createdAt ? (
                <MetaRow label="Created">
                  {fmtDate(repo.createdAt)}
                  <span className="text-faint"> · {repoAge(repo.createdAt)}</span>
                </MetaRow>
              ) : null}
              {repo.pushedAt ? (
                <MetaRow label="Last push">
                  {timeAgo(repo.pushedAt)}
                  <span className="text-faint"> · {fmtDate(repo.pushedAt)}</span>
                </MetaRow>
              ) : null}
              {repo.license ? (
                <MetaRow label="License">
                  <span className="inline-flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5 text-faint" aria-hidden="true" />
                    {repo.license}
                  </span>
                </MetaRow>
              ) : null}
              {repo.defaultBranch ? (
                <MetaRow label="Default branch">
                  <code className="font-mono text-[13px]">{repo.defaultBranch}</code>
                </MetaRow>
              ) : null}
              <MetaRow label="Source">
                {repo.source === 'github-search'
                  ? 'GitHub Search'
                  : repo.source === 'github-trending'
                    ? 'GitHub Trending'
                    : 'Previously trending'}
              </MetaRow>
            </dl>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-faint">
              <CircleDot className="h-3 w-3" aria-hidden="true" />
              Snapshot refreshed by the scheduled updater · pulled from github.com/trending
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
