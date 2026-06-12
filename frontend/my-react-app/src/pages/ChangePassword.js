import React, { useState } from "react";
import "./ChangeProfile.css";
import { auth } from "../firebase";
import { updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";

export default function ChangePassword() {
  const user = auth.currentUser;
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("");

    if (!user?.email) {
      setStatus("الرجاء تسجيل الدخول أولاً.");
      return;
    }
    if (!currentPwd || !newPwd || !confirmPwd) {
      setStatus("املأ جميع الحقول.");
      return;
    }
    if (newPwd !== confirmPwd) {
      setStatus("كلمتا المرور غير متطابقتين.");
      return;
    }
    if (newPwd.length < 6) {
      setStatus("الحد الأدنى 6 أحرف.");
      return;
    }

    try {
      setSaving(true);
      const cred = EmailAuthProvider.credential(user.email, currentPwd);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPwd);
      setStatus("تم تحديث كلمة المرور بنجاح.");
      setCurrentPwd(""); setNewPwd(""); setConfirmPwd("");
    } catch (err) {
      console.error(err);
      setStatus("تعذر تغيير كلمة المرور. تحقق من كلمة المرور الحالية وحاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="profile-change" dir="rtl">
      <div className="profile-card">
        <h2>تغيير كلمة المرور</h2>
        <p>أدخل كلمة المرور الحالية ثم الجديدة.</p>
        <form onSubmit={handleSubmit}>
          <label className="profile-label">
            كلمة المرور الحالية
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              minLength={6}
              required
            />
          </label>
          <label className="profile-label">
            كلمة المرور الجديدة
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              minLength={6}
              required
            />
          </label>
          <label className="profile-label">
            تأكيد كلمة المرور
            <input
              type="password"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              minLength={6}
              required
            />
          </label>
          <button type="submit" disabled={saving}>
            {saving ? "جاري التحديث..." : "تحديث كلمة المرور"}
          </button>
        </form>
        <p className="status-msg">{status}</p>
      </div>
    </div>
  );
}
