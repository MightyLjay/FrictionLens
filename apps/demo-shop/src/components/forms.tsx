'use client';

import { useActionState, type InputHTMLAttributes } from 'react';
import { logIn, saveShipping, sendContactMessage, signUp, submitPayment, type FormState } from '@/lib/actions';

const EMPTY: FormState = {};

type TextFieldProps = { name: string; label: string; error?: string; hint?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'name' | 'id'>;

function TextField({ name, label, error, hint, ...rest }: TextFieldProps) {
  const id = `f-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint ? (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
      <input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...rest} />
      {error ? (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return state.ok ? (
    <p role="status" className="notice">
      {state.message}
    </p>
  ) : (
    <p role="alert" className="form-alert">
      {state.message}
    </p>
  );
}

export function ShippingForm({ initial, countries }: { initial: Record<string, string>; countries: readonly string[] }) {
  const [state, action, pending] = useActionState(saveShipping, EMPTY);
  const v = { ...initial, ...state.values };
  const e = state.errors ?? {};
  return (
    <form action={action} noValidate className="form">
      <FormMessage state={state} />
      <TextField name="fullName" label="Full name" autoComplete="name" defaultValue={v.fullName} error={e.fullName} />
      <TextField name="email" label="Email (for your receipt)" type="email" autoComplete="email" defaultValue={v.email} error={e.email} />
      <TextField name="address" label="Street address" autoComplete="street-address" defaultValue={v.address} error={e.address} />
      <div className="field-row">
        <TextField name="city" label="Town or city" autoComplete="address-level2" defaultValue={v.city} error={e.city} />
        <TextField name="postalCode" label="ZIP or postal code" autoComplete="postal-code" defaultValue={v.postalCode} error={e.postalCode} />
      </div>
      <div className="field">
        <label htmlFor="f-country">Country</label>
        <select id="f-country" name="country" autoComplete="country-name" defaultValue={v.country || 'United States'} aria-invalid={e.country ? true : undefined}>
          {countries.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {e.country ? <p className="field-error">{e.country}</p> : null}
      </div>
      <fieldset className="field">
        <legend>Delivery</legend>
        <div className="radio">
          <input type="radio" id="m-standard" name="method" value="standard" defaultChecked={v.method !== 'express'} />
          <label htmlFor="m-standard">Standard, 4–6 business days ($6.00, free over $75)</label>
        </div>
        <div className="radio">
          <input type="radio" id="m-express" name="method" value="express" defaultChecked={v.method === 'express'} />
          <label htmlFor="m-express">Express, 1–2 business days ($14.00)</label>
        </div>
      </fieldset>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving…' : 'Continue to review'}
      </button>
    </form>
  );
}

export function SignupForm({ rules, rulesUpFront }: { rules: string; rulesUpFront: boolean }) {
  const [state, action, pending] = useActionState(signUp, EMPTY);
  const showRules = rulesUpFront || !!state.showRules;
  const e = state.errors ?? {};
  return (
    <form action={action} noValidate className="form">
      <FormMessage state={state} />
      <TextField name="firstName" label="First name" autoComplete="given-name" defaultValue={state.values?.firstName} error={e.firstName} />
      <TextField name="email" label="Email" type="email" autoComplete="email" defaultValue={state.values?.email} error={e.email} />
      <TextField name="password" label="Password" type="password" autoComplete="new-password" hint={showRules ? rules : undefined} error={e.password} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState(logIn, EMPTY);
  return (
    <form action={action} noValidate className="form">
      <FormMessage state={state} />
      <TextField name="email" label="Email" type="email" autoComplete="email" defaultValue={state.values?.email} />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}

export function PaymentForm({ amount }: { amount: string }) {
  const [state, action, pending] = useActionState(submitPayment, EMPTY);
  return (
    <form action={action} noValidate className="form">
      <FormMessage state={state} />
      <TextField name="cardNumber" label="Card number" autoComplete="cc-number" inputMode="numeric" placeholder="1234 1234 1234 1234" />
      <div className="field-row">
        <TextField name="expiry" label="Expiry date (MM/YY)" autoComplete="cc-exp" placeholder="MM/YY" />
        <TextField name="cvc" label="Security code (CVC)" autoComplete="cc-csc" inputMode="numeric" />
      </div>
      <TextField name="nameOnCard" label="Name on card" autoComplete="cc-name" />
      <button type="submit" className="btn btn-primary" disabled={pending || !!state.ok}>
        {state.ok ? 'Done' : `Pay ${amount}`}
      </button>
    </form>
  );
}

export function ContactForm() {
  const [state, action, pending] = useActionState(sendContactMessage, EMPTY);
  const e = state.errors ?? {};
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form action={action} noValidate className="form">
      <TextField name="name" label="Your name" autoComplete="name" defaultValue={state.values?.name} error={e.name} />
      <TextField name="email" label="Email" type="email" autoComplete="email" defaultValue={state.values?.email} error={e.email} />
      <div className="field">
        <label htmlFor="f-message">How can we help?</label>
        <textarea id="f-message" name="message" rows={5} defaultValue={state.values?.message} aria-invalid={e.message ? true : undefined} />
        {e.message ? <p className="field-error">{e.message}</p> : null}
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
