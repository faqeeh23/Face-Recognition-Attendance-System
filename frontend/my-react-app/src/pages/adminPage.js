// src/pages/adminPage.js
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./adminPage.css";
import { db } from "../firebase";
import {
  collection, getDocs, query, where, Timestamp, orderBy, limit
} from "firebase/firestore";

import { FaHistory } from "react-icons/fa";
import {
  MdPersonAddAlt1,
  MdHistory,
  MdSearch,
  MdFilterList,
  MdFileDownload,
  MdPeople,
  MdSchedule,
  MdCheckCircle,
  MdAccessTime,
  MdKey,
  MdImage,
  MdDesktopMac,
} from "react-icons/md";
import { FaShieldAlt } from "react-icons/fa";
import { TbFaceId } from "react-icons/tb";
import { IoMdAddCircleOutline } from "react-icons/io";
import { GrDocumentUser } from "react-icons/gr";

export default function AdminPage() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState({
    name: "مدير النظام",
    email: "admin@yu.edu",
    avatar: require("../images/unKnown.png"),
  });

  // نموذج إنشاء مستخدم جديد (يستدعي واجهة الإدارة الخلفية التي تنشئ حساب Firebase)
  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    password: "",
    position: "observer",
  });
  const [createStatus, setCreateStatus] = useState({ type: "", msg: "" });
  const [creating, setCreating] = useState(false);

  const [stats, setStats] = useState({
    sessionsToday: 0,
    studentsCount: 0,
    observersCount: 0,
    activeCameras: 0,
    failedLogins: 0,
  });

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [usersTotal, setUsersTotal] = useState(0);

  const [selectedSubjectName, setSelectedSubjectName] = useState("");
  const [qText, setQText] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [sortKey, setSortKey] = useState("start");
  const [sortDir, setSortDir] = useState("asc");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [alerts, setAlerts] = useState([]);

  // الوقت لليوم
  const startOfTodayTs = () => { const d = new Date(); d.setHours(0,0,0,0); return Timestamp.fromDate(d); };
  const endOfTodayTs   = () => { const d = new Date(); d.setHours(23,59,59,999); return Timestamp.fromDate(d); };
  const isIsoToday = (isoOrDate) => {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return false;
    const s = new Date(); s.setHours(0,0,0,0);
    const e = new Date(); e.setHours(23,59,59,999);
    return d >= s && d <= e;
  };
  const fmt = (v) => {
    try {
      if (!v) return "-";
      const d = v?.toDate ? v.toDate() : new Date(v);
      return isNaN(d) ? "-" : d.toLocaleString("en-US", { hour12: false });
    } catch { return "-"; }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateStatus({ type: "", msg: "" });

    const payload = {
      name: newUser.name.trim(),
      email: newUser.email.trim().toLowerCase(),
      password: newUser.password.trim(),
      position: newUser.position.trim().toLowerCase(),
    };

    if (!payload.name || !payload.email || !payload.password || !payload.position) {
      setCreateStatus({ type: "warn", msg: "يرجى تعبئة جميع الحقول." });
      return;
    }

    try {
      setCreating(true);
      const secret = process.env.REACT_APP_ADMIN_API_SECRET || "";
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret,
        },
        body: JSON.stringify(payload),
      });

      // Try to parse JSON; if backend returned HTML/text, surface it
      let data = null;
      const rawText = await res.text();
      try { data = rawText ? JSON.parse(rawText) : null; } catch (_) {}

      if (!res.ok || !data?.ok) {
        const detail = data?.detail || data?.error || rawText || "create_failed";
        throw new Error(detail);
      }

      setCreateStatus({ type: "success", msg: "تم إنشاء المستخدم بنجاح في Firebase." });
      setNewUser({ name: "", email: "", password: "", position: "observer" });
    } catch (err) {
      console.error(err);
      setCreateStatus({ type: "error", msg: `تعذر إنشاء الحساب: ${err.message || ""}` });
    } finally {
      setCreating(false);
    }
  };

  // تحميل بيانات المدير من localStorage + الصورة حسب الإيميل
  useEffect(() => {
    try {
      const raw = localStorage.getItem("currentUser");
      if (raw) {
        const u = JSON.parse(raw);
        const email = String(u.email || "").trim().toLowerCase();
        let avatar;
        try { avatar = require(`../images/${email}.png`); }
        catch { try { avatar = require(`../images/${email}.jpg`); }
        catch { avatar = require("../images/unKnown.png"); } }
        setAdmin({
          name: u.name || "مدير النظام",
          email: email || "admin@yu.edu",
          avatar,
          position: u.position || "admin",
        });
      }
    } catch {}
  }, []);

  // إحصاءات عامة
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const [studentsSnap, usersSnap] = await Promise.all([
          getDocs(collection(db, "students")),
          getDocs(collection(db, "users")),
        ]);

        const studentsCount = studentsSnap.size;
        const observersCount = usersSnap.docs.filter(
          d => String(d.data()?.position || "").toLowerCase() === "observer"
        ).length;
        setUsersTotal(usersSnap.size);

        let sessionsToday = 0;
        try {
          const qToday = query(
            collection(db, "sessions"),
            where("createdAt", ">=", startOfTodayTs()),
            where("createdAt", "<=", endOfTodayTs())
          );
          const snapToday = await getDocs(qToday);
          sessionsToday = snapToday.size;
        } catch {
          const all = await getDocs(collection(db, "sessions"));
          sessionsToday = all.docs.filter(d => isIsoToday(d.data()?.time)).length;
        }

        let recordsSnap;
        try {
          recordsSnap = await getDocs(
            query(
              collection(db, "exam_attendance_records"),
              where("verifiedAt", ">=", startOfTodayTs()),
              where("verifiedAt", "<=", endOfTodayTs())
            )
          );
        } catch {
          recordsSnap = { docs: [] };
        }
        const activeSet = new Set(
          recordsSnap.docs
            .map((d) => String(d.data()?.verifiedBy || "").trim().toLowerCase())
            .filter(Boolean)
        );
        const activeCameras = activeSet.size;

        let loginSnap;
        try {
          loginSnap = await getDocs(
            query(
              collection(db, "login_logs"),
              where("createdAt", ">=", startOfTodayTs()),
              where("createdAt", "<=", endOfTodayTs())
            )
          );
        } catch {
          loginSnap = { docs: [] };
        }
        const failedLogins = loginSnap.docs.filter(
          (d) => String(d.data()?.status || "").toLowerCase() === "failed"
        ).length;

        setStats({
          sessionsToday,
          studentsCount,
          observersCount,
          activeCameras,
          failedLogins,
        });
      } catch(e){ setErr("تعذر تحميل الإحصاءات"); console.error(e); }
      finally { setLoading(false); }
    })();
  }, []);

  // تحميل المواد + الجلسات + تنبيهات
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const [subSnap, sesSnap, usersSnap] = await Promise.all([
          getDocs(collection(db, "subjects")),
          getDocs(query(collection(db, "sessions"), orderBy("startTime", "desc"), limit(500))),
          getDocs(collection(db, "users")),
        ]);

        const subs = subSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) =>
            String(a.name || a.code).localeCompare(
              String(b.name || b.code),
              "ar"
            )
          );
        setSubjects(subs);

        const ses = sesSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) =>
            String(a.startTime || a.time || "").localeCompare(
              String(b.startTime || b.time || "")
            )
          );
        setSessions(ses);

        // تنبيهات بسيطة: القادمة خلال 24 ساعة + المنتهية خلال 24 ساعة + مراقبين جدد
        const now = new Date();
        const in24h = new Date(now.getTime() + 24*60*60*1000);
        const back24h = new Date(now.getTime() - 24*60*60*1000);

        const upcoming = ses
          .filter(s => {
            const st = s.startTime?.toDate ? s.startTime.toDate() : (s.time ? new Date(s.time) : null);
            return st && st >= now && st <= in24h;
          })
          .slice(0, 5)
          .map(s => {
            const sub = subs.find(x => x.code === s.subjectCode);
            const name = sub?.name ? `${sub.name} (${sub.code})` : s.subjectCode || "-";
            return { id: `up-${s.id}`, type: "info", text: `جلسة قريبة: ${name} — ${fmt(s.startTime || s.time)}`, ts: s.startTime || s.time };
          });

        const finished = ses
          .filter(s => {
            const et = s.endTime?.toDate ? s.endTime.toDate() : (s.endTime ? new Date(s.endTime) : null);
            return et && et >= back24h && et <= now;
          })
          .slice(0, 5)
          .map(s => {
            const sub = subs.find(x => x.code === s.subjectCode);
            const name = sub?.name ? `${sub.name} (${sub.code})` : s.subjectCode || "-";
            return { id: `fin-${s.id}`, type: "success", text: `انتهت جلسة: ${name} — ${fmt(s.endTime)}`, ts: s.endTime };
          });

        const newObservers = usersSnap.docs
          .filter(d => String(d.data()?.position || "").toLowerCase() === "observer")
          .filter(d => {
            const c = d.data()?.createdAt?.toDate?.() || null;
            if (!c) return false;
            return c >= back24h && c <= now;
          })
          .slice(0, 5)
          .map(d => ({ id: `ob-${d.id}`, type: "warn", text: `تمت إضافة مراقب: ${d.data()?.name || d.data()?.email}`, ts: d.data()?.createdAt }));

        const list = [...upcoming, ...finished, ...newObservers]
          .sort((a,b) => {
            const ta = a.ts?.toDate ? a.ts.toDate().getTime() : new Date(a.ts || Date.now()).getTime();
            const tb = b.ts?.toDate ? b.ts.toDate().getTime() : new Date(b.ts || Date.now()).getTime();
            return tb - ta;
          }).slice(0, 6);

        setAlerts(list);
      } catch(e){ setErr("تعذر تحميل البيانات"); console.error(e); }
      finally { setLoading(false); }
    })();
  }, []);

  const selectedSubject = useMemo(
    () => subjects.find(s => s.name === selectedSubjectName) || null,
    [subjects, selectedSubjectName]
  );

  const statusOf = (s) => {
    const now = new Date();
    const st = s.startTime?.toDate ? s.startTime.toDate() : new Date(s.startTime || s.time || "");
    const et = s.endTime?.toDate ? s.endTime.toDate() : new Date(s.endTime || "");
    if (!st || isNaN(st)) return "unknown";
    if (et && now > et) return "finished";
    if (now >= st && (!et || now <= et)) return "ongoing";
    return "upcoming";
  };

  // تصفية الجلسات + ترتيب + ترقيم
  const filtered = useMemo(() => {
    let list = sessions;

    if (selectedSubject)
      list = list.filter(s => String(s.subjectCode || "") === String(selectedSubject.code));

    if (qText.trim()) {
      const q = qText.trim();
      list = list.filter(s =>
        String(s.subjectCode || "").includes(q) ||
        String(s.section || "").includes(q) ||
        String(s.room || "").includes(q) ||
        String(s.observerName || s.observerEmail || "").includes(q)
      );
    }

    if (dateFrom) {
      const from = new Date(dateFrom);
      list = list.filter(s => {
        const st = s.startTime?.toDate ? s.startTime.toDate() : new Date(s.startTime || s.time || "");
        return st && !isNaN(st) && st >= from;
      });
    }
    if (dateTo) {
      const to = new Date(dateTo);
      list = list.filter(s => {
        const st = s.startTime?.toDate ? s.startTime.toDate() : new Date(s.startTime || s.time || "");
        return st && !isNaN(st) && st <= to;
      });
    }

    list = [...list].sort((a,b) => {
      const getKey = (x) => {
        if (sortKey === "start")   return new Date(x.startTime || x.time || 0).getTime();
        if (sortKey === "room")    return String(x.room || "");
        if (sortKey === "subject") return String(x.subjectCode || "");
        if (sortKey === "observer")return String(x.observerName || x.observerEmail || "");
        return 0;
      };
      const A = getKey(a); const B = getKey(b);
      if (A < B) return sortDir === "asc" ? -1 : 1;
      if (A > B) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

    return list;
  }, [sessions, selectedSubject, qText, dateFrom, dateTo, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => { if (page > totalPages) setPage(1); }, [totalPages, page]);
  const pageItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const exportCsv = () => {
    if (!filtered.length) return;
    const rows = [
      ["Subject", "Section", "Room", "Start", "End", "Observer", "Status"]
    ];
    filtered.forEach(s => {
      const sub = subjects.find(x => x.code === s.subjectCode);
      const nameShown = sub?.name ? `${sub.name} (${sub.code})` : (s.subjectCode || "-");
      rows.push([
        nameShown,
        s.section || "",
        s.room || "",
        fmt(s.startTime || s.time),
        fmt(s.endTime),
        s.observerName || s.observerEmail || "",
        statusOf(s)
      ]);
    });
    const csv = rows.map(r=>r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "sessions.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const handleChangeAvatar = () =>
    navigate("/change-avatar", { state: { email: admin.email } });
  const handleChangePassword = () =>
    navigate("/change-password", { state: { email: admin.email } });
  const handleVerify = () => navigate("/face-check");

  return (
    <div className="admin-page" dir="rtl">
      <div className="admin-page2">
        
        {/* الشريط الجانبي */}
        <aside className="user-information">
          <img src={admin.avatar} alt="صورة المدير" className="admin-avatar" />
          <h2>{admin.name}</h2>
          <h3>{admin.email} : البريد الإلكتروني</h3>
          <div className="role-chip">الدور: {admin.position || "admin"}</div>

          <div className="user-actions">
            <button className="ghost" onClick={handleChangeAvatar}>
              <MdImage size={16} /> تغيير الصورة
            </button>
            <button className="ghost" onClick={handleChangePassword}>
              <MdKey size={16} /> تغيير كلمة المرور
            </button>
            <button className="primary" onClick={handleVerify}>
              <TbFaceId size={16} /> التحقق من وجه الطالب
            </button>
          </div>

          <div className="note">
            <h1>التنبيهات</h1>
            <ul className="note-list">
              {alerts.length === 0 ? (
                <li className="item muted">لا توجد تنبيهات حالياً</li>
              ) : alerts.map(a => (
                <li key={a.id} className={`item ${a.type}`}>
                  <span className="dot" />
                  <span className="text">{a.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* كروت إحصائيات */}
        <section className="kdi-grid">
          <div className="kdi-card">
            <h3><MdSchedule /> عدد الجلسات اليوم</h3>
            <p>{stats.sessionsToday}</p>
          </div>
          <div className="kdi-card">
            <h3><MdPeople /> عدد الطلاب</h3>
            <p>{stats.studentsCount}</p>
          </div>
          <div className="kdi-card">
            <h3><MdCheckCircle /> عدد المراقبين</h3>
            <p>{stats.observersCount}</p>
          </div>
          <div className="kdi-card">
            <h3><MdAccessTime /> زمن الاستجابة</h3>
            <p>1.2 ث</p>
          </div>
          <div className="kdi-card">
            <h3><MdSchedule /> إجمالي الجلسات</h3>
            <p>{sessions.length}</p>
          </div>
          <div className="kdi-card">
            <h3><MdPeople /> إجمالي المستخدمين</h3>
            <p>{usersTotal}</p>
          </div>
          <div className="kdi-card">
            <h3><MdDesktopMac /> الكاميرات النشطة اليوم</h3>
            <p>{stats.activeCameras}</p>
          </div>
          <div className="kdi-card">
            <h3><FaShieldAlt /> محاولات دخول فاشلة</h3>
            <p>{stats.failedLogins}</p>
          </div>
        </section>


        {/* فلاتر الجلسات */}
        <section className="exam-filter">
          <h3><MdFilterList /> بحث الجلسات</h3>
          <div className="controls">
            <div className="ctrl">
              <label>اسم المادة</label>
              <select
                value={selectedSubjectName}
                onChange={(e)=>{ setSelectedSubjectName(e.target.value); setPage(1); }}
              >
                <option value="">الكل</option>
                {subjects.map(s => (
                  <option key={s.id} value={s.name || s.code}>
                    {s.name || s.code}{s.name ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="ctrl">
              <label>نص حر</label>
              <div className="with-icon">
                <MdSearch />
                <input
                  placeholder="ابحث: القاعة، المراقب، الرمز…"
                  value={qText}
                  onChange={(e)=>{ setQText(e.target.value); setPage(1); }}
                />
              </div>
            </div>

            <div className="ctrl">
              <label>من</label>
              <input type="date" value={dateFrom} onChange={(e)=>{ setDateFrom(e.target.value); setPage(1); }} />
            </div>
            <div className="ctrl">
              <label>إلى</label>
              <input type="date" value={dateTo} onChange={(e)=>{ setDateTo(e.target.value); setPage(1); }} />
            </div>

            <div className="quick">
              <button type="button" onClick={()=>{
                const now = new Date();
                const pad = (n)=>String(n).padStart(2,"0");
                const from = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
                setDateFrom(from); setDateTo(from); setPage(1);
              }}>اليوم</button>

              <button type="button" onClick={()=>{
                const now = new Date();
                const pad = (n)=>String(n).padStart(2,"0");
                const from = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
                const toD = new Date(now.getTime()+7*24*60*60*1000);
                const to = `${toD.getFullYear()}-${pad(toD.getMonth()+1)}-${pad(toD.getDate())}`;
                setDateFrom(from); setDateTo(to); setPage(1);
              }}>الأسبوع القادم</button>

              <button type="button" className="ghost" onClick={()=>{
                setDateFrom(""); setDateTo(""); setSelectedSubjectName(""); setQText(""); setPage(1);
              }}>مسح</button>
            </div>
          </div>
        </section>

        {/* النتائج */}
        <section className="filter-resulte">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th onClick={()=>toggleSort("subject")} data-sort={sortKey==="subject"?sortDir:undefined}>المادة</th>
                  <th onClick={()=>toggleSort("room")} data-sort={sortKey==="room"?sortDir:undefined}>القاعة</th>
                  <th>الحالة</th>
                  <th onClick={()=>toggleSort("start")} data-sort={sortKey==="start"?sortDir:undefined}>الوقت (من — إلى)</th>
                  <th onClick={()=>toggleSort("observer")} data-sort={sortKey==="observer"?sortDir:undefined}>المراقب</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [...Array(5)].map((_,i)=>(
                    <tr key={`sk-${i}`} className="skeleton">
                      <td colSpan={5}><div className="line" /></td>
                    </tr>
                  ))
                ) : pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="no-data">
                      {selectedSubjectName || qText || dateFrom || dateTo ? "لا نتائج مطابقة" : "لا توجد بيانات بعد"}
                    </td>
                  </tr>
                ) : pageItems.map(s => {
                  const sub = subjects.find(x => x.code === s.subjectCode);
                  const nameShown = sub?.name ? `${sub.name} (${sub.code})` : (s.subjectCode || "-");
                  const start = fmt(s.startTime || s.time);
                  const end   = fmt(s.endTime);
                  const obs   = s.observerName || s.observerEmail || "-";
                  const st = statusOf(s);
                  return (
                    <tr key={s.id}>
                      <td>{nameShown}</td>
                      <td>{s.room || "-"}</td>
                      <td>
                        <span className={`badge ${st}`}>
                          {st === "upcoming" && "قريب"}
                          {st === "ongoing" && "قائم"}
                          {st === "finished" && "انتهى"}
                          {st === "unknown" && "غير معروف"}
                        </span>
                      </td>
                      <td>{start} {" — "} {end || "-"}</td>
                      <td>{obs}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>السابق</button>
            <span>صفحة {page} من {totalPages}</span>
            <button disabled={page>=totalPages} onClick={()=>setPage(p=>p+1)}>التالي</button>
          </div>
        </section>
      </div>
    </div>
  );
}
