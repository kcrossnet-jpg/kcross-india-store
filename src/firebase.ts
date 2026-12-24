import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, Firestore, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import { mapEnvToRawFirebaseConfig, resolveFirebaseConfig } from './utils/firebaseConfig';

const localFallback = __LOCAL_FIREBASE_CONFIG__ || {};

const resolved = resolveFirebaseConfig(
  localFallback,
  mapEnvToRawFirebaseConfig(import.meta.env as unknown as Record<string, unknown>)
);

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
}

export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = googleProviderInstance;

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

async function testConnection() {
  if (!dbInstance) return;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    // Default-deny Firestore rules return permission-denied / unauthenticated, confirming DB is reachable.
    if (code === 'permission-denied' || code === 'unauthenticated' || code === 'unavailable') {
      return;
    }
    if (code === 'not-found') {
      console.error('Please check your Firebase Firestore database ID.');
    }
  }
}

void testConnection();
