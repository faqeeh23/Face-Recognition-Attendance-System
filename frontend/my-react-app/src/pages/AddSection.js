import React, { useEffect, useMemo, useState, useContext } from "react";
import { collection, getDocs, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import "./AddSection.css";
import { AuthContext } from "./AuthContext";

export default function AddSection() {
  const { currentUser } = useContext(AuthContext);
  const isTeacher = (currentUser?.position || "").toLowerCase() === "teacher";
  const assignedCodes = useMemo(() => {
    const list = Array.isArray(currentUser?.assignedSubjectCodes)
      ? currentUser.assignedSubjectCodes
      : [];
    return list
      .map((c) => String(c || "").trim())
      .filter(Boolean);
  }, [currentUser]);
  const allowedSet = useMemo(() => new Set(assignedCodes), [assignedCodes]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ code: "", section: "" });
  const [status, setStatus] = useState({ type: "", msg: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, "subjects"));
        let list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        if (isTeacher && assignedCodes.length > 0) {
          list = list.filter((s) => allowedSet.has(String(s.code || "")));
        }
        setSubjects(list);
      } catch (err) {
        console.error(err);
        setStatus({ type: "err", msg: "فشل تحميل المواد" });
      }
    })();
  }, [isTeacher, assignedCodes, allowedSet]);

  const baseSubjects = useMemo(() => {
    const map = new Map();
    subjects.forEach((s) => {
      const code = String(s.code || "").trim();
      if (!code || map.has(code)) return;
      map.set(code, {
        code,
        name: s.name || "",
        department: s.department || "",
      });
    });
    return Array.from(map.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
  }, [subjects]);

  const existingSections = useMemo(() => {
    if (!form.code) return [];
    return subjects
      .filter((s) => String(s.code || "").trim() === form.code)
      .map((s) => String(s.section || "").trim())
      .filter(Boolean)
      .sort();
  }, [subjects, form.code]);

  const selectedSubject = baseSubjects.find((s) => s.code === form.code);

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((p) => ({ ...p, [name]: value }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus({ type: "", msg: "" });
    const code = form.code.trim();
    const section = form.section.trim();
    if (!code || !section) {
      setStatus({ type: "warn", msg: "أكمل كل الحقول المطلوبة" });
      return;
    }
    if (existingSections.includes(section)) {
      setStatus({ type: "warn", msg: "هذه الشعبة موجودة بالفعل لهذه المادة" });
      return;
    }
    try {
      setSaving(true);
      await addDoc(collection(db, "subjects"), {
        code,
        name: selectedSubject?.name || "",
        department: selectedSubject?.department || "",
        section,
        createdAt: serverTimestamp(),
      });
      setStatus({ type: "ok", msg: "تم فتح الشعبة الجديدة بنجاح" });
      setForm({ code, section: "" });
    } catch (err) {
      console.error(err);
      setStatus({ type: "err", msg: "فشل الحفظ: " + err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="add-section-page" dir="rtl">
      <section className="add-section-card">
        <header>
          <h2>فتح شعبة جديدة</h2>
          <p>
            اختر مادة موجودة ثم أدخل رقم الشعبة الجديد. سيتم إنشاء سجل جديد
            للمادة مع نفس المعلومات السابقة.
          </p>
        </header>

        <form onSubmit={submit} className="add-section-form">
          <label className="field">
            <span>المادة</span>
            <select name="code" value={form.code} onChange={onChange}>
              <option value="">— اختر المادة —</option>
              {baseSubjects.map((sub) => (
                <option key={sub.code} value={sub.code}>
                  {sub.code} — {sub.name || "بدون اسم"}
                </option>
              ))}
            </select>
          </label>

          {selectedSubject && (
            <div className="subject-info">
              <div>
                <span className="label">الاسم:</span>
                <strong>{selectedSubject.name || "-"}</strong>
              </div>
              <div>
                <span className="label">القسم:</span>
                <strong>{selectedSubject.department || "-"}</strong>
              </div>
              <div>
                <span className="label">الشعب الحالية:</span>
                <div className="chips">
                  {existingSections.length === 0 ? (
                    <span className="chip muted">لا توجد شعب</span>
                  ) : (
                    existingSections.map((sec) => (
                      <span key={sec} className="chip">
                        {sec}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          <label className="field">
            <span>رقم الشعبة الجديدة</span>
            <input
              name="section"
              value={form.section}
              onChange={onChange}
              placeholder="مثال: 2 أو 04"
            />
          </label>

          <button type="submit" disabled={saving || !form.code}>
            {saving ? "جارٍ الحفظ…" : "حفظ الشعبة"}
          </button>

          {status.msg && (
            <div className={`status ${status.type || ""}`}>{status.msg}</div>
          )}
        </form>
      </section>
    </div>
  );
}
