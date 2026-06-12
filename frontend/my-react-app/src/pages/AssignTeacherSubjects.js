import React, { useEffect, useMemo, useState } from "react";
import "./AssignTeacherSubjects.css";
import { db } from "../firebase";
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  query,
  where,
} from "firebase/firestore";

export default function AssignTeacherSubjects() {
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [teacherSnap, subjectsSnap] = await Promise.all([
          getDocs(
            query(collection(db, "users"), where("position", "==", "teacher"))
          ),
          getDocs(collection(db, "subjects")),
        ]);
        const teacherList = teacherSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) =>
            String(a.name || a.email || "").localeCompare(
              String(b.name || b.email || ""),
              "ar"
            )
          );
        setTeachers(teacherList);

        const subjectsList = subjectsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        setSubjects(subjectsList);
      } catch (err) {
        console.error(err);
        setStatus("❌ فشل تحميل البيانات");
      }
    })();
  }, []);

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  const filteredTeachers = useMemo(() => {
    if (!teacherSearch.trim()) return teachers;
    const q = teacherSearch.trim();
    return teachers.filter(
      (t) =>
        String(t.name || "").includes(q) ||
        String(t.email || "").includes(q) ||
        String(t.department || "").includes(q)
    );
  }, [teachers, teacherSearch]);

  const filteredSubjects = useMemo(() => {
    if (!subjectSearch.trim()) return subjects;
    const q = subjectSearch.trim().toLowerCase();
    return subjects.filter(
      (s) =>
        String(s.code || "").toLowerCase().includes(q) ||
        String(s.name || "").toLowerCase().includes(q)
    );
  }, [subjects, subjectSearch]);

  const handleTeacherSelect = (id) => {
    setSelectedTeacherId(id);
    const teacher = teachers.find((t) => t.id === id);
    const existing = Array.isArray(teacher?.assignedSubjectCodes)
      ? teacher.assignedSubjectCodes.map((code) => String(code || "").trim())
      : [];
    setSelectedCodes(existing);
    setStatus("");
  };

  const toggleCode = (code) => {
    setSelectedCodes((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : [...prev, code]
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("");
    if (!selectedTeacher) {
      setStatus("اختر المعلّم أولاً");
      return;
    }
    try {
      setSaving(true);
      const teacherRef = doc(db, "users", selectedTeacher.id);
      await updateDoc(teacherRef, {
        assignedSubjectCodes: selectedCodes,
      });
      setTeachers((prev) =>
        prev.map((t) =>
          t.id === selectedTeacher.id
            ? { ...t, assignedSubjectCodes: selectedCodes }
            : t
        )
      );
      setStatus("✅ تم تحديث التكليفات بنجاح");
    } catch (err) {
      console.error(err);
      setStatus("❌ فشل حفظ التغييرات");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="assign-teacher-page" dir="rtl">
      <header className="assign-teacher-header">
        <div>
          <p className="eyebrow">قسم الإدارة</p>
          <h1>تكليف المعلمين بالمواد</h1>
          <p className="muted">اختر أحد أعضاء الهيئة التدريسية ثم حدّد المواد التي سيتولاها.</p>
        </div>
        <div className="search-box">
          <label>بحث عن معلم</label>
          <input
            type="search"
            placeholder="اكتب الاسم أو البريد…"
            value={teacherSearch}
            onChange={(e) => setTeacherSearch(e.target.value)}
          />
        </div>
      </header>

      <section className="assign-teacher-card">
        <form onSubmit={submit} className="assign-teacher-form">
          <div className="field-group">
            <label>اختر المعلم</label>
            <select
              value={selectedTeacherId}
              onChange={(e) => handleTeacherSelect(e.target.value)}
            >
              <option value="">— اختر —</option>
              {filteredTeachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name || teacher.email} — {teacher.email}
                </option>
              ))}
            </select>
          </div>

          {selectedTeacher && (
            <div className="teacher-details">
              <p>
                <strong>الاسم:</strong> {selectedTeacher.name || "-"}
              </p>
              <p>
                <strong>القسم:</strong> {selectedTeacher.department || "-"}
              </p>
              <p>
                <strong>عدد المواد الحالية:</strong>{" "}
                {Array.isArray(selectedTeacher.assignedSubjectCodes)
                  ? selectedTeacher.assignedSubjectCodes.length
                  : 0}
              </p>
            </div>
          )}

          <div className="subjects-picker">
            <div className="picker-header">
              <label>اختر المواد</label>
              <input
                type="search"
                placeholder="بحث عن مادة…"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                disabled={!selectedTeacher}
              />
            </div>
            <div className="subjects-list">
              {!selectedTeacher ? (
                <p className="muted centered">اختر معلمًا لاستعراض المواد</p>
              ) : filteredSubjects.length === 0 ? (
                <p className="muted centered">لا توجد مواد مطابقة</p>
              ) : (
                filteredSubjects.map((subject) => {
                  const label = subject.name
                    ? `${subject.name} (${subject.code})`
                    : subject.code;
                  return (
                    <label key={subject.id} className="subject-item">
                      <input
                        type="checkbox"
                        checked={selectedCodes.includes(subject.code)}
                        onChange={() => toggleCode(subject.code)}
                      />
                      <span>
                        {label}
                        {subject.college ? ` — ${subject.college}` : ""}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={!selectedTeacher || saving}
          >
            {saving ? "جارٍ الحفظ…" : "حفظ التكليفات"}
          </button>
        </form>
        {status && (
          <p
            className={`status ${
              status.includes("✅") ? "ok" : status.includes("❌") ? "error" : "info"
            }`}
          >
            {status}
          </p>
        )}
      </section>
    </div>
  );
}
