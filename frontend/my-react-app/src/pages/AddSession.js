import React, { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";
import { MdSave, MdCancel, MdSchedule, MdMeetingRoom, MdPersonSearch } from "react-icons/md";
import "./AddSession.css";

export default function AddSession() {
  const [observers, setObservers] = useState([]);
  const [loadingObservers, setLoadingObservers] = useState(true);
  const [selectedObserver, setSelectedObserver] = useState("");
  const [room, setRoom] = useState("");
  const [sessionTime, setSessionTime] = useState("");
  const [status, setStatus] = useState({ type: "", msg: "" });
  const [submitting, setSubmitting] = useState(false);
  const [obsQuery, setObsQuery] = useState("");

  // وقت افتراضي: أقرب نصف ساعة قادمة
  useEffect(() => {
    const now = new Date();
    const m = now.getMinutes();
    const rounded = new Date(now);
    rounded.setMinutes(m < 30 ? 30 : 60, 0, 0);
    const pad = (n) => String(n).padStart(2, "0");
    const local = `${rounded.getFullYear()}-${pad(rounded.getMonth() + 1)}-${pad(
      rounded.getDate()
    )}T${pad(rounded.getHours())}:${pad(rounded.getMinutes())}`;
    setSessionTime(local);
  }, []);

  // جلب المراقبين
  useEffect(() => {
    const fetchObservers = async () => {
      try {
        setLoadingObservers(true);
        // إن كانت مجموعة users كبيرة، استخدم where بدل الجلب الكلي
        const qUsers = query(collection(db, "users"), where("position", "==", "observer"));
        const snapshot = await getDocs(qUsers);
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setObservers(list);
      } catch (err) {
        console.error("Firestore error fetching observers:", err);
        setStatus({ type: "error", msg: "فشل تحميل أسماء المراقبين" });
      } finally {
        setLoadingObservers(false);
      }
    };
    fetchObservers();
  }, []);

  // فلترة أسماء المراقبين محليًا
  const filteredObservers = useMemo(() => {
    const q = obsQuery.trim();
    if (!q) return observers;
    return observers.filter(
      (o) =>
        String(o.name || "").includes(q) ||
        String(o.email || "").includes(q)
    );
  }, [obsQuery, observers]);

  const minLocalDateTime = useMemo(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }, []);

  const resetStatus = () => setStatus({ type: "", msg: "" });

  const validate = () => {
    if (!selectedObserver || !room.trim() || !sessionTime) {
      return "أدخل كل الحقول";
    }
    // منع الماضي
    const chosen = new Date(sessionTime);
    if (isNaN(chosen.getTime()) || chosen < new Date()) {
      return "اختر وقتًا لاحقًا من الآن";
    }
    if (!/^[\w\- ]{2,}$/u.test(room.trim())) {
      return "اسم القاعة غير صالح";
    }
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    resetStatus();
    const v = validate();
    if (v) {
      setStatus({ type: "warn", msg: `⚠️ ${v}` });
      return;
    }
    setSubmitting(true);
    try {
      // تحقّق تعارض: نفس القاعة ونفس الـ datetime بالضبط
      const qSessions = query(
        collection(db, "sessions"),
        where("room", "==", room.trim()),
        where("time", "==", sessionTime),
        limit(1)
      );
      const existing = await getDocs(qSessions);
      if (!existing.empty) {
        setStatus({ type: "warn", msg: "يوجد سجل بنفس القاعة والوقت." });
        setSubmitting(false);
        return;
      }

      const observerObj = observers.find((o) => (o.email || "") === selectedObserver);

      // معلومات منشئ السجل إن وجدت
      let createdBy = null;
      try {
        const raw = localStorage.getItem("currentUser");
        if (raw) {
          const u = JSON.parse(raw);
          createdBy = { name: u?.name || "", email: u?.email || "", role: u?.position || "" };
        }
      } catch {}

      await addDoc(collection(db, "sessions"), {
        observerEmail: selectedObserver,
        observerName: observerObj?.name || "",
        room: room.trim(),
        time: sessionTime, // ISO local string من input
        createdAt: serverTimestamp(),
        createdBy,
        status: "scheduled",
      });

      setStatus({ type: "ok", msg: "تم حفظ الجلسة بنجاح" });
      setSelectedObserver("");
      setRoom("");
      // أبقِ الوقت كما هو كي يضيف عدة جلسات متقاربة
    } catch (err) {
      console.error("Firestore error:", err);
      setStatus({ type: "error", msg: "فشل حفظ الجلسة: " + err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="add-session-page" dir="rtl">
      <h2 className="title">إضافة جلسة</h2>

      <form onSubmit={handleSubmit} className="add-session-form" noValidate>
        {/* المراقب */}
        <div className="form-group">
          <label>اسم المراقب</label>
          <div className="observer-row">
            <span className="icon"><MdPersonSearch size={18} /></span>
            <input
              type="search"
              className="observer-search"
              placeholder="ابحث بالاسم أو البريد…"
              value={obsQuery}
              onChange={(e) => setObsQuery(e.target.value)}
              aria-label="بحث عن مراقب"
            />
          </div>

          <select
            value={selectedObserver}
            onChange={(e) => setSelectedObserver(e.target.value)}
            disabled={loadingObservers}
          >
            <option value="">{loadingObservers ? "جارِ التحميل…" : "اختر مراقبًا"}</option>
            {filteredObservers.map((obs, i) => (
              <option key={obs.id || i} value={obs.email}>
                {obs.name || obs.email} ({obs.email})
              </option>
            ))}
          </select>
        </div>

        {/* القاعة */}
        <div className="form-group">
          <label>مكان القاعة</label>
          <div className="input-with-icon">
            <span className="icon"><MdMeetingRoom size={18} /></span>
            <input
              type="text"
              placeholder="مثال: MQ-208"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              autoComplete="off"
              inputMode="text"
            />
          </div>
        </div>

        {/* الوقت */}
        <div className="form-group">
          <label>وقت الجلسة</label>
          <div className="input-with-icon">
            <span className="icon"><MdSchedule size={18} /></span>
            <input
              type="datetime-local"
              value={sessionTime}
              onChange={(e) => setSessionTime(e.target.value)}
              min={minLocalDateTime}
            />
          </div>
          <small className="hint">لا يُسمح بوقت ماضٍ. سيتم رفضه.</small>
        </div>

        {/* الإجراءات */}
        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={submitting}>
            <MdSave size={18} />
            <span>{submitting ? "جارِ الحفظ…" : "حفظ"}</span>
          </button>
          <button type="button" className="btn ghost" onClick={() => window.history.back()}>
            <MdCancel size={18} />
            <span>إلغاء</span>
          </button>
        </div>

        {/* شريط الحالة */}
        {status.msg ? (
          <div
            className={`status ${status.type === "ok" ? "ok" : status.type === "warn" ? "warn" : status.type === "error" ? "error" : ""}`}
            role="status"
            aria-live="polite"
          >
            {status.msg}
          </div>
        ) : null}
      </form>

      {/* آخر الجلسات المختصرة لإشارة بصرية */}
      <RecentSessionsPreview />
    </div>
  );
}

/** معاينة بسيطة لآخر الجلسات — اختيارية */
function RecentSessionsPreview() {
  const [items, setItems] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      try {
        // لخفض التكلفة: snapshot واحد بترتيب زمني تنازلي حسب time النصي
        const snap = await getDocs(query(collection(db, "sessions"), orderBy("time", "desc"), limit(5)));
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        setErr("تعذّر جلب آخر الجلسات");
      }
    })();
  }, []);

  if (err) return <p className="hint" style={{ color: "#b91c1c" }}>{err}</p>;
  if (!items.length) return null;

  return (
    <div className="recent-card">
      <h3>آخر الجلسات</h3>
      <ul>
        {items.map((s) => (
          <li key={s.id}>
            <span className="dot" />
            <span className="r-room">{s.room}</span>
            <span className="r-time">{s.time}</span>
            <span className="r-obs">{s.observerName || s.observerEmail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
