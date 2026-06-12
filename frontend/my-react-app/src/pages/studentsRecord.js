import React, { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { collection, getDocs } from "firebase/firestore";
import "./StudentsRecord.css";

export default function StudentsRecord() {
  const [subjects, setSubjects] = useState([]);      // [{id, code, name}]
  const [students, setStudents] = useState([]);      // [{id, name, studentId, major, subjectCode|subject}]
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);

  // فلاتر وعرض
  const [qText, setQText] = useState("");
  const [subjectCode, setSubjectCode] = useState("");      // اختصار المادة
  const [sortKey, setSortKey] = useState("name");          // name | studentId | major
  const [sortDir, setSortDir] = useState("asc");           // asc | desc

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const [subSnap, stuSnap] = await Promise.all([
          getDocs(collection(db, "subjects")),
          getDocs(collection(db, "students")),
        ]);

        const subs = subSnap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(s => s.code)
          .sort((a,b)=>String(a.code).localeCompare(String(b.code)));

        const stus = stuSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        setSubjects(subs);
        setStudents(stus);
      } catch (e) {
        console.error(e);
        setStatus("تعذّر تحميل البيانات");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // تجميع الطلاب حسب الرمز
  const studentsByCode = useMemo(() => {
    const map = new Map();
    for (const s of students) {
      const code = String(s.subjectCode ?? s.subject ?? "").trim();
      if (!code) continue;
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(s);
    }
    // ترتيب داخلي أولي بالاسم
    for (const [, arr] of map) {
      arr.sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""), "ar"));
    }
    return map;
  }, [students]);

  // قائمة المواد المعروضة بناءً على الفلاتر
  const visibleSubjects = useMemo(() => {
    if (!subjectCode) return subjects;
    return subjects.filter(s => String(s.code) === subjectCode);
  }, [subjects, subjectCode]);

  // فلترة وفرز قائمة لِمادة معيّنة
  const filterSort = (list) => {
    let filtered = list;
    const q = qText.trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(s =>
        String(s.name||"").toLowerCase().includes(q) ||
        String(s.studentId||"").toLowerCase().includes(q) ||
        String(s.major||"").toLowerCase().includes(q)
      );
    }
    const getK = (x) => {
      if (sortKey === "studentId") return String(x.studentId||"").toLowerCase();
      if (sortKey === "major")     return String(x.major||"").toLowerCase();
      return String(x.name||"").toLowerCase();
    };
    filtered = [...filtered].sort((a,b) => {
      const A = getK(a), B = getK(b);
      if (A < B) return sortDir === "asc" ? -1 : 1;
      if (A > B) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return filtered;
  };

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  // إجمالي الطلاب الظاهرين بعد الفلاتر
  const totalVisible = useMemo(() => {
    let sum = 0;
    for (const sub of visibleSubjects) {
      const code = String(sub.code);
      const list = studentsByCode.get(code) || [];
      sum += filterSort(list).length;
    }
    return sum;
  }, [visibleSubjects, studentsByCode, qText, sortKey, sortDir]);

  const exportCsv = () => {
    const rows = [["SubjectCode","SubjectName","Name","StudentId","Major"]];
    visibleSubjects.forEach(sub => {
      const code = String(sub.code);
      const list = filterSort(studentsByCode.get(code) || []);
      list.forEach(s => {
        rows.push([
          code,
          sub.name || "",
          s.name || "",
          s.studentId || "",
          s.major || ""
        ]);
      });
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "students-record.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="students-record-page" dir="rtl">
      <header className="sr-header">
        <h2>سجل الطلاب حسب المادة</h2>
        <div className="sr-tools">
          <div className="with-icon">
            <span className="ic">🔎</span>
            <input
              type="search"
              placeholder="ابحث بالاسم أو الرقم الجامعي أو التخصص…"
              value={qText}
              onChange={(e)=>setQText(e.target.value)}
            />
          </div>

          <select
            className="sr-select"
            value={subjectCode}
            onChange={(e)=>setSubjectCode(e.target.value)}
          >
            <option value="">كل المواد</option>
            {subjects.map(s => (
              <option key={s.id} value={s.code}>
                {s.name ? `${s.name} (${s.code})` : s.code}
              </option>
            ))}
          </select>

          <button className="sr-export" onClick={exportCsv}>تصدير CSV</button>
        </div>
      </header>

      {status && <p className="sr-status">{status}</p>}

      <div className="sr-meta">
        <span>المواد: {visibleSubjects.length}</span>
        <span className="sep">•</span>
        <span>الطلاب الظاهرون: {loading ? "…" : totalVisible}</span>
      </div>

      {loading ? (
        <div className="skeleton-card">
          {[...Array(3)].map((_,i)=>(
            <div key={i} className="skeleton-block" />
          ))}
        </div>
      ) : visibleSubjects.length === 0 ? (
        <div className="empty">لا توجد مواد مطابقة</div>
      ) : (
        visibleSubjects.map((sub) => {
          const code = String(sub.code).trim();
          const list = filterSort(studentsByCode.get(code) || []);
          return (
            <section key={code} className="subject-section">
              <div className="subject-head">
                <h3>{sub.name || code} <span className="muted">({code})</span></h3>
                <span className="badge">{list.length} طالب</span>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th onClick={()=>toggleSort("name")} data-sort={sortKey==="name"?sortDir:undefined}>الاسم</th>
                      <th onClick={()=>toggleSort("studentId")} data-sort={sortKey==="studentId"?sortDir:undefined}>الرقم الجامعي</th>
                      <th onClick={()=>toggleSort("major")} data-sort={sortKey==="major"?sortDir:undefined}>التخصص</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="no-data">لا يوجد طلاب لهذه المادة</td>
                      </tr>
                    ) : (
                      list.map(s => (
                        <tr key={s.id}>
                          <td>{s.name || "-"}</td>
                          <td className="mono">{s.studentId || "-"}</td>
                          <td>{s.major || "-"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
