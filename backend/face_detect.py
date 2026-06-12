import os
import time
import cv2
import numpy as np
import tensorflow as tf
from tensorflow.keras.layers import Layer
from keras.saving import register_keras_serializable
from typing import List, Dict, Any 

# ==========================================
# 1. إعدادات ومسارات النظام
# ==========================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ملفات الموديل (تأكد من وجودها بجانب السكريبت)
MODEL_PATH = os.path.join(BASE_DIR, "final_siamese_model_v3.keras") 
KNOWN_DIR = os.path.join(BASE_DIR, "known_faces") 

# ملفات كاشف الوجه (DNN/Haar)
DNN_PROTO = os.path.join(BASE_DIR, "deploy.prototxt")
DNN_MODEL = os.path.join(BASE_DIR, "res10_300x300_ssd_iter_140000.caffemodel")
HAAR_PATH = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"

# إعدادات القرار
THRESHOLD = 0.45  
INPUT_SHAPE = (100, 100)

# ==========================================
# 2. تعريف الطبقات (لتحميل الموديل)
# ==========================================
# هذا القسم ضروري فقط لتجنب أخطاء التحميل
@register_keras_serializable()
class EuclideanDist(Layer):
    def call(self, inputs):
        x, y = inputs
        sum_square = tf.math.reduce_sum(tf.math.square(x - y), axis=1, keepdims=True)
        return tf.math.sqrt(tf.math.maximum(sum_square, 1e-7))

@register_keras_serializable()
class L2Norm(Layer):
    def call(self, inputs):
        return tf.math.l2_normalize(inputs, axis=1)

# ==========================================
# 3. دوال قراءة الصورة
# ==========================================

def _load_image_from_bytes(image_bytes: bytes) -> np.ndarray:
    """
    تقرأ بايتات الصورة وتحولها من BGR (من OpenCV) إلى RGB.
    """
    nparr = np.frombuffer(image_bytes, np.uint8)
    img_bgr = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img_bgr is None:
        raise ValueError("Invalid image data for decoding.")
        
    # التحويل الضروري: BGR إلى RGB
    img_rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    return img_rgb


# 🛑 تم إزالة دالة _save_debug_input_image بالكامل لضمان عدم الحفظ


# =========================================================
# 4. دوال كشف الوجوه للاستخدام عبر FastAPI (/face-detect)
# =========================================================

# تحميل كاشف Haar احتياطي
_haar_cascade = cv2.CascadeClassifier(HAAR_PATH) if os.path.exists(HAAR_PATH) else None

# تحميل DNN إن وُجدت الملفات
_dnn_net = None
if os.path.exists(DNN_PROTO) and os.path.exists(DNN_MODEL):
    try:
        _dnn_net = cv2.dnn.readNetFromCaffe(DNN_PROTO, DNN_MODEL)
        print(">> Face detect: DNN loaded.")
    except Exception as exc: 
        print(">> Face detect: failed to load DNN, fallback to Haar:", exc)
        _dnn_net = None


def _detect_faces_dnn(frame_rgb, conf_threshold=0.5):
    """كشف الوجوه باستخدام DNN."""
    if frame_rgb is None or _dnn_net is None:
        return []
        
    # يجب تحويل RGB إلى BGR للـ DNN 
    frame_bgr = cv2.cvtColor(frame_rgb, cv2.COLOR_RGB2BGR)
    h, w = frame_rgb.shape[:2]
    
    blob = cv2.dnn.blobFromImage(frame_bgr, 1.0, (300, 300), (104.0, 177.0, 123.0), swapRB=False, crop=False)
    _dnn_net.setInput(blob)
    detections = _dnn_net.forward()
    boxes = []
    
    for i in range(detections.shape[2]):
        conf = float(detections[0, 0, i, 2])
        if conf < conf_threshold:
            continue
        box = detections[0, 0, i, 3:7] * np.array([w, h, w, h])
        (sx, sy, ex, ey) = box.astype("int")
        boxes.append({"x": int(sx), "y": int(sy), "width": int(ex - sx), "height": int(ey - sy)})
    return boxes


def _detect_faces_haar(frame_rgb, downscale_to=(640, 480)):
    """كشف الوجوه باستخدام Haar Cascade (احتياطي)."""
    if frame_rgb is None or _haar_cascade is None:
        return []
    
    # نحول الصورة لـ Gray Scale
    scaled = cv2.resize(frame_rgb, downscale_to) if downscale_to else frame_rgb
    gray = cv2.cvtColor(scaled, cv2.COLOR_RGB2GRAY)
    
    h, w = frame_rgb.shape[:2]
    scale_x = w / float(downscale_to[0]) if downscale_to else 1.0
    scale_y = h / float(downscale_to[1]) if downscale_to else 1.0

    faces = _haar_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(30, 30))
    boxes = []
    for (x, y, w_box, h_box) in faces:
        boxes.append(
            {
                "x": int(x * scale_x),
                "y": int(y * scale_y),
                "width": int(w_box * scale_x),
                "height": int(h_box * scale_y),
            }
        )
    return boxes


def detect_faces(frame_rgb: np.ndarray, downscale_to=(640, 480)):
    """
    واجهة الكشف: يفضّل DNN وعند الفشل أو عدم توفره يستخدم Haar.
    """
    if frame_rgb is None:
        return []
    # DNN أولاً
    if _dnn_net is not None:
        try:
            dnn_boxes = _detect_faces_dnn(frame_rgb)
            if dnn_boxes:
                return dnn_boxes
        except Exception as exc: 
            print(">> DNN detect failed; fallback to Haar:", exc)
    return _detect_faces_haar(frame_rgb, downscale_to=downscale_to)


def _analyze_face_conditions(frame_rgb, face, brightness_threshold=80, min_face_ratio=0.18, center_tolerance=0.12):
    """
    إرشادات بسيطة للجودة/التمركز.
    """
    h, w = frame_rgb.shape[:2]
    x, y, fw, fh = face["x"], face["y"], face["width"], face["height"]
    
    # التحويل لـ Grayscale لتحليل الإضاءة
    gray = cv2.cvtColor(frame_rgb, cv2.COLOR_RGB2GRAY) 
    face_region = gray[y : y + fh, x : x + fw]
    
    messages = []
    if face_region.size == 0:
        return False, ["لم يتم العثور على منطقة وجه."]
        
    brightness = float(face_region.mean())
    if brightness < brightness_threshold:
        messages.append("الإضاءة منخفضة على الوجه؛ انتقل لمكان أكثر إضاءة.")
    face_ratio = fw / float(w)
    if face_ratio < min_face_ratio:
        messages.append("اقترب أكثر من الكاميرا.")
    elif face_ratio > 0.4:
        messages.append("تراجع قليلًا عن الكاميرا.")
        
    frame_cx, frame_cy = w / 2.0, h / 2.0
    face_cx, face_cy = x + fw / 2.0, y + fh / 2.0
    dx = (face_cx - frame_cx) / w
    dy = (frame_cy - face_cy) / h
    centered = abs(dx) < center_tolerance and abs(dy) < center_tolerance
    return centered, messages


def detect_faces_with_guidance(image_bytes: bytes, downscale_to=(640, 480)) -> tuple[List[Dict[str, Any]], Dict[str, Any] | None]:
    """
    تستخدمها FastAPI: تعيد المربعات + إرشادات للوجه الأكبر.
    """
    try:
        # 1. قراءة الصورة وتصحيح الألوان (تم الإبقاء على تصحيح BGR -> RGB)
        frame_rgb = _load_image_from_bytes(image_bytes)
        
        # لا يتم حفظ أي صور تشخيص هنا بعد الآن.

    except ValueError as exc:
        return [], {"error": "INVALID_IMAGE", "detail": str(exc)}
    except Exception as exc:
        print(f"Exception during image load: {exc}")
        return [], {"error": "SERVER_ERROR", "detail": "Image load/conversion failed"}


    boxes = detect_faces(frame_rgb, downscale_to=downscale_to)
    guidance = None
    if boxes:
        main_face = max(boxes, key=lambda f: f["width"] * f["height"])
        centered, messages = _analyze_face_conditions(frame_rgb, main_face)
        guidance = {"centered": centered, "messages": messages, "face": main_face}
        
    return boxes, guidance


if __name__ == "__main__":
    print("This file contains detection tools and should be run via main.py or directly for live demo.")