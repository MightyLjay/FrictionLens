import type { Metadata } from 'next';
import { TERMS_SECTIONS } from '@/lib/policies';

export const metadata: Metadata = { title: 'Terms and conditions' };

export default function TermsPage() {
  return (
    <div className="container section narrow prose">
      <h1>Terms and conditions</h1>
      <p className="muted">Last updated 1 March 2026.</p>
      {TERMS_SECTIONS.map((s, i) => (
        <section key={s.title} id={`section-${i + 1}`} aria-labelledby={`section-${i + 1}-title`}>
          <h2 id={`section-${i + 1}-title`}>
            {i + 1}. {s.title}
          </h2>
          {s.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
    </div>
  );
}
