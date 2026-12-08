import { Body, Container, Head, Hr, Html, Preview, Section, Text } from '@react-email/components';
import type { ReactNode } from 'react';

export const colors = {
  accent: '#4f46e5',
  text: '#0f172a',
  muted: '#475569',
  border: '#e2e8f0',
  background: '#f8fafc',
  critical: '#b91c1c',
  high: '#c2410c',
  medium: '#a16207',
  low: '#475569',
};

export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.background, fontFamily: 'Inter, Segoe UI, Helvetica, Arial, sans-serif', color: colors.text }}>
        <Container style={{ maxWidth: 560, margin: '0 auto', padding: '32px 24px' }}>
          <Text style={{ fontSize: 18, fontWeight: 700, margin: '0 0 24px', color: colors.accent }}>FrictionLens</Text>
          <Section style={{ backgroundColor: '#ffffff', border: `1px solid ${colors.border}`, borderRadius: 12, padding: '28px 28px 20px' }}>
            {children}
          </Section>
          <Hr style={{ borderColor: colors.border, margin: '24px 0 12px' }} />
          <Text style={{ fontSize: 12, color: colors.muted, margin: 0 }}>
            FrictionLens tests your website with AI personas. You receive this email because of your FrictionLens account or
            organization settings.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const textStyle = { fontSize: 15, lineHeight: '24px', color: colors.text, margin: '0 0 16px' };
export const mutedStyle = { fontSize: 13, lineHeight: '20px', color: colors.muted, margin: '0 0 12px' };
export const buttonStyle = {
  backgroundColor: colors.accent,
  color: '#ffffff',
  borderRadius: 8,
  padding: '12px 20px',
  fontSize: 15,
  fontWeight: 600,
  textDecoration: 'none',
  display: 'inline-block',
};
