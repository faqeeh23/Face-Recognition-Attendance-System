// src/pages/AuthContext.js
import { createContext, useEffect, useState, useCallback } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { auth, db } from "../firebase";

export const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Helper to hydrate role/name from Firestore after Firebase auth succeeds
  const loadProfile = useCallback(async (fbUser) => {
    if (!fbUser) return null;
    const safeEmail = String(fbUser.email || "").trim().toLowerCase();
    let roleClaim = "";
    try {
      const token = await fbUser.getIdTokenResult?.();
      if (token?.claims?.role) {
        roleClaim = String(token.claims.role || "").trim().toLowerCase();
      }
    } catch (err) {
      console.warn("Failed to read token claims", err);
    }

    try {
      let data = {};
      const snap = await getDoc(doc(db, "users", fbUser.uid));
      if (snap.exists()) {
        data = snap.data() || {};
      } else if (safeEmail) {
        const q = query(
          collection(db, "users"),
          where("email", "==", safeEmail),
          limit(1)
        );
        const byEmail = await getDocs(q);
        if (!byEmail.empty) data = byEmail.docs[0].data() || {};
      }

      const assignedSubjectCodes = Array.isArray(data.assignedSubjectCodes)
        ? data.assignedSubjectCodes
            .map((code) => String(code || "").trim())
            .filter(Boolean)
        : [];
      const profile = {
        uid: fbUser.uid,
        email: safeEmail || fbUser.email || "",
        name: data.name || fbUser.displayName || fbUser.email || "User",
        position: String(data.position || data.role || roleClaim || "observer")
          .trim()
          .toLowerCase(),
        active: data.active !== false,
        assignedSubjectCodes,
      };
      localStorage.setItem("currentUser", JSON.stringify(profile)); // Keep legacy consumers working
      return profile;
    } catch (err) {
      console.error("Failed to load profile", err);
      return {
        uid: fbUser.uid,
        email: safeEmail || fbUser.email || "",
        name: fbUser.email || "User",
        position: roleClaim || "observer",
        active: true,
        assignedSubjectCodes: [],
      };
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        localStorage.removeItem("currentUser");
        setCurrentUser(null);
        setLoading(false);
        return;
      }
      const profile = await loadProfile(fbUser);
      if (profile && profile.active === false) {
        await signOut(auth);
        localStorage.removeItem("currentUser");
        setCurrentUser(null);
        setLoading(false);
        return;
      }
      setCurrentUser(profile);
      setLoading(false);
    });
    return () => unsub();
  }, [loadProfile]);

  const login = useCallback(async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password.trim());
    const profile = await loadProfile(cred.user);
    if (profile && profile.active === false) {
      await signOut(auth);
      localStorage.removeItem("currentUser");
      const err = new Error("account_disabled");
      err.code = "account_disabled";
      throw err;
    }
    setCurrentUser(profile);
    return profile;
  }, [loadProfile]);

  const logout = useCallback(async () => {
    await signOut(auth);
    localStorage.removeItem("currentUser");
    setCurrentUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
