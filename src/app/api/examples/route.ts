import { NextResponse } from 'next/server';
import { FEATURED_EXAMPLES, type ExampleRepo } from '@/lib/examples';

export { FEATURED_EXAMPLES, type ExampleRepo };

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
