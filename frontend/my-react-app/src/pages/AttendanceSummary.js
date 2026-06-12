// src/pages/AttendanceSummary.js
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import { db } from "../firebase";
import { doc, getDoc } from "firebase/firestore";
import "./AttendanceSummary.css";
import { IoIosArrowRoundBack } from "react-icons/io";
import { MdOutlineAutorenew } from "react-icons/md";

export default function AttendanceSummary() {
  const { id } = useParams();
  const { state } = useLocation() || {};
  const [data, setData] = useState(null);   // {subjectCode, section, total, presentCount, absentCount, absentees[], marks[], createdAt}
  const [loading, setLoading] = useState(true);

  // حمّل من Firestore لو ما وصل state
  useEffect(() => {
    (async () => {
      try {
        if (state && (state.details || state.absentCount !== undefined)) {
          // مبني من الصفحة السابقة
          setData({
            subjectCode: state.subjectCode,
            section: state.section,
            total: state.total,
            presentCount: state.presentCount,
            absentCount: state.absentCount,
            // details = [{id, name, studentId, status}]
            marks: state.details || [],
            // يمكن ما يكون عندنا absentees جاهز، استخرجه من marks
            absentees: (state.details || []).filter(d => d.status !== "present").map(d => ({
              name: d.name, studentId: d.studentId
            })),
            createdAt: state.at || null,
          });
          setLoading(false);
          return;
        }

        // قراءة من Firestore عبر :id
        const snap = await getDoc(doc(db, "attendance_sessions", id));
        if (snap.exists()) {
          const x = snap.data();
          setData({
            subjectCode: x.subjectCode,
            section: x.section,
            total: x.total,
            presentCount: x.presentCount,
            absentCount: x.absentCount,
            absentees: x.absentees || [],
            marks: x.marks || [], // إن كنت خزّنت السجل الكامل
            createdAt: x.createdAt || null,
          });
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [id, state]);

  const createdAtText = useMemo(() => {
    if (!data?.createdAt) return "-";
    const d = data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
    return isNaN(d) ? "-" : d.toLocaleString("ar-JO", { hour12: false });
  }, [data]);

  // توليد CSV عام
  const downloadCSV = (rows, filename = "report.csv") => {
    // أضف BOM ليدعم العربية في Excel
    const BOM = "\uFEFF";
    const csv = rows.map(r =>
      r.map(cell => {
        const s = (cell ?? "").toString().replace(/"/g, '""');
        // ضع بين " " لو في فواصل أو سطور
        return /[",\n]/.test(s) ? `"${s}"` : s;
      }).join(",")
    ).join("\n");

    const blob = new Blob([BOM + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    a.remove(); URL.revokeObjectURL(url);
  };

  // زر: كشف الغياب فقط
  const downloadAbsenceCSV = () => {
    const header = [
      "المادة", "الشعبة", "التاريخ",
      "الاسم", "الرقم الجامعي"
    ];
    const rows = (data?.absentees || []).map(a => ([
      data?.subjectCode || "-",
      data?.section || "-",
      createdAtText,
      a.name || "-",
      a.studentId || "-"
    ]));
    downloadCSV([header, ...rows], `absence_${data?.subjectCode || "subject"}.csv`);
  };

  // زر: السجل الكامل (حاضر/غائب)
  const downloadFullCSV = () => {
    // marks: [{name, studentId, status}]
    const header = [
      "المادة", "الشعبة", "التاريخ",
      "الاسم", "الرقم الجامعي", "الحالة"
    ];
    const rows = (data?.marks || []).map(m => ([
      data?.subjectCode || "-",
      data?.section || "-",
      createdAtText,
      m.name || "-",
      m.studentId || "-",
      m.status === "present" ? "حاضر" : "غائب"
    ]));
    downloadCSV([header, ...rows], `attendance_${data?.subjectCode || "subject"}.csv`);
  };

  if (loading) return <div className="summary-page"><div className="card">جارٍ تحميل الملخّص…</div></div>;
  if (!data) return <div className="summary-page"><div className="card">لا توجد بيانات</div></div>;

  const total = Number(data.total || 0);
  const present = Number(data.presentCount || 0);
  const absent = Number(data.absentCount || Math.max(total - present, 0));
  const pct = total > 0 ? Math.round((present / total) * 100) : 0;

  return (
    <div className="summary-page">
      <div className="card">
        <h2>ملخّص الحضور</h2>
        <p className="meta">
          المادة: <b>{data.subjectCode || "-"}</b> &nbsp;|&nbsp;
          الشعبة: <b>{data.section || "-"}</b> &nbsp;|&nbsp;
          التاريخ: <b>{createdAtText}</b>
        </p>

        <div className="stats">
          <div className="stat"><span>المجموع</span><b>{total}</b></div>
          <div className="stat"><span>حاضر</span><b>{present}</b></div>
          <div className="stat"><span>غائب</span><b>{absent}</b></div>
          <div className="stat"><span>نسبة الحضور</span><b>{pct}%</b></div>
        </div>

        <div className="actions-csv" >
          <button className="btn" onClick={downloadAbsenceCSV}>تحميل CSV (الغياب فقط)</button>
          <button className="btn ghost" onClick={downloadFullCSV}>تحميل CSV (السجل الكامل)</button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>الاسم</th>
                <th>الرقم الجامعي</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {(data.marks || []).map((r, i) => (
                <tr key={i}>
                  <td>{r.name || "-"}</td>
                  <td>{r.studentId || "-"}</td>
                  <td className={r.status === "present" ? "ok" : "no"}>
                    {r.status === "present" ? "حاضر" : "غائب"}
                  </td>
                </tr>
              ))}
              {(!data.marks || data.marks.length === 0) && (
                <tr><td colSpan={3} className="no-data">لا توجد بيانات</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="actions-tch">
          <Link to="/teacher" className="btn">رجوع لصفحة المدرس <IoIosArrowRoundBack size={30}/></Link>
          <Link to="/attendance" className="btn ghost">تسجيل جديد <MdOutlineAutorenew size={30}/></Link>
        </div>
      </div>
    </div>
  );
}
