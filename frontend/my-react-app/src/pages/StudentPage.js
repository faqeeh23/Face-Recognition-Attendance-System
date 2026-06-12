// src/pages/StudentPage.js
import React, { useEffect, useRef, useState } from "react";
import { db } from "../firebase";
import "./StudentPage.css";
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  doc,
  updateDoc,
} from "firebase/firestore";
import UserDetailes from "./UserDetailes";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const MAX_FACES = 20;
const BATCH_CAPTURE = 5;
const DETECTION_CANVAS_SIZE = { width: 640, height: 480 };

export default function StudentPage() {
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState("");
  const [lastPath, setLastPath] = useState("");
  const [camStatus, setCamStatus] = useState("idle"); // idle | requesting | streaming | error
  const [faceBoxes, setFaceBoxes] = useState([]);
  const [faceGuidance, setFaceGuidance] = useState({
    centered: false,
    messages: [],
  });

  const liveRef = useRef(null);
  const previewRef = useRef(null);
  const streamRef = useRef(null);
  const recRef = useRef(null);
  const chunksRef = useRef([]);
  const overlayCanvasRef = useRef(null);
  const detectionCanvasRef = useRef(null);
  const detectionLoopRef = useRef(0);
  const detectionBusyRef = useRef(false);

  // المستخدم الحالي من localStorage
  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  })();
  const email = currentUser?.email?.toLowerCase?.() || "";

  // اجلب وثيقة الطالب عبر الإيميل
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!email) {
        setLoading(false);
        return;
      }
      try {
        const qStu = query(
          collection(db, "students"),
          where("email", "==", email),
          limit(1)
        );
        const snap = await getDocs(qStu);
        if (!cancelled && !snap.empty) {
          const data = snap.docs[0].data();
          setStudent({
            id: snap.docs[0].id,
            ...data,
            faceCount: Number(data.faceCount || 0),
          });
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      // ⚠️ تأكد من إيقاف الكاميرا عند الخروج
      if (streamRef.current)
        streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, [email]);

  // تشغيل الكاميرا
  useEffect(() => {
    let active = true;
    setCamStatus("requesting");
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (liveRef.current) liveRef.current.srcObject = stream;
        setCamStatus("streaming");
      } catch (e) {
        console.error(e);
        setCamStatus("error");
        setStatus("تعذّر الوصول للكاميرا.");
      }
    })();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    stopDetectionLoop();
  }

  function stopDetectionLoop() {
    if (detectionLoopRef.current) {
      clearInterval(detectionLoopRef.current);
      detectionLoopRef.current = 0;
    }
    detectionBusyRef.current = false;
    setFaceBoxes([]);
    setFaceGuidance({ centered: false, messages: [] });
  }

  // دالة لالتقاط صورة من الفيديو (مربع من منتصف الصورة)
  function grabBlobFromVideo() {
    return new Promise((resolve) => {
      const video = liveRef.current;
      if (!video) return resolve(null);

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return resolve(null);

      const CROP_RATIO = 0.6;
      const side = Math.floor(Math.min(vw, vh) * CROP_RATIO);
      const cropW = side;
      const cropH = side;

      const canvas = document.createElement("canvas");
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext("2d");

      const sx = Math.max(0, (vw - cropW) / 2);
      const sy = Math.max(0, (vh - cropH) / 2);

      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, cropW, cropH);

      // ✅ التعديل الرئيسي: رفع جودة JPEG إلى 1.0 لتقليل الضغط
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 1.0);
    });
  }

  function captureFrameForDetection() {
    return new Promise((resolve) => {
      const video = liveRef.current;
      const canvas = detectionCanvasRef.current;
      if (!video || !canvas) return resolve(null);

      const targetW = DETECTION_CANVAS_SIZE.width;
      const targetH = DETECTION_CANVAS_SIZE.height;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(video, 0, 0, targetW, targetH);

      canvas.toBlob(
        (blob) =>
          resolve(blob ? { blob, width: targetW, height: targetH } : null),
        "image/jpeg",
        1.0
      );
    });
  }

  async function cropFaceBlob(index = 0) {
    const video = liveRef.current;
    const detectCanvas = detectionCanvasRef.current;
    if (!video || !detectCanvas) return null;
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

    tctx.drawImage(detectCanvas, 0, 0, DET_W, DET_H);

    const { x, y, width, height } = box;

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const octx = out.getContext("2d");
    if (!octx) return null;
    octx.drawImage(tmp, x, y, width, height, 0, 0, width, height);

    return await new Promise((resolve) => {
      out.toBlob((blob) => resolve(blob), "image/jpeg", 1.0);
    });
  }

  useEffect(() => {
    if (camStatus !== "streaming") {
      stopDetectionLoop();
      return;
    }
    let cancelled = false;
    const runDetection = async () => {
      if (cancelled || detectionBusyRef.current || uploading) return;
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
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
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

    runDetection();
    const id = window.setInterval(runDetection, 700);
    detectionLoopRef.current = id;
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [camStatus, uploading]);

  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    const video = liveRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const displayWidth = video.clientWidth || DETECTION_CANVAS_SIZE.width;
    const displayHeight = video.clientHeight || DETECTION_CANVAS_SIZE.height;
    canvas.width = displayWidth;
    canvas.height = displayHeight;
    ctx.clearRect(0, 0, displayWidth, displayHeight);
    if (camStatus !== "streaming" || faceBoxes.length === 0) return;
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
  }, [faceBoxes, camStatus, faceGuidance]);

  // Enroll لصورة الوجه مع حد أقصى 20 صورة
  const enrollFace = async () => {
    setStatus("");

    if (!liveRef.current) {
      setStatus("لا يوجد بث كاميرا.");
      return;
    }
    if (!email) {
      setStatus("مستخدم غير معروف (لا يوجد إيميل).");
      return;
    }
    if (!student) {
      setStatus("لم يتم العثور على بيانات الطالب.");
      return;
    }
    const studentNumber = String(student.studentId || "").trim();
    if (!studentNumber) {
      setStatus("لا يوجد رقم جامعي مسجل لهذا الطالب.");
      return;
    }

    const currentCount = Number(student.faceCount || 0);
    const remaining = MAX_FACES - currentCount;
    if (remaining <= 0) {
      setStatus(`تم الوصول إلى الحد الأقصى للصور (${MAX_FACES}).`);
      return;
    }
    if (!faceBoxes || faceBoxes.length === 0) {
      setStatus("لا يمكن الالتقاط بدون رصد وجه واضح.");
      return;
    }

    const toCapture = Math.min(BATCH_CAPTURE, remaining);
    setStatus(`سيتم حفظ ${toCapture} صور دفعة واحدة...`);

    setUploading(true);
    let successes = 0;
    let newCount = currentCount;
    let lastSavedPath = "";
    try {
      for (let i = 0; i < toCapture; i++) {
        let blob = null;
        if (faceBoxes && faceBoxes.length > 0) {
          blob = await cropFaceBlob(0);
        }
        if (!blob) {
          blob = await grabBlobFromVideo();
        }
        if (!blob) {
          setStatus("تعذّر التقاط الصورة.");
          break;
        }

        const fd = new FormData();
        fd.append("file", blob, "face.jpg");
        fd.append("email", email);
        fd.append("student_id", studentNumber);

        const res = await fetch(`${API_URL}/enroll`, {
          method: "POST",
          body: fd,
        });

        let data = null;
        try {
          data = await res.json();
        } catch {
          // ignore json parse errors
        }

        if (!res.ok) {
          setStatus(
            data?.error ||
              (res.status === 400
                ? "تم الوصول للحد الأقصى للصور من الخادم."
                : `فشل تسجيل الوجه (HTTP ${res.status})`)
          );
          break;
        }

        const path = data?.file || data?.path || "";
        if (path) {
          lastSavedPath = path;
        }

        if (previewRef.current && !previewRef.current.src) {
          // أظهر أول معاينة ناجحة
          previewRef.current.src = URL.createObjectURL(blob);
          previewRef.current.controls = false;
        }

        newCount += 1;
        successes += 1;

        // إذا وصلنا للحد خلال الدفعة، توقف باكراً
        if (newCount >= MAX_FACES) break;
      }

      if (successes > 0) {
        try {
          if (student?.id) {
            await updateDoc(doc(db, "students", student.id), {
              facePath: lastSavedPath,
              faceCount: newCount,
            });
          }
        } catch (e) {
          console.warn("students update failed", e);
        }

        if (lastSavedPath) {
          setLastPath(lastSavedPath);
        }
        setStudent((prev) =>
          prev
            ? { ...prev, faceCount: newCount, facePath: lastSavedPath || prev.facePath }
            : prev
        );
        const remainingAfter = MAX_FACES - newCount;
        setStatus(
          `تم حفظ ${successes} صورة. المتبقي: ${remainingAfter < 0 ? 0 : remainingAfter}.`
        );
      }
    } catch (e) {
      console.error(e);
      setStatus("خطأ أثناء تسجيل الوجه.");
    } finally {
      setUploading(false);
    }
  };

  // دوال قديمة
  const pickMime = () => {
    const prefs = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    for (const m of prefs) {
      if (window.MediaRecorder?.isTypeSupported?.(m)) return m;
    }
    return "";
  };

  const startRecording = () => {
    console.log("startRecording() غير مستخدم حالياً");
  };

  const stopRecording = () => {
    if (recRef.current && recRef.current.state === "recording") {
      recRef.current.stop();
    }
  };

  const uploadBlob = async (blob) => {
    console.log("uploadBlob() غير مستخدم حالياً", blob);
  };

  if (loading) return <p className="loading">جارٍ التحميل…</p>;

  const used = Number(student?.faceCount || 0);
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
    ? "لم يتم رصد وجه بوضوح. تأكد من أن وجهك داخل الإطار وأن الإضاءة أمامك."
    : guidanceMessages.length > 0
    ? guidanceMessages.join(" • ")
    : faceGuidance?.centered
    ? "الوجه في المنتصف والإضاءة مناسبة."
    : "حافظ على وجهك في منتصف الإطار.";
  const primaryInstruction = status || guidanceText;
  const camStatusLabel =
    {
      idle: "جاهز",
      requesting: "جاري طلب الكاميرا...",
      streaming: "الكاميرا تعمل",
      error: "خطأ في الكاميرا",
    }[camStatus] || "جاهز";

  return (
    <div className="student-page" dir="rtl">
      <div className="student-page-layout">
        <aside className="student-sidebar">
          <UserDetailes />
          <div className="card student-instructions" dir="rtl">
            <h4>تعليمات التقاط الوجه</h4>
            <ul>
              <li>تأكد من فتح العينين جيدًا وأن النظرة باتجاه الكاميرا.</li>
              <li>اجعل الإضاءة أمامك وليس خلفك لتفادي الظلال.</li>
              <li>حافظ على وجهك داخل الإطار وانتظر حتى يظهر إشعار رصد الوجه.</li>
              <li>أزل النظارات أو القبعات التي قد تغطي ملامح الوجه.</li>
            </ul>
          </div>
        </aside>

        <main className="student-main">
          <section className="student-face-scan card">
            <header className="card-header">
              <div>
                <h2>لوحة الطالب</h2>
                {student && (
                  <>
                    <p className="student-id">
                      رقم الطالب: <span>{student.studentId || "-"}</span>
                    </p>
                    <p className="faces-info">
                      عدد الصور المسجّلة: {used}/{MAX_FACES}
                    </p>
                  </>
                )}
              </div>
            </header>

            {!student ? (
              <p>لم يتم العثور على بيانات الطالب.</p>
            ) : (
              <>
                <div className="faceid-wrap">
                  <div className="faceid-frame">
                    <video
                      ref={liveRef}
                      className="faceid-video"
                      autoPlay
                      playsInline
                      muted
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      className="faceid-detect-overlay"
                      aria-hidden="true"
                    />
                    <div className="faceid-chips">
                      <span className={`chip ${camStatus}`}>
                        {camStatusLabel}
                      </span>
                      <span className={`chip ${hasFace ? "ok" : "warn"}`}>
                        {hasFace ? "تم رصد وجه" : "لا يوجد وجه"}
                      </span>
                    </div>

                    <div className="faceid-overlay">
                      <div className={`faceid-instructions ${guidanceTone}`}>
                        {primaryInstruction}
                      </div>
                    </div>
                  </div>

                  <div className="faceid-controls">
                    <button
                      className="btn-primary"
                      onClick={enrollFace}
                      disabled={
                        uploading || used >= MAX_FACES || camStatus !== "streaming" || !hasFace
                      }
                    >
                      {used >= MAX_FACES
                        ? "وصلت للحد الأقصى للصور"
                        : uploading
                        ? "جارٍ حفظ الصور…"
                        : "التقط وأرسل 5 صور (Enroll)"}
                    </button>
                  </div>
                </div>

                <section className="preview-card">
                  {/* تمت إزالة معاينة آخر لقطة بناءً على الطلب */}
                </section>
              </>
            )}
          </section>
        </main>
      </div>
      <canvas ref={detectionCanvasRef} style={{ display: "none" }} />
    </div>
  );
}
