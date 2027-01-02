import { Analytics, getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, Firestore, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import { mapEnvToRawFirebaseConfig, resolveFirebaseConfig } from './utils/firebaseConfig';

const localFallback = __LOCAL_FIREBASE_CONFIG__ || {};
const envConfig = mapEnvToRawFirebaseConfig(import.meta.env as unknown as Record<string, unknown>);
const hasCompleteLocal = Boolean(
  localFallback.apiKey && localFallback.projectId && localFallback.appId
);

const resolved = hasCompleteLocal
  ? resolveFirebaseConfig(localFallback, {})
  : resolveFirebaseConfig(localFallback, envConfig);

const firebaseConfig = {
  apiKey: resolved.apiKey,
  authDomain: resolved.authDomain,
  projectId: resolved.projectId,
  storageBucket: resolved.storageBucket,
  messagingSenderId: resolved.messagingSenderId,
  appId: resolved.appId,
  ...(resolved.measurementId ? { measurementId: resolved.measurementId } : {}),
};

const firestoreDatabaseId = resolved.firestoreDatabaseId;

export const missingFirebaseEnvVars: string[] = [
  ...(!firebaseConfig.apiKey ? ['VITE_FIREBASE_API_KEY'] : []),
  ...(!firebaseConfig.projectId ? ['VITE_FIREBASE_PROJECT_ID'] : []),
  ...(!firebaseConfig.appId ? ['VITE_FIREBASE_APP_ID'] : []),
];

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;
let analyticsInstance: Analytics | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  const targetDatabaseId =
    firestoreDatabaseId && firestoreDatabaseId !== '(default)'
      ? firestoreDatabaseId
      : undefined;
  dbInstance = initializeFirestore(
    app,
    { experimentalAutoDetectLongPolling: true },
    targetDatabaseId
  );
  authInstance = getAuth(app);
  googleProviderInstance = new GoogleAuthProvider();

  if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
    const activeApp = app;
    void isAnalyticsSupported()
      .then((supported) => {
        if (supported) {
          analyticsInstance = getAnalytics(activeApp);
        }
      })
      .catch(() => {
        // Ignore analytics initialization errors in restricted browsers/ad blockers
      });
  }
}

export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = googleProviderInstance;
export function getFirebaseAnalytics(): Analytics | null {
  return analyticsInstance;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let reachabilityPromise: Promise<boolean> | null = null;
let loggedUnavailableWarning = false;

export function ensureFirestoreReachable(): Promise<boolean> {
  if (!dbInstance) return Promise.resolve(false);
  if (reachabilityPromise) return reachabilityPromise;

  const activeDb = dbInstance;
  reachabilityPromise = (async () => {
    try {
      await getDocFromServer(doc(activeDb, 'test', 'connection'));
      return true;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code).toLowerCase()
          : '';
      // Default-deny Firestore rules return permission-denied / unauthenticated, confirming DB is reachable.
      if (code === 'permission-denied' || code === 'unauthenticated') {
        return true;
      }
      if (!loggedUnavailableWarning) {
        loggedUnavailableWarning = true;
        if (code === 'not-found') {
          console.warn('Firestore database is not provisioned or database ID is incorrect; continuing in local mode.');
        } else {
          console.warn('Firestore backend is currently unreachable; continuing in local mode.');
        }
      }
      return false;
    }
  })();

  return reachabilityPromise;
}

void ensureFirestoreReachable();
