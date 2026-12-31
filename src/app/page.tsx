import React from 'react';
import { FEATURED_EXAMPLES } from '@/lib/examples';
import { RippleGraphApp } from '@/components/RippleGraphApp';

export default function HomePage() {
  return <RippleGraphApp initialExamples={FEATURED_EXAMPLES} />;
}
