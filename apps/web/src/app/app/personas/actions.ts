'use server';

import { revalidatePath } from 'next/cache';
import { archivePersona, createCustomPersona, updateCustomPersona } from '@fl/db/services';
import { actionError, formString, type ActionState } from '@/lib/actions';
import { requireTenant } from '@/lib/session';

function personaInput(formData: FormData) {
  return {
    name: formString(formData, 'name'),
    age: formString(formData, 'age'),
    summary: formString(formData, 'summary'),
    techConfidence: formString(formData, 'techConfidence'),
    patience: formString(formData, 'patience'),
    devicePreset: formString(formData, 'devicePreset'),
    network: formString(formData, 'network'),
    cpuSlowdown: formString(formData, 'cpuSlowdown') || 1,
    locale: formString(formData, 'locale') || 'en-US',
    timezone: formString(formData, 'timezone') || 'America/New_York',
    zoomPercent: formString(formData, 'zoomPercent') || 100,
    inputMode: formString(formData, 'inputMode'),
    traits: formString(formData, 'traits')
      .split(/\n|,/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8),
  };
}

export async function savePersonaAction(personaId: string | null, basedOnId: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx } = await requireTenant();
  try {
    const persona = personaId ? await updateCustomPersona(ctx, personaId, personaInput(formData)) : await createCustomPersona(ctx, personaInput(formData), basedOnId);
    revalidatePath('/app/personas');
    return { ok: true, message: personaId ? `Saved ${persona.name}.` : `Created ${persona.name}. Pick them when you run tests.` };
  } catch (err) {
    return actionError(err);
  }
}

export async function archivePersonaAction(personaId: string, _formData: FormData): Promise<void> {
  const { ctx } = await requireTenant();
  await archivePersona(ctx, personaId);
  revalidatePath('/app/personas');
}
