// Auth.js: email magic links (Resend, or the dev mailbox locally) and Google sign-in when
// AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET are set. Sessions are stored in the database.
import { PrismaAdapter } from '@auth/prisma-adapter';
import NextAuth from 'next-auth';
import type { EmailConfig } from 'next-auth/providers/email';
import Google from 'next-auth/providers/google';
import { prisma } from '@fl/db';
import { emailElements, sendEmail } from '@fl/emails';
import { env, googleAuthConfigured } from '@fl/shared/server';
import { rateLimit } from '@/lib/rate-limit';

const magicLink: EmailConfig = {
  id: 'email',
  type: 'email',
  name: 'Email',
  maxAge: 60 * 60,
  from: env().EMAIL_FROM,
  async sendVerificationRequest({ identifier, url }) {
    // The link is built from the request's Host header. Refuse to email a link to any other
    // origin than APP_URL, so a forged Host header cannot point the link at another site.
    if (new URL(url).origin !== new URL(env().APP_URL).origin) {
      throw new Error('The sign-in link does not point at APP_URL; check APP_URL and the proxy Host header.');
    }
    // Also covers direct POSTs to /api/auth/signin/email that skip the sign-in form's own limit.
    const limited = await rateLimit(`magic-link:${identifier.toLowerCase()}`, 5, 15 * 60);
    if (!limited.ok) throw new Error('Too many sign-in links were requested for this address.');
    const host = new URL(url).host;
    const result = await sendEmail({
      to: identifier,
      subject: 'Your FrictionLens sign-in link',
      react: emailElements.magicLink({ url, host }),
    });
    if (result.delivered === 'skipped') throw new Error('Email delivery is not configured (set RESEND_API_KEY).');
  },
};

// Decided from APP_URL rather than per request, so the live demo's sandbox sign-in
// (startDemoAction) can set the same session cookie Auth.js reads.
const secureCookies = new URL(env().APP_URL).protocol === 'https:';
export const SESSION_COOKIE = { name: `${secureCookies ? '__Secure-' : ''}authjs.session-token`, secure: secureCookies };

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma as never),
  session: { strategy: 'database', maxAge: 30 * 24 * 3600 },
  trustHost: true,
  useSecureCookies: secureCookies,
  providers: [
    magicLink,
    ...(googleAuthConfigured()
      ? [
          // Google verifies email addresses, so linking it to an existing email account is safe.
          Google({ allowDangerousEmailAccountLinking: true }),
        ]
      : []),
  ],
  pages: { signIn: '/login', verifyRequest: '/login/check-email', error: '/login' },
  callbacks: {
    session({ session, user }) {
      if (session.user && user) session.user.id = user.id;
      return session;
    },
  },
});
