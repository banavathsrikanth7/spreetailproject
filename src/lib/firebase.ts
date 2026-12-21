import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

// Prefer VITE_FIREBASE_* env vars; fall back to the gitignored local firebase-applet-config.json
// using import.meta.glob so fresh checkouts without the local file still compile cleanly.
const localConfigModules = import.meta.glob<{
  default: Partial<FirebaseAppletConfig>;
}>('../../firebase-applet-config.json', { eager: true });
const localConfig: Partial<FirebaseAppletConfig> =
  Object.values(localConfigModules)[0]?.default ?? {};

function resolveConfigValue(
  envValue: string | undefined,
  fileValue: string | undefined,
): string {
  const trimmedEnv = envValue?.trim();
  if (trimmedEnv) {
    return trimmedEnv;
  }
  return fileValue?.trim() ?? '';
}

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_API_KEY,
    localConfig.apiKey,
  ),
  authDomain: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    localConfig.authDomain,
  ),
  projectId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_PROJECT_ID,
    localConfig.projectId,
  ),
  storageBucket: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    localConfig.storageBucket,
  ),
  messagingSenderId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    localConfig.messagingSenderId,
  ),
  appId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_APP_ID,
    localConfig.appId,
  ),
  firestoreDatabaseId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
    localConfig.firestoreDatabaseId,
  ),
  measurementId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
    localConfig.measurementId,
  ),
};

const requiredKeys: (keyof FirebaseAppletConfig)[] = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
  'firestoreDatabaseId',
];
const missingKeys = requiredKeys.filter((key) => !firebaseConfig[key]);
if (missingKeys.length > 0) {
  throw new Error(
    `Missing Firebase configuration (${missingKeys.join(', ')}). Set VITE_FIREBASE_* environment variables or provide a local firebase-applet-config.json.`,
  );
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
// CRITICAL: Explicitly pass firestoreDatabaseId from env or firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
