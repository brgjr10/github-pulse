import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTenureIndex,
  attachTenure,
  droppedOff,
  snapshotDateFromFilename,
  daysBetween,
} from './tenure.js';

const day = (date, repos) => ({ date, repos });
const repo = (owner, name, stars, rank) => ({ owner, name, stars, rank });

test('snapshotDateFromFilename only accepts daily snapshot names', () => {
  assert.equal(snapshotDateFromFilename('2026-03-17.json'), '2026-03-17');
  assert.equal(snapshotDateFromFilename('history.json'), null);
  assert.equal(snapshotDateFromFilename('2026-3-7.json'), null);
  assert.equal(snapshotDateFromFilename(''), null);
});

test('daysBetween counts calendar days, never negative', () => {
  assert.equal(daysBetween('2026-03-17', '2026-03-17'), 0);
  assert.equal(daysBetween('2026-03-17', '2026-09-13'), 180);
  assert.equal(daysBetween('2026-09-13', '2026-03-17'), 0);
});

test('attachTenure derives first-seen, appearances, streak and rank movement', () => {
  const snapshots = [
    day('2026-03-17', [repo('obra', 'superpowers', 1000, 1), repo('a', 'one', 500, 2)]),
    day('2026-03-18', [repo('a', 'one', 600, 1), repo('obra', 'superpowers', 1200, 2)]),
    day('2026-03-19', [repo('obra', 'superpowers', 1500, 1)]),
  ];
  const index = buildTenureIndex(snapshots);
  // Today (2026-03-20): superpowers still #1, a/one returning after a gap, brand/new arrives.
  const current = [
    repo('obra', 'superpowers', 1800),
    repo('a', 'one', 700),
    repo('brand', 'new', 10),
  ];
  attachTenure(current, index, '2026-03-20');

  const [superpowers, one, brandNew] = current;

  assert.equal(superpowers.firstSeenAt, '2026-03-17T00:00:00.000Z');
  assert.equal(superpowers.appearances, 4);
  assert.equal(superpowers.daysSinceFirstSeen, 3);
  assert.equal(superpowers.streakDays, 4);
  assert.equal(superpowers.bestRank, 1);
  assert.equal(superpowers.previousRank, 1);
  assert.equal(superpowers.rankDelta, 0);
  assert.equal(superpowers.isNew, false);
  assert.deepEqual(superpowers.starsHistory, [1000, 1200, 1500, 1800]);
  assert.deepEqual(superpowers.rankHistory, [1, 2, 1, 1]);
  assert.deepEqual(superpowers.trendDates, ['2026-03-17', '2026-03-18', '2026-03-19', '2026-03-20']);

  // Returning after missing the latest snapshot: streak resets, tenure kept.
  assert.equal(one.firstSeenAt, '2026-03-17T00:00:00.000Z');
  assert.equal(one.appearances, 3);
  assert.equal(one.streakDays, 1);
  assert.equal(one.previousRank, null);
  assert.equal(one.rankDelta, null);
  assert.equal(one.isNew, false);

  // First appearance ever: everything collapses to "today".
  assert.equal(brandNew.firstSeenAt, '2026-03-20T00:00:00.000Z');
  assert.equal(brandNew.appearances, 1);
  assert.equal(brandNew.streakDays, 1);
  assert.equal(brandNew.isNew, true);
  assert.equal(brandNew.bestRank, 3);
});

test('attachTenure with empty history marks everything new today', () => {
  const index = buildTenureIndex([]);
  const current = [repo('a', 'one', 5)];
  attachTenure(current, index, '2026-03-20');
  assert.equal(current[0].isNew, true);
  assert.equal(current[0].appearances, 1);
  assert.equal(current[0].firstSeenAt, '2026-03-20T00:00:00.000Z');
});

test('rankDelta is positive when a repo climbed since the previous snapshot', () => {
  const snapshots = [
    day('2026-03-17', [repo('x', 'riser', 10, 5)]),
  ];
  const index = buildTenureIndex(snapshots);
  const current = [repo('y', 'a', 1), repo('x', 'riser', 50)];
  attachTenure(current, index, '2026-03-18');
  assert.equal(current[1].previousRank, 5);
  assert.equal(current[1].rankDelta, 3);
});

test('droppedOff lists repos that were on the latest snapshot but not today', () => {
  const snapshots = [
    day('2026-03-17', [repo('gone', 'repo', 999, 1), repo('still', 'here', 10, 2)]),
  ];
  const index = buildTenureIndex(snapshots);
  const dropped = droppedOff(index, [repo('still', 'here', 20)]);
  assert.equal(dropped.length, 1);
  assert.equal(dropped[0].owner, 'gone');
  assert.equal(dropped[0].url, 'https://github.com/gone/repo');
});
