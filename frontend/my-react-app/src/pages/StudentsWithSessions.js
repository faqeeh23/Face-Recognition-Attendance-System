// src/pages/StudentsWithSessions.js
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "../firebase";
import "./StudentsWithSessions.css";

function fmt(v) {
  if (!v) return "-";
  const d = v?.toDate ? v.toDate() : new Date(v);
  return isNaN(d) ? "-" : d.toLocaleString("ar-JO", { hour12: false });
}

export default function StudentsWithSessions() {
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [q, setQ] = useState("");
  const [codeFilter, setCodeFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [stuSnap, sesSnap] = await Promise.all([
          getDocs(collection(db, "students")),
          getDocs(query(collection(db, "sessions"), orderBy("startTime", "desc"))),
        ]);

        const stu = stuSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const ses = sesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setStudents(stu);
        setSessions(ses);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const rows = useMemo(() => {
    const byKey = new Map();
    for (const s of sessions) {
      const key = `${s.subjectCode || ""}|${s.section || ""}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(s);
    }

    let list = students.map((st) => {
      const key = `${st.subjectCode || ""}|${st.section || ""}`;
      const ses = byKey.get(key) || [];
      return { ...st, sessions: ses };
    });

    if (q.trim()) {
      const qq = q.trim();
      list = list.filter(
        (x) =>
          String(x.name || "").includes(qq) ||
          String(x.studentId || "").includes(qq) ||
          String(x.email || "").includes(qq) ||
          String(x.subjectCode || "").includes(qq) ||
          String(x.section || "").includes(qq)
      );
    }
    if (codeFilter) list = list.filter((x) => String(x.subjectCode || "") === codeFilter);
    if (sectionFilter) list = list.filter((x) => String(x.section || "") === sectionFilter);

    list.sort(
      (a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), "ar") ||
        String(a.studentId || "").localeCompare(String(b.studentId || ""))
    );
    return list;
  }, [students, sessions, q, codeFilter, sectionFilter]);

  const allCodes = useMemo(
    () =>
      Array.from(new Set(students.map((s) => String(s.subjectCode || "")).filter(Boolean))).sort(),
    [students]
  );

  const allSections = useMemo(
    () =>
      Array.from(new Set(students.map((s) => String(s.section || "")).filter(Boolean))).sort(
        (a, b) => Number(a) - Number(b)
      ),
    [students]
  );

  const exportCsv = () => {
    const rowsCsv = [["StudentName", "StudentID", "Email", "SubjectCode", "Section", "Room", "Observer", "Start", "End"]];
    rows.forEach((r) => {
      if (!r.sessions.length) {
        rowsCsv.push([r.name || "", r.studentId || "", r.email || "", r.subjectCode || "", r.section || "", "-", "-", "-", "-"]);
      } else {
        r.sessions.forEach((s) => {
          rowsCsv.push([
            r.name || "",
            r.studentId || "",
            r.email || "",
            r.subjectCode || "",
            r.section || "",
            s.room || "-",
            s.observerName || s.observerEmail || "-",
            fmt(s.startTime || s.time),
            fmt(s.endTime),
          ]);
        });
      }
    });
    const csv = rowsCsv.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students_with_sessions.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="sessions-page" dir="rtl">
      <header className="sessions-header">
        <div>
          <p className="eyebrow">لوحة الإدارة</p>
          <h2>الطلاب مع الجلسات</h2>
          <p className="subtitle">عرض الطلاب وربطهم بجلسات الامتحان مع إمكانية التصدير.</p>
        </div>
        <div className="header-actions">
          <Link to="/admin" className="btn ghost">
            العودة للوحة الإدارة
          </Link>
          <button className="btn primary" onClick={exportCsv}>
            تصدير CSV
          </button>
        </div>
      </header>

      <section className="filter-card">
        <div className="field">
          <label>بحث</label>
          <input
            className="input"
            placeholder="ابحث بالاسم أو الرقم الجامعي أو البريد أو المادة أو الشعبة"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="field">
          <label>المادة</label>
          <select className="select" value={codeFilter} onChange={(e) => setCodeFilter(e.target.value)}>
            <option value="">كل المواد</option>
            {allCodes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>الشعبة</label>
          <select className="select" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
            <option value="">كل الشعب</option>
            {allSections.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </section>

      {loading ? (
        <div className="card status">جاري التحميل...</div>
      ) : rows.length === 0 ? (
        <div className="card status">لا توجد بيانات مطابقة.</div>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table className="sessions-table">
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>الرقم الجامعي</th>
                  <th>البريد</th>
                  <th>رمز المادة</th>
                  <th>الشعبة</th>
                  <th>عدد الجلسات</th>
                  <th className="wide">تفاصيل الجلسات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name || "-"}</td>
                    <td>{r.studentId || "-"}</td>
                    <td>{r.email || "-"}</td>
                    <td>{r.subjectCode || "-"}</td>
                    <td>{r.section || "-"}</td>
                    <td>
                      <span className="pill">{r.sessions.length}</span>
                    </td>
                    <td className="sessions-cell">
                      {r.sessions.length === 0 ? (
                        <span className="pill muted">لا توجد جلسات</span>
                      ) : (
                        <div className="table-nested-wrap">
                          <table className="mini-table">
                            <thead>
                              <tr>
                                <th>قاعة</th>
                                <th>مراقب</th>
                                <th>البدء</th>
                                <th>الانتهاء</th>
                              </tr>
                            </thead>
                            <tbody>
                              {r.sessions.map((s) => (
                                <tr key={s.id}>
                                  <td>{s.room || "-"}</td>
                                  <td>{s.observerName || s.observerEmail || "-"}</td>
                                  <td>{fmt(s.startTime || s.time)}</td>
                                  <td>{fmt(s.endTime)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
