<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run Your Offline ID Card Scanner

This app uses a local Flask OCR backend (EasyOCR + OpenCV + pyzbar). No Gemini API key required.

## Prerequisites

- Node.js
- Python 3.10 or 3.11 with pip (EasyOCR does not support 3.13 yet)
- ZBar (required by `pyzbar` for barcode decoding)

## Install

1. Install frontend dependencies:
   `npm install`
2. Create and activate a virtual environment:
   `python -m venv venv`
   `venv\Scripts\activate`
3. Install backend dependencies inside the venv:
   `python -m pip install --upgrade pip`
   `pip install opencv-python easyocr pyzbar numpy flask`
4. (Optional) Point the app to the venv interpreter:
   Set `OCR_PYTHON` in `.env.local`, for example:
   `OCR_PYTHON="C:\\Users\\user\\Downloads\\scanlate\\venv\\Scripts\\python.exe"`

## Run

1. Start the frontend (it auto-starts OCR backend when needed):
   `npm run dev`
2. Open:
   `http://localhost:3000/scanner`

Optional manual backend start (for debugging):
`python app.py`

## Notes

- The frontend sends scans to `/api/scan` and the Node server forwards them to Flask.
- Allow camera permissions in your browser.
- If you have multiple Python versions, set `OCR_PYTHON` to your venv interpreter path, for example `C:\Users\user\Downloads\scanlate\venv\Scripts\python.exe`.
