import React, { useState, useContext } from "react";
import { useNavigate } from "react-router-dom";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { FaEye } from "react-icons/fa";
import { BiSolidHide } from "react-icons/bi";
import "./loginPage.css";
import yuLogo from "../images/Yarmouk_University_logo.png";
import { AuthContext } from "./AuthContext";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const navigate = useNavigate();
  const { login } = useContext(AuthContext);

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus("");
    setLoading(true);

    const eNorm = email.trim().toLowerCase();
    const pNorm = password.trim();
    if (!eNorm || !pNorm) {
      setStatus("يرجى تعبئة البريد وكلمة المرور");
      setLoading(false);
      return;
    }

    try {
      const profile = await login(eNorm, pNorm);
      if (!profile) throw new Error("login_failed");

      await addDoc(collection(db, "login_events"), {
        email: profile.email || eNorm,
        position: profile.position || "observer",
        ts: serverTimestamp(),
        ua: navigator.userAgent,
      });

      // ✅ توجيه حسب نوع المستخدم
      const role = String(profile.position || "").trim().toLowerCase();
      let dest = "/observer";
      if (role === "admin") dest = "/admin";
      else if (role === "teacher") dest = "/teacher";
      else if (role === "student") dest = "/student"; // ✅ الطالب إلى صفحة الطالب

      navigate(dest, { replace: true });
    } catch (err) {
      console.error(err);
      if (err?.code === "account_disabled" || err?.code === "auth/user-disabled") {
        setStatus("تم تعطيل حسابك. يرجى التواصل مع المشرف.");
      } else {
        setStatus("تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <form onSubmit={handleSubmit}>
        <div className="details-place">
          <img src={yuLogo} alt="YU Logo" />
          <h1>نظام مراقبة وحضور الطلبة</h1>
          <h3>تسجيل الدخول</h3>
        </div>

        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter Your Email"
          autoComplete="username"
          className="email-pass-input"
          required
        />

        <div className="password-input-wrapper pass-email">
          <input
            type={showPwd ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter Your password"
            autoComplete="current-password"
            required
            className="password-input email-pass-input"
          />

          <button
            type="button"
            className="eye-button"
            onClick={() => setShowPwd(!showPwd)}
            aria-label={showPwd ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
          >
            {showPwd ? <BiSolidHide /> : <FaEye />}
          </button>
        </div>

        <button type="submit" disabled={loading}>
          {loading ? "جارٍ التحقق..." : "تسجيل الدخول"}
        </button>

        <p style={{ marginTop: 10 }}>{status}</p>
      </form>
    </div>
  );
}
