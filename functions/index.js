const functions = require("firebase-functions");
const admin = require("firebase-admin");
const Busboy = require("busboy");
const { v4: uuid } = require("uuid");

admin.initializeApp(); // يستخدم إعدادات مشروعك تلقائياً

exports.uploadAvatar = functions.https.onRequest((req, res) => {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");

  const busboy = new Busboy({ headers: req.headers });
  const uploads = [];
  let uid = "";

  busboy.on("field", (field, value) => {
    if (field === "uid") uid = value;
  });

  busboy.on("file", (_field, file, filename, _enc, mimetype) => {
    const ext = (filename.split(".").pop() || "png").toLowerCase();
    const dest = `avatars/${uid || uuid()}.${ext}`;
    const bucket = admin.storage().bucket();
    const ws = bucket.file(dest).createWriteStream({
      metadata: { contentType: mimetype },
      resumable: false
    });

    uploads.push(
      new Promise((resolve, reject) => {
        file.pipe(ws)
          .on("finish", () => resolve(dest))
          .on("error", reject);
      })
    );
  });

  busboy.on("finish", async () => {
    try {
      if (!uploads.length) return res.status(400).send("No file");
      const dest = await uploads[0];
      await Promise.all(uploads);
      const bucket = admin.storage().bucket();
      const [url] = await bucket.file(dest).getSignedUrl({
        action: "read",
        expires: "03-01-2030",
      });
      res.status(200).json({ url });
    } catch (err) {
      console.error(err);
      res.status(500).send("Upload failed");
    }
  });

  req.pipe(busboy);
});
