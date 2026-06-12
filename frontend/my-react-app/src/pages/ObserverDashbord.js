// src/pages/ObserverDashbord.js
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { db } from "../firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { FaUserCheck, FaUsers } from "react-icons/fa";
import "./ObserverDashbord.css";

export default function ObserverDashbord() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  }, []);

  const email = currentUser?.email?.toLowerCase?.() || "";

  const toDate = (v) => {
    if (!v) return null;
    if (v?.toDate) return v.toDate();
    if (typeof v === "object" && typeof v.seconds === "number")
      return new Date(v.seconds * 1000);
    if (typeof v === "string") {
      const d = new Date(v);
      return isNaN(d) ? null : d;
    }
    return null;
  };
  const fmt = (v) => {
    const d = toDate(v);
    return d ? d.toLocaleString("ar-JO", { hour12: false }) : "-";
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        if (!email) {
          setSessions([]);
          return;
        }

        const qSes = query(
          collection(db, "sessions"),
          where("observerEmail", "==", email)
        );
        const snap = await getDocs(qSes);
        const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

        const now = Date.now();
        const upcoming = all
          .map((s) => {
            const st = toDate(s.startTime);
            const et = toDate(s.endTime);
            return {
              ...s,
              _stMs: st?.getTime() || 0,
              _etMs: et?.getTime() || 0,
            };
          })
          .filter((s) => s._etMs >= now)
          .sort((a, b) => a._stMs - b._stMs)
          .slice(0, 8);

        setSessions(upcoming);
      } finally {
        setLoading(false);
      }
    })();
  }, [email]);

  const activateSession = (session) => {
    localStorage.setItem(
      "observerActiveSession",
      session ? JSON.stringify(session) : ""
    );
    navigate("/observer-check", { state: { sessionId: session?.id } });
  };

  return (
    <div className="obs-dashbord-contener" dir="rtl">
      <main className="obs-dashbord-main">
        <h2>جلساتك القادمة</h2>
        {loading ? (
          <p className="muted">جارٍ التحميل…</p>
        ) : sessions.length === 0 ? (
          <p className="muted">لا توجد جلسات مقررة عليك حالياً.</p>
        ) : (
          <div className="cards-grid sessions">
            {sessions.map((s) => (
              <div key={s.id} className="dash-card session-card">
                <div className="dash-card-header">
                  <strong>{s.subjectCode || "-"}</strong>
                  <span className="badge">
                    {s.section ? `شعبة ${s.section}` : "بدون شعبة"}
                  </span>
                </div>
                <div className="dash-meta">
                  <span>القاعة: {s.room || "-"}</span>
                  <span>من: {fmt(s.startTime)}</span>
                  <span>إلى: {fmt(s.endTime)}</span>
                </div>
                <div className="dash-actions">
                  <button type="button" onClick={() => activateSession(s)}>
                    <FaUserCheck />
                    التحقق
                  </button>
                  <Link to="/student-list-hall" state={{ sessionId: s.id }}>
                    <FaUsers />
                    قائمة الطلاب
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <aside className="obs-sidebox">
        <h3 className="obs-sidebox-title">ملخص سريع</h3>
        <p className="muted">
          اختر إحدى الجلسات أعلاه لتنتقل مباشرة إلى شاشة التحقق أو قائمة
          الطلاب الخاصة بها.
        </p>
        <Link to="/observer-check" className="cta-link">
          الذهاب مباشرة للكاميرا
        </Link>
      </aside>
    </div>
  );
}
