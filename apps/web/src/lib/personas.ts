import type { Persona } from '@fl/db';
import { ONBOARDING_PERSONA_SLUGS, builtInPersona, truncate } from '@fl/shared';
import type { PersonaOption } from '@/lib/data';
import type { PickPersona } from '@/components/site/run-tests-dialog';

export function personaTagline(p: Pick<Persona, 'slug' | 'isBuiltIn' | 'age' | 'summary'>): string {
  if (p.isBuiltIn) return builtInPersona(p.slug)?.tagline ?? truncate(p.summary, 80);
  return `${p.age}, ${truncate(p.summary, 70)}`;
}

export function personaColor(p: Pick<Persona, 'slug' | 'isBuiltIn'>): string {
  return (p.isBuiltIn ? builtInPersona(p.slug)?.avatarColor : null) ?? '#475569';
}

export function toPickPersonas(options: PersonaOption[]): PickPersona[] {
  return options.map(({ persona, allowed }) => ({
    id: persona.id,
    name: persona.name,
    tagline: personaTagline(persona),
    allowed,
    defaultSelected: persona.isBuiltIn && ONBOARDING_PERSONA_SLUGS.includes(persona.slug),
  }));
}
