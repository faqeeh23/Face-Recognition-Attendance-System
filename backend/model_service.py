import os
import re
import time
import uuid
from io import BytesIO
import base64
import numpy as np
import tensorflow as tf
from tensorflow.keras.models import load_model
from tensorflow.keras.layers import Layer
# استخدام saving للتوافق مع النسخ الحديثة
from tensorflow.keras.saving import register_keras_serializable 
from PIL import Image, ImageOps
import cv2 

# =========================================================
# 1. إعدادات المسارات والثوابت (Configuration)
# =========================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# ✅ تأكد أن هذا هو اسم الموديل الأخير v5
MODEL_PATH = os.path.join(BASE_DIR, "final_siamese_model_v5.keras") 
KNOWN_DIR = os.path.join(BASE_DIR, "known_faces")
CASCADE_PATH = os.path.join(BASE_DIR, "haarcascade_frontalface_default.xml")
ATTEMPTS_DIR = os.path.join(BASE_DIR, "verification_attempts")
FACE_ATTEMPTS_DIR = os.path.join(BASE_DIR, "verification_faces")

# ⚠️ إعدادات القرار (تعديلات المناقشة والعرض الحي)
# رفعنا الرقم لـ 0.75 لضمان العمل مع كاميرا الويب واختلاف الإضاءة
THRESHOLD = float(os.getenv("VERIFY_THRESHOLD", 0.75))  
# قللنا الهامش عشان ما يرفضك إذا كان في شك بسيط
MARGIN = float(os.getenv("VERIFY_MARGIN", 0.02))        
REQUIRE_VOTES_PER_STUDENT = int(os.getenv("VERIFY_MIN_VOTES", 1)) 
TOP_K_PER_STUDENT = int(os.getenv("VERIFY_TOPK", 5))  

# أحجام المعالجة
CAPTURE_SIZE = (250, 250)      # حجم الصورة المحفوظة في القاليري
MODEL_INPUT_SIZE = (100, 100)  # حجم المدخلات للموديل (نفس التدريب)
MAX_IMAGES_PER_STUDENT = 20    # الحد الأقصى للصور لكل طالب

# إنشاء المجلدات
os.makedirs(KNOWN_DIR, exist_ok=True)
os.makedirs(ATTEMPTS_DIR, exist_ok=True)
os.makedirs(FACE_ATTEMPTS_DIR, exist_ok=True)

print(f">> KNOWN_DIR = {KNOWN_DIR}")
print(f">> THRESHOLD set to: {THRESHOLD}")

# =========================================================
# 2. تعريف الطبقات المخصصة (Must match Training Code EXACTLY)
# =========================================================

@register_keras_serializable()
class EuclideanDist(Layer):
    """
    طبقة المسافة الإقليدية - مطابقة تماماً لكود التدريب v5.
    """
    def call(self, inputs):
        x, y = inputs
        # حساب مجموع المربعات ثم الجذر التربيعي
        sum_square = tf.math.reduce_sum(tf.math.square(x - y), axis=1, keepdims=True)
        return tf.math.sqrt(tf.math.maximum(sum_square, 1e-7))

@register_keras_serializable()
class L2Norm(Layer):
    """
    طبقة توحيد القيم (Normalization) - مطابقة لكود التدريب.
    """
    def call(self, inputs):
        return tf.math.l2_normalize(inputs, axis=1)

# =========================================================
# 3. تحميل الموديل وكاشف الوجه
# =========================================================
print(f">> Loading model from: {MODEL_PATH}")

custom_objects_map = {
    'EuclideanDist': EuclideanDist,
    'L2Norm': L2Norm
}

try:
    model = load_model(MODEL_PATH, custom_objects=custom_objects_map, compile=False)
    # Warm-up simple prediction
    dummy = np.zeros((1, 100, 100, 3), dtype=np.float32)
    model.predict([dummy, dummy], verbose=0)
    print("✅ Model loaded Successfully (v5 Custom VGG) & Warmed up.")
except Exception as exc:
    print(f"❌ CRITICAL ERROR loading model: {exc}")
    model = None

# تحميل Haar Cascade لكشف الوجه
face_cascade = None
if os.path.exists(CASCADE_PATH):
    face_cascade = cv2.CascadeClassifier(CASCADE_PATH)
    print(">> Loaded face cascade from local file.")
else:
    fallback_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    if os.path.exists(fallback_path):
        face_cascade = cv2.CascadeClassifier(fallback_path)
        print(">> Loaded face cascade from OpenCV fallback.")
    else:
        print("⚠️ WARNING: No face cascade found. Will use center crop.")

# =========================================================
# 4. وظائف معالجة الصور (Preprocessing - MODIFIED)
# =========================================================

def detect_and_crop_face(img: Image.Image, size=CAPTURE_SIZE) -> Image.Image:
    """
    نسخة معدلة لقص الوجه بشكل أضيق (Tight Crop) ليتطابق مع صور التدريب.
    """
    img = img.convert("RGB")
    
    if face_cascade is not None:
        cv_img = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
        gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY)
        faces = face_cascade.detectMultiScale(
            gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60)
        )
        
        if len(faces) > 0:
            # نأخذ أكبر وجه موجود
            x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
            
            # 🔥 تعديل مهم: إزالة الهوامش الزائدة (Tight Crop)
            # كنا نستخدم 1.3 والآن نستخدم 1.0 (أو 1.05 كحد أقصى)
            cx = x + w // 2
            cy = y + h // 2
            side = int(max(w, h) * 1.05) 
            half = side // 2
            
            x1 = max(cx - half, 0)
            y1 = max(cy - half, 0)
            x2 = min(cx + half, cv_img.shape[1])
            y2 = min(cy + half, cv_img.shape[0])
            
            face = cv_img[y1:y2, x1:x2]
            
            if face.size > 0:
                face_pil = Image.fromarray(cv2.cvtColor(face, cv2.COLOR_BGR2RGB))
                return face_pil.resize(size, Image.Resampling.LANCZOS)

    # Fallback: Center Crop
    w_img, h_img = img.size
    side = min(w_img, h_img)
    left = (w_img - side) // 2
    top = (h_img - side) // 2
    cropped = img.crop((left, top, left + side, top + side))
    return cropped.resize(size, Image.Resampling.LANCZOS)


def preprocess_pil(img: Image.Image, capture_size=CAPTURE_SIZE, model_size=MODEL_INPUT_SIZE, return_pil: bool = False):
    """
    تجهيز الصورة للموديل: قص -> تغيير حجم -> توحيد القيم.
    """
    img = img.convert("RGB")
    processed_full = detect_and_crop_face(img, size=capture_size)
    processed_for_model = processed_full.resize(model_size)

    img_array = np.array(processed_for_model, dtype=np.float32) / 255.0
    img_array = np.expand_dims(img_array, axis=0) # Add batch dimension
    
    if return_pil:
        return img_array, processed_full
    return img_array

# =========================================================
# 5. إدارة الكاش (Gallery Cache)
# =========================================================
gallery_cache: list[tuple[str, str, np.ndarray]] = []

def _add_face_to_cache(student_id: str, filename: str, path: str):
    try:
        img = Image.open(path).convert("RGB")
        arr = preprocess_pil(img, capture_size=CAPTURE_SIZE, model_size=MODEL_INPUT_SIZE)
        
        global gallery_cache
        gallery_cache = [x for x in gallery_cache if not (x[0] == student_id and x[1] == filename)]
        gallery_cache.append((student_id, filename, arr))
    except Exception as exc:
        print(f">> Failed to cache {filename}: {exc}")

def _iter_gallery_files() -> list[tuple[str, str, str]]:
    entries = []
    if os.path.exists(KNOWN_DIR):
        for student_id in os.listdir(KNOWN_DIR):
            student_path = os.path.join(KNOWN_DIR, student_id)
            if os.path.isdir(student_path):
                for fname in os.listdir(student_path):
                    if fname.lower().endswith(('.jpg', '.png', '.jpeg')):
                        entries.append((student_id, fname, os.path.join(student_path, fname)))
    return entries

def _refresh_gallery_cache():
    global gallery_cache
    gallery_cache = []
    print(">> Refreshing gallery cache...")
    for student_id, fname, path in _iter_gallery_files():
        _add_face_to_cache(student_id, fname, path)
    print(f">> Gallery cache loaded with {len(gallery_cache)} entries.")

_refresh_gallery_cache()

# =========================================================
# 6. وظائف التسجيل (Enrollment)
# =========================================================
def _safe_student_id(student_id: str) -> str:
    return re.sub(r"[^a-z0-9_-]+", "", (student_id or "unknown").lower())

def enroll_image_for_student(student_id: str, image_bytes: bytes, email: str = None) -> str:
    safe_id = _safe_student_id(student_id or email)
    student_dir = os.path.join(KNOWN_DIR, safe_id)
    os.makedirs(student_dir, exist_ok=True)
    
    existing = [f for f in os.listdir(student_dir) if f.endswith(('.jpg', '.png'))]
    if len(existing) >= MAX_IMAGES_PER_STUDENT:
        raise ValueError("MAX_IMAGES_REACHED")
    
    filename = f"{safe_id}_{len(existing) + 1}.jpg"
    path = os.path.join(student_dir, filename)
    
    # معالجة وحفظ الصورة (تستخدم نفس دالة القص المعدلة)
    raw_img = Image.open(BytesIO(image_bytes)).convert("RGB")
    face_img = detect_and_crop_face(raw_img, size=CAPTURE_SIZE)
    face_img.save(path, format="JPEG")
    
    _add_face_to_cache(safe_id, filename, path)
    print(f">> Enrolled: {safe_id}/{filename}")
    return f"{safe_id}/{filename}"

def enroll_image_for_email(email: str, image_bytes: bytes, student_id: str = None) -> str:
    return enroll_image_for_student(student_id or email, image_bytes)

# =========================================================
# 7. وظيفة التحقق الرئيسية (Verification Logic)
# =========================================================
def _save_attempt(img: Image.Image, verified: bool, student_id: str):
    if img is None: return
    label = f"{'match' if verified else 'nomatch'}_{student_id or 'unknown'}"
    filename = f"attempt_{int(time.time())}_{uuid.uuid4().hex[:6]}_{label}.jpg"
    try:
        img.save(os.path.join(ATTEMPTS_DIR, filename))
    except: pass

def _save_face_crop(img: Image.Image, verified: bool, student_id: str):
    if img is None: return
    label = f"{'match' if verified else 'nomatch'}_{student_id or 'unknown'}"
    filename = f"face_{int(time.time())}_{uuid.uuid4().hex[:6]}_{label}.jpg"
    try:
        img.save(os.path.join(FACE_ATTEMPTS_DIR, filename))
    except: pass

def verify_image(image_bytes: bytes, threshold: float = THRESHOLD) -> dict:
    """
    التحقق من الصورة باستخدام الموديل الجديد.
    """
    if model is None:
        return {"verified": False, "reason": "model_not_loaded"}

    try:
        ref_img = Image.open(BytesIO(image_bytes)).convert("RGB")
    except:
        return {"verified": False, "reason": "invalid_image"}

    ref_arr, ref_processed = preprocess_pil(ref_img, return_pil=True)
    
    if not gallery_cache:
        _refresh_gallery_cache()
        if not gallery_cache:
            return {"verified": False, "reason": "empty_gallery"}

    scores_by_file = []    
    scores_by_student = {} 
    
    for s_id, fname, k_arr in gallery_cache:
        try:
            # التنبؤ بالمسافة
            dist = model.predict([ref_arr, k_arr], verbose=0)[0][0]
            val = float(dist)
            
            scores_by_file.append((val, s_id, fname))
            scores_by_student.setdefault(s_id, []).append((val, fname))
        except Exception as e:
            print(f"Error comparing with {fname}: {e}")

    if not scores_by_file:
        return {"verified": False, "reason": "comparison_failed"}

    # 1. تجميع النتائج
    student_results = []
    for s_id, dists in scores_by_student.items():
        dists.sort(key=lambda x: x[0])
        top_k = dists[:TOP_K_PER_STUDENT]
        avg_dist = float(np.mean([d[0] for d in top_k]))
        student_results.append((avg_dist, s_id, top_k))
    
    student_results.sort(key=lambda x: x[0])
    
    best_student_avg, best_student_id, best_student_topk = student_results[0]
    
    # 2. التحقق من الشروط
    is_under_threshold = best_student_avg < threshold
    
    votes = sum(1 for d in scores_by_student[best_student_id] if d[0] < threshold)
    has_votes = votes >= REQUIRE_VOTES_PER_STUDENT
    
    has_margin = True
    if len(student_results) > 1:
        second_best_avg = student_results[1][0]
        if (second_best_avg - best_student_avg) < MARGIN:
            has_margin = False 
    
    verified = is_under_threshold and has_votes and has_margin
    matched_student = best_student_id if verified else None

    # حفظ وتوثيق
    _save_attempt(ref_processed, verified, matched_student)
    _save_face_crop(ref_processed, verified, matched_student)
    
    matched_b64 = None
    best_file_match = best_student_topk[0][1] 
    if verified:
        try:
            match_path = os.path.join(KNOWN_DIR, matched_student, best_file_match)
            with open(match_path, "rb") as f:
                matched_b64 = base64.b64encode(f.read()).decode('ascii')
        except: pass

    # طباعة النتيجة للمراقبة
    print(f">> Result: {verified} | Student: {matched_student} | Avg Dist: {best_student_avg:.4f} (Thresh: {threshold})")

    return {
        "verified": verified,
        "student_id": matched_student,
        "detection_rate": best_student_avg, 
        "best_file": best_file_match,
        "matched_image_b64": matched_b64,
        "votes": votes,
        "margin_ok": has_margin,
        "reason": None if verified else "threshold_fail"
    }