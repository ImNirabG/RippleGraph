import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import '@xyflow/react/dist/style.css';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans-ui',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://imnirabg.github.io/RippleGraph'
).replace(/\/+$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(`${SITE_URL}/`),
  title: 'RippleGraph | Dependency Graph & PR Blast-Radius Analyzer',
  description:
    'Static import graphs, transitive blast radius, and circular dependency detection for any public GitHub repository or Pull Request.',
  openGraph: {
    title: 'RippleGraph | Dependency Graph & PR Blast-Radius Analyzer',
    description:
      'Know what breaks before you merge. Static import graphs, Reverse BFS blast radius, and Tarjan SCC cycles for any public GitHub repo or PR.',
    url: `${SITE_URL}/`,
    siteName: 'RippleGraph',
    type: 'website',
    images: [
      {
        url: `${SITE_URL}/og-image.png`,
        width: 1200,
        height: 630,
        alt: 'RippleGraph | Dependency Graph & PR Blast-Radius Analyzer',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RippleGraph | Dependency Graph & PR Blast-Radius Analyzer',
    description:
      'Know what breaks before you merge. Deterministic dependency graphs for public GitHub repos and PRs.',
    images: [`${SITE_URL}/og-image.png`],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="min-h-screen bg-[#09090B] text-[#FAFAFA] antialiased selection:bg-white/15 selection:text-white">
        {children}
      </body>
    </html>
  );
}
