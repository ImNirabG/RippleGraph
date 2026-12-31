const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};

const FEATURED_EXAMPLES = [
  {
    slug: 'colinhacks/zod',
    owner: 'colinhacks',
    repo: 'zod',
    url: 'https://github.com/colinhacks/zod',
    label: 'colinhacks/zod',
    language: 'TypeScript',
    note: 'Schema validation core with tight internal type modules',
  },
  {
    slug: 'pmndrs/zustand',
    owner: 'pmndrs',
    repo: 'zustand',
    url: 'https://github.com/pmndrs/zustand',
    label: 'pmndrs/zustand',
    language: 'TypeScript',
    note: 'Compact reactive state core and middleware graph',
  },
  {
    slug: 'honojs/hono',
    owner: 'honojs',
    repo: 'hono',
    url: 'https://github.com/honojs/hono',
    label: 'honojs/hono',
    language: 'TypeScript',
    note: 'Ultrafast web router, middleware, and adapter architecture',
  },
];

Deno.serve((req: Request): Response => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ examples: FEATURED_EXAMPLES }), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
});
