import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import blueprint from '../../firebase-blueprint.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_ADMIN_EMAILS = [
  'yonasdesalegntak@gmail.com',
  'yonasdesalegntak00@gmail.com',
] as const;

export function isFirebaseAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return FIREBASE_ADMIN_EMAILS.includes(email.toLowerCase() as (typeof FIREBASE_ADMIN_EMAILS)[number]);
}

const depositProps = blueprint.entities.DepositRequest.properties;

export const DEPOSIT_BLUEPRINT_LIMITS = {
  userIdPattern: new RegExp(depositProps.userId.pattern),
  userIdMaxLength: depositProps.userId.maxLength,
  userEmailMaxLength: depositProps.userEmail.maxLength,
  methodEnum: depositProps.method.enum as ReadonlyArray<'cbe' | 'telebirr' | 'boa' | 'awash'>,
  methodLabelMaxLength: depositProps.methodLabel.maxLength,
  accountNumberMaxLength: depositProps.accountNumber.maxLength,
  selectedAccountMaxLength: depositProps.selectedAccount.maxLength,
  receiptFileNameMaxLength: depositProps.receiptFileName.maxLength,
  receiptFileTypeMaxLength: depositProps.receiptFileType.maxLength,
  adminNoteMaxLength: depositProps.adminNote.maxLength,
  maxReceiptBytes: 20 * 1024 * 1024, // 20 MB
  allowedReceiptMimeTypes: ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'] as const,
};

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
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

export async function signInWithGoogleForDeposits(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type FirebaseUser };
