import React, { useMemo, useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import UserDetailes from "./UserDetailes";
import "./TeacherPage.css";
import {
  MdAssignment,
  MdPersonAdd,
  MdPeople,
  MdMenuBook,
  MdFaceRetouchingNatural,
  MdAddCircleOutline,
  MdPlaylistAdd,
} from "react-icons/md";

export default function TeacherPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState("recent");
  const [count, setCount] = useState(0);

  // الإجراءات مع الأيقونات
  const actions = useMemo(
    () => [
      {
        to: "/attendance",
        title: "تسجيل الحضور",
        desc: "تتبُّع حضور الطلاب",
        icon: <MdAssignment size={28} />,
      },
      {
        to: "/addStudent",
        title: "إضافة طالب",
        desc: "إدخال بيانات طالب جديد",
        icon: <MdPersonAdd size={28} />,
      },
      {
        to: "/viewStudents",
        title: "عرض الطلاب",
        desc: "قائمة الطلاب وإدارتهم",
        icon: <MdPeople size={28} />,
      },
      {
        to: "/addSection",
        title: "فتح شعبة جديدة",
        desc: "إضافة شعبة إضافية لمادة موجودة",
        icon: <MdAddCircleOutline size={28} />,
      },
      {
        to: "/assign-subject",
        title: "تسجيل مادة لطالب",
        desc: "إضافة مواد إضافية لطلاب حاليين",
        icon: <MdPlaylistAdd size={28} />,
      },
      {
        to: "/viewSubjects",
        title: "عرض المواد",
        desc: "قائمة المواد ومحتواها",
        icon: <MdMenuBook size={28} />,
      },
      {
        to: "/face-check",
        title: "التحقق بالوجه",
        desc: "فتح أداة التحقق البيومتري",
        icon: <MdFaceRetouchingNatural size={28} />,
      },
    ],
    []
  );

  // البحث والترتيب
  const filtered = useMemo(() => {
    const q = query.trim();
    let list = actions.filter(
      (a) => !q || a.title.includes(q) || a.desc.includes(q)
    );
    if (sortKey === "alpha")
      list = [...list].sort((a, b) => a.title.localeCompare(b.title, "ar"));
    return list;
  }, [actions, query, sortKey]);

  useEffect(() => setCount(filtered.length), [filtered]);

  // اختصارات لوحة المفاتيح
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document
          .querySelector(".actions-toolbar input[type='search']")
          ?.focus();
      }
      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const item = filtered[idx];
        if (item) navigate(item.to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, navigate]);

  return (
    <div className="teacher-page" dir="rtl">
      <aside>
        <UserDetailes />
      </aside>

      <main className="teacher-actions">
        <header className="page-header">
          <div>
            <h2>لوحة المدرّس</h2>
          </div>

          {/* إحصاءات سريعة */}
          <section className="stats">
            <div className="stat">
              <span className="stat-label">طلاب اليوم</span>
              <span className="stat-value">28</span>
            </div>
            <div className="stat">
              <span className="stat-label">مواد مُفعّلة</span>
              <span className="stat-value">6</span>
            </div>
            <div className="stat">
              <span className="stat-label">تنبيهات</span>
              <span className="stat-value">2</span>
            </div>
          </section>
        </header>

        {/* أدوات الفرز والبحث */}
        <div className="actions-toolbar">
          <input
            type="search"
            placeholder="ابحث في الإجراءات…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="segmented">
            <button
              className={sortKey === "recent" ? "active" : ""}
              onClick={() => setSortKey("recent")}
            >
              الأحدث
            </button>
            <button
              className={sortKey === "alpha" ? "active" : ""}
              onClick={() => setSortKey("alpha")}
            >
              الأبجدية
            </button>
          </div>
          <span className="counter">العناصر: {count}</span>
        </div>

        {/* بطاقات الإجراءات */}
        <div className="button-group">
          {filtered.map((a, i) => (
            <Link key={a.to} to={a.to} className="action-card">
              <div className="card-icon">{a.icon}</div>
              <strong className="card-title">{a.title}</strong>
              <small className="card-desc">{a.desc}</small>
            </Link>
          ))}
        </div>

        {/* النشاط الأخير */}
        <section className="activity">
          <h3>النشاط الأخير</h3>
          <ul>
            <li>
              <span className="dot" /> تم تحديث درجات الصف 9B
            </li>
            <li>
              <span className="dot" /> إضافة مادة: علوم بيئية
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
