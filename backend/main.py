import os
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from backend.face_detect import detect_faces_with_guidance

app = FastAPI()

# CORS: configurable origins via ALLOWED_ORIGINS (comma-separated), with dev defaults
origins_env = os.getenv("ALLOWED_ORIGINS", "")
if origins_env:
    allow_origins = [o.strip() for o in origins_env.split(",") if o.strip()]
else:
    allow_origins = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok"}


_model_service = None
_model_error = None


def _load_model_service():
    """
    Lazy-load TensorFlow-dependent model_service to keep /face-detect working
    even if TensorFlow/Numpy are misconfigured.
    """
    global _model_service, _model_error
    if _model_service or _model_error:
        return _model_service
    try:
        from backend import model_service as ms

        _model_service = ms
    except Exception as exc:  # pragma: no cover - runtime safeguard
        _model_error = exc
        print(">> model_service failed to import:", repr(exc))
    return _model_service

# تسجيل وجه طالب جديد في النظام
@app.post("/enroll")
async def enroll(
    file: UploadFile = File(...),
    email: str = Form(...),
    student_id: str = Form(None),
):
    try:
        print(">> /enroll called with email:", email, "student_id:", student_id)
        data = await file.read()
        print(">> File size:", len(data), "bytes")

        ms = _load_model_service()
        if not ms:
            return JSONResponse(
                status_code=500,
                content={
                    "error": "MODEL_LOAD_FAILED",
                    "detail": str(_model_error),
                },
            )

        target_id = student_id or email
        filename = ms.enroll_image_for_student(target_id, data, email=email)

        return {
            "enrolled": True,
            "file": filename,
            "email": email,
            "student_id": target_id,
        }

    except ValueError as e:
        # Limit per-student images
        if str(e) == "MAX_IMAGES_REACHED":
            print(">> MAX_IMAGES_REACHED for:", email)
            return JSONResponse(
                status_code=400,
                content={
                    "error": "MAX_IMAGES_REACHED",
                    "detail": "Maximum images reached for this student.",
                },
            )
        print(">> ENROLL ValueError:", repr(e))
        return JSONResponse(
            status_code=500,
            content={"error": "VALUE_ERROR", "detail": str(e)},
        )

    except Exception as e:
        import traceback
        print(">> ENROLL Exception:", repr(e))
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={"error": "SERVER_ERROR", "detail": str(e)},
        )


@app.post("/verify")
async def verify(file: UploadFile = File(...)):
    try:
        data = await file.read()
        ms = _load_model_service()
        if not ms:
            return JSONResponse(
                status_code=500,
                content={
                    "error": "MODEL_LOAD_FAILED",
                    "detail": str(_model_error),
                },
            )
        result = ms.verify_image(data)
        return result
    except Exception as e:
        import traceback
        print(">> VERIFY Exception:", repr(e))
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={"error": "SERVER_ERROR", "detail": str(e)},
        )


@app.post("/face-detect")
async def face_detect(file: UploadFile = File(...)):
    try:
        data = await file.read()
        faces, guidance = detect_faces_with_guidance(data)
        return {"faces": faces, "guidance": guidance}
    except ValueError as exc:
        return JSONResponse(
            status_code=400,
            content={"error": "INVALID_IMAGE", "detail": str(exc)},
        )
    except Exception as exc:
        print(">> FACE DETECT Exception:", repr(exc))
        return JSONResponse(
            status_code=500,
            content={"error": "SERVER_ERROR", "detail": str(exc)},
        )
