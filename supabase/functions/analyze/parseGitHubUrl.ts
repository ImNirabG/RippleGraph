import type { ParsedGitHubTarget } from './types.ts';

export class InvalidGitHubUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidGitHubUrlError';
  }
}

const OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const REPO_REGEX = /^[a-zA-Z0-9._-]{1,100}$/;

function validateOwnerRepo(owner: string, rawRepo: string): { owner: string; repo: string } {
  const repo = rawRepo.replace(/\.git$/i, '');

  if (!OWNER_REGEX.test(owner)) {
    throw new InvalidGitHubUrlError(`Invalid GitHub owner: "${owner}"`);
  }

  if (!REPO_REGEX.test(repo) || repo === '.' || repo === '..') {
    throw new InvalidGitHubUrlError(`Invalid GitHub repository: "${rawRepo}"`);
  }

  return { owner, repo };
}

export function parseGitHubUrl(rawInput: string): ParsedGitHubTarget {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new InvalidGitHubUrlError('Please enter a GitHub repository or Pull Request URL.');
  }

  // Handle shorthand `owner/repo#123`
  const hashPrMatch = trimmed.match(/^([^/\s#]+)\/([^/\s#]+)#(\d+)$/);
  if (hashPrMatch) {
    const { owner, repo } = validateOwnerRepo(hashPrMatch[1], hashPrMatch[2]);
    const prNumber = Number.parseInt(hashPrMatch[3], 10);
    if (!Number.isFinite(prNumber) || prNumber <= 0) {
      throw new InvalidGitHubUrlError('Pull Request number must be a positive integer.');
    }
    return {
      kind: 'pr',
      owner,
      repo,
      prNumber,
      canonicalUrl: `https://github.com/${owner}/${repo}/pull/${prNumber}`,
    };
  }

  // Normalize full URLs or `github.com/...` or bare `owner/repo`
  let pathPart = trimmed;

  if (/^https?:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new InvalidGitHubUrlError('Malformed URL. Provide a valid github.com repository or PR URL.');
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw new InvalidGitHubUrlError(
        `Unsupported host "${parsed.hostname}". Only public github.com repositories and PRs are supported.`
      );
    }

    pathPart = parsed.pathname;
  } else if (/^(?:www\.)?github\.com\//i.test(trimmed)) {
    pathPart = trimmed.replace(/^(?:www\.)?github\.com/i, '');
    pathPart = pathPart.split(/[?#]/)[0];
  } else {
    pathPart = trimmed.split(/[?#]/)[0];
  }

  const segments = pathPart
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  if (segments.length < 2) {
    throw new InvalidGitHubUrlError(
      'Expected "owner/repo", "https://github.com/owner/repo", or "https://github.com/owner/repo/pull/123".'
    );
  }

  const { owner, repo } = validateOwnerRepo(segments[0], segments[1]);

  if (segments.length >= 4 && segments[2].toLowerCase() === 'pull') {
    const prRaw = segments[3];
    if (!/^\d+$/.test(prRaw)) {
      throw new InvalidGitHubUrlError(`Invalid Pull Request number: "${prRaw}"`);
    }
    const prNumber = Number.parseInt(prRaw, 10);
    if (!Number.isFinite(prNumber) || prNumber <= 0) {
      throw new InvalidGitHubUrlError('Pull Request number must be a positive integer.');
    }

    return {
      kind: 'pr',
      owner,
      repo,
      prNumber,
      canonicalUrl: `https://github.com/${owner}/${repo}/pull/${prNumber}`,
    };
  }

  if (segments.length > 2 && segments[2].toLowerCase() === 'pull') {
    throw new InvalidGitHubUrlError('Missing Pull Request number in URL.');
  }

  return {
    kind: 'repo',
    owner,
    repo,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}
