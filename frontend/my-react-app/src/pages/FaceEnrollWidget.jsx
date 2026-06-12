import React, { useEffect, useRef, useState } from "react";

export default function FaceEnrollWidget({ studentId: propStudentId }) {
  const [studentId, setStudentId] = useState(propStudentId || "");
  const [status, setStatus] = useState("idle"); // idle | checking | exists | missing | enrolling
  const [msg, setMsg] = useState("");
  const [preview, setPreview] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (propStudentId) {
      setStudentId(propStudentId);
      checkStatus(propStudentId);
    }
    return () => stopCamera();
    // eslint-disable-next-line
  }, [propStudentId]);

  async function checkStatus(id = studentId) {
    if (!id) { setMsg("أدخل رقم الطالب ثم اضغط تحقق."); setStatus("idle"); return; }
    setStatus("checking");
    setMsg("جاري التحقق...");
    try {
      const r = await fetch(`/api/students/${encodeURIComponent(id)}/face-status`, { credentials: "include" });
      if (!r.ok) throw 0;
      const data = await r.json(); // { enrolled: boolean, updatedAt? }
      if (data.enrolled) {
        setStatus("exists");
        setMsg("الوجه مسجّل لهذا الطالب.");
      } else {
        setStatus("missing");
        setMsg("لا يوجد وجه محفوظ. يرجى التسجيل.");
      }
    } catch {
      setStatus("idle");
      setMsg("فشل التحقق من الحالة.");
    }
  }

  async function startCamera() {
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: 640, height: 480 },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setMsg("تعذر تشغيل الكاميرا. تأكد من الأذونات وHTTPS.");
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  }

  function capture() {
    const v = videoRef.current, c = canvasRef.current;
    if (!v || !c) return null;
    c.width = v.videoWidth || 640;
    c.height = v.videoHeight || 480;
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    
    // 🛑 التعديل الرئيسي: رفع جودة JPEG إلى 1.0 لتقليل الضغط
    const dataUrl = c.toDataURL("image/jpeg", 1.0); 
    
    setPreview(dataUrl);
    return dataUrl;
    }

  async function enroll() {
    if (!studentId) { setMsg("أدخل رقم الطالب أولًا."); return; }
    const img = preview || capture();
    if (!img) { setMsg("التقط صورة أولًا."); return; }
    setStatus("enrolling");
    setMsg("جاري الحفظ…");
    try {
      const r = await fetch(`/api/students/${encodeURIComponent(studentId)}/face-enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ imageBase64: img, source: "web" }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.enrolled !== true) throw 0;
      setStatus("exists");
      setMsg("تم التسجيل بنجاح.");
      stopCamera();
    } catch {
      setStatus("missing");
      setMsg("فشل التسجيل.");
    }
  }

  return (
    <section className="face-enroll card" dir="rtl">
      <h3>بصمة الوجه</h3>

      {/* إدخال رقم الطالب عند غيابه */}
      <div className="row" style={{ marginBottom: 8 }}>
        <input
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          placeholder="رقم الطالب"
          style={{ minWidth: 220 }}
        />
        <button type="button" onClick={() => checkStatus()}>تحقق</button>
      </div>

      <p className={`note note--${status}`} role="status" aria-live="polite">
        {msg || "—"}
      </p>

      {(status === "missing" || status === "enrolling") && (
        <>
          <div className="enroll-grid">
            <video ref={videoRef} autoPlay playsInline muted />
            <img className="snapshot" src={preview || ""} alt="" style={{ display: preview ? "block" : "none" }} />
            <canvas ref={canvasRef} style={{ display: "none" }} />
          </div>

          <div className="row">
            <button type="button" onClick={startCamera}>تشغيل الكاميرا</button>
            <button type="button" onClick={() => capture()}>التقاط</button>
            <button type="button" onClick={enroll} disabled={status === "enrolling"}>حفظ الوجه</button>
            <button type="button" className="ghost" onClick={stopCamera}>إيقاف الكاميرا</button>
            <button type="button" className="ghost" onClick={() => checkStatus()}>إعادة التحقق</button>
          </div>
        </>
      )}

      {status === "exists" && (
        <div className="row">
          <button type="button" onClick={() => setStatus("missing")}>إعادة التسجيل</button>
          <button type="button" className="ghost" onClick={() => checkStatus()}>تحديث الحالة</button>
        </div>
      )}
    </section>
  );
}