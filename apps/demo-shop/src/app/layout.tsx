import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { flawOn } from '@/lib/flags';
import './globals.css';

// Flaw switches are read from the environment on every request.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { default: 'Pinecrest Supply Co. · Outdoor gear for slow mornings', template: '%s · Pinecrest Supply Co.' },
    description: 'Enamel mugs, wool blankets, tents and trail gear from Pinecrest Supply Co., a fictional demo store.',
    other: { 'frictionlens-verify': process.env.DEMO_SHOP_VERIFY_TOKEN?.trim() || 'demo-shop-public-token' },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  // Flaw 7: no visible focus anywhere.
  const noFocus = flawOn('noFocus');
  return (
    <html lang="en">
      <body className={noFocus ? 'flaw-no-focus' : undefined}>
        <Header />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
