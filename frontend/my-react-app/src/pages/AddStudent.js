// src/pages/AddStudent.js
import React, { useEffect, useMemo, useState, useContext } from "react";
import { db } from "../firebase";
import { FACULTIES } from "../constants/faculties";
import "./AddStudent.css";
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp,
  query,
  where,
  limit,
  doc,
  setDoc,
} from "firebase/firestore";
import { AuthContext } from "./AuthContext";

const createSubjectRow = () => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  subjectCode: "",
  section: "",
});

export default function AddStudent() {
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
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({
    name: "",
    studentId: "",
    college: "",
    major: "",
    tempPassword: "",
  });
  const [subjectRows, setSubjectRows] = useState([createSubjectRow()]);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const statusTone = status
    ? status.includes("✅")
      ? "ok"
      : status.includes("❌")
      ? "error"
      : "info"
    : "";
  const selectedFaculty = FACULTIES.find((f) => f.name === form.college);
  const availableMajors = selectedFaculty?.majors || [];
  const availableSubjects = useMemo(() => {
    if (!form.college) return [];
    return subjects.filter((subject) => subject.college === form.college);
  }, [subjects, form.college]);

  // تحميل المواد
  useEffect(() => {
    (async () => {
      const snap = await getDocs(collection(db, "subjects"));
      let list = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(s => s.code)
        .sort((a,b)=> String(a.code).localeCompare(String(b.code)));
      if (isTeacher && assignedCodes.length > 0) {
        list = list.filter((s) => allowedSet.has(String(s.code || "")));
      }
      setSubjects(list);
    })();
  }, [isTeacher, assignedCodes, allowedSet]);

  const onChange = (e) => {
    const { name, value } = e.target;
    if (name === "college") {
      setForm(p => ({ ...p, college: value, major: "" }));
      setSubjectRows([createSubjectRow()]);
      return;
    }
    if (name === "major") {
      setForm(p => ({ ...p, major: value }));
      setSubjectRows([createSubjectRow()]);
      return;
    }
    setForm(p => ({ ...p, [name]: value }));
  };

  const onSubjectRowChange = (id, field, value) => {
    setSubjectRows((rows) =>
      rows.map((row) => {
        if (row.id !== id) return row;
        if (field === "subjectCode") {
          const selectedSubject = subjects.find(
            (subject) => subject.code === value
          );
          return {
            ...row,
            subjectCode: value,
            section: selectedSubject?.section
              ? String(selectedSubject.section)
              : "",
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const addSubjectRow = () => {
    setSubjectRows((rows) => [...rows, createSubjectRow()]);
  };

  const removeSubjectRow = (id) => {
    setSubjectRows((rows) => {
      if (rows.length === 1) return rows;
      return rows.filter((row) => row.id !== id);
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("");

    const {
      name,
      studentId,
      college,
      major,
      tempPassword,
    } = form;
    if (!name || !studentId || !college || !major) {
      setStatus("أكمل كل الحقول المطلوبة");
      return;
    }

    const normalizedSubjects = subjectRows.map((row) => ({
      subjectCode: String(row.subjectCode || "").trim(),
      section: String(row.section || "").trim(),
    }));

    if (isTeacher && assignedCodes.length > 0) {
      const invalid = normalizedSubjects.some(
        (row) => row.subjectCode && !allowedSet.has(row.subjectCode)
      );
      if (invalid) {
        setStatus("لا يمكنك تسجيل مواد خارج المواد المكلف بها.");
        return;
      }
    }

    const hasIncompleteRow = normalizedSubjects.some(
      (row) =>
        (row.subjectCode && !row.section) || (!row.subjectCode && row.section)
    );
    if (hasIncompleteRow) {
      setStatus("يرجى إكمال بيانات كل مادة أو حذفها");
      return;
    }

    const filledSubjects = normalizedSubjects.filter(
      (row) => row.subjectCode && row.section
    );
    if (filledSubjects.length === 0) {
      setStatus("أضف مادة واحدة على الأقل");
      return;
    }

    const primarySubject = filledSubjects[0];

    const studentEmail = `${studentId.trim()}@ses.yu.edu.jo`.toLowerCase();
    const passwordToUse = String((tempPassword || studentId).trim());
    const adminSecret = process.env.REACT_APP_ADMIN_API_SECRET || "";

    try {
      setSaving(true);

      // منع التكرار: هل يوجد طالب بنفس الرقم؟
      const qStuDup = query(
        collection(db, "students"),
        where("studentId", "==", studentId.trim()),
        limit(1)
      );
      const existsStu = await getDocs(qStuDup);
      if (!existsStu.empty) {
        setStatus("الطالب موجود مسبقًا برقم جامعي مطابق");
        setSaving(false);
        return;
      }

      if (!adminSecret) {
        throw new Error("لم يتم ضبط المفتاح السري لإنشاء حسابات المصادقة.");
      }

      const qUserDup = query(
        collection(db, "users"),
        where("email", "==", studentEmail),
        limit(1)
      );
      const existsUser = await getDocs(qUserDup);
      if (!existsUser.empty) {
        setStatus("يوجد مستخدم بنفس البريد الإلكتروني.");
        setSaving(false);
        return;
      }

      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Secret": adminSecret,
        },
        body: JSON.stringify({
          name: name.trim(),
          email: studentEmail,
          password: passwordToUse,
          position: "student",
        }),
      });
      const created = await res.json();
      if (!res.ok || !created?.ok) {
        const msg = created?.detail || created?.error || "فشل إنشاء حساب المصادقة";
        throw new Error(msg);
      }

      const studentDoc = await addDoc(collection(db, "students"), {
        name: name.trim(),
        studentId: studentId.trim(),
        college: college.trim(),
        major: major.trim(),
        subjectCode: primarySubject.subjectCode,
        section: primarySubject.section,
        email: studentEmail,
        createdAt: serverTimestamp(),
        enrolledSubjects: filledSubjects,
      });

      await setDoc(
        doc(db, "users", created.uid),
        {
          studentId: studentId.trim(),
          studentDocId: studentDoc.id,
          college: college.trim(),
          major: major.trim(),
          subjectCode: primarySubject.subjectCode,
          section: primarySubject.section,
          enrolledSubjects: filledSubjects,
        },
        { merge: true }
      );

      setStatus("✅ تمت إضافة الطالب والحساب بنجاح");
      setForm({
        name: "",
        studentId: "",
        college: "",
        major: "",
        tempPassword: "",
      });
      setSubjectRows([createSubjectRow()]);
    } catch (e) {
      console.error(e);
      setStatus("❌ فشل الحفظ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="add-student-page" dir="rtl">
      <header className="add-student-hero">
        <div>
          <p className="eyebrow">لوحة المعلم</p>
          <h1>إضافة طالب جديد</h1>
          <p className="muted">
            قم بتعبئة بيانات الطالب، وسيتم إنشاء حسابه وتحديث جداول الحضور تلقائياً.
          </p>
        </div>
      </header>

      <section className="add-student-card">
        <form onSubmit={submit} className="add-student-form">
          <input
            name="name"
            placeholder="اسم الطالب"
            value={form.name}
            onChange={onChange}
          />
          <div className="field-row">
            <input
              name="studentId"
              placeholder="الرقم الجامعي"
              value={form.studentId}
              onChange={onChange}
            />
            <select
              name="college"
              value={form.college}
              onChange={onChange}
            >
              <option value="">اختر الكلية</option>
              {FACULTIES.map((faculty) => (
                <option key={faculty.name} value={faculty.name}>
                  {faculty.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field-row">
            <select
              name="major"
              value={form.major}
              onChange={onChange}
              disabled={!form.college}
            >
              <option value="">
                {form.college ? "اختر التخصص" : "اختر الكلية أولاً"}
              </option>
              {availableMajors.map((majorOption) => (
                <option key={majorOption} value={majorOption}>
                  {majorOption}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label>مواد الطالب</label>
            <div className="subject-rows">
              {subjectRows.map((row, index) => (
                <div key={row.id} className="subject-row">
                  <div className="field-row">
                    <select
                      value={row.subjectCode}
                      onChange={(e) =>
                        onSubjectRowChange(row.id, "subjectCode", e.target.value)
                      }
                      disabled={!form.college}
                    >
                      <option value="">
                        {form.college ? "اختر المادة المناسبة" : "اختر الكلية أولاً"}
                      </option>
                      {availableSubjects.map((s) => (
                        <option key={s.id} value={s.code}>
                          {s.code}
                          {s.name ? ` – ${s.name}` : ""}
                          {s.section ? ` – شعبة ${s.section}` : ""}
                        </option>
                      ))}
                    </select>
                    <input
                      value={row.section}
                      placeholder="رقم الشعبة"
                      onChange={(e) =>
                        onSubjectRowChange(row.id, "section", e.target.value)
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
                        onClick={() => removeSubjectRow(row.id)}
                      >
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="add-subject-btn"
              onClick={addSubjectRow}
              disabled={!form.college}
            >
              + إضافة مادة أخرى
            </button>
          </div>

          <input
            type="text"
            name="tempPassword"
            placeholder="كلمة مرور مؤقتة (اختياري، يساوي الرقم الجامعي إن تُرك فارغًا)"
            value={form.tempPassword}
            onChange={onChange}
          />

          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "جارٍ الحفظ…" : "حفظ الطالب"}
          </button>
        </form>

        {status && <p className={`status ${statusTone}`}>{status}</p>}
      </section>
    </div>
  );
}
