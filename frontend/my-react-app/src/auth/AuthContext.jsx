import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { auth, db } from "../firebase";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut } from "firebase/auth";
import { doc, getDoc, collection, query, where, limit, getDocs } from "firebase/firestore";

const AuthContext = createContext({
  user: null,
  role: null,
  loading: true,
  signIn: async (_e, _p) => {},
  signOut: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          let r = null;
          // 1) Try custom claims first (set via admin script)
          try {
            const tok = await u.getIdTokenResult(true);
            if (tok?.claims?.role) r = String(tok.claims.role).toLowerCase();
          } catch {}

          // 2) Fallback to users/{uid}
          const snap = await getDoc(doc(db, "users", u.uid));
          if (snap.exists()) {
            r = (snap.data()?.position || snap.data()?.role || null);
          } else if (u.email) {
            try {
              const q = query(collection(db, "users"), where("email", "==", u.email.toLowerCase()), limit(1));
              const byEmail = await getDocs(q);
              if (!byEmail.empty) r = (byEmail.docs[0].data()?.position || byEmail.docs[0].data()?.role || null);
            } catch {}
          }
          setRole(r ? String(r).toLowerCase() : null);
        } catch {
          setRole(null);
        }
      } else {
        setRole(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const signIn = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password.trim());
    return cred.user;
  };
  const signOut = async () => fbSignOut(auth);

  const value = useMemo(() => ({ user, role, loading, signIn, signOut }), [user, role, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? children : null;
}

export function RequireRole({ role: required, children }) {
  const { user, role, loading } = useAuth();
  if (loading) return null;
  if (!user) return null;
  if (!required) return children;
  return role === required ? children : null;
}
