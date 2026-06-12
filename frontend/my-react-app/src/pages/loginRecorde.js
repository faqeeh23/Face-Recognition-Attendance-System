import React, { useEffect, useState } from "react";
import { collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import "./loginRecorde.css";
export default function LoginRecorde() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    const q = query(collection(db, "login_events"), orderBy("ts", "desc"), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRows(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (error) => {
        console.error(error);
        setErr("تعذّر جلب السجل");
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  if (loading) return <p style={{margin:"40px auto", maxWidth:900}}>جارٍ التحميل…</p>;
  if (err) return <p style={{margin:"40px auto", maxWidth:900}}>{err}</p>;

  return (
  <div className="login-records">
    <h2>سجلات الدخول</h2>
    <div className="table-wrapper">
      <table className="login-table">
        <thead>
          <tr>
            <th>الوقت</th>
            <th>البريد</th>
            <th>المنصب</th>
            <th>المتصفح</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.ts?.toDate ? r.ts.toDate().toLocaleString() : ""}</td>
              <td>{r.email}</td>
              <td>{r.position || "observer"}</td>
              <td title={r.ua}>{r.ua}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={4} className="no-data">
                لا توجد بيانات بعد
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </div>
);
}