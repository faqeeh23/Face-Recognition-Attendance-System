// src/pages/ObserverPage.js
import React, { useEffect, useMemo, useRef, useState } from "react";
import "./observerPage.css";
import { useNavigate, useLocation } from "react-router-dom";
import { FaCheckCircle, FaTimesCircle } from "react-icons/fa";
import { TbFaceId } from "react-icons/tb";

import { db } from "../firebase";
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  doc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const DETECTION_CANVAS_SIZE = { width: 640, height: 480 };

export default function ObserverPage({ restrictToAssigned = true }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fpsRef = useRef({ last: performance.now(), frames: 0 });
  const rafRef = useRef(0);
  const overlayCanvasRef = useRef(null);
  const detectionCanvasRef = useRef(null);
  const detectionLoopRef = useRef(0);
  const detectionBusyRef = useRef(false);
  const countdownRef = useRef(null);

  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState("");
  const [isMirrored, setIsMirrored] = useState(true);
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [fps, setFps] = useState(0);
  const [resolution, setResolution] = useState("1280x720");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [backendOk, setBackendOk] = useState(null);
  const [faceBoxes, setFaceBoxes] = useState([]);
  const [faceGuidance, setFaceGuidance] = useState({
    centered: false,
    messages: [],
  });
  const [countdown, setCountdown] = useState(0);
  const [matchedImage, setMatchedImage] = useState(null);

  const [student, setStudent] = useState(null);
  const [verifyStatus, setVerifyStatus] = useState(null); // null | "success" | "fail"

  const navigate = useNavigate();
  const location = useLocation();
  const sessionIdFromNav = location.state?.sessionId || null;

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  }, []);
  const email = currentUser?.email?.toLowerCase?.() || "";
  const role = String(currentUser?.position || "").toLowerCase();
  const isObserver = role === "observer";
  const enforceAssignments = restrictToAssigned && isObserver;

  const sessionStorageKey = "observerActiveSession";
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState(() => {
    if (!enforceAssignments) {
      return {
        id: "general",
        subjectCode: "جلسة عامة",
        section: "",
        room: "-",
        startTime: new Date().toISOString(),
        endTime: "",
      };
    }
    try {
      return JSON.parse(localStorage.getItem(sessionStorageKey) || "null");
    } catch {
      return null;
    }
  });

  const toDate = (v) => {
    if (!v) return null;
    if (v?.toDate) return v.toDate();
    if (typeof v === "object" && typeof v.seconds === "number")
      return new Date(v.seconds * 1000);
    if (typeof v === "string") {
      const d = new Date(v);
      return Number.isNaN(+d) ? null : d;
    }
    return null;
  };
  const fmt = (v) => {
    const d = toDate(v);
    return d ? d.toLocaleString("ar-JO", { hour12: false }) : "-";
  };

  useEffect(() => {
    if (!enforceAssignments) {
      setSessions([]);
      setSessionsLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setSessionsLoading(true);
      try {
        if (!email) {
          setSessions([]);
          return;
        }
        const qSes = query(
          collection(db, "sessions"),
          where("observerEmail", "==", email)
        );
        const snap = await getDocs(qSes);
        const now = Date.now();
        const upcoming = snap.docs
          .map((d) => {
            const data = d.data();
            const st = toDate(data.startTime || data.time);
            const et = toDate(data.endTime);
            return {
              id: d.id,
              ...data,
              _st: st,
              _et: et,
              _stMs: st?.getTime() || 0,
              _etMs: et?.getTime() || 0,
            };
          })
          .filter((s) => s._etMs >= now)
          .sort((a, b) => a._stMs - b._stMs);
        if (cancelled) return;
        setSessions(upcoming);
        if (!selectedSession && upcoming.length > 0) {
          setSelectedSession(upcoming[0]);
          localStorage.setItem(sessionStorageKey, JSON.stringify(upcoming[0]));
        }
      } finally {
        if (!cancelled) setSessionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [email, isObserver, selectedSession]);

  // إذا تم تمرير sessionId عبر التنقل، فعِّل الجلسة المطابقة
  useEffect(() => {
    if (!sessionIdFromNav || !sessions.length) return;
    const match = sessions.find((s) => s.id === sessionIdFromNav);
    if (match) {
      chooseSession(match);
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionIdFromNav, sessions]);

  useEffect(() => {
    if (status !== "streaming") {
      setFaceBoxes([]);
      setFaceGuidance({ centered: false, messages: [] });
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
      setCountdown(0);
      return;
    }

    let cancelled = false;
    const runDetection = async () => {
      if (cancelled || detectionBusyRef.current || loading) return;
      const snapshot = await captureFrameForDetection();
      if (!snapshot) return;

      detectionBusyRef.current = true;
      try {
        const form = new FormData();
        form.append("file", snapshot.blob, "snapshot.jpg");
        const resp = await fetch(`${API_URL}/face-detect`, {
          method: "POST",
          body: form,
        });
        if (!resp.ok) {
          throw new Error(`Face detect HTTP ${resp.status}`);
        }
        const data = await resp.json();
        if (cancelled) return;
        const boxes = Array.isArray(data.faces) ? data.faces : [];
        setFaceBoxes(boxes);
        const guidance = data?.guidance;
        setFaceGuidance({
          centered: Boolean(guidance?.centered),
          messages: Array.isArray(guidance?.messages) ? guidance.messages : [],
        });
      } catch (err) {
        console.error("Face detection failed:", err);
        if (!cancelled) {
          setFaceBoxes([]);
          setFaceGuidance({ centered: false, messages: [] });
        }
      } finally {
        detectionBusyRef.current = false;
      }
    };

    // ⚠️ يتم تشغيل الكشف المستمر كل 700ms
    void runDetection();
    const id = window.setInterval(runDetection, 700);
    detectionLoopRef.current = id;

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [status, loading, deviceId, resolution]);

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const displayWidth = video.clientWidth;
    const displayHeight = video.clientHeight;
    canvas.width = displayWidth;
    canvas.height = displayHeight;
    ctx.clearRect(0, 0, displayWidth, displayHeight);
    if (status !== "streaming" || faceBoxes.length === 0) return;
    const scaleX = displayWidth / DETECTION_CANVAS_SIZE.width;
    const scaleY = displayHeight / DETECTION_CANVAS_SIZE.height;
    ctx.setLineDash([6, 4]);
    const primaryOk =
      Boolean(faceGuidance?.centered) &&
      !(faceGuidance?.messages && faceGuidance.messages.length > 0);
    const primaryColor = primaryOk
      ? "rgba(34, 197, 94, 0.95)"
      : "rgba(239, 68, 68, 0.9)";
    faceBoxes.forEach((box, idx) => {
      ctx.strokeStyle = idx === 0 ? primaryColor : "rgba(16, 185, 129, 0.55)";
      ctx.lineWidth = idx === 0 ? 3 : 2;
      ctx.strokeRect(
        box.x * scaleX,
        box.y * scaleY,
        box.width * scaleX,
        box.height * scaleY
      );
    });
  }, [faceBoxes, status, isMirrored, faceGuidance]);

  const constraints = useMemo(() => {
    const [w, h] = resolution.split("x").map(Number);
    const base = {
      audio: false,
      video: { width: { ideal: w }, height: { ideal: h } },
    };
    if (deviceId) base.video.deviceId = { exact: deviceId };
    else base.video.facingMode = { ideal: "user" };
    return base;
  }, [deviceId, resolution]);

  async function healthCheck() {
    try {
      const r = await fetch(`${API_URL}/health`, { cache: "no-store" });
      setBackendOk(r.ok);
    } catch {
      setBackendOk(false);
    }
  }

  async function listCams() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const vids = all.filter((d) => d.kind === "videoinput");
      setDevices(vids);
      if (!deviceId && vids[0]) setDeviceId(vids[0].deviceId);
    } catch {
      // ignore
    }
  }

  async function startVideo() {
    setStatus("requesting");
    setErrorMsg("");
    stopVideo();
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setStatus("streaming");
      }
      listCams();
    } catch (err) {
      console.error("getUserMedia error:", err);
      setStatus("error");
      setErrorMsg(err?.message || "فشل الوصول إلى الكاميرا");
    }
  }

  function stopVideo() {
    const v = videoRef.current;
    const s = v?.srcObject;
    if (s) {
      s.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    }
    cancelAnimationFrame(rafRef.current);
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
      setCountdown(0);
    }
  }

  function tick() {
    fpsRef.current.frames += 1;
    const now = performance.now();
    if (now - fpsRef.current.last >= 1000) {
      setFps(fpsRef.current.frames);
      fpsRef.current.frames = 0;
      fpsRef.current.last = now;
    }
    rafRef.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    const sessionReady = !enforceAssignments || !!selectedSession;
    if (!sessionReady) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setErrorMsg("هذا المتصفح لا يدعم الكاميرا");
      return;
    }
    healthCheck();
    startVideo();
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      stopVideo();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSession, isObserver]);

  useEffect(() => {
    if (enforceAssignments && !selectedSession) return;
    if (status !== "streaming") return;
    startVideo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, resolution, selectedSession, isObserver]);

  useEffect(() => {
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if (k === " " || e.code === "Space") {
        e.preventDefault();
        startCountdownCapture();
        return;
      }
      if (k === "m") setIsMirrored((v) => !v);
      if (k === "f") toggleFullscreen();
      if (k === "r") startVideo();
      if (k === "s") stopVideo();
      if (k === "v") startCountdownCapture();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleFullscreen() {
    const root = document.querySelector(".observer-page");
    if (!document.fullscreenElement) root?.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  function handleBackToSessions() {
    stopVideo();
    if (enforceAssignments) localStorage.removeItem(sessionStorageKey);
    setSelectedSession(null);
    setVerifyStatus(null);
    setVerifyMsg("");
    setStudent(null);
  }

  function chooseSession(session) {
    if (!session) return;
    if (enforceAssignments) {
      localStorage.setItem(sessionStorageKey, JSON.stringify(session));
    }
    setSelectedSession(session);
  }

  function grabBlobFromVideo() {
    return new Promise((resolve) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return resolve(null);

      const w = video.videoWidth || 0;
      const h = video.videoHeight || 0;
      const targetW = w > 0 ? w : 640;
      const targetH = h > 0 ? h : 480;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");

      if (w > 0 && h > 0) {
        ctx.drawImage(video, 0, 0, w, h, 0, 0, targetW, targetH);
      } else {
        ctx.drawImage(video, 0, 0, targetW, targetH);
      }
      
      // 🛑 التعديل الأول: رفع جودة JPEG إلى 1.0 (للتحقق اليدوي)
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 1.0);
    });
  }

  async function cropFaceBlob(index = 0) {
    const video = videoRef.current;
    const overlay = overlayCanvasRef.current;
    const detectCanvas = detectionCanvasRef.current;
    if (!video || !overlay || !detectCanvas) return null;
    if (!faceBoxes || faceBoxes.length === 0) return null;
    const box = faceBoxes[index];
    if (!box) return null;

    const DET_W = DETECTION_CANVAS_SIZE.width;
    const DET_H = DETECTION_CANVAS_SIZE.height;

    const tmp = document.createElement("canvas");
    tmp.width = DET_W;
    tmp.height = DET_H;
    const tctx = tmp.getContext("2d");
    if (!tctx) return null;

    const source = detectCanvas || video;
    if (source === video && isMirrored) {
      tctx.translate(DET_W, 0);
      tctx.scale(-1, 1);
      tctx.drawImage(video, 0, 0, DET_W, DET_H);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      tctx.drawImage(source, 0, 0, DET_W, DET_H);
    }

    const sx = box.x;
    const sy = box.y;
    const sw = box.width;
    const sh = box.height;

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const octx = out.getContext("2d");
    if (!octx) return null;
    octx.drawImage(tmp, sx, sy, sw, sh, 0, 0, sw, sh);

    // 🛑 التعديل الثاني: رفع جودة JPEG إلى 1.0 (لقص الوجه المكتشف)
    return await new Promise((resolve) => {
      out.toBlob((blob) => resolve(blob), "image/jpeg", 1.0);
    });
  }

  function captureFrameForDetection() {
    return new Promise((resolve) => {
      const video = videoRef.current;
      const canvas = detectionCanvasRef.current;
      if (!video || !canvas) return resolve(null);

      const targetW = DETECTION_CANVAS_SIZE.width;
      const targetH = DETECTION_CANVAS_SIZE.height;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(video, 0, 0, targetW, targetH);
      
      // 🛑 التعديل الثالث والأهم: رفع جودة JPEG إلى 1.0 (للكشف المستمر)
      canvas.toBlob(
        (blob) => resolve(blob ? { blob, width: targetW, height: targetH } : null),
        "image/jpeg",
        1.0
      );
    });
  }

  async function fetchStudentById(studentId) {
    if (!studentId) {
      setStudent(null);
      return null;
    }
    try {
      const qStu = query(
        collection(db, "students"),
        where("studentId", "==", studentId),
        limit(1)
      );
      const snap = await getDocs(qStu);
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const data = { id: docSnap.id, ...docSnap.data() };
        setStudent(data);
        return data;
      }
      setStudent(null);
      return null;
    } catch (err) {
      console.error("Firestore error:", err);
      setStudent(null);
      return null;
    }
  }

  const normalize = (val) => String(val ?? "").trim().toLowerCase();

  function isStudentInSession(studentDoc, session) {
    if (!studentDoc || !session) return false;
    const sessionCode = normalize(session.subjectCode);
    const sessionSection = normalize(session.section);
    const studentCode = normalize(studentDoc.subjectCode || studentDoc.subject);
    const studentSection = normalize(studentDoc.section);
    if (!sessionCode || !sessionSection) return false;
    return sessionCode === studentCode && sessionSection === studentSection;
  }

  async function markStudentPresent(studentDoc, session) {
    if (!studentDoc || !session || !studentDoc.studentId) return false;
    try {
      const recId = `${session.id}_${studentDoc.studentId}`;
      const recRef = doc(db, "exam_attendance_records", recId);
      await setDoc(
        recRef,
        {
          examSessionId: session.id,
          subjectCode: session.subjectCode || studentDoc.subjectCode || null,
          subjectName: session.subjectName || studentDoc.subjectName || null,
          section: String(session.section ?? studentDoc.section ?? ""),
          room: session.room || studentDoc.room || null,
          studentDocId: studentDoc.id,
          studentId: studentDoc.studentId,
          studentName: studentDoc.name || "",
          email: studentDoc.email || "",
          status: "present",
          verifiedBy: email || null,
          verifiedRole: role || null,
          verifiedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return true;
    } catch (err) {
      console.error("markStudentPresent error:", err);
      return false;
    }
  }

  function startCountdownCapture(delay = 3) {
    if (loading || status !== "streaming") return;
    // لا يمكن البدء بدون وجود وجه مرصود
    if (!faceBoxes || faceBoxes.length === 0) {
      setVerifyStatus("fail");
      setVerifyMsg("لا يمكن الالتقاط: تأكد من ظهور وجه واضح داخل الإطار.");
      return;
    }
    if (countdownRef.current || countdown > 0) return;
    setCountdown(delay);
    let remaining = delay;
    countdownRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
        setCountdown(0);
        captureAndVerify();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }

  async function captureAndVerify() {
    if (!videoRef.current) return;
    setLoading(true);
    setVerifyMsg("");
    setVerifyStatus(null);
    setStudent(null);
    setMatchedImage(null);

    try {
      let blob = null;
      // محاولة قص الوجه أولاً
      if (faceBoxes && faceBoxes.length > 0) {
        blob = await cropFaceBlob(0);
      }
      // إذا فشل القص، نأخذ الإطار كاملاً
      if (!blob) {
        blob = await grabBlobFromVideo();
      }
      if (!blob) throw new Error("فشل التقاط الإطار من الكاميرا");

      const form = new FormData();
      form.append("file", blob, "frame.jpg");

      const r = await fetch(`${API_URL}/verify`, {
        method: "POST",
        body: form,
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`HTTP ${r.status}: ${t}`);
      }
      const j = await r.json();

      const label =
        j.student_id || j.best_file || j.filename || j.best_match || "";

      const studentId = label.slice(0, 10);

      const studentDoc = await fetchStudentById(studentId);

      if (!studentDoc) {
        setVerifyStatus("fail");
        setVerifyMsg(
          "تم التعرف على هوية ما، لكن لم يتم العثور على الطالب في السجلات."
        );
        return;
      }

      if (!j.verified) {
        setVerifyStatus("fail");
        const roomLabel =
          (selectedSession && selectedSession.room) || "غير محددة";
        setVerifyMsg(`❌ الطالب ليس في القاعة رقم ${roomLabel}`);
        return;
      }

      const enforceSession =
        enforceAssignments &&
        selectedSession &&
        selectedSession.id &&
        selectedSession.id !== "general";

      if (enforceSession && !isStudentInSession(studentDoc, selectedSession)) {
        setVerifyStatus("fail");
        setVerifyMsg(
          `تم التعرف على ${
            studentDoc.name || studentDoc.studentId
          } لكنه غير مسجل ضمن هذه الجلسة.`
        );
        return;
      }

      if (enforceSession) {
        const saved = await markStudentPresent(studentDoc, selectedSession);
        if (!saved) {
          setVerifyStatus("fail");
          setVerifyMsg(
            "تم التعرف على الطالب لكن حدث خطأ أثناء تسجيل حضوره، حاول مرة أخرى."
          );
          setMatchedImage(null);
          return;
        }
      }

      if (j.matched_image_b64) {
        setMatchedImage(`data:image/jpeg;base64,${j.matched_image_b64}`);
      } else {
        setMatchedImage(null);
      }

      setVerifyStatus("success");
      // تم تغيير طريقة حساب النسبة في الباكند لتعكس "المسافة" (Distance)، وليس "التطابق" (Similarity)
      // قد تحتاج إلى تعديل طريقة عرض نسبة التطابق هنا بناءً على المسافة (مثل 1 - distance) إذا كنت تريد عرض نسبة مئوية
      const baseMsg = `✅ تم التحقق: ${label || studentId || "غير معروف"}`;
      setVerifyMsg(
        enforceSession
          ? `${baseMsg} · تم تسجيل حضوره في قائمة القاعة.`
          : baseMsg
      );
    } catch (err) {
      setVerifyStatus("fail");
      setVerifyMsg(`خطأ في التحقق: ${err.message}`);
      setStudent(null);
    } finally {
      setLoading(false);
    }
  }

  const statusText = {
    idle: "جاهز",
    requesting: "جاري طلب الكاميرا...",
    streaming: "الكاميرا تعمل",
    error: "خطأ",
  }[status];

  const guidanceMessages = Array.isArray(faceGuidance?.messages)
    ? faceGuidance.messages
    : [];
  const hasFace = faceBoxes.length > 0;
  const guidanceTone =
    !hasFace || guidanceMessages.length > 0
      ? "warn"
      : faceGuidance?.centered
      ? "success"
      : "warn";
  const guidanceText = !hasFace
    ? "لم يتم رصد وجه بوضوح. اقترب قليلًا وتأكد من أن الإضاءة أمامك."
    : guidanceMessages.length > 0
    ? guidanceMessages.join(" • ")
    : faceGuidance?.centered
    ? "الوجه في المنتصف والإضاءة مناسبة."
    : "حافظ على وجهك في منتصف الإطار.";
  const primaryInstruction =
    guidanceMessages.length > 0 ? guidanceMessages[0] : guidanceText;

  if (enforceAssignments && !selectedSession) {
    return (
      <div className="observer-session-gate" dir="rtl">
        <div className="session-panel">
          <h2>جلساتك القادمة</h2>
          <p className="muted">اختر الجلسة لبدء التحقق.</p>
          {sessionsLoading ? (
            <p className="muted">جارٍ التحميل…</p>
          ) : sessions.length === 0 ? (
            <p className="muted">لا توجد جلسات مقررة عليك حاليًا.</p>
          ) : (
            <div className="session-grid">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="session-card"
                  onClick={() => chooseSession(s)}
                >
                  <div className="session-head">
                    <span className="subject">{s.subjectCode || "-"}</span>
                    <span className="badge">
                      {s.section ? `شعبة ${s.section}` : "بدون شعبة"}
                    </span>
                  </div>
                  <div className="session-meta">
                    <span>القاعة: {s.room || "-"}</span>
                    <span>من: {fmt(s.startTime)}</span>
                    <span>إلى: {fmt(s.endTime)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="observer-wrap" dir="rtl">
      {enforceAssignments && selectedSession && (
        <header className="session-info-bar">
          <div className="session-details">
            <p className="session-title">
              {selectedSession.subjectCode || "-"}
              {selectedSession.section
                ? ` / شعبة ${selectedSession.section}`
                : ""}
            </p>
            <small>
              القاعة: {selectedSession.room || "-"} · من{" "}
              {fmt(selectedSession.startTime)} إلى {fmt(selectedSession.endTime)}
            </small>
          </div>
          <button
            type="button"
            className="back-btn"
            onClick={handleBackToSessions}
          >
            تغيير الجلسة
          </button>
        </header>
      )}
      <header className="observer-topbar">
        <h1 className="title">التحقق من  وجه الطالب</h1>
        <div className="hint">
          API: {API_URL} · صحة الخدمة:{" "}
          {backendOk === null ? "?" : backendOk ? "OK" : "FAIL"} · اختصارات:{" "}
          <kbd>M</kbd> مرآة، <kbd>F</kbd> ملء الشاشة، <kbd>R</kbd> إعادة،{" "}
          <kbd>S</kbd> إيقاف، <kbd>V</kbd> تحقق
        </div>
      </header>

      <div className="observer-page">
        <aside className="panel">
          <div className="panel-section">
            <label className="lbl">الكاميرا</label>
            <select
              className="input"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
            >
              {devices.length === 0 ? (
                <option value="">لا توجد كاميرات ظاهرة</option>
              ) : (
                devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${d.deviceId.slice(-4)}`}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="panel-section">
            <label className="lbl">الدقة</label>
            <select
              className="input"
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            >
              <option value="640x360">360p</option>
              <option value="1280x720">720p</option>
              <option value="1920x1080">1080p</option>
            </select>
          </div>

          <div className="panel-row">
            <button
              type="button"
              className="btn"
              onClick={() => setIsMirrored((v) => !v)}
            >
              تبديل المرآة
            </button>
            <button type="button" className="btn" onClick={toggleFullscreen}>
              ملء الشاشة
            </button>
          </div>

          <div className="panel-row">
            <button
              type="button"
              className="btn primary"
              onClick={() => startCountdownCapture()}
              disabled={loading || status !== "streaming" || !hasFace}
            > 
              <TbFaceId size={30} />
              {loading ? "جارٍ التحقق..." : "التقط وتحقق"}
            </button>
          </div>

          <div className={`status ${status}`}>
            <span className="dot"></span>
            <span>{statusText}</span>
            <span className="spacer" />
            <span className="badge">FPS: {fps}</span>
          </div>

          <div className="verify-box">
            {verifyStatus === "success" && (
              <div className="verify-row success">
                <FaCheckCircle size={40} className="verify-icon" />
                <span>{verifyMsg}</span>
              </div>
            )}

            {verifyStatus === "fail" && (
              <div className="verify-row fail">
                <FaTimesCircle size={40} className="verify-icon" />
                <span>{verifyMsg}</span>
              </div>
            )}

           
          </div>

          {errorMsg && <p className="error">{errorMsg}</p>}
        </aside>

        <section className="camera-stage">
          <div className={`camera-shell ${isMirrored ? "mirror" : ""}`}>
            <video
              ref={videoRef}
              className="camera-feed"
              autoPlay
              playsInline
              muted
            />
            <canvas
              ref={overlayCanvasRef}
              className="detection-overlay"
              aria-hidden="true"
            />
            {countdown > 0 && (
              <div className="overlay-countdown">{countdown}</div>
            )}
            {status === "streaming" && (
              <div className={`overlay-hint ${guidanceTone}`}>
                <span>{primaryInstruction}</span>
              </div>
            )}
            <div className="face-hud">
              <button
              type="button"
              className="btn small primary"
              onClick={() => startCountdownCapture()}
              disabled={loading || status !== "streaming" || !hasFace}
              title="التقاط صورة للتحقق من الوجه"
            >
                ابدأ الالتقاط
              </button>
            </div>
            <div className="overlay-gradient" aria-hidden="true"></div>
            <div className="hud">
              <span className={`chip ${status}`}>{statusText}</span>
            </div>
          </div>
          <canvas ref={canvasRef} style={{ display: "none" }} />
          <canvas ref={detectionCanvasRef} style={{ display: "none" }} />
        </section>

        <div className="right-column" dir="rtl">
          <aside className="instruction-card">
            <p className="instruction-title">تعليمات الكاميرا</p>
            <p className="muted">
              ضع الطالب داخل الإطار وتأكد من وجود إضاءة متوازنة من الأمام.
            </p>
            <ul>
              <li>اضغط الزر أو مفتاح المسافة (Space) لالتقاط الصورة.</li>
              <li>انتظر ثوانٍ حتى تثبت الصورة قبل التحقق.</li>
              <li>تجنب الظلال القوية حتى يظهر الوجه بالكامل بوضوح.</li>
            </ul>
          </aside>

          <aside className="student-card">
            <h3>معلومات الطالب</h3>
            {student ? (
              <>
                <div className="kv">
                  <span className="k">الاسم</span>
                  <span className="v">{student.name || "-"}</span>
                </div>
                <div className="kv">
                  <span className="k">الرقم الجامعي</span>
                  <span className="v">{student.studentId || "-"}</span>
                </div>
                <div className="kv">
                  <span className="k">التخصص</span>
                  <span className="v">{student.major || "-"}</span>
                </div>
                <div className="kv">
                  <span className="k">الشعبة</span>
                  <span className="v">{student.section || "-"}</span>
                </div>
                <div className="kv">
                  <span className="k">المساق</span>
                  <span className="v">{student.subjectCode || "-"}</span>
                </div>
              </>
            ) : (
              <p className="muted">لم يتم تحميل بيانات طالب بعد.</p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
