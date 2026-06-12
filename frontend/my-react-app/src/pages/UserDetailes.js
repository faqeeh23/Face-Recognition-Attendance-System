// src/pages/UserDetailes.js
import { IoMdNotificationsOutline } from "react-icons/io";
import { MdOutlineEmail, MdContentCopy, MdLaunch } from "react-icons/md";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import "./UserDetailes.css";

import { db } from "../firebase";
import { collection, getDocs, query, orderBy, limit, Timestamp } from "firebase/firestore";

export default function UserDetailes() {
  const [admin, setAdmin] = useState({
    name: "مدير النظام",
    email: "admin@yu.edu",
    avatar: require("../images/unKnown.png"),
    position: "",
  });

  const navigate = useNavigate();
  const [isAdmin, setIsAdmin] = useState(false);

  // تنبيهات ديناميكية + توقيت آخر تحديث
  const [alerts, setAlerts] = useState([]);
  const [loadingNotes, setLoadingNotes] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  // تهيئة بيانات المستخدم + الصورة من الإيميل + تحديد إن كان أدمِن
  useEffect(() => {
    try {
      const raw = localStorage.getItem("currentUser");
      if (raw) {
        const u = JSON.parse(raw);
        const userEmail = String(u.email || "").trim().toLowerCase();
        const position = String(u.position || "").trim().toLowerCase();

        let avatarPath;
        try {
          avatarPath = require(`../images/${userEmail}.png`);
        } catch {
          try {
            avatarPath = require(`../images/${userEmail}.jpg`);
          } catch {
            avatarPath = require("../images/unKnown.png");
          }
        }

        setAdmin({
          name: u.name || "مدير النظام",
          email: userEmail || "admin@yu.edu",
          avatar: avatarPath,
          position: position,
        });

        const adminByEmail = userEmail === "admin@yu.edu";
        const adminByRole = position === "admin";
        setIsAdmin(adminByEmail || adminByRole);
      } else {
        setIsAdmin(false);
      }
      setLastUpdated(new Date());
    } catch {
      setIsAdmin(false);
    }
  }, []);

  // أدوات وقت وتنسيق
  const fmt = (v) => {
    try {
      if (!v) return "-";
      const d = v?.toDate ? v.toDate() : new Date(v);
      return isNaN(d) ? "-" : d.toLocaleString("ar-JO", { hour12: false });
    } catch {
      return "-";
    }
  };

  const isToday = (dateVal) => {
    const d = dateVal?.toDate ? dateVal.toDate() : new Date(dateVal);
    if (isNaN(d)) return false;
    const s = new Date();
    s.setHours(0, 0, 0, 0);
    const e = new Date();
    e.setHours(23, 59, 59, 999);
    return d >= s && d <= e;
  };

  // تحميل وتنظيم التنبيهات (للأدمن فقط)
  useEffect(() => {
    if (!isAdmin) {
      setAlerts([]);
      setLoadingNotes(false);
      return;
    }

    (async () => {
      setLoadingNotes(true);
      try {
        const now = new Date();
        const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const back24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const sesSnap = await getDocs(collection(db, "sessions"));
        const sessions = sesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

        const upcoming = sessions
          .filter((s) => {
            const st = s.startTime?.toDate ? s.startTime.toDate() : s.time ? new Date(s.time) : null;
            return st && st >= now && st <= in24h;
          })
          .slice(0, 5)
          .map((s) => ({
            id: `up-${s.id}`,
            type: "info",
            text: `جلسة قريبة: ${s.subjectCode || "-"} — ${fmt(s.startTime || s.time)}`,
            ts: s.startTime || s.time,
          }));

        const finished = sessions
          .filter((s) => {
            const et = s.endTime?.toDate ? s.endTime.toDate() : null;
            return et && et >= back24h && et <= now;
          })
          .slice(0, 5)
          .map((s) => ({
            id: `fin-${s.id}`,
            type: "success",
            text: `انتهت جلسة: ${s.subjectCode || "-"} — ${fmt(s.endTime)}`,
            ts: s.endTime,
          }));

        const attSnap = await getDocs(collection(db, "attendance_sessions"));
        let todayPresent = 0,
          todayTotal = 0;
        attSnap.forEach((d) => {
          const x = d.data();
          const created = x?.createdAt;
          if (created && isToday(created)) {
            todayPresent += Number(x?.presentCount || 0);
            todayTotal += Number(x?.total || 0);
          }
        });
        const todayNote =
          todayTotal > 0
            ? [
                {
                  id: "att-today",
                  type: "info",
                  text: `حضور اليوم: ${todayPresent}/${todayTotal}`,
                  ts: Timestamp.now(),
                },
              ]
            : [];

        const usersSnap = await getDocs(query(collection(db, "users")));
        const newObservers = usersSnap.docs
          .filter((d) => String(d.data()?.position || "").toLowerCase() === "observer")
          .filter((d) => {
            const c = d.data()?.createdAt?.toDate?.() || null;
            return c && c >= back24h && c <= now;
          })
          .slice(0, 5)
          .map((d) => ({
            id: `ob-${d.id}`,
            type: "warn",
            text: `تمت إضافة مراقب: ${d.data()?.name || d.data()?.email || "-"}`,
            ts: d.data()?.createdAt || Timestamp.now(),
          }));

        const logSnap = await getDocs(
          query(collection(db, "login_events"), orderBy("ts", "desc"), limit(5))
        );
        const logins = logSnap.docs.map((d) => ({
          id: `log-${d.id}`,
          type: "login",
          text: `تسجيل دخول: ${d.data()?.email || ""} (${d.data()?.position || "-"})`,
          ts: d.data()?.ts || Timestamp.now(),
        }));

        const list = [...upcoming, ...finished, ...newObservers, ...todayNote, ...logins]
          .sort((a, b) => {
            const ta = a.ts?.toDate ? a.ts.toDate().getTime() : new Date(a.ts || Date.now()).getTime();
            const tb = b.ts?.toDate ? b.ts.toDate().getTime() : new Date(b.ts || Date.now()).getTime();
            return tb - ta;
          })
          .slice(0, 8);

        setAlerts(list);
      } catch (e) {
        console.error(e);
        setAlerts([]);
      } finally {
        setLoadingNotes(false);
        setLastUpdated(new Date());
      }
    })();
  }, [isAdmin]);

  const emailWithIcon = useMemo(
    () => (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        {admin.email} : البريد الإلكتروني <MdOutlineEmail size={20} />
      </span>
    ),
    [admin.email]
  );

  const statsSummary = useMemo(() => {
    const summary = { upcoming: 0, finished: 0, newObservers: 0, logins: 0 };
    alerts.forEach((a) => {
      if (a.id?.startsWith("up-")) summary.upcoming += 1;
      else if (a.id?.startsWith("fin-")) summary.finished += 1;
      else if (a.id?.startsWith("ob-")) summary.newObservers += 1;
      else if (a.type === "login") summary.logins += 1;
    });
    return summary;
  }, [alerts]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(admin.email || "");
      alert("تم نسخ البريد الإلكتروني");
    } catch {
      alert(admin.email || "لا يوجد بريد للنسخ");
    }
  };

  const handleChangeAvatar = () => {
    navigate("/change-avatar", { state: { email: admin.email } });
  };

  const handleChangePassword = () => {
    navigate("/change-password", { state: { email: admin.email } });
  };

  return (
    <div className="user-information">
      <div className="user-top">
        <img src={admin.avatar} alt="صورة المستخدم" className="admin-avatar" />
        <div>
          <h2>{admin.name}</h2>
          <div className="role-chip">{admin.position || "غير محدد"}</div>
        </div>
      </div>

      <h3>{emailWithIcon}</h3>

      <div className="user-quick">
        <button onClick={handleCopyEmail}><MdContentCopy size={18}/> نسخ البريد</button>
        {isAdmin && (
          <button onClick={() => navigate("/loginRecorde")}><MdLaunch size={18}/> سجل الدخول</button>
        )}
        <button className="secondary" onClick={handleChangeAvatar}><MdLaunch size={18}/> تغيير الصورة</button>
        <button className="secondary" onClick={handleChangePassword}><MdLaunch size={18}/> تغيير كلمة المرور</button>
      </div>

      {isAdmin && (
        <div className="mini-stats">
          <div className="stat-card">
            <span>جلسات قادمة</span>
            <strong>{statsSummary.upcoming}</strong>
          </div>
          <div className="stat-card">
            <span>جلسات منتهية</span>
            <strong>{statsSummary.finished}</strong>
          </div>
          <div className="stat-card">
            <span>مراقبون جدد</span>
            <strong>{statsSummary.newObservers}</strong>
          </div>
          <div className="stat-card">
            <span>آخر تسجيلات</span>
            <strong>{statsSummary.logins}</strong>
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="note">
          <h1 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <IoMdNotificationsOutline size={28} /> التنبيهات
          </h1>

          {loadingNotes ? (
            <ul className="note-list">
              <li className="item muted">جاري التحميل…</li>
            </ul>
          ) : alerts.length === 0 ? (
            <ul className="note-list">
              <li className="item muted">لا توجد تنبيهات حالياً</li>
            </ul>
          ) : (
            <ul className="note-list">
              {alerts.map((a) => (
                <li key={a.id} className={`item ${a.type}`}>
                  <span className="dot" />
                  <span className="text">{a.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="last-updated">
        {lastUpdated ? `آخر تحديث: ${fmt(lastUpdated)}` : ""}
      </div>
    </div>
  );
}
