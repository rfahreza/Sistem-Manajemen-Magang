import React, { useState, useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import Logo from "../Elements/Logo/Logo";
import Background from "../Elements/Items/bg";
import WhiteButton from "../Elements/Button/WhiteButton";
import Button from "../Elements/Button/Button";

import { useFaceScanner } from "../Fragment/FaceScanFragment/useFaceScanner";
import FaceCameraFrame from "../Fragment/FaceScanFragment/FaceCameraFrame";
import FaceStatusCard from "../Fragment/FaceScanFragment/FaceStatusCard";
import LivenessChallengeCard from "../Fragment/FaceScanFragment/LivenessChallengeCard";
import { playSound, showSuccessAlert, showErrorAlert } from "../Fragment/FaceScanFragment/faceAlerts";
import { useAttendanceConfig } from "../../hooks/useAttendanceConfig";

const LIVENESS_TIMEOUT_MS = 12000;

function ScanFace() {
  const navigate = useNavigate();
  const { qrEnabled, faceEnabled, loaded } = useAttendanceConfig();

  useEffect(() => {
    if (loaded && !faceEnabled) {
      navigate(qrEnabled ? "/scan" : "/", { replace: true });
    }
  }, [loaded, faceEnabled, qrEnabled, navigate]);
  const [candidate, setCandidate] = useState(null);
  const timeoutRef = useRef(null);

  // Called only AFTER liveness check passes and face is matched
  const handleCandidateFound = useCallback((candidateData) => {
    setCandidate(candidateData);
  }, []);

  // Auto-cancel confirmation prompt after 12 seconds if unattended
  useEffect(() => {
    if (candidate) {
      timeoutRef.current = setTimeout(() => {
        handleRejectAttendance();
      }, LIVENESS_TIMEOUT_MS);
    }
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [candidate]);

  const {
    videoRef,
    canvasRef,
    isLoadingModels,
    isLoadingData,
    statusMessage,
    students,
    recognizedUser,
    isProcessing,
    cooldown,
    captureSnapshot,
    startCooldown,
    resumeScanning,
    markProcessing,
    // Liveness
    isLivenessActive,
    currentChallenge,
    completedCount,
    totalChallenges,
    livenessStatus,
    livenessCandidate,
    failureReason,
    challengeFeedback,
  } = useFaceScanner({ onCandidateFound: handleCandidateFound });

  // User confirmed "Ya, Benar (Absen)" — after liveness already passed
  const handleConfirmAttendance = async () => {
    if (!candidate || isProcessing) return;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    markProcessing(true);
    const targetCandidate = candidate;
    setCandidate(null);

    try {
      const snapshot = captureSnapshot();

      let position = null;
      try {
        position = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 5000,
            maximumAge: 0,
          });
        });
      } catch (geoErr) {
        console.warn("Geolocation warning:", geoErr);
      }

      const requestData = {
        mahasiswa_id: targetCandidate.mahasiswaId,
        latitude: position?.coords?.latitude || null,
        longitude: position?.coords?.longitude || null,
        deviceInfo: JSON.stringify({
          userAgent: navigator.userAgent,
          platform: navigator.platform,
          mode: "kiosk_face_recognition_liveness_verified",
        }),
        photo: snapshot,
      };

      const response = await fetch("http://localhost:3000/api/absen/scan-face", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestData),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal memproses absensi wajah");
      }

      playSound("success");
      await showSuccessAlert(result.data, targetCandidate.studentName);
    } catch (error) {
      playSound("error");
      await showErrorAlert(error.message || "Gagal memproses absensi wajah");
    } finally {
      startCooldown(3500);
    }
  };

  // User clicked "Bukan Saya / Scan Ulang" (either on confirmation or liveness)
  const handleRejectAttendance = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setCandidate(null);
    resumeScanning();
  };

  const isLoading = isLoadingModels || isLoadingData;

  // Derive camera border/corner state from liveness + candidate status
  const livenessState = candidate
    ? "passed"
    : isLivenessActive
    ? "active"
    : livenessStatus === "failed"
    ? "failed"
    : "idle";

  return (
    <div className="h-screen bg-white relative overflow-hidden">
      <Logo />

      <div className="bg-white relative overflow-hidden flex flex-col items-center justify-center">
        <div className="relative z-10 flex flex-col items-center justify-center px-10">
          <div className="max-w-2xl w-full mx-auto justify-center bg-white mb-4 rounded-lg shadow-xl p-8 px-24 pb-10 flex flex-col items-center">
            <div className="max-w-md w-full">
              <h2 className="text-2xl font-semibold text-center mb-8">
                Absensi Wajah
              </h2>

              {/* Camera Frame & Canvas Overlay */}
              <FaceCameraFrame
                videoRef={videoRef}
                canvasRef={canvasRef}
                isLoading={isLoading}
                statusMessage={statusMessage}
                cooldown={cooldown}
                isProcessing={isProcessing}
                livenessState={livenessState}
              />

              {/* ── Liveness Failed banner (brief flash before reset) ── */}
              {livenessStatus === "failed" && !isLivenessActive && !candidate && (
                <div className="w-full mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3 text-left">
                  <AlertCircle size={18} className="text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-red-700">
                      Verifikasi Liveness Gagal
                    </p>
                    <p className="text-xs text-red-600 mt-0.5">
                      {failureReason || "Waktu habis. Silakan hadapkan wajah ke kamera dan coba lagi."}
                    </p>
                  </div>
                </div>
              )}

              {/* ── Liveness Challenge UI ── */}
              {isLivenessActive && !candidate && (
                <LivenessChallengeCard
                  candidateName={livenessCandidate?.nama}
                  currentChallenge={currentChallenge}
                  completedCount={completedCount}
                  totalChallenges={totalChallenges}
                  timeoutMs={LIVENESS_TIMEOUT_MS}
                  challengeFeedback={challengeFeedback}
                  onCancel={handleRejectAttendance}
                />
              )}

              {/* ── Confirmation prompt (shown after liveness passes) ── */}
              {candidate && !isLivenessActive && (
                <div className="w-full mb-4 p-4 bg-white border border-gray-200 rounded-lg shadow-sm">
                  <div className="flex items-center gap-3 min-w-0 mb-3">
                    <div className="w-10 h-10 rounded-full bg-green-600 text-white flex items-center justify-center font-semibold text-sm flex-shrink-0">
                      {candidate.studentName.charAt(0).toUpperCase()}
                    </div>
                    <div className="text-left min-w-0">
                      <h3 className="text-sm font-semibold text-gray-900 truncate">
                        {candidate.studentName}
                      </h3>
                      <p className="text-xs text-gray-500">
                        NIM: {candidate.nim || "-"}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-gray-600 text-center mb-3">
                    Apakah benar data ini sesuai dengan Anda?
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      variant="w-full bg-green-600 hover:bg-green-700 text-xs font-medium"
                      onClick={handleConfirmAttendance}
                    >
                      Benar
                    </Button>
                    <WhiteButton
                      variant="w-full text-xs font-medium"
                      onClick={handleRejectAttendance}
                    >
                      Bukan Saya
                    </WhiteButton>
                  </div>
                </div>
              )}

              {/* Status card when idle (no liveness, no confirmation) */}
              {!isLivenessActive && !candidate && !isLoading && (
                <FaceStatusCard
                  recognizedUser={recognizedUser}
                  totalStudents={students.length}
                />
              )}

              {/* Navigation Actions */}
              <div className="flex flex-col gap-3 w-full">
                {!isLivenessActive && !candidate && !isLoading && (cooldown || recognizedUser) && (
                  <WhiteButton
                    variant="w-full text-sm font-medium"
                    onClick={handleRejectAttendance}
                  >
                    Scan Lagi
                  </WhiteButton>
                )}
                <Button
                  variant="w-full bg-red-600 hover:bg-red-700 text-sm font-medium"
                  onClick={() => navigate("/")}
                >
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Background />
    </div>
  );
}

export default ScanFace;
