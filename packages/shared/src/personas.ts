// The six built-in personas (seeded with organizationId = null).
import type { InputMode, NetworkProfile } from './enums';

export interface DeviceProfile {
  label: string;
  viewport: { width: number; height: number };
  userAgent: string;
  isMobile: boolean;
  hasTouch: boolean;
  deviceScaleFactor: number;
}

export interface PersonaDefinition {
  slug: string;
  name: string;
  age: number;
  summary: string;
  techConfidence: number;
  patience: number;
  deviceProfile: DeviceProfile;
  network: NetworkProfile;
  cpuSlowdown: number;
  locale: string;
  timezone: string;
  zoomPercent: number;
  inputMode: InputMode;
  traits: string[];
  /** Short line for cards in the UI. */
  tagline: string;
  avatarColor: string;
}

/** Appended to every user agent so site owners can identify and allowlist the tester. */
export const BOT_UA_SUFFIX = 'FrictionLensBot/1.0 (+https://frictionlens.app/bot)';

export const USER_AGENTS = {
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; moto g play) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
};

export const DEVICE_PRESETS: Record<string, DeviceProfile> = {
  'desktop-1366': {
    label: 'Desktop 1366×768',
    viewport: { width: 1366, height: 768 },
    userAgent: USER_AGENTS.desktopChrome,
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  },
  'desktop-1440': {
    label: 'Desktop 1440×900',
    viewport: { width: 1440, height: 900 },
    userAgent: USER_AGENTS.desktopChrome,
    isMobile: false,
    hasTouch: false,
    deviceScaleFactor: 1,
  },
  'android-360': {
    label: 'Budget Android phone 360×800',
    viewport: { width: 360, height: 800 },
    userAgent: USER_AGENTS.androidChrome,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
  'iphone-390': {
    label: 'iPhone 390×844',
    viewport: { width: 390, height: 844 },
    userAgent: USER_AGENTS.iphoneSafari,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  },
};

export const BUILT_IN_PERSONAS: PersonaDefinition[] = [
  {
    slug: 'margaret',
    name: 'Margaret',
    age: 72,
    summary:
      'A retired teacher with low vision who shops online for gifts for her grandchildren. She reads slowly and carefully, and she will not click anything she does not understand.',
    techConfidence: 1,
    patience: 30,
    deviceProfile: DEVICE_PRESETS['desktop-1366']!,
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'en-US',
    timezone: 'America/Chicago',
    zoomPercent: 175,
    inputMode: 'MOUSE',
    traits: ['Low vision', 'Reads slowly', 'Avoids icons without labels', 'Distrusts pop-ups'],
    tagline: '72, retired teacher with low vision',
    avatarColor: '#7c3aed',
  },
  {
    slug: 'kenji',
    name: 'Kenji',
    age: 34,
    summary:
      'A software tester in Osaka whose first language is Japanese. He reads English well but literally, and idioms, slang and jokes in buttons or headings confuse him.',
    techConfidence: 4,
    patience: 25,
    deviceProfile: DEVICE_PRESETS['desktop-1440']!,
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'ja-JP',
    timezone: 'Asia/Tokyo',
    zoomPercent: 100,
    inputMode: 'MOUSE',
    traits: ['Non-native English speaker', 'Reads literally', 'Confused by idioms and slang', 'Looks for language and currency options'],
    tagline: '34, non-native English speaker',
    avatarColor: '#0891b2',
  },
  {
    slug: 'priya',
    name: 'Priya',
    age: 27,
    summary:
      'A nursing student who shops on an old, budget Android phone over a slow mobile connection, usually one-handed on the bus. Slow pages make her give up quickly.',
    techConfidence: 3,
    patience: 15,
    deviceProfile: DEVICE_PRESETS['android-360']!,
    network: 'SLOW_3G',
    cpuSlowdown: 4,
    locale: 'en-IN',
    timezone: 'Asia/Kolkata',
    zoomPercent: 100,
    inputMode: 'TOUCH',
    traits: ['Impatient with slow loads', 'Touch only', 'Often one-handed', 'Budget phone'],
    tagline: '27, budget phone on slow 3G',
    avatarColor: '#db2777',
  },
  {
    slug: 'alex',
    name: 'Alex',
    age: 41,
    summary:
      'A developer with a repetitive strain injury who cannot use a mouse. Alex moves through pages only with the keyboard and must be able to see where the keyboard focus is.',
    techConfidence: 5,
    patience: 30,
    deviceProfile: DEVICE_PRESETS['desktop-1440']!,
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'en-US',
    timezone: 'America/Los_Angeles',
    zoomPercent: 100,
    inputMode: 'KEYBOARD_ONLY',
    traits: ['Uses only Tab, Shift+Tab, Enter and arrow keys', 'Needs a visible focus outline', 'Keyboard only'],
    tagline: '41, keyboard-only user',
    avatarColor: '#ea580c',
  },
  {
    slug: 'sam',
    name: 'Sam',
    age: 38,
    summary:
      'A busy project manager who shops on an iPhone between meetings. Sam skims, checks price, shipping, returns and reviews before committing, and leaves at the first surprise fee.',
    techConfidence: 4,
    patience: 12,
    deviceProfile: DEVICE_PRESETS['iphone-390']!,
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'en-US',
    timezone: 'America/New_York',
    zoomPercent: 100,
    inputMode: 'TOUCH',
    traits: ['Skims', 'Checks price, shipping, returns and reviews first', 'Leaves on surprise fees', 'Skeptical'],
    tagline: '38, busy and skeptical shopper',
    avatarColor: '#16a34a',
  },
  {
    slug: 'jordan',
    name: 'Jordan',
    age: 29,
    summary:
      'A first-time visitor with no special needs who uses websites every day. Jordan is the comparison baseline: if Jordan struggles, everyone does.',
    techConfidence: 3,
    patience: 25,
    deviceProfile: DEVICE_PRESETS['desktop-1440']!,
    network: 'FAST_4G',
    cpuSlowdown: 1,
    locale: 'en-US',
    timezone: 'America/New_York',
    zoomPercent: 100,
    inputMode: 'MOUSE',
    traits: ['Average user', 'No special needs', 'Comparison baseline'],
    tagline: '29, first-time visitor',
    avatarColor: '#2563eb',
  },
];

export function builtInPersona(slug: string): PersonaDefinition | undefined {
  return BUILT_IN_PERSONAS.find((p) => p.slug === slug);
}

export const ONBOARDING_PERSONA_SLUGS = ['jordan', 'margaret', 'priya', 'sam'];

export const NETWORK_LABELS: Record<NetworkProfile, string> = {
  NONE: 'No throttling',
  FAST_4G: 'Fast 4G',
  SLOW_3G: 'Slow 3G',
};

/** Throttling applied through the Chrome DevTools Protocol. */
export const NETWORK_CONDITIONS: Record<
  NetworkProfile,
  { downloadKbps: number; uploadKbps: number; latencyMs: number } | null
> = {
  NONE: null,
  FAST_4G: { downloadKbps: 9_000, uploadKbps: 9_000, latencyMs: 85 },
  SLOW_3G: { downloadKbps: 400, uploadKbps: 400, latencyMs: 400 },
};

export const INPUT_MODE_LABELS: Record<InputMode, string> = {
  MOUSE: 'Mouse and keyboard',
  KEYBOARD_ONLY: 'Keyboard only',
  TOUCH: 'Touch screen',
};

export function describeInputMode(mode: InputMode): string {
  switch (mode) {
    case 'KEYBOARD_ONLY':
      return 'You can only use the keyboard: Tab, Shift+Tab, Enter, Space and the arrow keys. You cannot click. You must be able to see where the keyboard focus is on the screen.';
    case 'TOUCH':
      return 'You use a touch screen with your thumb. There is no mouse and no hover.';
    default:
      return 'You use a mouse and keyboard.';
  }
}

export function describeDevice(p: { deviceProfile: DeviceProfile; zoomPercent: number }): string {
  const d = p.deviceProfile;
  const zoom = p.zoomPercent !== 100 ? `, browser zoomed to ${p.zoomPercent}%` : '';
  return `${d.label}${zoom}`;
}
