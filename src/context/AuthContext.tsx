import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, extractFriendlyError, googleProvider } from '../lib/firebase';
import { checkIsAdmin, ensureUserProfile } from '../lib/db';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      try {
        const [ensured, adminOk] = await Promise.all([
          ensureUserProfile(firebaseUser),
          checkIsAdmin(),
        ]);
        setProfile(ensured);
        setIsAdmin(adminOk);
      } catch (err) {
        setAuthError(extractFriendlyError(err, 'Could not initialize your player account.'));
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Live balance sync for signed-in user profile
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const ref = doc(db, 'users', uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => {
        console.error('Profile listener error:', err);
      }
    );
    return unsub;
  }, [authReady, uid]);

  async function signInWithGoogle() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(extractFriendlyError(err, 'Sign-in failed. Please try again.'));
    } finally {
      setSigningIn(false);
    }
  }

  async function logout() {
    try {
      await signOut(auth);
      setProfile(null);
      setIsAdmin(false);
    } catch (err) {
      setAuthError(extractFriendlyError(err, 'Could not sign out.'));
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        logout,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
