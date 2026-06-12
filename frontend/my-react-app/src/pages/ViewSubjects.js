import React, { useContext, useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { collection, getDocs } from "firebase/firestore";
import "./ViewSubjects.css";
import { FACULTIES } from "../constants/faculties";
import { AuthContext } from "./AuthContext";

export default function ViewSubjects() {
  const [subjects, setSubjects] = useState([]);
  const [status, setStatus] = useState("");
  const [collegeFilter, setCollegeFilter] = useState("");
  const { currentUser } = useContext(AuthContext);
  const isTeacher = (currentUser?.position || "").toLowerCase() === "teacher";
  const assignedCodes = useMemo(() => {
    if (!Array.isArray(currentUser?.assignedSubjectCodes)) return [];
    return currentUser.assignedSubjectCodes
      .map((code) => String(code || "").trim())
      .filter(Boolean);
  }, [currentUser]);
  const filteredSubjects = useMemo(() => {
    let list = subjects;
    if (isTeacher) {
      if (!assignedCodes.length) return [];
      const allowed = new Set(assignedCodes);
      list = list.filter((subject) => allowed.has(String(subject.code)));
    }
    if (collegeFilter) {
      list = list.filter((subject) => subject.college === collegeFilter);
    }
    return list;
  }, [subjects, assignedCodes, isTeacher, collegeFilter]);
  const facultyOrder = useMemo(
    () => new Map(FACULTIES.map((faculty, index) => [faculty.name, index])),
    []
  );
  const collegeOptions = useMemo(() => {
    const set = new Set(FACULTIES.map((f) => f.name));
    subjects.forEach((s) => {
      if (s.college) set.add(s.college);
    });
    return Array.from(set);
  }, [subjects]);
  const groupedSubjects = useMemo(() => {
    if (!filteredSubjects.length) return [];
    const sorted = [...filteredSubjects].sort((a, b) => {
      const orderA =
        facultyOrder.get(a.college) ?? FACULTIES.length;
      const orderB =
        facultyOrder.get(b.college) ?? FACULTIES.length;
      if (orderA !== orderB) return orderA - orderB;
      return String(a.name || a.code || "").localeCompare(
        String(b.name || b.code || ""),
        "ar"
      );
    });
    const groupedMap = new Map();
    sorted.forEach((subject) => {
      const key = facultyOrder.has(subject.college)
        ? subject.college
        : "كليات أخرى";
      if (!groupedMap.has(key)) groupedMap.set(key, []);
      groupedMap.get(key).push(subject);
    });
    const orderedGroups = [];
    FACULTIES.forEach((faculty) => {
      if (groupedMap.has(faculty.name)) {
        orderedGroups.push({ name: faculty.name, items: groupedMap.get(faculty.name) });
        groupedMap.delete(faculty.name);
      }
    });
    if (groupedMap.has("كليات أخرى")) {
      orderedGroups.push({ name: "كليات أخرى", items: groupedMap.get("كليات أخرى") });
      groupedMap.delete("كليات أخرى");
    }
    groupedMap.forEach((items, name) => {
      orderedGroups.push({ name, items });
    });
    return orderedGroups;
  }, [filteredSubjects, facultyOrder]);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, "subjects"));
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setSubjects(list);
      } catch (err) {
        console.error(err);
        setStatus("❌ فشل تحميل البيانات");
      }
    })();
  }, []);

  return (
    <div className="view-subjects-page" dir="rtl">
      <header className="subjects-hero">
        <div>
          <p className="eyebrow">مسارات التدريس</p>
          <h1>عرض المواد الدراسية</h1>
          <p className="muted">
            نعرض قائمة المواد مع رمز المادة والقسم المسؤول لمساعدتك في إدارة
            الجداول.
          </p>
        </div>
      </header>

      <section className="subjects-card">
        <div className="subjects-filters">
          <label>
            الكلية
            <select
              value={collegeFilter}
              onChange={(e) => setCollegeFilter(e.target.value)}
            >
              <option value="">الكل</option>
              {collegeOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {status && <p className="status-text">{status}</p>}
        {filteredSubjects.length === 0 ? (
          <p className="muted centered">
            {isTeacher
              ? "لا توجد مواد مكلف بها حالياً."
              : "لا توجد مواد بعد."}
          </p>
        ) : (
          groupedSubjects.map((group) => (
            <div key={group.name} className="subjects-group">
              <h3>{group.name}</h3>
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>اسم المادة</th>
                      <th>رمز المادة</th>
                      <th>القسم / البرنامج</th>
                      <th>الكلية</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((s, i) => (
                      <tr key={s.id}>
                        <td>{i + 1}</td>
                        <td>{s.name || "-"}</td>
                        <td>{s.code || "-"}</td>
                        <td>{s.department || "-"}</td>
                        <td>{s.college || "غير محدد"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
