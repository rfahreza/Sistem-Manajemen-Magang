import { useState, useRef, useCallback, useEffect } from "react";
import * as faceapi from "@vladmandic/face-api";
import { useFaceModels } from "./useFaceModels";
import { useCameraStream } from "./useCameraStream";
import { clearCanvas } from "./faceDrawingUtils";
import { useLivenessDetection } from "./useLivenessDetection";

/**
 * Main orchestrator hook for facial scanning and attendance verification.
 * Coordinates face-api model loading, webcam feed, canvas drawing, real-time
 * recognition, and liveness challenge-response to prevent photo spoofing.
 *
 * @param {Object} props
 * @param {Function} [props.onCandidateFound] - Callback when liveness passes for a matched face
 */
export const useFaceScanner = ({ onCandidateFound } = {}) => {
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);

  // 1. Manage models & registered student descriptors
  const {
    isLoadingModels,
    isLoadingData,
    students,
    statusMessage,
    setStatusMessage,
    faceMatcherRef,
  } = useFaceModels();

  // State flags for recognition and attendance processing
  const [recognizedUser, setRecognizedUser] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cooldown, setCooldown] = useState(false);

  // Liveness challenge candidate — set when face is matched, cleared after liveness
  const [livenessCandidate, setLivenessCandidate] = useState(null);

  const isProcessingRef = useRef(false);
  const cooldownRef = useRef(false);
  const cooldownTimeoutRef = useRef(null);
  const isVerifyingRef = useRef(false); // true while liveness or confirmation is active

  const livenessCandidateRef = useRef(null); // mirror of livenessCandidate for rAF loop
  const mismatchFramesRef = useRef(0);
  const lostFaceFramesRef = useRef(0);

  // Sync refs with states
  const updateProcessing = useCallback((processing) => {
    isProcessingRef.current = processing;
    setIsProcessing(processing);
  }, []);

  const updateCooldown = useCallback((inCooldown) => {
    cooldownRef.current = inCooldown;
    setCooldown(inCooldown);
  }, []);

  // ── Liveness detection ─────────────────────────────────────────────────────
  const handleLivenessPass = useCallback(() => {
    const candidate = livenessCandidateRef.current;
    if (!candidate) return;

    // Reset frame counters
    mismatchFramesRef.current = 0;
    lostFaceFramesRef.current = 0;

    // Liveness passed → inform parent so it can show confirmation UI
    if (onCandidateFound) {
      onCandidateFound({
        mahasiswaId: candidate.mahasiswa_id,
        studentName: candidate.nama,
        nim: candidate.nim || "",
      });
    }
  }, [onCandidateFound]);

  const handleLivenessFail = useCallback((reason) => {
    // Timeout expired, face swap detected, or face lost — reset everything and resume scanning
    mismatchFramesRef.current = 0;
    lostFaceFramesRef.current = 0;
    livenessCandidateRef.current = null;
    setLivenessCandidate(null);
    isVerifyingRef.current = false;
    setRecognizedUser(null);
    clearCanvas(canvasRef.current);

    const msg = typeof reason === "string" ? reason : "Verifikasi liveness gagal. Silakan coba lagi.";
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(""), 3500);
  }, [setStatusMessage]);

  const {
    isLivenessActive,
    currentChallenge,
    completedCount,
    totalChallenges,
    livenessStatus,
    failureReason,
    challengeFeedback,
    startLiveness,
    failLiveness,
    feedLandmarks,
    resetLiveness,
    getIsActive,
    getCurrentChallenge,
  } = useLivenessDetection({
    onPass: handleLivenessPass,
    onFail: handleLivenessFail,
    timeoutMs: 12000,
  });

  // ── Detection Loop ─────────────────────────────────────────────────────────
  const stopDetectionLoop = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  const runDetection = useCallback(async () => {
    if (
      !videoRef.current ||
      videoRef.current.paused ||
      videoRef.current.ended ||
      !faceMatcherRef.current
    ) {
      animationFrameRef.current = requestAnimationFrame(runDetection);
      return;
    }

    if (!isProcessingRef.current && !cooldownRef.current) {
      try {
        const options = new faceapi.TinyFaceDetectorOptions({
          inputSize: 416,
          scoreThreshold: 0.5,
        });

        const detection = await faceapi
          .detectSingleFace(videoRef.current, options)
          .withFaceLandmarks()
          .withFaceDescriptor();

        const canvas = canvasRef.current;
        if (canvas && videoRef.current) {
          const displaySize = {
            width: videoRef.current.videoWidth || 640,
            height: videoRef.current.videoHeight || 480,
          };
          faceapi.matchDimensions(canvas, displaySize);
          clearCanvas(canvas);

          if (detection) {
            const resized = faceapi.resizeResults(detection, displaySize);

            // ── Continuous Identity Lock during active liveness ─────────
            if (isVerifyingRef.current && getIsActive()) {
              const candidate = livenessCandidateRef.current;

              if (candidate) {
                lostFaceFramesRef.current = 0;
                const currentMatch = faceMatcherRef.current.findBestMatch(
                  resized.descriptor
                );

                // Attack Check 1: Detected face belongs to another registered student
                if (
                  currentMatch.label !== "unknown" &&
                  currentMatch.label !== candidate.mahasiswa_id.toString()
                ) {
                  failLiveness("Pergantian wajah terdeteksi! Verifikasi dibatalkan.");
                  return;
                }

                // Normal Match: Current face matches initial candidate
                if (currentMatch.label === candidate.mahasiswa_id.toString()) {
                  mismatchFramesRef.current = 0;
                  feedLandmarks(resized.landmarks);
                } else {
                  // Attack Check 2 / Tolerance Window:
                  // Label is "unknown" (e.g. unregistered face or head turned profile)
                  const challenge = getCurrentChallenge();
                  const isHeadPoseChallenge =
                    challenge?.id === "turn_left" ||
                    challenge?.id === "turn_right" ||
                    challenge?.id === "look_up";
                  const maxAllowedMismatch = isHeadPoseChallenge ? 35 : 18;

                  mismatchFramesRef.current += 1;

                  if (mismatchFramesRef.current > maxAllowedMismatch) {
                    failLiveness(
                      "Wajah tidak sesuai dengan identitas awal. Verifikasi dibatalkan."
                    );
                    return;
                  }

                  // Allow landmarks within tolerance window so head turns/blinks can register
                  feedLandmarks(resized.landmarks);
                }
              }
            }

            // ── Initial face matching (only when NOT already verifying) ──
            if (!isVerifyingRef.current) {
              const bestMatch = faceMatcherRef.current.findBestMatch(
                resized.descriptor
              );

              if (bestMatch.label !== "unknown") {
                const student = students.find(
                  (s) => s.mahasiswa_id.toString() === bestMatch.label
                );

                if (student) {
                  isVerifyingRef.current = true;
                  mismatchFramesRef.current = 0;
                  lostFaceFramesRef.current = 0;

                  const candidate = {
                    mahasiswa_id: student.mahasiswa_id,
                    nama: student.nama,
                    nim: student.nim || "",
                  };

                  livenessCandidateRef.current = candidate;
                  setLivenessCandidate(candidate);
                  setRecognizedUser({
                    name: student.nama,
                    nim: student.nim || "",
                    mahasiswa_id: student.mahasiswa_id,
                  });

                  // Kick off liveness challenges
                  startLiveness();
                }
              } else {
                setRecognizedUser(null);
              }
            }
          } else {
            // No face in frame
            if (isVerifyingRef.current && getIsActive()) {
              lostFaceFramesRef.current += 1;
              // If face disappeared for > 25 frames (~0.8s), abort liveness
              if (lostFaceFramesRef.current > 25) {
                failLiveness("Wajah hilang dari frame kamera. Silakan ulangi.");
              }
            } else if (!isVerifyingRef.current) {
              setRecognizedUser(null);
            }
          }
        }
      } catch {
        // Ignore single-frame inference dropouts
      }
    }

    animationFrameRef.current = requestAnimationFrame(runDetection);
  }, [
    faceMatcherRef,
    students,
    startLiveness,
    failLiveness,
    feedLandmarks,
    getIsActive,
    getCurrentChallenge,
  ]);

  // ── Camera stream ──────────────────────────────────────────────────────────
  const isCameraEnabled = !isLoadingModels && !isLoadingData;
  const { videoRef, captureSnapshot, stopCamera } = useCameraStream({
    enabled: isCameraEnabled,
    onVideoReady: () => {
      stopDetectionLoop();
      runDetection();
    },
    onError: () => {
      setStatusMessage("Gagal membuka kamera. Periksa izin kamera.");
    },
  });

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (cooldownTimeoutRef.current) {
        clearTimeout(cooldownTimeoutRef.current);
      }
      stopDetectionLoop();
      stopCamera();
    };
  }, [stopDetectionLoop, stopCamera]);

  // ── Resume scanning (after cancel / rejection / manual "Scan Lagi") ────────
  const resumeScanning = useCallback(() => {
    if (cooldownTimeoutRef.current) {
      clearTimeout(cooldownTimeoutRef.current);
      cooldownTimeoutRef.current = null;
    }
    resetLiveness();
    mismatchFramesRef.current = 0;
    lostFaceFramesRef.current = 0;
    isVerifyingRef.current = false;
    livenessCandidateRef.current = null;
    updateProcessing(false);
    updateCooldown(false);
    setLivenessCandidate(null);
    setRecognizedUser(null);
    clearCanvas(canvasRef.current);
  }, [resetLiveness, updateProcessing, updateCooldown]);

  // ── Cooldown after successful attendance ───────────────────────────────────
  const startCooldown = useCallback(
    (durationMs = 3500) => {
      if (cooldownTimeoutRef.current) {
        clearTimeout(cooldownTimeoutRef.current);
      }
      resetLiveness();
      mismatchFramesRef.current = 0;
      lostFaceFramesRef.current = 0;
      isVerifyingRef.current = false;
      livenessCandidateRef.current = null;
      updateProcessing(false);
      updateCooldown(true);

      cooldownTimeoutRef.current = setTimeout(() => {
        cooldownTimeoutRef.current = null;
        updateCooldown(false);
        setLivenessCandidate(null);
        setRecognizedUser(null);
        clearCanvas(canvasRef.current);
      }, durationMs);
    },
    [updateProcessing, updateCooldown, resetLiveness]
  );

  return {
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
    markProcessing: updateProcessing,
    // Liveness
    isLivenessActive,
    currentChallenge,
    completedCount,
    totalChallenges,
    livenessStatus,
    livenessCandidate,
    failureReason,
    challengeFeedback,
  };
};
