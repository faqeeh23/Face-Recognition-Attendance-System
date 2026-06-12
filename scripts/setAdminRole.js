/*
 Usage:
   node scripts/setAdminRole.js <email> <role> [password]

 Requires Firebase Admin credentials. Provide one of:
   - GOOGLE_APPLICATION_CREDENTIALS env pointing to a service account JSON
   - Or run in an environment with Application Default Credentials configured

 Example:
   set GOOGLE_APPLICATION_CREDENTIALS=C:\path\serviceAccount.json
   node scripts/setAdminRole.js faqeeh@gmail.com admin 123456
*/

const admin = require("firebase-admin");

async function ensureInited() {
  if (!admin.apps.length) {
    try {
      admin.initializeApp();
    } catch (e) {
      console.error("Failed to initialize Firebase Admin. Ensure credentials are configured.");
      console.error(e.message || e);
      process.exit(1);
    }
  }
}

async function setRoleByEmail(email, role, password) {
  await ensureInited();
  const auth = admin.auth();
  const db = admin.firestore();

  let user;
  try {
    user = await auth.getUserByEmail(email);
    if (password) {
      await auth.updateUser(user.uid, { password });
    }
  } catch (e) {
    if (e.code === "auth/user-not-found") {
      user = await auth.createUser({ email, password: password || undefined, emailVerified: true });
      console.log("Created user:", user.uid);
    } else {
      throw e;
    }
  }

  const position = String(role || "observer").toLowerCase();
  await db.doc(`users/${user.uid}`).set({
    email: email.toLowerCase(),
    position,
  }, { merge: true });

  // Optional: set custom claims if you want to use them later
  try {
    await auth.setCustomUserClaims(user.uid, { role: position });
  } catch {}

  console.log(`Set role '${position}' for ${email} (uid=${user.uid})`);
}

async function main() {
  const email = process.argv[2] || "faqeeh@gmail.com";
  const role = process.argv[3] || "admin";
  const password = process.argv[4] || "123456";

  if (!email || !role) {
    console.error("Usage: node scripts/setAdminRole.js <email> <role> [password]");
    process.exit(1);
  }
  await setRoleByEmail(email, role, password);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

