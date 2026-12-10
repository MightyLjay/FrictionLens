import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { demoMode, env } from '@fl/shared/server';
import { InlineScript } from '@/components/inline-script';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'FrictionLens — AI mystery shoppers for your website',
    template: '%s · FrictionLens',
  },
  description:
    'AI personas with real needs browse your site in a real browser, think aloud, and show you exactly where customers get confused or give up.',
  metadataBase: new URL(process.env.APP_URL || 'http://localhost:3000'),
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfcfe' },
    { media: '(prefers-color-scheme: dark)', color: '#14161f' },
  ],
};

// Applies the saved (or system) color scheme before first paint to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem('fl-theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <InlineScript html={themeScript} />
      </head>
      <body className="min-h-dvh">
        {demoMode() ? <DemoBanner /> : null}
        {children}
        <Toaster richColors closeButton position="bottom-right" />
      </body>
    </html>
  );
}

/** Shown on every page of the public live demo (DEMO_MODE). */
function DemoBanner() {
  const { DEMO_SANDBOX_HOURS: hours, LLM_PROVIDER: provider } = env();
  return (
    <aside aria-label="About this live demo" className="border-b bg-muted px-4 py-2 text-center text-sm text-muted-foreground">
      <strong className="font-semibold text-foreground">Live demo.</strong> Sandboxes are deleted after {hours} hours and test the bundled demo shop only.
      {provider === 'replay' ? ' A scripted stand-in written for the demo shop plays the AI, so runs cost nothing.' : null}{' '}
      <a href="https://github.com/MightyLjay/FrictionLens" className="font-medium text-foreground underline underline-offset-4">
        Source code
      </a>
    </aside>
  );
}
