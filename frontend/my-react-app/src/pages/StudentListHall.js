// src/pages/StudentListHall.js
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { db } from "../firebase";
import {
  collection,
  getDocs,
  query,
  where,
  addDoc,
  serverTimestamp,
  writeBatch,
  doc,
} from "firebase/firestore";
import "./StudentListHall.css";

function toDate(v) {
  if (!v) return null;
  if (v?.toDate) return v.toDate();
  if (typeof v === "object" && typeof v.seconds === "number") {
    return new Date(v.seconds * 1000);
  }
  const d = new Date(v);
  return Number.isNaN(+d) ? null : d;
}

function fmtDateTimeEn(v) {
  const d = toDate(v);
  if (!d) return "-";
  const date = d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const time = d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${date} — ${time}`;
}

export default function StudentListHall() {
  const navigate = useNavigate();
  const location = useLocation();

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [studentsBySession, setStudentsBySession] = useState({});
  const [attendance, setAttendance] = useState({});
  const [expanded, setExpanded] = useState({});
  const [savingSessionId, setSavingSessionId] = useState(null);
  const [globalMsg, setGlobalMsg] = useState("");

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  }, []);
  const email = currentUser?.email?.toLowerCase?.() || "";

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        if (!email) {
          setSessions([]);
          return;
        }

        const qSes = query(
          collection(db, "sessions"),
          where("observerEmail", "==", email)
        );
        const sesSnap = await getDocs(qSes);
        const now = Date.now();
        const rawSessions = sesSnap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));

        const subjSnap = await getDocs(collection(db, "subjects"));
        const subjectsById = {};
        const subjectsByCode = {};

        subjSnap.docs.forEach((docSnap) => {
          const data = docSnap.data() || {};
          const id = docSnap.id;
          const codeField =
            data.code || data.subjectCode || data.courseCode || id;

          subjectsById[id] = data;
          if (codeField) {
            const key = String(codeField).toLowerCase();
            subjectsByCode[key] = data;
          }
        });

        const list = rawSessions
          .map((s) => {
            const st = toDate(s.startTime);
            const et = toDate(s.endTime);
            const codeKey = String(s.subjectCode || "").toLowerCase();

            const subj =
              subjectsByCode[codeKey] || subjectsById[s.subjectCode] || {};

            const subjectName =
              subj.name || subj.title || subj.subjectName || "";

            return {
              ...s,
              subjectName,
              _stMs: st?.getTime() || 0,
              _etMs: et?.getTime() || 0,
            };
          })
          .filter((s) => s._etMs >= now)
          .sort((a, b) => a._stMs - b._stMs);

        setSessions(list);

        const requested = location.state?.sessionId;
        if (requested) {
          const match = list.find((s) => s.id === requested);
          if (match) {
            await toggleSession(match);
          }
          navigate(location.pathname, { replace: true, state: {} });
        }
      } catch (e) {
        console.error(e);
        setGlobalMsg("تعذر تحميل جلسات المراقب.");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email, location.state, location.pathname, navigate]);

  const preloadAttendanceRecords = async (sessionId, list) => {
    if (!sessionId || !list?.length) return;
    try {
      const qRec = query(
        collection(db, "exam_attendance_records"),
        where("examSessionId", "==", sessionId)
      );
      const recSnap = await getDocs(qRec);
      const recorded = {};
      recSnap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data?.studentId) return;
        recorded[String(data.studentId)] = data.status || "present";
      });

      setAttendance((prev) => {
        const current = prev[sessionId] || {};
        const next = { ...current };
        list.forEach((st) => {
          if (!next[st.id]) next[st.id] = "absent";
          const recStatus = recorded[String(st.studentId)];
          if (
            recStatus &&
            (current[st.id] === undefined || current[st.id] === "absent")
          ) {
            next[st.id] = recStatus;
          }
        });
        return { ...prev, [sessionId]: next };
      });
    } catch (error) {
      console.error("preloadAttendanceRecords error:", error);
    }
  };

  async function toggleSession(session) {
    const isOpen = !!expanded[session.id];
    setExpanded((p) => ({ ...p, [session.id]: !isOpen }));
    if (isOpen) return;

    try {
      let list = studentsBySession[session.id];
      if (!list) {
        const qStu = query(
          collection(db, "students"),
          where("subjectCode", "==", session.subjectCode || ""),
          where("section", "==", String(session.section || ""))
        );
        const snap = await getDocs(qStu);
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setStudentsBySession((prev) => ({ ...prev, [session.id]: list }));

        setAttendance((prev) => {
          if (prev[session.id]) return prev;
          const map = {};
          list.forEach((st) => {
            map[st.id] = "absent";
          });
          return { ...prev, [session.id]: map };
        });
      }

      await preloadAttendanceRecords(session.id, list);
    } catch (e) {
      console.error(e);
      setGlobalMsg("تعذر تحميل الطلاب.");
    }
  }

  const markAttendance = (sid, studentId, state) => {
    setAttendance((prev) => ({
      ...prev,
      [sid]: { ...(prev[sid] || {}), [studentId]: state },
    }));
  };

  const handleSave = async (session) => {
    setGlobalMsg("");
    const sessId = session.id;
    const studs = studentsBySession[sessId] || [];
    const attMap = attendance[sessId] || {};

    if (!studs.length) {
      setGlobalMsg("لا يوجد طلاب في هذه الجلسة.");
      return;
    }

    const presentCount = studs.filter((s) => attMap[s.id] === "present").length;
    setSavingSessionId(sessId);

    try {
      const sessionRef = await addDoc(
        collection(db, "exam_attendance_sessions"),
        {
          examSessionId: sessId,
          subjectCode: session.subjectCode,
          subjectName: session.subjectName || null,
          section: String(session.section),
          room: session.room,
          observerEmail: session.observerEmail,
          observerName: session.observerName,
          total: studs.length,
          presentCount,
          createdAt: serverTimestamp(),
        }
      );

      const batch = writeBatch(db);
      const now = serverTimestamp();

      studs.forEach((st) => {
        const recId = `${sessId}_${st.studentId}`;
        const recRef = doc(db, "exam_attendance_records", recId);
        batch.set(
          recRef,
          {
            sessionAttendanceId: sessionRef.id,
            examSessionId: sessId,
            subjectCode: session.subjectCode,
            subjectName: session.subjectName || null,
            section: String(session.section),
            room: session.room,
            studentDocId: st.id,
            studentId: st.studentId,
            studentName: st.name,
            email: st.email,
            status: attMap[st.id] || "absent",
            createdAt: now,
          },
          { merge: true }
        );
      });

      await batch.commit();
      navigate(`/examAttendanceSummary/${sessionRef.id}`);
    } catch (e) {
      console.error(e);
      setGlobalMsg("فشل حفظ الحضور.");
    } finally {
      setSavingSessionId(null);
    }
  };

  return (
    <div className="hall-page" dir="rtl">
      <div className="hall-sessions-panel">
        <h2 className="title">جلساتي القادمة</h2>

        {loading ? (
          <p className="muted">جارٍ التحميل…</p>
        ) : sessions.length === 0 ? (
          <p className="muted">لا توجد جلسات قريبة.</p>
        ) : (
          <ul className="sessions-list">
            {sessions.map((s) => {
              const open = !!expanded[s.id];
              const studs = studentsBySession[s.id] || [];
              const att = attendance[s.id] || {};

              return (
                <li key={s.id} className="session-box">
                  <div className="session-header">
                    <div className="room-sec">
                      قاعة {s.room} شعبة {s.section}
                    </div>
                    <div className="subject">
                      {s.subjectCode}
                      {s.subjectName ? ` – ${s.subjectName}` : ""}
                    </div>
                  </div>

                  <div className="time-1">
                    <div>
                      من: <b>{fmtDateTimeEn(s.startTime)}</b>
                    </div>
                    <div>
                      إلى: <b>{fmtDateTimeEn(s.endTime)}</b>
                    </div>
                  </div>

                  <button
                    className="toggle-btn"
                    onClick={() => toggleSession(s)}
                  >
                    {open ? "إخفاء الطلاب" : "عرض الطلاب"}
                  </button>

                  {open && (
                    <div className="students-area">
                      {studs.length === 0 ? (
                        <p className="muted">لا يوجد طلاب مسجّلين.</p>
                      ) : (
                        <>
                          <table className="students-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>الاسم</th>
                                <th>الرقم الجامعي</th>
                                <th>الإيميل</th>
                                <th>الحالة</th>
                              </tr>
                            </thead>
                            <tbody>
                              {studs.map((st, i) => (
                                <tr key={st.id}>
                                  <td>{i + 1}</td>
                                  <td>{st.name || "-"}</td>
                                  <td>{st.studentId || "-"}</td>
                                  <td>{st.email || "-"}</td>
                                  <td>
                                    <div className="att-btns">
                                      <button
                                        type="button"
                                        className={
                                          att[st.id] === "present"
                                            ? "present"
                                            : ""
                                        }
                                        onClick={() =>
                                          markAttendance(
                                            s.id,
                                            st.id,
                                            "present"
                                          )
                                        }
                                      >
                                        حاضر
                                      </button>
                                      <button
                                        type="button"
                                        className={
                                          att[st.id] === "absent" ? "absent" : ""
                                        }
                                        onClick={() =>
                                          markAttendance(
                                            s.id,
                                            st.id,
                                            "absent"
                                          )
                                        }
                                      >
                                        غائب
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          <div className="save-row">
                            <button
                              onClick={() => handleSave(s)}
                              disabled={savingSessionId === s.id}
                              className="save-btn"
                            >
                              {savingSessionId === s.id
                                ? "جارٍ الحفظ…"
                                : "حفظ الحضور"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {globalMsg && <p className="error-msg">{globalMsg}</p>}
      </div>
    </div>
  );
}
