const express = require("express");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const faceRouter = require("./routes/face");

const app = express();

const uploadsDir = path.join(__dirname, "uploads");
const facesDir = path.join(uploadsDir, "faces");
fs.mkdirSync(facesDir, { recursive: true });

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "6mb" }));

// خدمت ملفات الصور بشكل ساكن
app.use("/uploads", express.static(uploadsDir));

// راوتر التعرف على الوجه
app.use("/api", faceRouter);

// التقط أخطاء الرفع أو الأخطاء العامة
app.use((err, _req, res, _next) => {
  console.error("API error:", err);
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ ok: false, error: "file_too_large" });
  }
  return res.status(500).json({ ok: false, error: "internal_error" });
});

const PORT = process.env.API_PORT || 5000;
app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
