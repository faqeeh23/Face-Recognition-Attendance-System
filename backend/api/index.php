<?php
// backend/api/index.php
session_start();

// تحميل متغيرات البيئة من ملف .env إن وُجد (للاستخدام المحلي)
$envFile = __DIR__ . '/.env';
if (is_file($envFile) && is_readable($envFile)) {
  $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
  foreach ($lines as $line) {
    if (strpos(ltrim($line), '#') === 0) continue;
    if (!str_contains($line, '=')) continue;
    [$k, $v] = array_map('trim', explode('=', $line, 2));
    $v = trim($v, "\"' \t");
    if ($k !== '' && getenv($k) === false) {
      putenv("$k=$v");
      $_ENV[$k] = $v;
      $_SERVER[$k] = $v;
    }
  }
}

// Always emit JSON, even on PHP warnings/fatals.
// Guard against recursive errors (e.g., json_encode utf8 warnings) that can blow the stack.
// كل خطأ يتم التعامل معه هنا ويُعاد كاستجابة JSON
$__api_handling_error = false;
$__api_json = function (array $payload) {
  return json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
};
//إخفاء أخطاء PHP من الظهور في المخرجات
ini_set('display_errors', '0');
set_exception_handler(function ($e) use (&$__api_handling_error, $__api_json) { //إذا صار Exception وما حد مسكه، نادِ هذا الفنكشن
  if ($__api_handling_error) { http_response_code(500); echo '{"ok":false,"error":"handler_recursion"}'; exit; }
  $__api_handling_error = true;
  http_response_code(500);
  echo $__api_json(['ok' => false, 'error' => 'exception', 'detail' => $e->getMessage()]);
  exit;
});
//أي خطأ PHP يصير (warning / notice / error)، نادِ هذا الفنكشن
set_error_handler(function ($severity, $message, $file, $line) use (&$__api_handling_error, $__api_json) {
  // Ignore deprecation notices from third-party SDKs (e.g., Firestore WriteBatch deprecation)
  if ($severity === E_DEPRECATED || $severity === E_USER_DEPRECATED) {
    return false; // let PHP handle/log silently
  }
  if ($__api_handling_error) { http_response_code(500); echo '{"ok":false,"error":"handler_recursion"}'; exit; }
  $__api_handling_error = true;
  http_response_code(500);
  echo $__api_json(['ok' => false, 'error' => 'php_error', 'detail' => "$message at $file:$line"]);
  exit;
});
register_shutdown_function(function () use (&$__api_handling_error, $__api_json) {
  $err = error_get_last();
  if ($err) {
    if (in_array($err['type'], [E_DEPRECATED, E_USER_DEPRECATED], true)) {
      return; // ignore deprecation at shutdown
    }
    if ($__api_handling_error) { http_response_code(500); echo '{"ok":false,"error":"handler_recursion"}'; return; }
    $__api_handling_error = true;
    http_response_code(500);
    echo $__api_json(['ok' => false, 'error' => 'shutdown', 'detail' => $err['message'] ?? 'fatal']);
  }
});
//هذا السطر يقرأ قائمة الدومينات المسموح لها من ملف .env أو يستخدم localhost:3000 كافتراضي
$allowedOrigins = array_filter(array_map('trim', explode(',', getenv('ALLOWED_ORIGINS') ?: 'http://localhost:3000')));
//هذا الكود مسؤول عن CORS + تهيئة الطلبات المسبقة (preflight requests)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin && in_array($origin, $allowedOrigins, true)) { //Origin موجود في $allowedOrigins
  header("Access-Control-Allow-Origin: $origin");
  header("Vary: Origin");
} elseif (empty($origin)) {
  // Same-origin or non-CORS request
  header("Access-Control-Allow-Origin: http://localhost:3000");
  header("Vary: Origin");
}
header("Access-Control-Allow-Credentials: true");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Admin-Secret");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}
header('Content-Type: application/json; charset=utf-8');

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';

// === Health check ===
if ($path === '/api/health' && $_SERVER['REQUEST_METHOD'] === 'GET') {
  echo json_encode(['ok' => true, 'service' => 'api', 'time' => time()]);
  exit;
}

// === Session open (disabled - must use real auth) === use firebase auth 
if ($path === '/api/session/open' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  http_response_code(403);
  echo json_encode(['ok' => false, 'error' => 'login_not_allowed', 'detail' => 'Use Firebase Auth token instead.']);
  exit;
}

// === Session close === log out code 
if ($path === '/api/session/close' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  $_SESSION = [];
  if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000,
      $params['path'], $params['domain'], $params['secure'], $params['httponly']
    );
  }
  session_destroy();
  echo json_encode(['ok' => true]);
  exit;
}

// === Session current === ذا الـ endpoint يرجّع بيانات المستخدم الحالي
if ($path === '/api/session/me' && $_SERVER['REQUEST_METHOD'] === 'GET') {
  if (!empty($_SESSION['user'])) {
    echo json_encode(['ok' => true, 'user' => $_SESSION['user']]);
  } else {
    http_response_code(401);
    echo json_encode(['ok' => false, 'error' => 'no_session']);
  }
  exit;
}

// === Admin: create Firebase user + Firestore doc ===
if ($path === '/api/admin/create-user' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  $adminSecret = getenv('ADMIN_API_SECRET') ?: '';
  $providedSecret = $_SERVER['HTTP_X_ADMIN_SECRET'] ?? '';
  if ($adminSecret === '') {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_admin_secret', 'detail' => 'Set ADMIN_API_SECRET env var']);
    exit;
  }
  if (!hash_equals($adminSecret, $providedSecret)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'unauthorized']);
    exit;
  }

  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  $email = trim($body['email'] ?? '');
  $password = trim($body['password'] ?? '');
  $name = trim($body['name'] ?? '');
  $position = strtolower(trim($body['position'] ?? 'observer'));

  if ($email === '' || $password === '' || $name === '' || $position === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'missing_fields']);
    exit;
  }

  $serviceAccount = getenv('FIREBASE_CREDENTIALS') ?: __DIR__ . '/service-account.json';
  if (!is_file($serviceAccount)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_service_account', 'detail' => 'Place service-account.json or set FIREBASE_CREDENTIALS']);
    exit;
  }

  // Requires: composer require kreait/firebase-php firebase/php-jwt
  // Prefer local vendor in this directory; fall back to parent (for legacy layout)
  $autoloadLocal = __DIR__ . '/vendor/autoload.php';
  $autoloadParent = __DIR__ . '/../vendor/autoload.php';
  if (is_file($autoloadLocal)) {
    require_once $autoloadLocal;
  } elseif (is_file($autoloadParent)) {
    require_once $autoloadParent;
  } else {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_vendor_autoload', 'detail' => 'Run composer install in backend/api']);
    exit;
  }

  try {
    $factory = (new \Kreait\Firebase\Factory())
      ->withServiceAccount($serviceAccount);

    $auth = $factory->createAuth();
    $firestore = $factory->createFirestore()->database();

    $user = $auth->createUser([
      'email' => $email,
      'emailVerified' => false,
      'password' => $password,
      'displayName' => $name,
      'disabled' => false,
    ]);

    // Set custom claim for role
    $auth->setCustomUserClaims($user->uid, ['role' => $position]);

    // Write Firestore profile
    $firestore->document('users/' . $user->uid)->set([
      'email' => $email,
      'name' => $name,
      'position' => $position,
      'active' => true,
      'createdAt' => \Google\Cloud\Firestore\FieldValue::serverTimestamp(),
    ], ['merge' => true]);

    echo json_encode(['ok' => true, 'uid' => $user->uid, 'email' => $email, 'position' => $position]);
    exit;
  } catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'firebase_error', 'detail' => $e->getMessage()]);
    exit;
  }
}

// === Admin: delete Firebase user + Firestore doc ===
if ($path === '/api/admin/delete-user' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  $adminSecret = getenv('ADMIN_API_SECRET') ?: '';
  $providedSecret = $_SERVER['HTTP_X_ADMIN_SECRET'] ?? '';
  if ($adminSecret === '') {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_admin_secret', 'detail' => 'Set ADMIN_API_SECRET env var']);
    exit;
  }
  if (!hash_equals($adminSecret, $providedSecret)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'unauthorized']);
    exit;
  }

  $body = json_decode(file_get_contents('php://input'), true) ?: [];
  $uid = trim($body['uid'] ?? '');
  $email = trim($body['email'] ?? '');
  if ($uid === '' && $email === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'missing_identifier', 'detail' => 'Provide uid or email']);
    exit;
  }
//التحقق من Firebase Service Account
  $serviceAccount = getenv('FIREBASE_CREDENTIALS') ?: __DIR__ . '/service-account.json';
  if (!is_file($serviceAccount)) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_service_account', 'detail' => 'Place service-account.json or set FIREBASE_CREDENTIALS']);
    exit;
  }

  $autoloadLocal = __DIR__ . '/vendor/autoload.php';
  $autoloadParent = __DIR__ . '/../vendor/autoload.php';
  if (is_file($autoloadLocal)) {
    require_once $autoloadLocal;
  } elseif (is_file($autoloadParent)) {
    require_once $autoloadParent;
  } else {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'missing_vendor_autoload', 'detail' => 'Run composer install in backend/api']);
    exit;
  }

  try { //بدء الاتصال بـ Firebase
    $factory = (new \Kreait\Firebase\Factory())
      ->withServiceAccount($serviceAccount);

    $auth = $factory->createAuth();
    $firestore = $factory->createFirestore()->database();

    // Resolve uid by email if missing
    if ($uid === '' && $email !== '') {
      try {
        $userRecord = $auth->getUserByEmail($email);
        $uid = $userRecord->uid;
      } catch (\Kreait\Firebase\Exception\Auth\UserNotFound $e) {
        $uid = ''; // proceed with best-effort Firestore cleanup
      }
    } else {
      // Ensure the user exists before attempting deletion
      try { $auth->getUser($uid); }
      catch (\Kreait\Firebase\Exception\Auth\UserNotFound $e) { /* allow cleanup to continue */ }
    }

    $authDeleted = false;
    if ($uid !== '') {
      try {
        $auth->deleteUser($uid);
        $authDeleted = true;
      } catch (\Kreait\Firebase\Exception\Auth\UserNotFound $e) {
        $authDeleted = false; // user already gone
      }
    }

    $deletedDocs = [];
    try {
      if ($uid !== '') {
        $firestore->document('users/' . $uid)->delete();
        $deletedDocs[] = $uid;
      }
    } catch (\Throwable $e) {
      // Best effort; keep going if Firestore profile already removed
    }

    // Some legacy users may have Firestore docs keyed by email; clean those too
    if ($email !== '') {
      try {
        $emailLower = strtolower($email);
        $docs = $firestore->collection('users')->where('email', '==', $emailLower)->documents();
        foreach ($docs as $doc) {
          if (!$doc->exists()) continue;
          try {
            $doc->reference()->delete();
            $deletedDocs[] = $doc->id();
          } catch (\Throwable $inner) { /* ignore individual failures */ }
        }
      } catch (\Throwable $e) {
        // ignore and continue
      }
    }

    echo json_encode([
      'ok' => true,
      'uid' => $uid ?: null,
      'email' => $email ?: null,
      'deletedDocs' => array_values(array_unique($deletedDocs)),
      'authDeleted' => $authDeleted,
    ]);
    exit;
  } catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'firebase_error', 'detail' => $e->getMessage()]);
    exit;
  }
}

// === 404 fallback ===
http_response_code(404);
echo json_encode(['ok' => false, 'error' => 'not_found', 'path' => $path]);
exit;
