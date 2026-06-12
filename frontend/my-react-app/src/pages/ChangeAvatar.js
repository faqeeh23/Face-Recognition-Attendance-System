import React, { useState, useContext } from "react";
import "./ChangeProfile.css";
import { storage, db } from "../firebase";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { doc, setDoc } from "firebase/firestore";
import { AuthContext } from "./AuthContext";

export default function ChangeAvatar() {
  const { currentUser } = useContext(AuthContext);
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus("");
    if (!currentUser?.uid) {
      setStatus("يجب تسجيل الدخول قبل تغيير الصورة.");
      return;
    }
    if (!file) {
      setStatus("اختر صورة (PNG أو JPG).");
      return;
    }
    const mime = String(file.type || "").toLowerCase();
    const isImg = mime.startsWith("image/");
    const okExt = mime.endsWith("png") || mime.endsWith("jpg") || mime.endsWith("jpeg");
    if (!isImg || !okExt) {
      setStatus("الملف يجب أن يكون صورة PNG أو JPG.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setStatus("حجم الصورة يجب أن لا يتجاوز 2MB.");
      return;
    }

    try {
      setUploading(true);
      const ext = file.name.split(".").pop() || "png";
      const key = `avatars/${currentUser.uid}.${ext}`;
      const storageRef = ref(storage, key);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);
      await setDoc(doc(db, "users", currentUser.uid), { avatarUrl: url }, { merge: true });
      setStatus("تم تحديث الصورة بنجاح.");
    } catch (err) {
      console.error(err);
      setStatus("تعذر حفظ الصورة، حاول مجدداً.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="profile-change" dir="rtl">
      <div className="profile-card">
        <h2>تغيير الصورة الشخصية</h2>
        <p>اختر صورة جديدة (PNG/JPG) بحد أقصى 2MB.</p>
        <form onSubmit={handleSubmit}>
          <label className="profile-label">
            اختر الصورة
            <input type="file" accept="image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          <button type="submit" disabled={uploading}>{uploading ? "جار الرفع..." : "حفظ الصورة"}</button>
        </form>
        <p className="hint">بعد الحفظ ستظهر الصورة الجديدة في ملفك الشخصي خلال لحظات.</p>
        <p className="status-msg">{status}</p>
      </div>
    </div>
  );
}
