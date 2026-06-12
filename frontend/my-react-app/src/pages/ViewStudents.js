import React, { useEffect, useMemo, useState, useContext } from "react";
import { db } from "../firebase";
import { collection, getDocs } from "firebase/firestore";
import "./ViewStudents.css";
import { AuthContext } from "./AuthContext";

export default function ViewStudents() {
  const { currentUser } = useContext(AuthContext);
  const isTeacher = (currentUser?.position || "").toLowerCase() === "teacher";
  const assignedCodes = useMemo(() => {
    const list = Array.isArray(currentUser?.assignedSubjectCodes)
      ? currentUser.assignedSubjectCodes
      : [];
    return list
      .map((c) => String(c || "").trim())
      .filter(Boolean);
  }, [currentUser]);
  const allowedSet = useMemo(() => new Set(assignedCodes), [assignedCodes]);
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]); // لخيارات الرمز
  const [status, setStatus] = useState("");

  const [filterCode, setFilterCode] = useState("");   // رمز المادة
  const [filterSection, setFilterSection] = useState(""); // رقم الشعبة
  const extractSubjects = (student) => {
    const list = Array.isArray(student.enrolledSubjects)
      ? student.enrolledSubjects
      : [];
    const normalized = list
      .map((entry) => ({
        subjectCode: String(
          entry.subjectCode ?? entry.code ?? ""
        ).trim(),
        section: String(entry.section ?? "").trim(),
      }))
      .filter((entry) => entry.subjectCode);
    if (normalized.length > 0) return normalized;
    const fallbackCode = String(
      student.subjectCode ?? student.subject ?? ""
    ).trim();
    const fallbackSection = String(student.section ?? "").trim();
    return fallbackCode
      ? [{ subjectCode: fallbackCode, section: fallbackSection }]
      : [];
  };
  const extractPrimary = (student) => {
    const entries = extractSubjects(student);
    if (entries.length === 0) {
      return { subjectCode: "", section: "" };
    }
    return entries[0];
  };

  useEffect(() => {
    (async () => {
      try {
        const [stuSnap, subSnap] = await Promise.all([
          getDocs(collection(db, "students")),
          getDocs(collection(db, "subjects")),
        ]);

        let stu = stuSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (isTeacher && assignedCodes.length > 0) {
          stu = stu.filter((s) =>
            extractSubjects(s).some((entry) => allowedSet.has(entry.subjectCode))
          );
          if (stu.length === 0) {
            setStatus("لا توجد طلاب ضمن المواد المكلف بها.");
          }
        }
        stu.sort((a, b) => {
          const ca = extractPrimary(a).subjectCode;
          const cb = extractPrimary(b).subjectCode;
          if (ca !== cb) return ca.localeCompare(cb);
          const sa = extractPrimary(a).section;
          const sb = extractPrimary(b).section;
          if (sa !== sb) return sa.localeCompare(sb);
          return String(a.name || "").localeCompare(String(b.name || ""), "ar");
        });
        setStudents(stu);

        let subs = subSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        if (isTeacher && assignedCodes.length > 0) {
          subs = subs.filter((s) => allowedSet.has(String(s.code || "")));
        }
        setSubjects(subs);
      } catch (err) {
        console.error(err);
        setStatus("فشل تحميل البيانات");
      }
    })();
  }, []);

  // أكواد المواد
  const subjectCodes = useMemo(() => {
    const fromSubs = subjects.map((s) => s.code);
    if (fromSubs.length) return fromSubs;
    const set = new Set();
    students.forEach((student) => {
      extractSubjects(student).forEach((entry) => {
        if (entry.subjectCode) set.add(entry.subjectCode);
      });
    });
    return Array.from(set).sort();
  }, [subjects, students]);

  // أقسام/شُعَب للمادة المختارة
  const sectionsForCode = useMemo(() => {
    if (!filterCode) return [];
    // اجلب من subjects إن وُجدت فيها section، وإلا من الطلاب
    const fromSubjects = subjects
      .filter(s => s.code === filterCode && s.section)
      .map(s => String(s.section));
    if (fromSubjects.length) return Array.from(new Set(fromSubjects)).sort();

    const set = new Set();
    students.forEach((student) => {
      extractSubjects(student)
        .filter((entry) => entry.subjectCode === filterCode)
        .forEach((entry) => {
          if (entry.section) set.add(entry.section);
        });
    });
    return Array.from(set).sort();
  }, [filterCode, subjects, students]);

  const visibleStudents = useMemo(() => {
    return students.filter((s) => {
      const entries = extractSubjects(s);
      if (isTeacher && assignedCodes.length > 0) {
        const withinScope = entries.some((entry) =>
          allowedSet.has(entry.subjectCode)
        );
        if (!withinScope) return false;
      }
      if (filterCode) {
        const matchesSubject = entries.some(
          (entry) => entry.subjectCode === filterCode
        );
        if (!matchesSubject) return false;
        if (filterSection) {
          const matchesSection = entries.some(
            (entry) =>
              entry.subjectCode === filterCode && entry.section === filterSection
          );
          if (!matchesSection) return false;
        }
      }
      return true;
    });
  }, [students, filterCode, filterSection]);

  return (
    <div className="view-students-page" dir="rtl">
      <header className="view-students-hero">
        <div>
          <p className="eyebrow">لوحة المشرف</p>
          <h1>قائمة الطلاب</h1>
          <p className="muted">
            استعرض الطلاب حسب المادة أو الشعبة وحدد التفاصيل بدقة.
          </p>
        </div>
      </header>

      <section className="filters-card">
        <div className="filter-field">
          <label>رمز المادة</label>
          <select
            value={filterCode}
            onChange={(e) => {
              setFilterCode(e.target.value);
              setFilterSection("");
            }}
          >
            <option value="">الكل</option>
            {subjectCodes.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label>رقم الشعبة</label>
          <select
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
            disabled={!filterCode}
          >
            <option value="">الكل</option>
            {sectionsForCode.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>
      </section>

      {status && <p className="status-text">{status}</p>}

      <section className="students-table-card">
        {visibleStudents.length === 0 ? (
          <p className="muted centered">
            لا يوجد طلاب
            {filterCode ? ` للمادة ${filterCode}` : ""}
            {filterSection ? ` / الشعبة ${filterSection}` : ""}
          </p>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>الاسم</th>
                  <th>الرقم الجامعي</th>
                  <th>التخصص</th>
                  <th>المادة</th>
                  <th>الشعبة</th>
                </tr>
              </thead>
              <tbody>
                {visibleStudents.map((s, i) => {
                  const subjectEntries = extractSubjects(s);
                  return (
                    <tr key={s.id}>
                      <td>{i + 1}</td>
                      <td>{s.name || "-"}</td>
                      <td>{s.studentId || "-"}</td>
                      <td>{s.major || "-"}</td>
                      <td>
                        {subjectEntries.length === 0
                          ? "-"
                          : subjectEntries.map((entry, idx) => (
                              <div key={`${entry.subjectCode}-${idx}`}>
                                {entry.subjectCode || "-"}
                              </div>
                            ))}
                      </td>
                      <td>
                        {subjectEntries.length === 0
                          ? "-"
                          : subjectEntries.map((entry, idx) => (
                              <div key={`${entry.subjectCode}-${entry.section}-${idx}`}>
                                {entry.section || "-"}
                              </div>
                            ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
