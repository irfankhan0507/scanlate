import React, { useState, useRef, useCallback } from 'react';
import Webcam from 'react-webcam';
import { format } from 'date-fns';
import { CheckCircle2, XCircle, Loader2, ScanLine, Camera, GraduationCap, AlertCircle, Building2 } from 'lucide-react';

interface ExtractedData {
  name: string;
  registerNumber: string;
  course: string;
  batch: string;
  barcode: string;
  imageSrc: string;
}

export default function ScannerPage() {
  const webcamRef = useRef<Webcam>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [scannedData, setScannedData] = useState<ExtractedData | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    registerNumber: '',
    course: '',
    batch: ''
  });
  const [error, setError] = useState<string | null>(null);

  const OCR_ENDPOINT = '/api/scan';
  const OCR_MAX_WIDTH = 1024;
  const OCR_MAX_HEIGHT = 768;
  const OCR_JPEG_QUALITY = 0.7;

  const getCameraErrorMessage = (err: unknown) => {
    const name = typeof err === 'object' && err && 'name' in err ? String((err as { name?: string }).name) : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return 'Camera access is blocked. Allow camera permissions for this site, then reload.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera found. Connect a camera and try again.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Camera is already in use by another app. Close it and try again.';
    }
    return 'Camera access failed. Please check permissions and try again.';
  };

  const downscaleImage = async (dataUrl: string) => {
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
    });

    const scale = Math.min(
      OCR_MAX_WIDTH / img.width,
      OCR_MAX_HEIGHT / img.height,
      1
    );

    if (scale >= 1) {
      return dataUrl;
    }

    const targetWidth = Math.round(img.width * scale);
    const targetHeight = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return dataUrl;
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', OCR_JPEG_QUALITY);
  };

  const captureAndScan = useCallback(async () => {
    if (!webcamRef.current || isProcessing) return;

    if (cameraError) {
      setError(cameraError);
      return;
    }

    const video = webcamRef.current.video;
    if (!video || video.readyState < 2) {
      setError('Camera is still starting. Please wait a moment and try again.');
      return;
    }

    const imageSrc = webcamRef.current.getScreenshot();
    if (!imageSrc) {
      setError('Could not capture an image. Please check camera permissions and try again.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const ocrImageSrc = await downscaleImage(imageSrc);

      const res = await fetch(OCR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: ocrImageSrc })
      });

      if (!res.ok) {
        const raw = await res.text();
        let message = 'Failed to scan ID card.';
        if (res.status === 413) {
          message = 'Captured image is too large. Hold the ID card a bit farther and try again.';
        } else if (raw && raw.toLowerCase().includes('<html')) {
          message = 'Scanner request failed. Please try again.';
        }
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            message = parsed?.error || raw;
          } catch {
            if (!raw.toLowerCase().includes('<html')) {
              message = raw.length > 300 ? `${raw.slice(0, 300)}...` : raw;
            }
          }
        }
        throw new Error(message);
      }

      const data = await res.json();
      const name = data?.name || '';
      const registerNumber = data?.reg_no || data?.registerNumber || '';
      const course = data?.class || data?.course || '';
      const batch = data?.batch || '';
      const barcodeValue = data?.barcode || '';

      if (!name && !registerNumber && !course && !batch && !barcodeValue) {
        setError("Could not detect ID card details. Please ensure it is clearly visible and try again.");
        return;
      }

      if (name || registerNumber || course) {
        setScannedData({
          name,
          registerNumber,
          course,
          batch,
          barcode: barcodeValue,
          imageSrc
        });
        setFormData({
          name: name || '',
          registerNumber: registerNumber || '',
          course: course || '',
          batch: batch || ''
        });
      } else {
        setError("Could not extract details. Please try capturing again.");
      }
    } catch (err) {
      console.error('Processing error:', err);
      const message = err instanceof Error ? err.message : "An error occurred while scanning.";
      setError(message.includes('Failed to fetch')
        ? "Could not reach the scan service. Restart the app with 'npm run dev' and try again."
        : message
      );
    } finally {
      setIsProcessing(false);
    }
  }, [cameraError, isProcessing]);

  const [success, setSuccess] = useState(false);

  const handleMarkAttendance = async () => {
    if (!scannedData) return;
    
    const finalRegNo = formData.registerNumber || scannedData.registerNumber;
    const finalName = formData.name || scannedData.name;

    if (!finalRegNo || !finalName) {
      setError("Register Number and Name are required to mark attendance.");
      return;
    }

    try {
      const now = new Date();
      const record = {
        date: format(now, 'yyyy-MM-dd'),
        time: format(now, 'HH:mm:ss'),
        registerNumber: finalRegNo,
        name: finalName,
        department: formData.course || scannedData.course, // Fallback for backend compatibility
        class: formData.course || scannedData.course,
        batch: formData.batch || scannedData.batch,
      };

      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });

      if (!res.ok) {
        if (res.status === 409) {
          throw new Error('Duplicate Entry: This student has already been marked present today.');
        }
        throw new Error('Failed to save attendance');
      }
      
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        handleCancel();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to mark attendance. Please try again.');
    }
  };

  const handleCancel = () => {
    setScannedData(null);
    setFormData({ name: '', registerNumber: '', course: '', batch: '' });
    setError(null);
  };

  const captureHint = cameraError
    ? 'Camera blocked. Allow access in your browser settings.'
    : cameraReady
      ? 'Hold ID card close to camera & ensure text is clear'
      : 'Starting camera...';

  return (
    <div className="flex flex-col md:flex-row gap-6 h-[calc(100vh-8rem)]">
      {/* Left Panel: Camera */}
      <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col relative">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
          <h2 className="text-lg font-semibold text-blue-900 flex items-center">
            <Camera className="w-5 h-5 mr-2 text-blue-600" />
            ID Card Scanner
          </h2>
          {!scannedData && (
            cameraError ? (
              <span className="flex items-center text-sm text-red-700 font-medium bg-red-50 px-3 py-1 rounded-full border border-red-100">
                <div className="w-2 h-2 rounded-full bg-red-500 mr-2" />
                Camera Blocked
              </span>
            ) : cameraReady ? (
              <span className="flex items-center text-sm text-emerald-600 font-medium bg-emerald-50 px-3 py-1 rounded-full border border-emerald-100">
                <div className="w-2 h-2 rounded-full bg-emerald-500 mr-2 animate-pulse" />
                Ready to Capture
              </span>
            ) : (
              <span className="flex items-center text-sm text-amber-700 font-medium bg-amber-50 px-3 py-1 rounded-full border border-amber-100">
                <div className="w-2 h-2 rounded-full bg-amber-500 mr-2 animate-pulse" />
                Initializing Camera
              </span>
            )
          )}
        </div>
        
        <div className="flex-1 relative bg-slate-900 flex items-center justify-center">
          <Webcam
            ref={webcamRef}
            audio={false}
            screenshotFormat="image/jpeg"
            videoConstraints={{ 
              width: { ideal: 1280 },
              height: { ideal: 720 },
              facingMode: 'environment' 
            }}
            mirrored={false}
            imageSmoothing={true}
            forceScreenshotSourceSize={false}
            disablePictureInPicture={true}
            onUserMedia={() => {
              setCameraReady(true);
              setCameraError(null);
            }}
            onUserMediaError={(err) => {
              const message = getCameraErrorMessage(err);
              setCameraReady(false);
              setCameraError(message);
              setError(message);
            }}
            screenshotQuality={0.7}
            className="w-full h-full object-cover"
          />

          {!scannedData && !isProcessing && (
            <div className="absolute bottom-8 left-0 right-0 flex flex-col items-center">
              <div className="bg-slate-900/80 text-white px-5 py-3 rounded-full mb-6 text-sm font-medium backdrop-blur-md border border-white/10 shadow-xl flex items-center">
                {cameraError ? (
                  <AlertCircle className="w-4 h-4 mr-2 text-red-400" />
                ) : (
                  <ScanLine className="w-4 h-4 mr-2 text-blue-400" />
                )}
                {captureHint}
              </div>
              <button
                onClick={captureAndScan}
                disabled={!cameraReady || !!cameraError || isProcessing}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/60 disabled:cursor-not-allowed text-white rounded-full px-8 py-4 font-bold shadow-xl flex items-center transition-all hover:scale-105 active:scale-95 ring-4 ring-blue-600/20"
              >
                <Camera className="w-6 h-6 mr-2" />
                Capture ID Card
              </button>
            </div>
          )}

          {isProcessing && (
            <div className="absolute inset-0 bg-slate-900/80 flex flex-col items-center justify-center text-white backdrop-blur-md">
              <Loader2 className="w-12 h-12 animate-spin mb-4 text-blue-500" />
              <p className="text-lg font-medium">Extracting Details...</p>
              <p className="text-sm text-blue-200 mt-2">Running Offline OCR & Barcode Detection</p>
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Details */}
      <div className="w-full md:w-[420px] bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col">
        <div className="p-5 bg-gradient-to-r from-blue-900 to-blue-800 border-b border-blue-950 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white flex items-center">
              <GraduationCap className="w-5 h-5 mr-2 text-blue-200" />
              Student Registration
            </h2>
            <Building2 className="w-5 h-5 text-blue-300/50" />
          </div>
          <p className="text-blue-200 text-xs mt-1">Verify and confirm student details</p>
        </div>

        <div className="flex-1 p-6 overflow-y-auto bg-slate-50/50">
          {error && (
            <div className="mb-4 p-4 bg-red-50 text-red-700 text-sm rounded-xl border border-red-100 flex items-start shadow-sm">
              <AlertCircle className="w-5 h-5 mr-3 flex-shrink-0 mt-0.5 text-red-500" />
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}
          {scannedData ? (
            <div className="space-y-6">
              <div className="flex justify-center">
                <div className="w-32 h-32 rounded-2xl overflow-hidden border-4 border-white shadow-md bg-slate-50 flex items-center justify-center">
                  {scannedData.imageSrc ? (
                    <img src={scannedData.imageSrc} alt="Student" className="w-full h-full object-cover" />
                  ) : (
                    <GraduationCap className="w-12 h-12 text-slate-300" />
                  )}
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
                <EditableRow label="Student Name" value={formData.name} onChange={(v) => setFormData({...formData, name: v})} />
                <EditableRow label="Register Number" value={formData.registerNumber} onChange={(v) => setFormData({...formData, registerNumber: v})} />
                <EditableRow label="Course / Program" value={formData.course} onChange={(v) => setFormData({...formData, course: v})} />
                <EditableRow label="Batch / Year" value={formData.batch} onChange={(v) => setFormData({...formData, batch: v})} />
                
                <div className="pt-4 border-t border-slate-100 mt-4 flex justify-between items-center bg-slate-50 p-3 rounded-lg">
                  <DetailRow label="Date" value={format(new Date(), 'dd MMM yyyy')} />
                  <div className="h-8 w-px bg-slate-200"></div>
                  <DetailRow label="Time" value={format(new Date(), 'hh:mm a')} />
                </div>
              </div>

              {success && (
                <div className="p-4 bg-emerald-50 text-emerald-700 text-sm rounded-xl border border-emerald-100 flex items-center shadow-sm">
                  <CheckCircle2 className="w-5 h-5 mr-3 flex-shrink-0 text-emerald-500" />
                  <span className="font-medium">Attendance marked successfully! Resetting...</span>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4">
              <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-2">
                <ScanLine className="w-10 h-10 text-slate-300" />
              </div>
              <p className="text-center font-medium text-slate-500">Waiting for ID card scan...</p>
              <p className="text-center text-sm text-slate-400 max-w-[250px]">
                Position the ID card in the camera view and click capture to extract details.
              </p>
              <div className="pt-6 border-t border-slate-200 w-full max-w-[250px] flex flex-col items-center">
                <p className="text-xs text-slate-400 mb-3">Or enter details without scanning</p>
                <button
                  onClick={() => setScannedData({ name: '', registerNumber: '', course: '', batch: '', barcode: '', imageSrc: '' })}
                  className="px-5 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors w-full border border-blue-100"
                >
                  Manual Entry
                </button>
              </div>
            </div>
          )}
        </div>

        {scannedData && (
          <div className="p-5 border-t border-slate-200 bg-white space-y-3 rounded-b-2xl shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
            <button
              onClick={handleMarkAttendance}
              disabled={success}
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center shadow-md hover:shadow-lg active:scale-[0.98]"
            >
              <CheckCircle2 className="w-5 h-5 mr-2" />
              Confirm & Mark Attendance
            </button>
            <button
              onClick={handleCancel}
              disabled={success}
              className="w-full py-3.5 px-4 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 rounded-xl font-medium transition-colors flex items-center justify-center shadow-sm"
            >
              <XCircle className="w-5 h-5 mr-2 text-slate-400" />
              Cancel & Rescan
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">{label}</p>
      <p className="text-sm font-semibold text-slate-800">
        {value}
      </p>
    </div>
  );
}

function EditableRow({ label, value, onChange }: { label: string; value: string; onChange: (val: string) => void }) {
  return (
    <div>
      <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-sm font-semibold text-slate-800 bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all shadow-sm"
        placeholder={`Enter ${label.toLowerCase()}`}
      />
    </div>
  );
}
