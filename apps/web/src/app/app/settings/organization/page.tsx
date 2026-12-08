import type { Metadata } from 'next';
import { hasRole } from '@fl/db';
import { planHasFeature, SEVERITIES, SEVERITY_LABELS } from '@fl/shared';
import { SubmitButton } from '@/components/client';
import { Logo } from '@/components/common';
import { ActionForm } from '@/components/settings/action-form';
import { AdminOnlyNote, UpgradeNotice } from '@/components/settings/upgrade-notice';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Field, Input, Label, Select } from '@/components/ui/field';
import { requireTenant } from '@/lib/session';
import { saveWhiteLabelAction, updateOrganizationAction } from '../actions';

export const metadata: Metadata = { title: 'Organization settings' };

export default async function OrganizationSettingsPage() {
  const { org, ctx } = await requireTenant();
  const admin = hasRole(ctx, 'ADMIN');
  const whiteLabel = planHasFeature(org.plan, 'whiteLabel');

  return (
    <div className="grid gap-6 lg:max-w-3xl">
      <Card>
        <CardHeader>
          <CardTitle>Organization</CardTitle>
          <CardDescription>The name appears in the dashboard, emails and invitations.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={updateOrganizationAction}>
            <fieldset disabled={!admin} className="grid gap-4">
              <Field id="org-name" label="Name">
                <Input id="org-name" name="name" defaultValue={org.name} required maxLength={80} />
              </Field>
              <Field
                id="org-alerts"
                label="Email alerts for"
                hint="After each batch, members get an email about new or returning problems at or above this severity (Starter and above)."
              >
                <Select id="org-alerts" name="alertMinSeverity" defaultValue={org.alertMinSeverity}>
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY_LABELS[s]}
                      {s === 'LOW' ? ' and above (everything)' : s === 'CRITICAL' ? ' only' : ' and above'}
                    </option>
                  ))}
                </Select>
              </Field>
              {admin ? (
                <div>
                  <SubmitButton pendingText="Saving…">Save</SubmitButton>
                </div>
              ) : (
                <AdminOnlyNote />
              )}
            </fieldset>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Report branding</CardTitle>
          <CardDescription>
            On the Agency plan your name or logo replaces FrictionLens on reports, shared links and PDFs, and the FrictionLens footer is hidden.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {!whiteLabel ? (
            <UpgradeNotice feature="whiteLabel">White-label reports let agencies send reports under their own brand.</UpgradeNotice>
          ) : (
            <ActionForm action={saveWhiteLabelAction}>
              <fieldset disabled={!admin} className="grid gap-4">
                <Field id="wl-name" label="Brand name" hint="Shown when there is no logo, and as the logo's text alternative.">
                  <Input id="wl-name" name="whiteLabelName" defaultValue={org.whiteLabelName ?? ''} maxLength={80} placeholder="Acme Digital" />
                </Field>
                <div className="grid gap-2">
                  <Label htmlFor="wl-logo">Logo</Label>
                  {org.whiteLabelLogoUrl ? (
                    <div className="flex items-center gap-3 rounded-md border bg-white p-3">
                      <Logo logoUrl={org.whiteLabelLogoUrl} name={org.whiteLabelName ?? org.name} className="h-10" />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No logo uploaded.</p>
                  )}
                  <input
                    id="wl-logo"
                    name="logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-describedby="wl-logo-hint"
                    className="text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5 file:text-sm file:font-medium"
                  />
                  <p id="wl-logo-hint" className="text-xs text-muted-foreground">
                    PNG, JPEG or WebP, up to 512 KB. A wide logo about 56 px tall looks best.
                  </p>
                  {org.whiteLabelLogoUrl ? (
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox name="removeLogo" /> Remove the current logo
                    </label>
                  ) : null}
                </div>
                {admin ? (
                  <div>
                    <SubmitButton pendingText="Saving…">Save branding</SubmitButton>
                  </div>
                ) : (
                  <AdminOnlyNote />
                )}
              </fieldset>
            </ActionForm>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
