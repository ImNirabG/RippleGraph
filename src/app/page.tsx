import React from 'react';
import { FEATURED_EXAMPLES } from '@/app/api/examples/route';
import { RippleGraphApp } from '@/components/RippleGraphApp';

interface PageProps {
  searchParams: Promise<{
    url?: string | string[];
    focus?: string | string[];
  }>;
}

export default async function HomePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const rawUrl = Array.isArray(params.url) ? params.url[0] : params.url;
  const rawFocus = Array.isArray(params.focus) ? params.focus[0] : params.focus;

  return (
    <RippleGraphApp
      initialExamples={FEATURED_EXAMPLES}
      initialUrlParam={rawUrl ?? ''}
      initialFocusParam={rawFocus ?? null}
    />
  );
}
