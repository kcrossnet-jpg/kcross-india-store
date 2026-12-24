export interface RawFirebaseConfigInput {
  apiKey?: unknown;
  authDomain?: unknown;
  projectId?: unknown;
  storageBucket?: unknown;
  messagingSenderId?: unknown;
  appId?: unknown;
  firestoreDatabaseId?: unknown;
  measurementId?: unknown;
}

export interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  measurementId: string;
}

const PLACEHOLDER_TOKENS = new Set([
  '0',
  'undefined',
  'null',
  'YOUR_FIREBASE_API_KEY',
  'YOUR_PROJECT_ID',
  'YOUR_FIREBASE_APP_ID',
  'YOUR_MESSAGING_SENDER_ID',
  'YOUR_FIRESTORE_DATABASE_ID',
  'YOUR_PROJECT_ID.firebaseapp.com',
  'YOUR_PROJECT_ID.firebasestorage.app',
  'myproject.firebaseapp.com',
  'myproject.appspot.com',
  'myproject.firebasestorage.app',
  'myproject',
  'remixed-project-id',
  'remixed-firestore-database-id',
]);

function normalizeStr(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || PLACEHOLDER_TOKENS.has(trimmed)) return '';
  if (/^YOUR_/i.test(trimmed)) return '';
  return trimmed;
}

export function cleanApiKey(val: unknown): string {
  const s = normalizeStr(val);
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(s) ? s : '';
}

export function cleanProjectId(val: unknown): string {
  const s = normalizeStr(val);
  return /^[a-z][a-z0-9-]{4,30}[a-z0-9]$/.test(s) ? s : '';
}

export function cleanDomain(val: unknown): string {
  const s = normalizeStr(val);
  if (!s || s.includes('://') || s.includes('/')) return '';
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s) ? s : '';
}

export function cleanSenderId(val: unknown): string {
  const s = normalizeStr(val);
  return /^\d{6,20}$/.test(s) ? s : '';
}

export function cleanAppId(val: unknown): string {
  const s = normalizeStr(val);
  return /^\d+:\d+:(web|android|ios):[0-9a-fA-F]+$/.test(s) ? s : '';
}

export function cleanMeasurementId(val: unknown): string {
  const s = normalizeStr(val);
  return /^(G|UA|AW|DC)-[0-9A-Za-z-]+$/.test(s) ? s : '';
}

export function cleanDatabaseId(val: unknown): string {
  const s = normalizeStr(val);
  if (!s || s.includes('://') || s.includes('/')) return '';
  return /^(\(default\)|[a-z][a-z0-9-]{2,62}[a-z0-9])$/.test(s) ? s : '';
}

export function mapEnvToRawFirebaseConfig(
  env: Record<string, unknown>
): RawFirebaseConfigInput {
  return {
    apiKey: cleanApiKey(env.VITE_FIREBASE_API_KEY) || cleanApiKey(env.VITE_API_KEY),
    authDomain:
      cleanDomain(env.VITE_FIREBASE_AUTH_DOMAIN) ||
      cleanDomain(env.VITE_AUTH_DOMAIN) ||
      cleanDomain(env.VITE_AUTHDOMAIN),
    projectId: cleanProjectId(env.VITE_FIREBASE_PROJECT_ID) || cleanProjectId(env.VITE_PROJECT_ID),
    storageBucket:
      cleanDomain(env.VITE_FIREBASE_STORAGE_BUCKET) || cleanDomain(env.VITE_STORAGE_BUCKET),
    messagingSenderId:
      cleanSenderId(env.VITE_FIREBASE_MESSAGING_SENDER_ID) ||
      cleanSenderId(env.VITE_MESSAGING_SENDER_ID),
    appId: cleanAppId(env.VITE_FIREBASE_APP_ID) || cleanAppId(env.VITE_APP_ID),
    firestoreDatabaseId:
      cleanDatabaseId(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID) ||
      cleanDatabaseId(env.VITE_FIRESTORE_DATABASE_ID),
    measurementId:
      cleanMeasurementId(env.VITE_FIREBASE_MEASUREMENT_ID) ||
      cleanMeasurementId(env.VITE_MEASUREMENT_ID),
  };
}

export function resolveFirebaseConfig(
  primary: RawFirebaseConfigInput,
  fallback: RawFirebaseConfigInput = {}
): ResolvedFirebaseConfig {
  const projectId = cleanProjectId(primary.projectId) || cleanProjectId(fallback.projectId);
  const apiKey = cleanApiKey(primary.apiKey) || cleanApiKey(fallback.apiKey);
  const authDomain =
    cleanDomain(primary.authDomain) ||
    cleanDomain(fallback.authDomain) ||
    (projectId ? `${projectId}.firebaseapp.com` : '');
  const storageBucket =
    cleanDomain(primary.storageBucket) ||
    cleanDomain(fallback.storageBucket) ||
    (projectId ? `${projectId}.firebasestorage.app` : '');
  const messagingSenderId =
    cleanSenderId(primary.messagingSenderId) || cleanSenderId(fallback.messagingSenderId);
  const appId = cleanAppId(primary.appId) || cleanAppId(fallback.appId);
  const measurementId =
    cleanMeasurementId(primary.measurementId) || cleanMeasurementId(fallback.measurementId);

  const primaryProjectId = cleanProjectId(primary.projectId);
  const fallbackProjectId = cleanProjectId(fallback.projectId);
  const primaryDb = cleanDatabaseId(primary.firestoreDatabaseId);
  const fallbackDb = cleanDatabaseId(fallback.firestoreDatabaseId);
  const ignoreCorruptedPrimaryDb = Boolean(
    primaryDb &&
      ((!primaryProjectId && fallbackProjectId) ||
        (fallbackDb && primaryDb === projectId && fallbackDb !== projectId))
  );
  const firestoreDatabaseId = ignoreCorruptedPrimaryDb
    ? fallbackDb
    : primaryDb || fallbackDb;

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    firestoreDatabaseId,
    measurementId,
  };
}

export function isFirestoreConnectivityError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message)
        : String(error ?? '');

  if (code === 'permission-denied' || code === 'unauthenticated' || code === 'invalid-argument') {
    return false;
  }

  if (code === 'unavailable' || code === 'not-found' || code === 'failed-precondition') {
    return true;
  }

  return /client is offline|could not reach cloud firestore|database .* does not exist|firestore .* not found/i.test(
    message
  );
}

