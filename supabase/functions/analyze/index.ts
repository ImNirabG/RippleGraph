import { z } from 'npm:zod@4';
import { analyzeGitHubTarget } from './analyzer.ts';
import {
  GitHubApiError,
  GitHubNotFoundError,
  GitHubRateLimitError,
} from './githubFetcher.ts';
import { InvalidGitHubUrlError } from './parseGitHubUrl.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
  'Access-Control-Expose-Headers': 'X-RippleGraph-Cache',
};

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

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = AnalyzeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonResponse(
      {
        error: issue?.message ?? 'Invalid request payload.',
        issues: parsed.error.issues,
      },
      400
    );
  }

  try {
    const result = await analyzeGitHubTarget(parsed.data.url, {
      includeTests: parsed.data.includeTests,
      commitSha: parsed.data.sha,
    });

    return jsonResponse(result, 200, {
      'X-RippleGraph-Cache': result.cached ? 'HIT' : 'MISS',
    });
  } catch (error) {
    if (error instanceof InvalidGitHubUrlError) {
      return jsonResponse({ error: error.message }, 400);
    }

    if (error instanceof GitHubNotFoundError) {
      return jsonResponse({ error: error.message }, 404);
    }

    if (error instanceof GitHubRateLimitError) {
      return jsonResponse(
        {
          error: error.message,
          rateLimited: true,
          resetAt: error.resetAt,
        },
        429
      );
    }

    if (error instanceof GitHubApiError) {
      const status =
        error.status >= 400 && error.status < 600 ? error.status : 502;
      return jsonResponse({ error: error.message }, status);
    }

    const message =
      error instanceof Error
        ? error.message
        : 'Unexpected error while analyzing repository.';

    return jsonResponse({ error: message }, 500);
  }
});
