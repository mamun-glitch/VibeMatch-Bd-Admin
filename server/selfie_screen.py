"""Local OpenCV pretrained face detector. Not identity, age or liveness proof."""
import os
import sys

os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", "4000000")
try:
    import cv2
    import numpy as np
    cv2.setNumThreads(1)
    model_paths = [
        os.path.join(getattr(getattr(cv2, "data", None), "haarcascades", ""), "haarcascade_frontalface_default.xml"),
        "/usr/share/opencv4/haarcascades/haarcascade_frontalface_default.xml",
        "/usr/share/opencv/haarcascades/haarcascade_frontalface_default.xml",
    ]
    detector = None
    for filename in model_paths:
        if os.path.isfile(filename):
            detector = cv2.CascadeClassifier(filename)
            if not detector.empty():
                break
    if detector is None or detector.empty():
        raise RuntimeError("Face detector unavailable")
    raw = sys.stdin.buffer.read(4200001)
    if not raw or len(raw) > 4200000:
        print("review_required")
        sys.exit(0)
    img = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    if img is None or min(img.shape) < 160 or max(img.shape) > 2400:
        print("review_required")
        sys.exit(0)
    scale = min(1.0, 640 / max(img.shape))
    if scale < 1:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    faces = detector.detectMultiScale(cv2.equalizeHist(img), scaleFactor=1.1, minNeighbors=5, minSize=(75, 75))
    if len(faces) != 1:
        print("review_required")
        sys.exit(0)
    x, y, w, h = faces[0]
    face = img[y:y+h, x:x+w]
    bright = float(face.mean())
    sharp = float(cv2.Laplacian(face, cv2.CV_64F).var())
    print("passed" if 45 <= bright <= 215 and sharp >= 50 else "review_required")
except Exception:
    print("unavailable")
