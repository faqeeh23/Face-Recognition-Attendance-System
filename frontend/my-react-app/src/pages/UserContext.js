// src/context/UserContext.js
import React, { createContext, useState } from "react";

// إنشاء Context
export const UserContext = createContext();

// مزود السياق
export const UserProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  });

  const login = (userData) => {
    localStorage.setItem("currentUser", JSON.stringify(userData));
    setUser(userData); // يحدث فوراً لجميع المكونات
  };

  const logout = () => {
    localStorage.removeItem("currentUser");
    setUser(null); // يحدث فوراً لجميع المكونات
  };

  const isLoggedIn = !!user;

  return (
    <UserContext.Provider value={{ user, isLoggedIn, login, logout }}>
      {children}
    </UserContext.Provider>
  );
};
