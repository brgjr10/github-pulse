/**
 * GitHub Repository Enrichment Module
 * Fetches additional metadata for repositories using GitHub API
 */

import { Octokit } from 'octokit';
import { throttling } from '@octokit/plugin-throttling';
import { retry } from '@octokit/plugin-retry';

// Create Octokit with throttling and retry
const MyOctokit = Octokit.plugin(throttling, retry);

/**
 * Initialize Octokit instance with retry and throttling
 */
function getOctokit() {
  const token = process.env.GITHUB_TOKEN;

  return new MyOctokit({
    auth: token || undefined,
    throttle: {
      onRateLimit: (retryAfter, options, octokit) => {
        octokit.log.warn(`Rate limit hit for ${options.method} ${options.url}`);
        if (options.request.retryCount <= 2) {
          octokit.log.info(`Retrying after ${retryAfter}s`);
          return true;
        }
        return false;
      },
      onSecondaryRateLimit: (retryAfter, options, octokit) => {
        octokit.log.warn(`Secondary rate limit for ${options.method} ${options.url}`);
        return false; // Don't retry secondary rate limits
      }
    },
    retry: {
      doNotRetry: ['404', '422'] // Don't retry on these errors
    }
  });
}

/**
 * Fetch repository language if missing
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @returns {Promise<Object>} Language data
 */
export async function fetchRepositoryLanguage(owner, repo) {
  const octokit = getOctokit();

  try {
    const response = await octokit.rest.repos.get({
      owner,
      repo
    });

    return {
      language: response.data.language || null,
      hasLanguage: !!response.data.language
    };
  } catch (error) {
    if (error.status === 404) {
      return { language: null, hasLanguage: false };
    }
    throw error;
  }
}

/**
 * Fetch the metadata the cards and detail view display, in ONE API call.
 *
 * The mercy preview makes repos.get return `topics`, so this replaces the
 * old stats+topics pair (2 calls) with a single request. Called from the
 * scheduled updater only, batched with delays — never per page view.
 *
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @returns {Promise<Object|null>} Meta fields, or null when the repo is gone
 */
export async function fetchRepoMeta(owner, repo) {
  const octokit = getOctokit();

  try {
    const response = await octokit.rest.repos.get({
      owner,
      repo,
      mediaType: {
        previews: ['mercy']
      }
    });
    const d = response.data;

    return {
      createdAt: d.created_at || null,
      pushedAt: d.pushed_at || null,
      updatedAt: d.updated_at || null,
      openIssues: typeof d.open_issues_count === 'number' ? d.open_issues_count : null,
      watchers: typeof d.subscribers_count === 'number' ? d.subscribers_count : null,
      sizeKb: typeof d.size === 'number' ? d.size : null,
      license: d.license?.name || null,
      homepage: d.homepage ? d.homepage : null,
      isArchived: !!d.archived,
      isFork: !!d.fork,
      defaultBranch: d.default_branch || 'main',
      topics: Array.isArray(d.topics) ? d.topics.slice(0, 8) : [],
      // Exact counts replace the rounded values scraped from the trending page.
      exactStars: d.stargazers_count,
      exactForks: d.forks_count
    };
  } catch (error) {
    if (error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Fetch repository topics
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @returns {Promise<Array>} Array of topic names
 */
export async function fetchRepositoryTopics(owner, repo) {
  const octokit = getOctokit();

  try {
    const response = await octokit.rest.repos.getAllTopics({
      owner,
      repo,
      mediaType: {
        previews: ['mercy']
      }
    });

    return response.data.names || [];
  } catch (error) {
    // Topics endpoint may not be available for all repos
    return [];
  }
}

/**
 * Fetch repository statistics (issues, PRs, etc.)
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @returns {Promise<Object>} Repository statistics
 */
export async function fetchRepositoryStats(owner, repo) {
  const octokit = getOctokit();

  try {
    const response = await octokit.rest.repos.get({
      owner,
      repo
    });

    return {
      openIssues: response.data.open_issues_count || 0,
      forks: response.data.forks_count || 0,
      watchers: response.data.subscribers_count || 0,
      size: response.data.size || 0,
      pushedAt: response.data.pushed_at || null,
      createdAt: response.data.created_at || null,
      updatedAt: response.data.updated_at || null,
      license: response.data.license?.name || null,
      isFork: response.data.fork || false,
      isArchived: response.data.archived || false,
      defaultBranch: response.data.default_branch || 'main'
    };
  } catch (error) {
    if (error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Enrich a single repository with metadata
 * @param {Object} repo - Repository object with owner and name
 * @param {Object} options - Enrichment options
 * @returns {Promise<Object>} Enriched repository object
 */
export async function enrichRepository(repo, options = {}) {
  const { owner, name } = repo;
  const { topics = true, stats = true, language = false } = options;

  const enriched = { ...repo };

  try {
    // Fetch language if missing
    if (language && !repo.language) {
      try {
        const langData = await fetchRepositoryLanguage(owner, name);
        if (langData.hasLanguage) {
          enriched.language = langData.language;
        }
      } catch {
        // Language fetch failed, continue without it
      }
    }

    // Fetch topics (skip if disabled to save API quota)
    if (topics) {
      try {
        const topicNames = await fetchRepositoryTopics(owner, name);
        enriched.topics = topicNames;
      } catch {
        enriched.topics = [];
      }
    }

    // Fetch stats (this is the most useful data)
    if (stats) {
      try {
        const statsData = await fetchRepositoryStats(owner, name);
        if (statsData) {
          Object.assign(enriched, statsData);
        }
      } catch {
        // Stats fetch failed, continue without them
      }
    }
  } catch (error) {
    console.warn(`  ⚠️ Could not enrich ${owner}/${name}: ${error.message}`);
  }

  return enriched;
}

/**
 * Batch enrich multiple repositories
 * @param {Array} repos - Array of repository objects
 * @param {Object} options - Enrichment options
 * @returns {Promise<Array>} Array of enriched repositories
 */
export async function batchEnrichRepositories(repos, options = {}) {
  const {
    batchSize = 10,
    delayMs = 500,
    topics = true,
    stats = true,
    language = true,
    onProgress = null
  } = options;

  const results = [];
  const totalBatches = Math.ceil(repos.length / batchSize);

  for (let i = 0; i < repos.length; i += batchSize) {
    const batch = repos.slice(i, i + batchSize);
    const batchNumber = Math.floor(i / batchSize) + 1;

    try {
      const enriched = await Promise.allSettled(
        batch.map(repo => enrichRepository(repo, { topics, stats, language }))
      );

      for (const result of enriched) {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          console.warn(`  ⚠️ Enrichment failed: ${result.reason.message}`);
        }
      }

      // Progress callback
      if (onProgress) {
        onProgress({
          batch: batchNumber,
          totalBatches,
          processed: Math.min(i + batchSize, repos.length),
          total: repos.length
        });
      }

      // Delay between batches to respect rate limits
      if (i + batchSize < repos.length && delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    } catch (error) {
      console.warn(`  ⚠️ Batch ${batchNumber} failed: ${error.message}`);
    }
  }

  return results;
}

/**
 * Fetch README content and extract the first image URL
 * @param {string} owner - Repository owner
 * @param {string} repo - Repository name
 * @returns {Promise<string|null>} First image URL from README or null
 */
export async function fetchReadmeImage(owner, repo, { defaultBranch = null } = {}) {
  const octokit = getOctokit();

  try {
    const response = await octokit.rest.repos.getReadme({
      owner,
      repo,
      mediaType: {
        format: 'raw'
      }
    });

    const readmeContent = response.data;

    // Collect ALL images from the README (markdown + HTML)
    const images = [];

    // Markdown images: ![alt](url)
    const mdRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let mdMatch;
    while ((mdMatch = mdRegex.exec(readmeContent)) !== null) {
      images.push({
        url: mdMatch[2].trim(),
        alt: mdMatch[1].trim().toLowerCase(),
        width: null
      });
    }

    // HTML img tags: <img src="..." alt="..." data-canonical-src="..." width="..." height="..." />
    const htmlRegex = /<img[^>]+src="([^"]+)"[^>]*>/gi;
    let htmlMatch;
    while ((htmlMatch = htmlRegex.exec(readmeContent)) !== null) {
      const tag = htmlMatch[0];
      const src = htmlMatch[1].trim();
      const altMatch = tag.match(/alt="([^"]*)"/i);
      const widthMatch = tag.match(/width="(\d+)"/i);
      const heightMatch = tag.match(/height="(\d+)"/i);
      const canonicalMatch = tag.match(/data-canonical-src="([^"]+)"/i);
      images.push({
        url: src,
        alt: altMatch ? altMatch[1].trim().toLowerCase() : '',
        width: widthMatch ? parseInt(widthMatch[1], 10) : null,
        height: heightMatch ? parseInt(heightMatch[1], 10) : null,
        canonical: canonicalMatch ? canonicalMatch[1].trim().toLowerCase() : null
      });
    }

    if (images.length === 0) return null;

    // Score each image — higher is better
    const scored = images.map(img => {
      const urlLower = img.url.toLowerCase();
      const canonicalLower = (img.canonical || '').toLowerCase();
      const altLower = (img.alt || '').toLowerCase();
      let score = 0;
      let isBadge = false;
      let isLogo = false;

      // Badges — always exclude (check URL + canonical + alt)
      const badgeUrlPattern = /shields\.io|badge|img\.shields|github\.com\/badges|compat\.svg|coverage|ci-status|\/actions\/workflows|badge\.svg|github\.com\/[^/]+\/[^/]+\/workflows|sponsor|partner|\/uploads\/sponsors?|avatars\.githubusercontent\.com|avatars\.github\.com/i;
      if (badgeUrlPattern.test(urlLower) || badgeUrlPattern.test(canonicalLower)) {
        isBadge = true;
      }
      // Alt text badge indicators
      if (/badge|shields|stars|forks|downloads|version|ci|build|coverage|license|npm|pypi|python|rust|go\b|java\b|partner|sponsors?|sponsor|data-sync|crawl4ai|avatar/i.test(altLower)) {
        isBadge = true;
      }
      // Short alt text (1-3 chars) is usually a badge label like "CI", "JS", "TS"
      if (altLower.length > 0 && altLower.length <= 3) {
        isBadge = true;
      }

      // Logos — fallback only
      if (/logo|icon|favicon|avatar/i.test(urlLower) ||
          /logo|icon|favicon|avatar/i.test(altLower)) {
        isLogo = true;
      }

      // Screenshots / demos — preferred
      if (/screenshot|screen-?shot|demo|preview|snapshot|ui|interface|dashboard|app-?shot|hero|feature-wall|poster/i.test(urlLower) ||
          /screenshot|demo|preview|snapshot|ui|interface|dashboard|hero|feature-wall|poster/i.test(altLower)) {
        score += 100;
      }

      // GIFs are usually screenshots/animations, not badges
      if (/\.gif/i.test(urlLower)) {
        score += 80;
      }

// Larger images (from width attr) are more likely screenshots
      if (img.width && img.width >= 400) {
        score += 50;
      } else if (img.width && img.width < 200) {
        score -= 30;
      }

      // Small fixed height (e.g., sponsor badges with height="40") — penalize
      if (img.height && img.height <= 60) {
        score -= 30;
      }

      // PNG/JPG/GIF/WEBP are real image assets
      if (/\.(png|jpe?g|gif|webp)$/i.test(urlLower)) {
        score += 10;
      }

      // Penalize SVG — almost always badges or logos
      if (/\.svg/i.test(urlLower)) {
        score -= 50;
      }

      // Penalize common logo/icon paths
      if (/\/(logo|icon|favicon|avatar)/i.test(urlLower)) {
        isLogo = true;
      }

      return { ...img, score, isBadge, isLogo };
    })
    .filter(img => !img.isBadge) // never badges
    .sort((a, b) => b.score - a.score);

    if (scored.length === 0) return null;

    // Pick the best candidate. Logos are a fallback only: plenty of READMEs lead
    // with a logo or banner and nothing better, but a real screenshot should always
    // win when the repo has one.
    const withoutLogos = scored.filter(img => !img.isLogo);
    const best = (withoutLogos.length > 0 ? withoutLogos : scored)[0];

    // Resolve relative URLs against the repo's default branch. The caller
    // usually streams this in from the meta fetch, saving a second API call.
    let imageUrl = best.url;
    if (!/^https?:\/\//i.test(imageUrl) && !/^\/\//i.test(imageUrl)) {
      let branch = defaultBranch;
      if (!branch) {
        const repoResponse = await octokit.rest.repos.get({ owner, repo });
        branch = repoResponse.data.default_branch || 'main';
      }
      const cleanPath = imageUrl.replace(/^\.\//, '');
      imageUrl = `https://raw.githubusercontent.com/${owner}/${repo}/refs/heads/${branch}/${cleanPath}`;
    }

    return imageUrl;
  } catch (error) {
    if (error.status === 403 || error.status === 429) {
      const retryAfter = error.headers?.['retry-after'] || 5;
      const waitMs = Math.min(parseInt(retryAfter, 10) * 1000, 60000);
      console.warn(`  ⚠️ Rate limited (${error.status}) for ${owner}/${repo}, waiting ${waitMs/1000}s...`);
      await new Promise(resolve => setTimeout(resolve, waitMs));
      // Retry once after backoff
      try {
        return await fetchReadmeImage(owner, repo, { defaultBranch });
      } catch {
        return null;
      }
    }
    // 404 only means the repo has no README, which is normal. Everything else is
    // a genuine failure and used to be swallowed here, which is why a dead
    // GITHUB_TOKEN produced "0 images" with no error anywhere in the log.
    if (error.status !== 404) {
      console.warn(`  ⚠️ ${error.status || 'ERR'} on README for ${owner}/${repo}: ${error.message}`);
    }
    return null;
  }
}

/**
 * Quick enrichment for missing languages only
 * @param {Array} repos - Array of repository objects
 * @returns {Promise<Array>} Repositories with filled languages
 */
export async function fillMissingLanguages(repos) {
  const missing = repos.filter(r => !r.language);
  if (missing.length === 0) {
    return repos;
  }

  console.log(`  📝 Fetching languages for ${missing.length} repos...`);

  const enriched = await batchEnrichRepositories(missing, {
    batchSize: 15,
    delayMs: 300,
    topics: false,
    stats: false,
    language: true
  });

  // Merge enriched data back
  const enrichedMap = new Map(
    enriched.map(r => [`${r.owner}/${r.name}`, r])
  );

  return repos.map(repo => {
    const key = `${repo.owner}/${repo.name}`;
    const enrichedRepo = enrichedMap.get(key);
    return enrichedRepo && enrichedRepo.language ? enrichedRepo : repo;
  });
}

export default {
  enrichRepository,
  batchEnrichRepositories,
  fillMissingLanguages,
  fetchRepositoryLanguage,
  fetchRepositoryTopics,
  fetchRepositoryStats,
  fetchRepoMeta,
  fetchReadmeImage
};
