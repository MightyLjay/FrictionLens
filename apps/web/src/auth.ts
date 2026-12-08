// Auth.js: email magic links (Resend, or the dev mailbox locally) and Google sign-in when
// AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET are set. Sessions are stored in the database.
import { PrismaAdapter } from '@auth/prisma-adapter';
import NextAuth from 'next-auth';
import type { EmailConfig } from 'next-auth/providers/email';
import Google from 'next-auth/providers/google';
import { prisma } from '@fl/db';
import { emailElements, sendEmail } from '@fl/emails';
import { env, googleAuthConfigured } from '@fl/shared/server';

const magicLink: EmailConfig = {
  id: 'email',
  type: 'email',
  name: 'Email',
  maxAge: 60 * 60,
  from: env().EMAIL_FROM,
  async sendVerificationRequest({ identifier, url }) {
    const host = new URL(url).host;
    const result = await sendEmail({
      to: identifier,
      subject: 'Your FrictionLens sign-in link',
      react: emailElements.magicLink({ url, host }),
    });
    if (result.delivered === 'skipped') throw new Error('Email delivery is not configured (set RESEND_API_KEY).');
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma as never),
  session: { strategy: 'database', maxAge: 30 * 24 * 3600 },
  trustHost: true,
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
