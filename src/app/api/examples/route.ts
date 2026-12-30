import { NextResponse } from 'next/server';

export interface ExampleRepo {
  slug: string;
  owner: string;
  repo: string;
  url: string;
  label: string;
  language: string;
  note: string;
}

export const FEATURED_EXAMPLES: ExampleRepo[] = [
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

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { examples: FEATURED_EXAMPLES },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=3600',
      },
    }
  );
}
