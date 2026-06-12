import { useContext } from "react";
import { AuthContext } from "./AuthContext";
import { useNavigate } from "react-router-dom";
import "./Footer.css";

export default function Footer() {
  const { currentUser, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const roleLabel = currentUser ? (currentUser.position || "ضيف") : "غير مسجل";
  const nameLabel = currentUser ? (currentUser.name || currentUser.email || "الاسم غير متوفر") : "ضيف";

  const handleHome = () => {
    const role = currentUser?.position?.toLowerCase() || "observer";
    if (role === "admin") navigate("/admin", { replace: true });
    else if (role === "teacher") navigate("/teacher", { replace: true });
    else if (role === "student") navigate("/student", { replace: true });
    else navigate("/observer", { replace: true });
  };
  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <footer className="footer-bar">
      <div className="footer-brand">
        <div className="footer-logo">
          <img src={require("../images/Yarmouk_University_logo.png")} alt="شعار جامعة اليرموك" />
        </div>
        <div>
          <p className="footer-title">جامعة اليرموك - نظام حضور الاختبارات</p>
          <p className="footer-subtitle">مراقبة سلسة وآمنة للحضور والاختبارات</p>
        </div>
      </div>

      <div className="footer-middle">
        <span className="role-pill">{nameLabel} • {roleLabel}</span>
        <p className="footer-copy">
          © {new Date().getFullYear()} Yarmouk University. جميع الحقوق محفوظة.
        </p>
      </div>

      <div className="footer-actions">
        {currentUser ? (
          <>
            <button className="ghost" onClick={handleHome}>عودة للوحة</button>
            <button className="primary" onClick={handleLogout}>تسجيل الخروج</button>
          </>
        ) : (
          <p className="footer-hint">سجّل الدخول للوصول إلى مساحتك.</p>
        )}
      </div>
    </footer>
  );
}
