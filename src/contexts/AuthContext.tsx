import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { SCHEMA_LIMITS, type UserProfile } from '../types/database';

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeProfileFields(firebaseUser: User) {
  const displayName = (
    firebaseUser.displayName ||
    firebaseUser.email?.split('@')[0] ||
    'مستخدم'
  )
    .trim()
    .slice(0, SCHEMA_LIMITS.USER_NAME_MAX);
  const email = (firebaseUser.email || '')
    .trim()
    .slice(0, SCHEMA_LIMITS.USER_EMAIL_MAX);
  const photoURL = firebaseUser.photoURL
    ? firebaseUser.photoURL.trim().slice(0, SCHEMA_LIMITS.USER_PHOTO_MAX)
    : undefined;

  return { displayName, email, photoURL };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      const profilePath = `users/${firebaseUser.uid}`;
      const profileRef = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(profileRef);
        const { displayName, email, photoURL } =
          sanitizeProfileFields(firebaseUser);

        if (!snap.exists()) {
          if (email && firebaseUser.emailVerified) {
            const payload: Record<string, unknown> = {
              uid: firebaseUser.uid,
              displayName,
              email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (photoURL) {
              payload.photoURL = photoURL;
            }
            try {
              await setDoc(profileRef, payload);
            } catch (writeErr) {
              handleFirestoreError(writeErr, OperationType.CREATE, profilePath);
            }
          }
          setUserProfile({
            uid: firebaseUser.uid,
            displayName,
            email,
            photoURL,
            createdAt: null,
            updatedAt: null,
          });
        } else {
          const existing = snap.data() as UserProfile;
          const needsSync =
            existing.displayName !== displayName ||
            (photoURL && existing.photoURL !== photoURL);
          if (needsSync && firebaseUser.emailVerified) {
            const updatePayload: Record<string, unknown> = {
              displayName,
              email,
              updatedAt: serverTimestamp(),
            };
            if (photoURL) {
              updatePayload.photoURL = photoURL;
            }
            try {
              await updateDoc(profileRef, updatePayload);
            } catch (updateErr) {
              handleFirestoreError(updateErr, OperationType.UPDATE, profilePath);
            }
          }
          setUserProfile({
            ...existing,
            displayName,
            email,
            photoURL: photoURL || existing.photoURL,
          });
        }
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes('operationType')
        ) {
          setAuthError('تعذر الوصول إلى ملف الحساب في قاعدة البيانات.');
        } else {
          try {
            handleFirestoreError(err, OperationType.GET, profilePath);
          } catch {
            setAuthError('تعذر تحميل بيانات الحساب من Firestore.');
          }
        }
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'تم حظر النافذة المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.'
        );
      } else {
        setAuthError('حدث خطأ أثناء تسجيل الدخول عبر Google. حاول مرة أخرى.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
