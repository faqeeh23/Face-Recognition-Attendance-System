import React, { useMemo, useState } from "react";
import { db } from "../firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { FACULTIES } from "../constants/faculties";

export default function AddSubject() {
  const [form, setForm] = useState({
    code: "",
    name: "",
    college: "",
    department: "",
    section: "", // جديد
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const selectedFaculty = useMemo(
    () => FACULTIES.find((f) => f.name === form.college),
    [form.college]
  );
  const availableMajors = selectedFaculty?.majors || [];

  const onChange = (e) => {
    const { name, value } = e.target;
    if (name === "college") {
      setForm((p) => ({ ...p, college: value, department: "" }));
    } else {
      setForm((p) => ({ ...p, [name]: value }));
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("");
    const { code, name, college, department, section } = form;
    if (!code || !name || !college || !department || !section) {
      setStatus("أكمل كل الحقول المطلوبة");
      return;
    }
    try {
      setSaving(true);
      await addDoc(collection(db, "subjects"), {
        code: code.trim(),
        name: name.trim(),
        college: college.trim(),
        department: department.trim(),
        section: String(section).trim(),      // خزّن الشعبة كنص
        createdAt: serverTimestamp(),
      });
      setStatus("تمت إضافة المادة");
      setForm({ code: "", name: "", college: "", department: "", section: "" });
    } catch (e) {
      console.error(e);
      setStatus("فشل الحفظ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 700, margin: "32px auto", padding: 12 }}>
      <h2>إضافة مادة</h2>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <input name="code" placeholder="رمز المادة مثل CIS-101" value={form.code} onChange={onChange}/>
        <input name="name" placeholder="اسم المادة" value={form.name} onChange={onChange}/>
        <select name="college" value={form.college} onChange={onChange}>
          <option value="">اختر الكلية</option>
          {FACULTIES.map((faculty) => (
            <option key={faculty.name} value={faculty.name}>
              {faculty.name}
            </option>
          ))}
        </select>
        <select
          name="department"
          value={form.department}
          onChange={onChange}
          disabled={!form.college}
        >
          <option value="">
            {form.college ? "اختر التخصص / القسم" : "اختر الكلية أولاً"}
          </option>
          {availableMajors.map((major) => (
            <option key={major} value={major}>
              {major}
            </option>
          ))}
        </select>
        <input name="section" placeholder="رقم الشعبة مثل 1 أو 02" value={form.section} onChange={onChange}/>
        <button disabled={saving} style={{ padding: "10px 16px", background:"#0d6efd", color:"#fff", border:"none", borderRadius:6 }}>
          {saving ? "جارٍ الحفظ…" : "حفظ"}
        </button>
      </form>
      {status && <p style={{ marginTop: 10 }}>{status}</p>}
    </div>
  );
}
