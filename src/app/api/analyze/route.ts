import { NextResponse } from 'next/server';
import { z } from 'zod';
import { analyzeGitHubTarget } from '@/lib/analyzer';
import {
  GitHubApiError,
  GitHubNotFoundError,
  GitHubRateLimitError,
} from '@/lib/analyzer/githubFetcher';
import { InvalidGitHubUrlError } from '@/lib/analyzer/parseGitHubUrl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const AnalyzeBodySchema = z.object({
  url: z
    .string({ error: 'A GitHub repository or Pull Request URL is required.' })
    .trim()
    .min(1, 'A GitHub repository or Pull Request URL is required.')
    .max(500, 'URL is too long.'),
  includeTests: z.boolean().optional().default(false),
  sha: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{7,40}$/, 'Invalid commit SHA format.')
    .optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = AnalyzeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: issue?.message ?? 'Invalid request payload.',
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const result = await analyzeGitHubTarget(parsed.data.url, {
      includeTests: parsed.data.includeTests,
      commitSha: parsed.data.sha,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: {
        'X-RippleGraph-Cache': result.cached ? 'HIT' : 'MISS',
      },
    });
  } catch (error) {
    if (error instanceof InvalidGitHubUrlError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof GitHubNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    if (error instanceof GitHubRateLimitError) {
      return NextResponse.json(
        {
          error: error.message,
          rateLimited: true,
          resetAt: error.resetAt,
        },
        { status: 429 }
      );
    }

    if (error instanceof GitHubApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status >= 400 && error.status < 600 ? error.status : 502 }
      );
    }

    const message =
      error instanceof Error
        ? error.message
        : 'Unexpected error while analyzing repository.';

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
