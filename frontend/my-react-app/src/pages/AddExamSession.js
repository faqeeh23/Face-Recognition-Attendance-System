// AddExamSession.jsx
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db } from "../firebase";
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from "firebase/firestore";
import { MdCancel, MdMeetingRoom, MdPersonSearch, MdSave, MdSchedule, MdSearch, MdSubject, MdTimer } from "react-icons/md";
import "./AddExamSession.css";

export default function AddExamSession() {
  const [observers, setObservers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: "", msg: "" });

  const [form, setForm] = useState({
    subjectCode: "",
    section: "",
    room: "",
    startTime: "",
    endTime: "",
    observerEmail: "",
  });

  const [observerQuery, setObserverQuery] = useState("");
  const [subjectQuery, setSubjectQuery] = useState("");

  const minStartLocal = useMemo(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }, []);

  useEffect(() => {
    const now = new Date();
    const base = new Date(now.getTime() + 60 * 60 * 1000);
    const end = new Date(base.getTime() + 2 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (d) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    setForm((p) => ({ ...p, startTime: fmt(base), endTime: fmt(end) }));
  }, []);
// جلب معلومات المراقبين 
  useEffect(() => {
    (async () => {
      try {
        const qObs = query(collection(db, "users"), where("position", "==", "observer"));
        const snapObs = await getDocs(qObs);
        setObservers(
          snapObs.docs.map((d) => {
            const x = d.data();
            return { id: d.id, name: x.name || x.email, email: x.email };
          })
        );
        const snapSub = await getDocs(collection(db, "subjects"));
        const subList = snapSub.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        setSubjects(subList);
      } catch (e) {
        console.error(e);
        setStatus({ type: "error", msg: "حدث خطأ أثناء جلب البيانات، حاول مجدداً." });
      }
    })();
  }, []);
//قائمة مراقبين مفلترة حسب نص البحث
  const filteredObservers = useMemo(() => {
    const q = observerQuery.trim();
    if (!q) return observers;//إذا مربع البحث فارغ، إرجاع جميع المراقبين
    return observers.filter((o) => String(o.name || "").includes(q) || String(o.email || "").includes(q));
  }, [observerQuery, observers]);

  const filteredSubjects = useMemo(() => {
    const q = subjectQuery.trim();
    if (!q) return subjects;//إذا مربع البحث فارغ، إرجاع جميع المواد
    return subjects.filter((s) => String(s.code || "").includes(q) || String(s.name || "").includes(q));
  }, [subjectQuery, subjects]);
//يُستدعى عند أي تغيير في <input> أو <select>
  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((p) => ({ ...p, [name]: value }));
    setStatus({ type: "", msg: "" });
  };

  const applyDuration = (minutes) => {
    if (!form.startTime) return;
    const start = new Date(form.startTime);
    const end = new Date(start.getTime() + minutes * 60 * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (d) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    setForm((p) => ({ ...p, endTime: fmt(end) }));
  };

  const validate = () => {
    const { subjectCode, room, startTime, endTime, observerEmail } = form;
    if (!subjectCode || !room || !startTime || !endTime || !observerEmail) {
      return "الرجاء تعبئة جميع الحقول المطلوبة";
    }
    const start = new Date(startTime);
    const end = new Date(endTime);
    if (isNaN(start) || isNaN(end)) return "التواريخ غير صالحة";
    if (end <= start) return "وقت الانتهاء يجب أن يكون بعد وقت البدء";
    if (start < new Date()) return "لا يمكن حجز جلسة في وقت سابق";
    if (!/^[\w\- ]{2,}$/u.test(room.trim())) return "اسم القاعة غير صالح";
    return "";
  };
//دالة كشف التعارض في اوقات الجلسات
  const hasOverlap = (aStartMs, aEndMs, bStartMs, bEndMs) => Math.max(aStartMs, bStartMs) < Math.min(aEndMs, bEndMs);

  const submit = async (e) => {
    e.preventDefault();//تمنع إعادة تحميل الصفحة
    setStatus({ type: "", msg: "" });

    const v = validate();//التحقق من صحة البيانات
    if (v) {
      setStatus({ type: "warn", msg: `تنبيه: ${v}` });
      return;
    }

    try {
      setSaving(true);
      const { subjectCode, section, room, startTime, endTime, observerEmail } = form;

      const start = new Date(startTime);
      const end = new Date(endTime);
      const startMs = start.getTime();
      const endMs = end.getTime();
// التحقق من التعارض مع الجلسات الأخرى
      const snapRoom = await getDocs(query(collection(db, "sessions"), where("room", "==", room.trim())));
      // جلب الجلسات التي يراقبها نفس المراقب
      const snapObs = await getDocs(query(collection(db, "sessions"), where("observerEmail", "==", observerEmail)));

      const conflicts = [];
      const checkDocs = [...snapRoom.docs, ...snapObs.docs];
      for (const d of checkDocs) {
        const s = d.data();
        const sStartMs = s.startMs ?? (s.startTime ? Date.parse(s.startTime) : undefined);
        const sEndMs = s.endMs ?? (s.endTime ? Date.parse(s.endTime) : undefined);
        if (!sStartMs || !sEndMs) continue;
        if (hasOverlap(startMs, endMs, sStartMs, sEndMs)) {
          conflicts.push({
            id: d.id,
            room: s.room,
            observerEmail: s.observerEmail,
            start: s.startTime || new Date(sStartMs).toISOString(),
            end: s.endTime || new Date(sEndMs).toISOString(),
          });
        }
      }

      if (conflicts.length) {
        setStatus({
          type: "warn",
          msg: `تم العثور على تعارض (${conflicts.length}). عدل القاعة أو المراقب أو الوقت.`,
        });
        setSaving(false);
        return;
      }

      const observer = observers.find((o) => o.email === observerEmail);
      let createdBy = null;
      try {
        const raw = localStorage.getItem("currentUser");
        if (raw) {
          const u = JSON.parse(raw);
          createdBy = { name: u?.name || "", email: u?.email || "", role: u?.position || "" };
        }
      } catch {}

      await addDoc(collection(db, "sessions"), {
        subjectCode,
        section: String(section || "").trim(),
        room: room.trim(),
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        time: start.toISOString(),
        startMs,
        endMs,
        observerEmail,
        observerName: observer?.name || "",
        createdAt: serverTimestamp(),
        createdBy,
        type: "exam",
        status: "scheduled",
      });

      setStatus({ type: "ok", msg: "تم حفظ الجلسة وربطها بالمراقب بنجاح" });
      setForm({ subjectCode: "", section: "", room: "", startTime: "", endTime: "", observerEmail: "" });
    } catch (e2) {
      console.error(e2);
      setStatus({ type: "error", msg: "تعذر الحفظ، حاول مجدداً" });
    } finally {
      setSaving(false);
    }
  };

  const minEnd = form.startTime || undefined;

  return (
    <div className="yuex-page" dir="rtl">
      <div className="yuex-hero">
        <div>
          <p className="yuex-eyebrow">لوحة الإدارة</p>
          <h2 className="yuex-title">إضافة جلسة امتحان</h2>
          <p className="yuex-sub">حدد المادة، القاعة، الوقت، والمراقب ثم احفظ الجلسة.</p>
        </div>
        <Link to="/admin" className="yuex-btn yuex-ghost">عودة للوحة</Link>
      </div>

      <form onSubmit={submit} className="yuex-form" noValidate>
        <div className="yuex-group">
          <label><MdSubject className="yuex-lbl-ic" /> المادة</label>
          <div className="yuex-with-icon">
            <MdSearch className="yuex-in-ic" />
            <input
              type="search"
              placeholder="ابحث عن المادة بالرمز أو الاسم"
              value={subjectQuery}
              onChange={(e) => setSubjectQuery(e.target.value)}
              aria-label="بحث عن مادة"
            />
          </div>
          <select name="subjectCode" value={form.subjectCode} onChange={onChange}>
            <option value="">اختر المادة</option>
            {filteredSubjects.map((s) => (
              <option key={s.id} value={s.code}>
                {s.code}{s.name ? ` - ${s.name}` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="yuex-group">
          <label>الشعبة <span className="yuex-muted">(اختياري)</span></label>
          <input
            name="section"
            placeholder="أدخل رقم الشعبة"
            value={form.section}
            onChange={onChange}
          />
        </div>

        <div className="yuex-group">
          <label><MdMeetingRoom className="yuex-lbl-ic" /> القاعة</label>
          <div className="yuex-with-icon">
            <MdMeetingRoom className="yuex-in-ic" />
            <input
              name="room"
              placeholder="مثال: MQ-208"
              value={form.room}
              onChange={onChange}
              autoComplete="off"
            />
          </div>
        </div>

        <div className="yuex-two-col">
          <div className="yuex-group">
            <label><MdSchedule className="yuex-lbl-ic" /> البدء</label>
            <div className="yuex-with-icon">
              <MdSchedule className="yuex-in-ic" />
              <input
                type="datetime-local"
                name="startTime"
                value={form.startTime}
                onChange={onChange}
                min={minStartLocal}
              />
            </div>
          </div>

          <div className="yuex-group">
            <label><MdSchedule className="yuex-lbl-ic" /> الانتهاء</label>
            <div className="yuex-with-icon">
              <MdSchedule className="yuex-in-ic" />
              <input
                type="datetime-local"
                name="endTime"
                value={form.endTime}
                onChange={onChange}
                min={minEnd}
              />
            </div>
            <div className="yuex-quick">
              <button type="button" onClick={() => applyDuration(60)}><MdTimer /> 60د</button>
              <button type="button" onClick={() => applyDuration(90)}><MdTimer /> 90د</button>
              <button type="button" onClick={() => applyDuration(120)}><MdTimer /> 120د</button>
            </div>
          </div>
        </div>

        <div className="yuex-group">
          <label><MdPersonSearch className="yuex-lbl-ic" /> المراقب</label>
          <div className="yuex-with-icon">
            <MdPersonSearch className="yuex-in-ic" />
            <input
              type="search"
              placeholder="ابحث بالاسم أو البريد"
              value={observerQuery}
              onChange={(e) => setObserverQuery(e.target.value)}
              aria-label="بحث عن مراقب"
            />
          </div>

          <select
            name="observerEmail"
            value={form.observerEmail}
            onChange={onChange}
          >
            <option value="">اختر المراقب</option>
            {filteredObservers.map((o) => (
              <option key={o.id} value={o.email}>
                {o.name} ({o.email})
              </option>
            ))}
          </select>
        </div>

        <div className="yuex-actions">
          <button className="yuex-btn yuex-primary" disabled={saving}>
            <MdSave size={18} />
            <span>{saving ? "جاري الحفظ..." : "حفظ"}</span>
          </button>
          <button type="button" className="yuex-btn yuex-ghost" onClick={() => window.history.back()}>
            <MdCancel size={18} />
            <span>إلغاء</span>
          </button>
        </div>

        {status.msg && (
          <div
            className={`yuex-status ${
              status.type === "ok" ? "ok" :
              status.type === "warn" ? "warn" :
              status.type === "error" ? "error" : ""
            }`}
            role="status"
            aria-live="polite"
          >
            {status.msg}
          </div>
        )}
      </form>

      <RecentSessions />
    </div>
  );
}

function RecentSessions() {
  const [items, setItems] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, "sessions"), orderBy("startTime", "desc"), limit(5)));
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        setErr("حدث خطأ أثناء تحميل الجلسات الأخيرة");
      }
    })();
  }, []);

  if (err) return <p className="yuex-hint yuex-err">{err}</p>;
  if (!items.length) return null;

  return (
    <div className="yuex-recent">
      <h3>أحدث الجلسات</h3>
      <ul>
        {items.map((s) => (
          <li key={s.id}>
            <span className="yuex-dot" />
            <span className="yuex-r-sub">{s.subjectCode}{s.section ? ` / ${s.section}` : ""}</span>
            <span className="yuex-r-room">{s.room}</span>
            <span className="yuex-r-time">
              {s.startTime} — {s.endTime}
            </span>
            <span className="yuex-r-obs">{s.observerName || s.observerEmail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
