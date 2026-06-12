// src/pages/TeachersPage.js
import React, { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import "./TeachersPage.css";

export default function TeachersPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const [usersSnap, subjectsSnap] = await Promise.all([
          getDocs(
            query(collection(db, "users"), where("position", "==", "teacher"))
          ),
          getDocs(collection(db, "subjects")),
        ]);
        const list = usersSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) =>
            String(a.name || a.email || "").localeCompare(
              String(b.name || b.email || ""),
              "ar"
            )
          );
        setRows(list);

        const subjectsList = subjectsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        setSubjects(subjectsList);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const subjectLookup = useMemo(() => {
    const map = new Map();
    subjects.forEach((subject) =>
      map.set(String(subject.code), subject)
    );
    return map;
  }, [subjects]);

  return (
    <div className="teachers-page" dir="rtl">
      <h2>الكادر التدريسي</h2>

      <div className="tp-wrap">
        <table className="tp-table">
          <thead>
            <tr>
              <th>#</th>
              <th>الاسم</th>
              <th>البريد الإلكتروني</th>
              <th>القسم</th>
              <th>الهاتف</th>
              <th>المواد المكلف بها</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6}>جارٍ التحميل…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6}>لا يوجد مدرّسون</td></tr>
            ) : rows.map((t, i) => (
              <tr key={t.id}>
                <td>{i + 1}</td>
                <td>{t.name || "-"}</td>
                <td>{t.email || "-"}</td>
                <td>{t.department || "-"}</td>
                <td>{t.phone || "-"}</td>
                <td>
                  {Array.isArray(t.assignedSubjectCodes) && t.assignedSubjectCodes.length > 0 ? (
                    t.assignedSubjectCodes.map((code) => {
                      const subject = subjectLookup.get(String(code)) || {};
                      const label = subject.name ? `${subject.name} (${code})` : code;
                      return <div key={`${t.id}-${code}`}>{label}</div>;
                    })
                  ) : (
                    <span className="muted">لا يوجد</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
