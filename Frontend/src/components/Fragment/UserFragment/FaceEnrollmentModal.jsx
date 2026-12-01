import React, { useState, useEffect, useRef } from "react";
import * as faceapi from "@vladmandic/face-api";
import { Camera, CheckCircle, AlertCircle, RefreshCw, X } from "lucide-react";
import Swal from "sweetalert2";

const FaceEnrollmentModal = ({ isOpen = true, onClose, onSuccess, captureOnly = false, onCapture, inline = false }) => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [isDetecting, setIsDetecting] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [detectionMessage, setDetectionMessage] = useState("Memuat model AI...");
  const [samplingProgress, setSamplingProgress] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [capturedDescriptor, setCapturedDescriptor] = useState(null);
  const [previewSnapshot, setPreviewSnapshot] = useState(null);
  const animationFrameRef = useRef(null);

  // Load models on mount
  useEffect(() => {
    let isMounted = true;

    const loadModels = async () => {
      try {
        const modelPath = `${import.meta.env.BASE_URL}models`;
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(modelPath),
          faceapi.nets.faceLandmark68Net.loadFromUri(modelPath),
          faceapi.nets.faceRecognitionNet.loadFromUri(modelPath),
        ]);
        if (isMounted) {
          setModelLoading(false);
          setDetectionMessage("Menyalakan kamera...");
        }
      } catch (err) {
        console.error("Gagal memuat model face-api:", err);
        if (isMounted) {
          setModelLoading(false);
          setDetectionMessage("Gagal memuat model pendeteksi wajah.");
        }
      }
    };

    if (isOpen) {
      loadModels();
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Start / Stop camera when open
  useEffect(() => {
    if (!isOpen || modelLoading) return;

    let active = true;

    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: "user",
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current.play();
            setIsDetecting(true);
            setDetectionMessage("Posisikan wajah Anda di tengah lingkaran...");
          };
        }
      } catch (err) {
        console.error("Gagal mengakses webcam:", err);
        setDetectionMessage("Gagal membuka kamera. Periksa izin kamera.");
      }
    };

    startCamera();

    return () => {
      active = false;
      stopCamera();
    };
  }, [isOpen, modelLoading]);

  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsDetecting(false);
  };

  // Continuous face detection loop
  useEffect(() => {
    if (!isDetecting || !videoRef.current || previewSnapshot || samplingProgress) return;

    let isRunning = true;

    const detectLoop = async () => {
      if (!isRunning || !videoRef.current || videoRef.current.paused || videoRef.current.ended) {
        return;
      }

      try {
        const options = new faceapi.TinyFaceDetectorOptions({
          inputSize: 320,
          scoreThreshold: 0.5,
        });

        const detection = await faceapi
          .detectSingleFace(videoRef.current, options)
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (detection) {
          setFaceDetected(true);
          setDetectionMessage("Terdeteksi! Tahan posisi stabil...");
        } else {
          setFaceDetected(false);
          setDetectionMessage("Arahkan wajah Anda lurus ke kamera.");
        }
      } catch (error) {
        // silent error on single frame
      }

      if (isRunning) {
        animationFrameRef.current = requestAnimationFrame(detectLoop);
      }
    };

    detectLoop();

    return () => {
      isRunning = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isDetecting, previewSnapshot, samplingProgress]);

  // Multi-frame average capture (3-5 samples) for high accuracy
  const handleCapture = async () => {
    if (!videoRef.current) return;

    try {
      setIsSaving(true);
      const options = new faceapi.TinyFaceDetectorOptions({
        inputSize: 416,
        scoreThreshold: 0.55,
      });

      const totalSamples = 5;
      const collectedDescriptors = [];
      let bestSnapshotUrl = null;

      for (let i = 0; i < totalSamples; i++) {
        setSamplingProgress(`Merekam sampel ${i + 1} dari ${totalSamples}...`);

        const detection = await faceapi
          .detectSingleFace(videoRef.current, options)
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (detection) {
          collectedDescriptors.push(detection.descriptor);

          if (!bestSnapshotUrl) {
            const canvas = document.createElement("canvas");
            canvas.width = videoRef.current.videoWidth || 640;
            canvas.height = videoRef.current.videoHeight || 480;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            bestSnapshotUrl = canvas.toDataURL("image/jpeg", 0.85);
          }
        }

        // Small pause between samples
        await new Promise((r) => setTimeout(r, 160));
      }

      if (collectedDescriptors.length < 3) {
        Swal.fire({
          icon: "warning",
          title: "Sampel Wajah Tidak Cukup",
          text: "Wajah sempat tidak terdeteksi saat proses perekaman. Pastikan tetap tenang menghadap kamera.",
        });
        setSamplingProgress(null);
        setIsSaving(false);
        return;
      }

      // Calculate averaged 128D vector
      const sampleCount = collectedDescriptors.length;
      const averagedVector = new Array(128).fill(0);

      for (let d = 0; d < 128; d++) {
        let sum = 0;
        for (let s = 0; s < sampleCount; s++) {
          sum += collectedDescriptors[s][d];
        }
        averagedVector[d] = sum / sampleCount;
      }

      setPreviewSnapshot(bestSnapshotUrl);
      setCapturedDescriptor(averagedVector);
      setSamplingProgress(null);
      stopCamera();

      if (captureOnly && inline && onCapture) {
        onCapture({ descriptor: averagedVector, snapshot: bestSnapshotUrl });
      }
    } catch (err) {
      console.error("Error capturing face:", err);
      Swal.fire({
        icon: "error",
        title: "Gagal Mengambil Wajah",
        text: "Terjadi kesalahan saat memproses sampel wajah. Silakan coba lagi.",
      });
      setSamplingProgress(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRetake = () => {
    setPreviewSnapshot(null);
    setCapturedDescriptor(null);
    setFaceDetected(false);
    setSamplingProgress(null);
    setIsDetecting(true);
    if (captureOnly && inline && onCapture) {
      onCapture({ descriptor: null, snapshot: null });
    }
  };

  const handleSaveToBackend = async () => {
    if (!capturedDescriptor || capturedDescriptor.length !== 128) {
      Swal.fire({
        icon: "error",
        title: "Data Tidak Valid",
        text: "Descriptor wajah tidak lengkap. Silakan ambil ulang.",
      });
      return;
    }

    try {
      setIsSaving(true);

      if (captureOnly) {
        if (onCapture) {
          onCapture({ descriptor: capturedDescriptor, snapshot: previewSnapshot });
        }
        if (!inline) handleClose();
        return;
      }

      const token = localStorage.getItem("token");
      const response = await fetch("http://localhost:3000/api/user/face-register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          descriptor: capturedDescriptor,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal menyimpan data wajah");
      }

      await Swal.fire({
        icon: "success",
        title: "Pendaftaran Wajah Berhasil!",
        text: "Data wajah Anda telah tersimpan dan siap digunakan untuk absensi kiosk.",
        timer: 2000,
        showConfirmButton: false,
      });

      if (onSuccess) onSuccess();
      handleClose();
    } catch (error) {
      console.error("Save face error:", error);
      Swal.fire({
        icon: "error",
        title: "Gagal Menyimpan",
        text: error.message || "Terjadi kesalahan saat menyimpan wajah ke server.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    stopCamera();
    setPreviewSnapshot(null);
    setCapturedDescriptor(null);
    setFaceDetected(false);
    setSamplingProgress(null);
    onClose();
  };

  if (!isOpen) return null;

  const cameraFrame = (
    <div
      className="relative w-64 h-64 shrink-0 rounded-lg overflow-hidden bg-gray-900 border-2 shadow-inner flex items-center justify-center transition-all duration-300 border-gray-200"
    >
      {modelLoading ? (
        <div className="flex flex-col items-center text-white space-y-3">
          <RefreshCw size={32} className={`animate-spin ${inline ? "text-red-500" : "text-blue-500"}`} />
          <span className="text-sm font-medium">Memuat model AI...</span>
        </div>
      ) : previewSnapshot ? (
        <img
          src={previewSnapshot}
          alt="Face Preview"
          className="w-full h-full object-cover"
        />
      ) : (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover transform scale-x-[-1]"
          />
          {/* Face Oval Guide */}
          <div
            className={`absolute w-40 h-52 border-2 border-dashed rounded-full pointer-events-none transition-colors duration-300 ${faceDetected
                    ? "border-green-400 shadow-[0_0_20px_rgba(74,222,128,0.4)]"
                : "border-white/60"
              }`}
          />
        </>
      )}

      {/* Status indicator on top of video */}
      {!modelLoading && !previewSnapshot && (
        <div className="absolute top-3 inset-x-3 flex justify-center">
          <div
            className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 backdrop-blur-md shadow-sm ${samplingProgress
              ? (inline ? "bg-black/80 text-white" : "bg-blue-600 text-white")
              : faceDetected
                ? "bg-green-500/90 text-white"
                : "bg-black/60 text-gray-200"
              }`}
          >
            {samplingProgress ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                <span>{samplingProgress}</span>
              </>
            ) : faceDetected ? (
              <>
                <CheckCircle size={14} />
                <span>{detectionMessage}</span>
              </>
            ) : (
              <>
                <AlertCircle size={14} />
                <span>{detectionMessage}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (inline) {
    return (
      <div className="w-full flex flex-col md:flex-row items-center md:items-start gap-6 py-2">
        {cameraFrame}

        <div className="flex-1 flex flex-col justify-between space-y-4 w-full">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">
              Pendaftaran Wajah
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Wajah ini digunakan untuk absensi.
            </p>
          </div>

          <ul className="text-xs text-gray-600 space-y-1.5 bg-gray-50 border border-gray-200 rounded-md p-3">
            <li>• Kamera akan merekam 5 sampel otomatis untuk akurasi maksimal.</li>
            <li>• Lepaskan masker atau kacamata gelap saat memindai.</li>
            <li>• Pastikan ruangan memiliki pencahayaan yang cukup.</li>
          </ul>

          {previewSnapshot && (
            <div className="flex items-center gap-2 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-md px-3 py-2">
              <CheckCircle size={16} className="shrink-0" />
              <span>Wajah berhasil direkam. Klik Daftar untuk menyelesaikan.</span>
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            {previewSnapshot ? (
              <button
                type="button"
                onClick={handleRetake}
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium text-black bg-white border border-black rounded-md hover:bg-gray-100 transition duration-300 flex items-center gap-1.5"
              >
                <RefreshCw size={16} /> Ambil Ulang
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCapture}
                disabled={modelLoading || !faceDetected || isSaving || samplingProgress}
                className={`px-4 py-2 text-sm font-medium text-white rounded-md transition duration-300 flex items-center gap-1.5 ${faceDetected && !modelLoading && !samplingProgress
                  ? "bg-black hover:bg-gray-800"
                  : "bg-gray-300 cursor-not-allowed"
                  }`}
              >
                {samplingProgress ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" /> Merekam...
                  </>
                ) : (
                  <>
                    <Camera size={16} /> Ambil Wajah
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="bg-white rounded-xl shadow-lg max-w-md w-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div>
            <h3 className="text-lg font-medium text-gray-800">
              Pendaftaran Wajah
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Wajah ini digunakan untuk verifikasi absensi di scanner kantor.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Video / Snapshot Area */}
        <div className="p-6 flex flex-col items-center space-y-4">
          {cameraFrame}

          {/* Guide Tips */}
          <ul className="w-full text-xs text-gray-600 space-y-1 bg-gray-50 border border-gray-200 rounded-lg p-3">
            <li>• Kamera akan merekam 5 sampel otomatis untuk akurasi maksimal.</li>
            <li>• Lepaskan masker atau kacamata gelap saat memindai.</li>
            <li>• Pastikan ruangan memiliki pencahayaan yang cukup.</li>
          </ul>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
          >
            Batal
          </button>

          {previewSnapshot ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition flex items-center gap-1.5"
              >
                <RefreshCw size={16} /> Ambil Ulang
              </button>
              <button
                type="button"
                onClick={handleSaveToBackend}
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition flex items-center gap-1.5"
              >
                {isSaving ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" /> Menyimpan...
                  </>
                ) : (
                  <>
                    <CheckCircle size={16} /> {captureOnly ? "Gunakan Wajah Ini" : "Simpan Wajah"}
                  </>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleCapture}
              disabled={modelLoading || !faceDetected || isSaving || samplingProgress}
              className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition flex items-center gap-1.5 ${
                faceDetected && !modelLoading && !samplingProgress
                  ? "bg-blue-600 hover:bg-blue-700 focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  : "bg-gray-300 cursor-not-allowed"
              }`}
            >
              {samplingProgress ? (
                <>
                  <RefreshCw size={16} className="animate-spin" /> Merekam...
                </>
              ) : (
                <>
                  <Camera size={16} /> Ambil Wajah
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default FaceEnrollmentModal;
