// AddObserver.jsx
import React, { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  setDoc,
} from "firebase/firestore";
import "./AddObserver.css";
import { RiUserSharedFill } from "react-icons/ri";
import { FaUsers } from "react-icons/fa";
import {
  MdSearch,
  MdFilterList,
  MdDownload,
  MdCheckCircle,
  MdErrorOutline,
  MdDelete,
} from "react-icons/md";
import { FACULTIES } from "../constants/faculties";

export default function AddObserver() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    idNumber: "",
    college: "",
    phone: "",
    password: "",
    active: true,
    position: "observer",
  });
  const [status, setStatus] = useState({ type: "", msg: "" });
  const [saving, setSaving] = useState(false);

  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);

  const [qText, setQText] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [sortKey, setSortKey] = useState("createdAt");
  const [sortDir, setSortDir] = useState("desc");
  const [actionStatus, setActionStatus] = useState({ type: "", msg: "" });
  const [busyMap, setBusyMap] = useState({});

  const currentEmail = useMemo(() => {
    try {
      const raw = localStorage.getItem("currentUser");
      if (!raw) return "";
      const parsed = JSON.parse(raw);
      return String(parsed.email || "").toLowerCase();
    } catch {
      return "";
    }
  }, []);

  useEffect(() => {
    const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map(d => ({
          id: d.id,
          ...d.data(),
          createdAt: d.data().createdAt?.toDate?.() || null
        }));
        setUsers(list);
        setLoadingUsers(false);
      },
      () => setLoadingUsers(false)
    );
    return () => unsub();
  }, []);

  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (name === "position") {
      setForm((p) => ({
        ...p,
        position: value,
        college: value === "teacher" ? p.college : "",
      }));
      return;
    }
    setForm((p) => ({ ...p, [name]: type === "checkbox" ? checked : value }));
  };

  const emailExists = useMemo(
    () => !!form.email && users.some(u => String(u.email || "").toLowerCase() === String(form.email).toLowerCase()),
    [form.email, users]
  );
  const idExists = useMemo(
    () => !!form.idNumber && users.some(u => String(u.idNumber || "").trim() === String(form.idNumber).trim()),
    [form.idNumber, users]
  );

  const passScore = useMemo(() => {
    const s = String(form.password || "");
    let score = 0;
    if (s.length >= 8) score++;
    if (/[A-Z]/.test(s)) score++;
    if (/[a-z]/.test(s)) score++;
    if (/\d/.test(s)) score++;
    if (/[^A-Za-z0-9]/.test(s)) score++;
    return score;
  }, [form.password]);

  const passLabel = ["ضعيفة جدًا", "ضعيفة", "متوسطة", "جيدة", "قوية", "ممتازة"][passScore] || "ضعيفة جدًا";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ type: "", msg: "" });

    if (
      !form.name ||
      !form.email ||
      !form.password ||
      !form.idNumber
    ) {
      setStatus({ type: "warn", msg: "⚠️ يرجى إدخال كل الحقول المطلوبة" });
      return;
    }
    if (form.position === "teacher" && !form.college) {
      setStatus({ type: "warn", msg: "⚠️ اختر الكلية للمعلّم" });
      return;
    }
    if (emailExists) {
      setStatus({ type: "error", msg: "❌ البريد الإلكتروني مستخدم بالفعل" });
      return;
    }
    if (idExists) {
      setStatus({ type: "error", msg: "❌ رقم الهوية مستخدم بالفعل" });
      return;
    }

    try {
      setSaving(true);
      const secret = process.env.REACT_APP_ADMIN_API_SECRET || "";
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret,
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password.trim(),
          position: form.position,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.ok) {
        const msg = data?.detail || data?.error || "فشل إنشاء المستخدم";
        throw new Error(msg);
      }

      if (data?.uid) {
        await setDoc(
          doc(db, "users", data.uid),
          {
            idNumber: form.idNumber.trim(),
            phone: form.phone.trim(),
            active: !!form.active,
            college: form.position === "teacher" ? form.college : "",
          },
          { merge: true }
        );
      }

      setStatus({ type: "ok", msg: "✅ تم إنشاء المستخدم وإضافته للمصادقة" });
      setForm({
        name: "",
        email: "",
        idNumber: "",
        college: "",
        phone: "",
        password: "",
        active: true,
        position: "observer",
      });
    } catch (err) {
      console.error(err);
      setStatus({ type: "error", msg: `❌ ${err.message || "فشل إنشاء المستخدم"}` });
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = useMemo(() => {
    let list = users;

    if (qText.trim()) {
      const q = qText.trim().toLowerCase();
      list = list.filter(u =>
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.email || "").toLowerCase().includes(q) ||
        String(u.idNumber || "").toLowerCase().includes(q) ||
        String(u.department || "").toLowerCase().includes(q) ||
        String(u.phone || "").toLowerCase().includes(q) ||
        String(u.position || "").toLowerCase().includes(q)
      );
    }

    if (roleFilter) {
      list = list.filter(u => String(u.position || "").toLowerCase() === roleFilter);
    }

    if (activeFilter) {
      const v = activeFilter === "true";
      list = list.filter(u => !!u.active === v);
    }

    const getKey = (x) => {
      if (sortKey === "name") return String(x.name || "").toLowerCase();
      if (sortKey === "email") return String(x.email || "").toLowerCase();
      if (sortKey === "position") return String(x.position || "").toLowerCase();
      if (sortKey === "createdAt") return x.createdAt ? x.createdAt.getTime() : 0;
      return 0;
    };

    list = [...list].sort((a, b) => {
      const A = getKey(a);
      const B = getKey(b);
      if (A < B) return sortDir === "asc" ? -1 : 1;
      if (A > B) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

    return list;
  }, [users, qText, roleFilter, activeFilter, sortKey, sortDir]);

  const count = filteredUsers.length;

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const toggleActive = async (user, desiredActive) => {
    setActionStatus({ type: "", msg: "" });
    if (!user?.email) {
      setActionStatus({ type: "error", msg: "لا يمكن تحديث المستخدم بدون بريد إلكتروني." });
      return;
    }

    const isSelf = currentEmail && currentEmail === String(user.email || "").toLowerCase();
    if (isSelf && desiredActive === false) {
      setActionStatus({ type: "warn", msg: "لا يمكنك تعطيل الحساب الذي تستخدمه حالياً لحماية الوصول." });
      return;
    }

    setBusyMap((p) => ({ ...p, [user.id]: true }));
    try {
      const secret = process.env.REACT_APP_ADMIN_API_SECRET || "";
      const res = await fetch("/api/admin/set-user-status", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret,
        },
        body: JSON.stringify({
          uid: user.id,
          email: user.email,
          active: desiredActive,
        }),
      });

      const rawText = await res.text();
      let data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch (_) {}

      if (!res.ok || !data?.ok) {
        const detail = data?.detail || data?.error || rawText || "toggle_failed";
        throw new Error(detail);
      }

      setActionStatus({ type: "ok", msg: desiredActive ? "تم تفعيل المستخدم." : "تم تعطيل المستخدم." });
    } catch (err) {
      console.error(err);
      setActionStatus({ type: "error", msg: `تعذر تحديث حالة المستخدم: ${err.message || ""}` });
    } finally {
      setBusyMap((p) => {
        const copy = { ...p };
        delete copy[user.id];
        return copy;
      });
    }
  };

  const deleteUser = async (user) => {
    setActionStatus({ type: "", msg: "" });
    if (!user?.id || !user?.email) {
      setActionStatus({ type: "error", msg: "لا يمكن حذف مستخدم بدون معرف أو بريد إلكتروني." });
      return;
    }

    const isSelf = currentEmail && currentEmail === String(user.email || "").toLowerCase();
    if (isSelf) {
      setActionStatus({ type: "warn", msg: "لا يمكنك حذف الحساب الذي تستخدمه حالياً." });
      return;
    }

    const confirmed = window.confirm(`هل أنت متأكد من حذف الحساب (${user.email})؟ هذا الإجراء لا يمكن التراجع عنه.`);
    if (!confirmed) return;

    setBusyMap((p) => ({ ...p, [user.id]: true }));
    try {
      const secret = process.env.REACT_APP_ADMIN_API_SECRET || "";
      const res = await fetch("/api/admin/delete-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": secret,
        },
        body: JSON.stringify({ uid: user.id, email: user.email }),
      });

      const rawText = await res.text();
      let data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch (_) {}

      if (!res.ok || !data?.ok) {
        const detail = data?.detail || data?.error || rawText || "delete_failed";
        throw new Error(detail);
      }

      setActionStatus({
        type: "ok",
        msg: data?.authDeleted === false
          ? "تم حذف الحساب من السجلات (كان محذوفاً مسبقاً في المصادقة)."
          : "تم حذف الحساب بنجاح."
      });
      setUsers((prev) => prev.filter((u) => u.id !== user.id && String(u.email || "").toLowerCase() !== String(user.email || "").toLowerCase()));
    } catch (err) {
      console.error(err);
      setActionStatus({ type: "error", msg: `فشل حذف الحساب: ${err.message || ""}` });
    } finally {
      setBusyMap((p) => {
        const copy = { ...p };
        delete copy[user.id];
        return copy;
      });
    }
  };

  const exportCsv = () => {
    if (!filteredUsers.length) return;
    const rows = [["Name","Email","ID","Department","Phone","Role","Active","CreatedAt"]];
    filteredUsers.forEach(u => {
      rows.push([
        u.name || "",
        u.email || "",
        u.idNumber || "",
        u.department || "",
        u.phone || "",
        u.position || "",
        u.active ? "Yes" : "No",
        u.createdAt ? u.createdAt.toISOString() : ""
      ]);
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "users.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="yuau-container" dir="rtl">
      {/* العمود الأيسر: إضافة مستخدم */}
      <section className="yuau-form-card">
        <h2><RiUserSharedFill size={24} /> إضافة مستخدم</h2>

        <form className="yuau-form" onSubmit={handleSubmit} noValidate>
          <div className="yuau-row">
            <div className="yuau-group">
              <label>الاسم الكامل</label>
              <input
                name="name"
                type="text"
                placeholder="أدخل الاسم الكامل"
                value={form.name}
                onChange={onChange}
                required
                className="yuau-input"
              />
            </div>

            <div className="yuau-group">
              <label>البريد الإلكتروني</label>
              <input
                name="email"
                type="email"
                placeholder="example@yu.edu"
                value={form.email}
                onChange={onChange}
                required
                className={`yuau-input ${emailExists ? "yuau-invalid" : ""}`}
              />
              {emailExists && <div className="yuau-hint yuau-err">هذا البريد مسجّل مسبقًا</div>}
            </div>

            <div className="yuau-group">
              <label>رقم الهوية / الموظف</label>
              <input
                name="idNumber"
                type="text"
                placeholder="أدخل رقم الهوية"
                value={form.idNumber}
                onChange={onChange}
                required
                className={`yuau-input ${idExists ? "yuau-invalid" : ""}`}
              />
              {idExists && <div className="yuau-hint yuau-err">رقم الهوية مستخدم مسبقًا</div>}
            </div>

            <div className="yuau-group">
              <label>رقم الهاتف</label>
              <input
                name="phone"
                type="tel"
                placeholder="07XXXXXXXX"
                value={form.phone}
                onChange={onChange}
                className="yuau-input"
              />
            </div>

            <div className="yuau-group">
              <label>كلمة مرور مؤقتة</label>
              <input
                name="password"
                type="password"
                placeholder="********"
                value={form.password}
                onChange={onChange}
                required
                className="yuau-input"
              />
              <div className={`yuau-pass s${passScore}`}>
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="yuau-hint">قوة الكلمة: {passLabel}</div>
            </div>

            <div className="yuau-group">
              <label>الدور</label>
              <select
                name="position"
                value={form.position}
                onChange={onChange}
                required
                className="yuau-input"
              >
                <option value="observer">مراقب</option>
                <option value="teacher">مدرّس</option>
                <option value="admin">مدير</option>
              </select>
            </div>

            {form.position === "teacher" && (
              <div className="yuau-group">
                <label>الكلية</label>
                <select
                  name="college"
                  value={form.college}
                  onChange={onChange}
                  className="yuau-input yuau-select"
                >
                  <option value="">اختر الكلية</option>
                  {FACULTIES.map((faculty) => (
                    <option key={faculty.name} value={faculty.name}>
                      {faculty.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="yuau-group yuau-check">
              <label className="yuau-checkline">
                <input
                  type="checkbox"
                  name="active"
                  checked={form.active}
                  onChange={onChange}
                  className="yuau-input"
                />
                حساب نشط
              </label>
            </div>
          </div>

          <div className="yuau-actions">
            <button type="submit" disabled={saving}>
              {saving ? "جارٍ الحفظ…" : "حفظ"}
            </button>
            <button type="button" onClick={() => window.history.back()}>
              إلغاء
            </button>
          </div>

          {status.msg && (
            <div className={`yuau-status ${status.type}`}>
              {status.type === "ok" && <MdCheckCircle size={18} />}
              {status.type !== "ok" && <MdErrorOutline size={18} />}
              <span>{status.msg}</span>
            </div>
          )}
        </form>
      </section>

      {/* العمود الأيمن: جدول المستخدمين */}
      <section className="yuau-table-card">
        <div className="yuau-topbar">
          <h2><FaUsers size={22} /> قائمة المستخدمين</h2>
          <div className="yuau-tools">
            <div className="yuau-with-icon">
              <MdSearch />
              <input
                type="search"
                placeholder="بحث بالاسم، البريد، الهوية، القسم…"
                value={qText}
                onChange={(e) => setQText(e.target.value)}
              />
            </div>
            <div className="yuau-filters">
              <MdFilterList />
              <select value={roleFilter} onChange={(e)=>setRoleFilter(e.target.value)}>
                <option value="">كل الأدوار</option>
                <option value="admin">مدير</option>
                <option value="teacher">مدرّس</option>
                <option value="observer">مراقب</option>
              </select>
              <select value={activeFilter} onChange={(e)=>setActiveFilter(e.target.value)}>
                <option value="">الكل</option>
                <option value="true">نشط</option>
                <option value="false">غير نشط</option>
              </select>
            </div>
            <button className="yuau-export" onClick={exportCsv}><MdDownload size={18}/> تصدير</button>
          </div>
        </div>

        <div className="yuau-meta">
          <span>العدد: {count}</span>
          <span className="yuau-sep">•</span>
          <span>ترتيب حسب: <b>{sortKey}</b> ({sortDir})</span>
        </div>

        {actionStatus.msg && (
          <div className={`yuau-status ${actionStatus.type}`}>
            <span>{actionStatus.msg}</span>
          </div>
        )}

        <div className="yuau-table-wrap">
          <table>
            <thead>
              <tr>
                <th onClick={()=>toggleSort("name")} data-sort={sortKey==="name"?sortDir:undefined}>الاسم</th>
                <th onClick={()=>toggleSort("email")} data-sort={sortKey==="email"?sortDir:undefined}>البريد الإلكتروني</th>
                <th>رقم الهوية</th>
                <th>القسم</th>
                <th>الهاتف</th>
                <th onClick={()=>toggleSort("position")} data-sort={sortKey==="position"?sortDir:undefined}>الدور</th>
                <th>نشط</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {loadingUsers ? (
                [...Array(5)].map((_,i)=>(
                  <tr key={`sk-${i}`} className="yuau-skel">
                    <td colSpan={8}><div className="yuau-line" /></td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr><td colSpan={8} className="yuau-nodata">لا توجد بيانات مطابقة</td></tr>
              ) : (
                filteredUsers.map(u => (
                  <tr key={u.id}>
                    <td>{u.name || "-"}</td>
                    <td>{u.email || "-"}</td>
                    <td>{u.idNumber || "-"}</td>
                    <td>{u.department || "-"}</td>
                    <td>{u.phone || "-"}</td>
                    <td><span className={`yuau-badge yuau-role-${String(u.position || "").toLowerCase()}`}>{u.position || "-"}</span></td>
                    <td>
                      <span className={`yuau-badge ${u.active ? "yuau-ok" : "yuau-warn"}`}>
                        {u.active ? "نعم" : "لا"}
                      </span>
                    </td>
                    <td>
                      <div className="yuau-row-actions">
                        <button
                          type="button"
                          className={`yuau-mini-btn ${u.active ? "danger" : "ok"}`}
                          onClick={()=>toggleActive(u, !u.active)}
                          disabled={!!busyMap[u.id]}
                        >
                          {busyMap[u.id] ? "..." : (u.active ? "تعطيل" : "تفعيل")}
                        </button>
                        <button
                          type="button"
                          className="yuau-mini-btn delete"
                          onClick={()=>deleteUser(u)}
                          disabled={!!busyMap[u.id]}
                        >
                          {busyMap[u.id] ? "..." : <><MdDelete size={16} /> حذف</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
