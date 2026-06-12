// src/pages/AttendancePage.js
import React, { useEffect, useMemo, useState, useContext } from "react";
import { useNavigate } from "react-router-dom";
import "./AttendancePage.css";
import { db } from "../firebase";
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
  writeBatch,
  doc,
} from "firebase/firestore";
import { AuthContext } from "./AuthContext";

export default function AttendancePage() {
  const navigate = useNavigate();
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
  const [sections, setSections] = useState([]);
  const [subjectCode, setSubjectCode] = useState("");
  const [section, setSection] = useState("");
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    (async () => {
      const snap = await getDocs(collection(db, "subjects"));
      let list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((s) => s.code)
        .sort((a, b) => a.code.localeCompare(b.code, "ar"));
      if (isTeacher && assignedCodes.length > 0) {
        list = list.filter((s) => allowedSet.has(String(s.code || "")));
      }
      setSubjects(list);
      if (isTeacher && assignedCodes.length > 0 && list.length === 0) {
        setStatus("لا توجد مواد مكلّف بها لإدارتها.");
      }
    })();
  }, [isTeacher, assignedCodes, allowedSet]);

  useEffect(() => {
    if (!subjectCode && subjects.length > 0) {
      setSubjectCode(subjects[0].code);
    }
  }, [subjects, subjectCode]);

  useEffect(() => {
    if (!subjectCode) return;
    if (isTeacher && assignedCodes.length > 0 && !allowedSet.has(subjectCode)) {
      setSubjectCode("");
      setSection("");
      setStatus("هذه المادة غير ضمن تكليفك.");
    }
  }, [subjectCode, isTeacher, assignedCodes, allowedSet]);

  useEffect(() => {
    (async () => {
      setSections([]);
      setSection("");
      setStudents([]);
      setAttendance({});
      if (!subjectCode) return;

      const qs = query(
        collection(db, "students"),
        where("subjectCode", "==", subjectCode)
      );
      const snap = await getDocs(qs);
      const uniq = new Set();
      snap.forEach((d) => {
        const sec = d.data()?.section;
        if (sec) uniq.add(String(sec));
      });
      const arr = Array.from(uniq).sort((a, b) => Number(a) - Number(b));
      setSections(arr);
      if (arr.length === 1) setSection(arr[0]);
    })();
  }, [subjectCode]);

  useEffect(() => {
    (async () => {
      setStudents([]);
      setAttendance({});
      if (!subjectCode || !section) return;
      setLoading(true);
      try {
        const qStu = query(
          collection(db, "students"),
          where("subjectCode", "==", subjectCode),
          where("section", "==", section)
        );
        const snap = await getDocs(qStu);
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setStudents(list);
        const init = {};
        list.forEach((s) => (init[s.id] = "present"));
        setAttendance(init);
      } finally {
        setLoading(false);
      }
    })();
  }, [subjectCode, section]);

  const subjectName = useMemo(() => {
    const s = subjects.find((x) => x.code === subjectCode);
    return s?.name || "";
  }, [subjects, subjectCode]);

  const mark = (id, status) => {
    setAttendance((prev) => ({ ...prev, [id]: status }));
  };

  const presentCount = useMemo(
    () => Object.values(attendance).filter((v) => v === "present").length,
    [attendance]
  );

  const handleSubmit = async () => {
    if (isTeacher && assignedCodes.length > 0 && !allowedSet.has(subjectCode)) {
      setStatus("غير مسموح بتسجيل حضور لهذه المادة.");
      return;
    }
    if (!subjectCode || !section || students.length === 0) {
      setStatus("⚠️ اختر المادة والشعبة وتأكد من وجود طلاب.");
      return;
    }
    setSaving(true);
    setStatus("");

    try {
      const sessionRef = await addDoc(collection(db, "attendance_sessions"), {
        subjectCode,
        section,
        total: students.length,
        presentCount,
        createdAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      const now = serverTimestamp();
      students.forEach((s) => {
        const st = attendance[s.id] || "present";
        const recRef = doc(collection(db, "attendance_records"));
        batch.set(recRef, {
          sessionId: sessionRef.id,
          subjectCode,
          section,
          studentDocId: s.id,
          studentId: s.studentId || null,
          studentName: s.name || null,
          status: st,
          createdAt: now,
        });
      });
      await batch.commit();

      // ربط الملخّص: URL param + state احتياطي
      navigate(`/attendanceSummary/${sessionRef.id}`, {
        state: {
          sessionId: sessionRef.id,
          subjectCode,
          section,
          total: students.length,
          presentCount,
          absentCount: students.length - presentCount,
          details: students.map((s) => ({
            id: s.id,
            name: s.name,
            studentId: s.studentId,
            status: attendance[s.id] || "absent",
          })),
          subjectName: subjectName || subjectCode,
          at: new Date().toISOString(),
        },
      });
    } catch (e) {
      console.error(e);
      setStatus("❌ يوجد خطأ أثناء حفظ الجلسة.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="attendance-page" dir="rtl">
      <header className="attendance-hero">
        <div>
          <p className="eyebrow">أداة المدرّس</p>
          <h1>تسجيل الحضور والغياب</h1>
          <p className="muted">
            اختر المادة والشعبة وحدّد حالة كل طالب لتوليد ملخص تلقائي.
          </p>
        </div>
        <div className="counts">
          <span>حاضر: {presentCount}</span>
          <span>غائب: {students.length - presentCount}</span>
          <span>المجموع: {students.length}</span>
        </div>
      </header>

      <section className="attendance-card">
        <div className="filters-grid">
          <div className="filter-attendace">
            <label>رمز المادة</label>
            <select
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
            >
              <option value="">— اختر الرمز —</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.code}>
                  {s.code}
                  {s.name ? ` — ${s.name}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-attendace">
            <label>الشعبة</label>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              disabled={!sections.length}
            >
              <option value="">
                {sections.length ? "— اختر الشعبة —" : "لا توجد شعب"}
              </option>
              {sections.map((sec) => (
                <option key={sec} value={sec}>
                  شعبة {sec}
                </option>
              ))}
            </select>
          </div>
        </div>
        {status && <p className="status-banner">{status}</p>}
      </section>

      <section className="attendance-table-card">
        {loading ? (
          <p className="muted centered">جارٍ تحميل الطلاب…</p>
        ) : students.length === 0 ? (
          <p className="muted centered">لا يوجد طلاب لهذه المادة/الشعبة.</p>
        ) : (
          <div className="table-wrapper">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الاسم</th>
                  <th>الرقم الجامعي</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s, index) => (
                  <tr key={s.id}>
                    <td>{index + 1}</td>
                    <td>{s.name || "-"}</td>
                    <td>{s.studentId || "-"}</td>
                    <td>
                      <button
                        className={`btn-present ${
                          attendance[s.id] === "present" ? "active" : ""
                        }`}
                        onClick={() => mark(s.id, "present")}
                      >
                        حاضر
                      </button>
                      <button
                        className={`btn-absent ${
                          attendance[s.id] === "absent" ? "active" : ""
                        }`}
                        onClick={() => mark(s.id, "absent")}
                      >
                        غائب
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="submit-row">
        <button
          className="btn-submit"
          onClick={handleSubmit}
          disabled={saving || !students.length}
        >
          {saving ? "جارٍ الحفظ..." : "إتمام العملية"}
        </button>
      </div>
    </div>
  );
}
