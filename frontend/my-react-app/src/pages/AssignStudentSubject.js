import React, { useEffect, useMemo, useState, useContext } from "react";
import "./AssignStudentSubject.css";
import { db } from "../firebase";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  query,
  where,
  limit,
} from "firebase/firestore";
import { AuthContext } from "./AuthContext";

const createRow = () => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  subjectCode: "",
  section: "",
});

const normalizeSubjects = (student) => {
  const list = Array.isArray(student?.enrolledSubjects)
    ? student.enrolledSubjects
    : [];
  const normalized = list
    .map((entry) => ({
      subjectCode: String(entry.subjectCode ?? entry.code ?? "").trim(),
      section: String(entry.section ?? "").trim(),
    }))
    .filter((entry) => entry.subjectCode);
  if (normalized.length > 0) return normalized;
  const fallbackCode = String(
    student?.subjectCode ?? student?.subject ?? ""
  ).trim();
  const fallbackSection = String(student?.section ?? "").trim();
  return fallbackCode
    ? [{ subjectCode: fallbackCode, section: fallbackSection }]
    : [];
};

export default function AssignStudentSubject() {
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
  const [subjects, setSubjects] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [subjectRows, setSubjectRows] = useState([createRow()]);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [stuSnap, subSnap] = await Promise.all([
          getDocs(collection(db, "students")),
          getDocs(collection(db, "subjects")),
        ]);
        const stu = stuSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
        setStudents(stu);

        let subs = subSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.code)
          .sort((a, b) => String(a.code).localeCompare(String(b.code)));
        if (isTeacher && assignedCodes.length > 0) {
          subs = subs.filter((s) => allowedSet.has(String(s.code || "")));
        }
        setSubjects(subs);
      } catch (e) {
        console.error(e);
        setStatus("❌ فشل تحميل البيانات");
      }
    })();
  }, [isTeacher, assignedCodes, allowedSet]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId) || null;
  const availableSubjects = useMemo(() => {
    if (!selectedStudent?.college) return [];
    return subjects.filter((subject) => subject.college === selectedStudent.college);
  }, [subjects, selectedStudent]);
  const existingSubjects = useMemo(
    () => (selectedStudent ? normalizeSubjects(selectedStudent) : []),
    [selectedStudent]
  );

  const filteredStudents = useMemo(() => {
    if (!search.trim()) return students;
    const q = search.trim();
    return students.filter(
      (stu) =>
        String(stu.name || "").includes(q) ||
        String(stu.studentId || "").includes(q)
    );
  }, [students, search]);

  const onRowChange = (id, field, value) => {
    setSubjectRows((rows) =>
      rows.map((row) => {
        if (row.id !== id) return row;
        if (field === "subjectCode") {
          const subject = subjects.find((s) => s.code === value);
          return {
            ...row,
            subjectCode: value,
            section: subject?.section ? String(subject.section) : "",
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const addRow = () => setSubjectRows((rows) => [...rows, createRow()]);
  const removeRow = (id) => {
    setSubjectRows((rows) => (rows.length === 1 ? rows : rows.filter((r) => r.id !== id)));
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("");
    if (!selectedStudent) {
      setStatus("اختر الطالب أولاً");
      return;
    }

    const normalizedRows = subjectRows.map((row) => ({
      subjectCode: String(row.subjectCode || "").trim(),
      section: String(row.section || "").trim(),
    }));

    const hasIncomplete = normalizedRows.some(
      (entry) =>
        (entry.subjectCode && !entry.section) || (!entry.subjectCode && entry.section)
    );
    if (hasIncomplete) {
      setStatus("يرجى إكمال بيانات كل مادة أو حذفها");
      return;
    }

    const toAdd = normalizedRows.filter((entry) => entry.subjectCode && entry.section);
    if (toAdd.length === 0) {
      setStatus("أدخل مادة واحدة على الأقل لإضافتها");
      return;
    }

    if (isTeacher && assignedCodes.length > 0) {
      const invalid = toAdd.some((entry) => !allowedSet.has(entry.subjectCode));
      if (invalid) {
        setStatus("لا يمكنك تسجيل مواد خارج المواد المكلف بها.");
        return;
      }
    }

    const merged = [...existingSubjects];
    toAdd.forEach((entry) => {
      const exists = merged.some(
        (ex) =>
          ex.subjectCode === entry.subjectCode &&
          ex.section === entry.section
      );
      if (!exists) merged.push(entry);
    });

    if (merged.length === existingSubjects.length) {
      setStatus("المواد المدخلة موجودة بالفعل لهذا الطالب");
      return;
    }

    const primary = merged[0] || { subjectCode: "", section: "" };

    try {
      setSaving(true);
      const studentRef = doc(db, "students", selectedStudent.id);
      await updateDoc(studentRef, {
        enrolledSubjects: merged,
        subjectCode: primary.subjectCode,
        section: primary.section,
      });

      // تحديث بيانات المستخدم المرتبطة
      try {
        const qUser = query(
          collection(db, "users"),
          where("studentDocId", "==", selectedStudent.id),
          limit(1)
        );
        const qSnap = await getDocs(qUser);
        const userDoc = qSnap.docs[0];
        if (userDoc) {
          await updateDoc(doc(db, "users", userDoc.id), {
            enrolledSubjects: merged,
            subjectCode: primary.subjectCode,
            section: primary.section,
          });
        }
      } catch (err) {
        console.warn("فشل تحديث المستخدم", err);
      }

      setStudents((prev) =>
        prev.map((stu) =>
          stu.id === selectedStudent.id
            ? { ...stu, enrolledSubjects: merged, subjectCode: primary.subjectCode, section: primary.section }
            : stu
        )
      );
      setSubjectRows([createRow()]);
      setStatus("✅ تم تسجيل المواد بنجاح");
    } catch (err) {
      console.error(err);
      setStatus("❌ فشل تحديث بيانات الطالب");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="assign-page" dir="rtl">
      <header className="assign-header">
        <div>
          <p className="eyebrow">لوحة المعلّم</p>
          <h1>تسجيل مواد لطلاب حاليين</h1>
          <p className="muted">اختر الطالب ثم أضف المواد المرتبطة بكليته.</p>
        </div>
        <div className="search-box">
          <input
            type="search"
            placeholder="ابحث عن طالب بالاسم أو الرقم الجامعي"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </header>

      <section className="assign-card">
        <form onSubmit={submit} className="assign-form">
          <label className="field-label">اختر الطالب</label>
          <select
            value={selectedStudentId}
            onChange={(e) => {
              setSelectedStudentId(e.target.value);
              setSubjectRows([createRow()]);
              setStatus("");
            }}
          >
            <option value="">— اختر طالباً —</option>
            {filteredStudents.map((stu) => (
              <option key={stu.id} value={stu.id}>
                {stu.name} — {stu.studentId}
              </option>
            ))}
          </select>

          {selectedStudent && (
            <div className="student-info">
              <p>
                <strong>الكلية:</strong> {selectedStudent.college || "-"}
              </p>
              <p>
                <strong>التخصص:</strong> {selectedStudent.major || "-"}
              </p>
              <div>
                <strong>المواد الحالية:</strong>
                {existingSubjects.length === 0 ? (
                  <span className="muted"> لا توجد مواد مسجلة</span>
                ) : (
                  <ul>
                    {existingSubjects.map((entry) => (
                      <li key={`${entry.subjectCode}-${entry.section}`}>
                        {entry.subjectCode} — شعبة {entry.section || "-"}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div className="field-group">
            <label>مواد جديدة</label>
            {selectedStudent?.college ? (
              <div className="subject-rows">
                {subjectRows.map((row, index) => (
                  <div key={row.id} className="subject-row">
                    <div className="field-row">
                      <select
                        value={row.subjectCode}
                        onChange={(e) =>
                          onRowChange(row.id, "subjectCode", e.target.value)
                        }
                        disabled={!selectedStudent}
                      >
                        <option value="">
                          {selectedStudent
                            ? "اختر المادة"
                            : "اختر الطالب أولاً"}
                        </option>
                        {availableSubjects.map((subj) => (
                          <option key={subj.id} value={subj.code}>
                            {subj.code}
                            {subj.name ? ` – ${subj.name}` : ""}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="رقم الشعبة"
                        value={row.section}
                        onChange={(e) =>
                          onRowChange(row.id, "section", e.target.value)
                        }
                        disabled={!row.subjectCode}
                      />
                    </div>
                    <div className="subject-row-actions">
                      <span className="muted">مادة رقم {index + 1}</span>
                      {subjectRows.length > 1 && (
                        <button
                          type="button"
                          className="link-btn"
                          onClick={() => removeRow(row.id)}
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="add-subject-btn"
                  onClick={addRow}
                  disabled={!selectedStudent}
                >
                  + إضافة مادة أخرى
                </button>
              </div>
            ) : (
              <p className="muted">اختر طالباً لعرض المواد المتاحة حسب كليته.</p>
            )}
          </div>

          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "جارٍ الحفظ…" : "حفظ التغييرات"}
          </button>
        </form>

        {status && <p className={`status ${status.includes("✅") ? "ok" : status.includes("❌") ? "error" : "info"}`}>{status}</p>}
      </section>
    </div>
  );
}
