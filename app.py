from flask import Flask, jsonify, request
import base64
import re
import sys

import cv2
import numpy as np
try:
    import easyocr
except ModuleNotFoundError as exc:
    raise SystemExit(
        "EasyOCR is not installed. Activate your venv and run: "
        "pip install easyocr opencv-python pyzbar numpy flask"
    ) from exc

if sys.version_info >= (3, 12):
    raise SystemExit(
        "Python 3.10 or 3.11 required. Install a supported version and recreate the venv."
    )
try:
    from pyzbar.pyzbar import decode
except Exception:
    decode = None

app = Flask(__name__)
reader = easyocr.Reader(['en'], gpu=False)


def _clean_text(value: str) -> str:
    return re.sub(r'\s+', ' ', value or '').strip()

def _resize_image(image_bgr, max_width=1280, max_height=720):
    height, width = image_bgr.shape[:2]
    scale = min(max_width / width, max_height / height, 1.0)
    if scale >= 1.0:
        return image_bgr
    new_width = int(width * scale)
    new_height = int(height * scale)
    return cv2.resize(image_bgr, (new_width, new_height), interpolation=cv2.INTER_AREA)


def _extract_fields(text_lines):
    name = ""
    course = ""
    reg_no = ""
    batch = ""

    label_patterns = {
        "name": re.compile(r'\bname\b', re.IGNORECASE),
        "course": re.compile(r'\b(course|program|department|dept|class)\b', re.IGNORECASE),
        "reg_no": re.compile(r'\b(reg(istration)?\s*no|roll\s*no|id\s*no|student\s*id|reg\s*#|roll)\b', re.IGNORECASE),
        "batch": re.compile(r'\b(batch|year|session)\b', re.IGNORECASE),
    }

    for line in text_lines:
        if not line:
            continue
        if label_patterns["name"].search(line) and not name:
            name = _clean_text(re.sub(label_patterns["name"], "", line).replace(":", ""))
            continue
        if label_patterns["course"].search(line) and not course:
            course = _clean_text(re.sub(label_patterns["course"], "", line).replace(":", ""))
            continue
        if label_patterns["reg_no"].search(line) and not reg_no:
            reg_no = _clean_text(re.sub(label_patterns["reg_no"], "", line).replace(":", ""))
            continue
        if label_patterns["batch"].search(line) and not batch:
            batch = _clean_text(re.sub(label_patterns["batch"], "", line).replace(":", ""))
            continue

    if not name and len(text_lines) > 0:
        name = _clean_text(text_lines[0])
    if not course and len(text_lines) > 1:
        course = _clean_text(text_lines[1])
    if not reg_no and len(text_lines) > 2:
        reg_no = _clean_text(text_lines[2])
    if not batch and len(text_lines) > 3:
        batch = _clean_text(text_lines[3])

    return name, course, reg_no, batch


def extract_data(image_bgr):
    image_bgr = _resize_image(image_bgr)
    image_gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    results = reader.readtext(image_gray, detail=0, paragraph=False)
    text_lines = [_clean_text(text) for text in results if text]

    barcode = ""
    if decode is not None:
        barcode_data = decode(image_bgr)
        barcode = barcode_data[0].data.decode('utf-8') if barcode_data else ""

    name, course, reg_no, batch = _extract_fields(text_lines)

    return {
        "name": name,
        "class": course,
        "reg_no": reg_no,
        "batch": batch,
        "barcode": barcode
    }


@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "ok",
        "barcodeEnabled": decode is not None
    })


@app.route('/scan', methods=['POST', 'OPTIONS'])
def scan():
    if request.method == 'OPTIONS':
        return ("", 204)

    payload = request.get_json(silent=True) or {}
    image_data = payload.get("image", "")
    if not image_data:
        return jsonify({"error": "Missing image data"}), 400

    # Expect a data URL like "data:image/jpeg;base64,...."
    if "," in image_data:
        image_data = image_data.split(",", 1)[1]

    try:
        image_bytes = base64.b64decode(image_data)
        image_array = np.frombuffer(image_bytes, dtype=np.uint8)
        image_bgr = cv2.imdecode(image_array, cv2.IMREAD_COLOR)
        if image_bgr is None:
            return jsonify({"error": "Invalid image data"}), 400
    except Exception:
        return jsonify({"error": "Failed to decode image"}), 400

    data = extract_data(image_bgr)
    return jsonify(data)


if __name__ == '__main__':
    app.run(host="127.0.0.1", port=5000, debug=True)
