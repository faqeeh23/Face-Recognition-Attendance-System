// src/pages/ExamAttendanceSummary.js
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import "./ExamAttendanceSummary.css";

const toDate = (value) => {
  if (!value) return null;
  if (value?.toDate) return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  const d = new Date(value);
  return Number.isNaN(+d) ? null : d;
};

const fmtDateTime = (value) => {
  const d = toDate(value);
  if (!d) return "-";
  return d.toLocaleString("ar-JO", { hour12: false });
};

export default function ExamAttendanceSummary() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [sessionSummary, setSessionSummary] = useState(null);
  const [examSession, setExamSession] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      if (!id) {
        setError("معرف الملخص غير متوفر.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const summarySnap = await getDoc(
          doc(db, "exam_attendance_sessions", id)
        );
        if (!summarySnap.exists()) {
          if (!cancelled) {
            setError("لم يتم العثور على هذا الملخص.");
            setSessionSummary(null);
            setRecords([]);
          }
          return;
        }
        const summaryData = { id: summarySnap.id, ...summarySnap.data() };
        if (!cancelled) setSessionSummary(summaryData);

        if (summaryData.examSessionId) {
          const examSnap = await getDoc(
            doc(db, "sessions", summaryData.examSessionId)
          );
          if (examSnap.exists() && !cancelled) {
            setExamSession({ id: examSnap.id, ...examSnap.data() });
          }
        }

        const qRecords = query(
          collection(db, "exam_attendance_records"),
          where("sessionAttendanceId", "==", id)
        );
        const recSnap = await getDocs(qRecords);
        if (!cancelled) {
          const list = recSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          list.sort((a, b) =>
            String(a.studentName || "")
              .localeCompare(String(b.studentName || ""), "ar")
          );
          setRecords(list);
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || "حدث خطأ أثناء التحميل.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadData();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const totalStudents =
    sessionSummary?.total ?? (sessionSummary ? sessionSummary.presentCount : 0);
  const presentCount =
    sessionSummary?.presentCount ??
    records.filter((r) => (r.status || "").toLowerCase() === "present").length;
  const absentCount = Math.max(totalStudents - presentCount, 0);

  const exportCsv = () => {
    if (!records.length) return;
    const rows = [["#", "الاسم", "الرقم الجامعي", "الإيميل", "الحالة"]];
    records.forEach((rec, index) => {
      rows.push([
        index + 1,
        rec.studentName || "-",
        rec.studentId || "-",
        rec.email || "-",
        (rec.status || "").toLowerCase() === "present" ? "حاضر" : "غائب",
      ]);
    });
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${id || "summary"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="exam-summary-page" dir="rtl">
      <header className="exam-summary-hero">
        <div className="hero-meta">
          <p className="hero-agency">جامعة اليرموك • نظام حضور الاختبارات</p>
          <h1>ملخص حضور الامتحان</h1>
        </div>
        <div className="hero-actions">
          <button className="btn ghost" onClick={() => navigate(-1)}>
            عودة للوحة
          </button>
          <button className="btn primary" onClick={() => navigate("/")}>
            الصفحة الرئيسية
          </button>
          {records.length > 0 && (
            <button className="btn download" onClick={exportCsv}>
              تحميل CSV
            </button>
          )}
        </div>
      </header>

      {loading ? (
        <div className="card muted">جارٍ تحميل البيانات…</div>
      ) : error ? (
        <div className="card error">{error}</div>
      ) : !sessionSummary ? (
        <div className="card muted">لا تتوفر بيانات لهذا الملخص.</div>
      ) : (
        <>
          <section className="card summary-info">
            <div>
              <h3>معلومات الجلسة</h3>
              <ul>
                <li>
                  <span>المساق:</span>{" "}
                  {sessionSummary.subjectCode || "غير معروف"}{" "}
                  {sessionSummary.subjectName
                    ? ` – ${sessionSummary.subjectName}`
                    : ""}
                </li>
                <li>
                  <span>الشعبة:</span> {sessionSummary.section || "-"}
                </li>
                <li>
                  <span>القاعة:</span> {sessionSummary.room || "-"}
                </li>
                <li>
                  <span>المراقب:</span>{" "}
                  {sessionSummary.observerName ||
                    sessionSummary.observerEmail ||
                    "-"}
                </li>
                {examSession && (
                  <li>
                    <span>موعد الامتحان:</span>{" "}
                    {fmtDateTime(examSession.startTime)} -{" "}
                    {fmtDateTime(examSession.endTime)}
                  </li>
                )}
              </ul>
            </div>
            <div className="reporter-chip">
              <p>تم الإنشاء: {fmtDateTime(sessionSummary.createdAt)}</p>
              {currentUser?.email && (
                <p className="muted">
                  المستخدم الحالي: {currentUser.email.toLowerCase()}
                </p>
              )}
            </div>
          </section>

          <section className="stats-grid">
            <div className="stat-card">
              <p>عدد الطلبة</p>
              <strong>{totalStudents}</strong>
            </div>
            <div className="stat-card success">
              <p>عدد الحضور</p>
              <strong>{presentCount}</strong>
            </div>
            <div className="stat-card warn">
              <p>عدد الغياب</p>
              <strong>{absentCount}</strong>
            </div>
          </section>

          <section className="card records-card">
            <header className="records-head">
              <div>
                <h3>سجل الطلبة</h3>
                <p className="muted">
                  تم العثور على {records.length} سجل في قاعدة البيانات.
                </p>
              </div>
              <button className="btn ghost" onClick={() => window.print()}>
                طباعة
              </button>
            </header>
            {records.length === 0 ? (
              <p className="muted">لا توجد بيانات حضور مسجلة بعد.</p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>الاسم</th>
                      <th>الرقم الجامعي</th>
                      <th>الإيميل</th>
                      <th>الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((rec, index) => (
                      <tr key={rec.id}>
                        <td>{index + 1}</td>
                        <td>{rec.studentName || "-"}</td>
                        <td>{rec.studentId || "-"}</td>
                        <td>{rec.email || "-"}</td>
                        <td>
                          <span
                            className={`status-chip ${
                              (rec.status || "").toLowerCase()
                            }`}
                          >
                            {rec.status === "present" ? "حاضر" : "غائب"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
