// src/pages/ExamRecords.js
import React, { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import {
  collection, getDocs, doc, updateDoc, deleteDoc, query, orderBy
} from "firebase/firestore";
import "./ExamRecords.css";

const fmt = (v) => {
  if (!v) return "-";
  const d = v?.toDate ? v.toDate() : new Date(v);
  return isNaN(d) ? "-" : d.toLocaleString("ar-JO", { hour12: false });
};
const toLocalInput = (v) => {
  if (!v) return "";
  const d = v?.toDate ? v.toDate() : new Date(v);
  if (isNaN(d)) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function ExamRecords() {
  const [subjects, setSubjects] = useState([]);     // [{id, code, name}]
  const [sessions, setSessions] = useState([]);     // [{id, ...}]
  const [filterName, setFilterName] = useState(""); // فلترة باسم المادة

  // حالة التحرير
  const [editing, setEditing] = useState(null); // {id, subjectCode, section, room, startTime, endTime, observerName, observerEmail}

  // تحميل المواد والجلسات
  useEffect(() => {
    (async () => {
      const [subSnap, sesSnap] = await Promise.all([
        getDocs(collection(db, "subjects")),
        getDocs(query(collection(db, "sessions"), orderBy("startTime", "desc")))
      ]);

      const subs = subSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(s => s.code)
        .sort((a,b)=> String(a.name||a.code).localeCompare(String(b.name||b.code), "ar"));

      const ses = sesSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      setSubjects(subs);
      setSessions(ses);
    })();
  }, []);

  const filtered = useMemo(() => {
    if (!filterName) return sessions;
    // لاحظ: الفلترة بالاسم، لكن الجلسة تحمل subjectCode. نطابق الاسم على subjects ثم نطابق code.
    const match = subjects.find(s => (s.name || "").trim() === filterName.trim());
    if (!match) return [];
    return sessions.filter(s => String(s.subjectCode||"") === String(match.code));
  }, [sessions, subjects, filterName]);

  const startEdit = (row) => {
    setEditing({
      id: row.id,
      subjectCode: row.subjectCode || "",
      section: row.section || "",
      room: row.room || "",
      startTime: toLocalInput(row.startTime || row.time || null),
      endTime: toLocalInput(row.endTime || null),
      observerName: row.observerName || "",
      observerEmail: row.observerEmail || "",
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const ref = doc(db, "sessions", editing.id);
    const payload = {
      subjectCode: editing.subjectCode || null,
      section: editing.section || null,
      room: editing.room || null,
      observerName: editing.observerName || null,
      observerEmail: editing.observerEmail || null,
      // خزّن كـ ISO
      startTime: editing.startTime ? new Date(editing.startTime).toISOString() : null,
      endTime: editing.endTime ? new Date(editing.endTime).toISOString() : null,
    };
    await updateDoc(ref, payload);
    // حدّث الجدول محلياً
    setSessions(prev => prev.map(s => s.id === editing.id ? { ...s, ...payload } : s));
    setEditing(null);
  };

  const removeSession = async (id) => {
    if (!window.confirm("حذف هذه الجلسة؟")) return;
    await deleteDoc(doc(db, "sessions", id));
    setSessions(prev => prev.filter(s => s.id !== id));
  };

  return (
    <div className="exam-records-page">
      <h2>سجلات الاختبارات</h2>

      {/* فلترة حسب اسم المادة */}
      <div className="exam-filter">
        <h3>بحث الجلسات حسب المادة</h3>
        <div className="controls">
          <label>اسم المادة:</label>
          <select value={filterName} onChange={(e)=>setFilterName(e.target.value)}>
            <option value="">الكل</option>
            {subjects.map(s => (
              <option key={s.id} value={s.name || s.code}>
                {s.name || s.code} {s.name ? `(${s.code})` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* جدول الجلسات */}
      <div className="records-table">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>المادة</th>
                <th>الشعبة</th>
                <th>القاعة</th>
                <th>الوقت (من — إلى)</th>
                <th>المراقب</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="no-data">لا توجد بيانات</td></tr>
              ) : filtered.map(s => {
                const sub = subjects.find(x => x.code === s.subjectCode);
                const nameShown = sub?.name ? `${sub.name} (${sub.code})` : (s.subjectCode || "-");
                return (
                  <tr key={s.id}>
                    <td>{nameShown}</td>
                    <td>{s.section || "-"}</td>
                    <td>{s.room || "-"}</td>
                    <td>{fmt(s.startTime || s.time)} {" — "} {fmt(s.endTime)}</td>
                    <td className="observer">
                      {s.observerName ? s.observerName : (s.observerEmail || "-")}
                    </td>
                    <td>
                      <button className="btn small" onClick={()=>startEdit(s)}>تعديل</button>
                      <button className="btn danger small" onClick={()=>removeSession(s.id)}>حذف</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* نافذة التعديل */}
      {editing && (
        <div className="modal-backdrop" onClick={()=>setEditing(null)}>
          <div className="modal" onClick={(e)=>e.stopPropagation()}>
            <h3>تعديل الجلسة</h3>

            <div className="grid">
              <label>المادة (رمز):</label>
              <select
                value={editing.subjectCode}
                onChange={(e)=>setEditing(prev=>({...prev, subjectCode:e.target.value}))}
              >
                <option value="">— اختر الرمز —</option>
                {subjects.map(s=>(
                  <option key={s.id} value={s.code}>{s.code} {s.name ? `— ${s.name}` : ""}</option>
                ))}
              </select>

              <label>الشعبة:</label>
              <input
                value={editing.section}
                onChange={(e)=>setEditing(prev=>({...prev, section:e.target.value}))}
                placeholder="مثال: 1"
              />

              <label>القاعة:</label>
              <input
                value={editing.room}
                onChange={(e)=>setEditing(prev=>({...prev, room:e.target.value}))}
                placeholder="مثال: MQ-205"
              />

              <label>بداية الامتحان:</label>
              <input
                type="datetime-local"
                value={editing.startTime}
                onChange={(e)=>setEditing(prev=>({...prev, startTime:e.target.value}))}
              />

              <label>نهاية الامتحان:</label>
              <input
                type="datetime-local"
                value={editing.endTime}
                onChange={(e)=>setEditing(prev=>({...prev, endTime:e.target.value}))}
              />

              <label>المراقب (الاسم):</label>
              <input
                value={editing.observerName}
                onChange={(e)=>setEditing(prev=>({...prev, observerName:e.target.value}))}
                placeholder="اسم المراقب"
              />

              <label>المراقب (البريد):</label>
              <input
                type="email"
                value={editing.observerEmail}
                onChange={(e)=>setEditing(prev=>({...prev, observerEmail:e.target.value}))}
                placeholder="observer@yu.edu"
              />
            </div>

            <div className="actions">
              <button className="btn" onClick={saveEdit}>حفظ</button>
              <button className="btn ghost" onClick={()=>setEditing(null)}>إلغاء</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
