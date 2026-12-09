// Emails render to HTML and plain text, escape user-supplied values, and fall back to the
// dev mailbox when Resend is not configured.
import { render } from '@react-email/render';
import { describe, expect, it } from 'vitest';
import { InviteEmail, MagicLinkEmail, SiteUnverifiedEmail } from '../src/templates';

describe('email templates', () => {
  it('renders the magic link as a button and in plain text', async () => {
    const url = 'https://app.frictionlens.test/api/auth/callback/resend?token=abc';
    const html = await render(<MagicLinkEmail url={url} host="app.frictionlens.test" />);
    const text = await render(<MagicLinkEmail url={url} host="app.frictionlens.test" />, { plainText: true });
    expect(html).toContain('href="https://app.frictionlens.test/api/auth/callback/resend?token=abc"');
    expect(text).toContain(url);
  });

  it('escapes names that other people control', async () => {
    const html = await render(<InviteEmail organizationName={'<script>alert(1)</script>'} inviterName="Eve" url="https://x.test/invite" />);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders the unverified-site alert with its link', async () => {
    const html = await render(<SiteUnverifiedEmail siteName="Shop" siteUrl="https://shop.test" settingsUrl="https://app.test/app/sites/1" />);
    expect(html).toContain('https://app.test/app/sites/1');
  });
});
