import { useState, useRef, useCallback } from "react";

// ─── Landmark-based measurement helpers ─────────────────────────────────────

function dist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Interpupillary Distance (IPD) — distance between left and right eye centers.
 * Used to normalize spatial distances invariant to camera distance.
 */
function getIPD(landmarks) {
  const pts = landmarks.positions;
  const rightEye = midpoint(pts[36], pts[39]);
  const leftEye = midpoint(pts[42], pts[45]);
  return Math.max(1, dist(rightEye, leftEye));
}

/**
 * Normalized Head Yaw relative to Interpupillary Distance (IPD).
 * Positive → nose shifted right in camera POV (user's left in mirror).
 * Negative → nose shifted left in camera POV (user's right in mirror).
 */
function getNormalizedHeadYaw(landmarks) {
  const pts = landmarks.positions;
  const rightEye = midpoint(pts[36], pts[39]);
  const leftEye = midpoint(pts[42], pts[45]);
  const eyeCenter = midpoint(rightEye, leftEye);
  const ipd = getIPD(landmarks);
  const noseTip = pts[30];
  return (noseTip.x - eyeCenter.x) / ipd;
}

/**
 * Normalized Head Pitch relative to Interpupillary Distance (IPD).
 * Negative → nose shifted up toward eye line (looking up).
 * Positive → nose shifted down away from eye line (looking down).
 */
function getNormalizedHeadPitch(landmarks) {
  const pts = landmarks.positions;
  const rightEye = midpoint(pts[36], pts[39]);
  const leftEye = midpoint(pts[42], pts[45]);
  const eyeCenter = midpoint(rightEye, leftEye);
  const ipd = getIPD(landmarks);
  const noseTip = pts[30];
  return (noseTip.y - eyeCenter.y) / ipd;
}

// ─── Available challenges ─────────────────────────────────────────────────
export const CHALLENGES = [
  {
    id: "turn_left",
    label: "Toleh Kiri",
    description: "Tolehkan kepala Anda ke kiri sejenak",
  },
  {
    id: "turn_right",
    label: "Toleh Kanan",
    description: "Tolehkan kepala Anda ke kanan sejenak",
  },
  {
    id: "look_up",
    label: "Hadap Atas",
    description: "Angkat kepala Anda menghadap ke atas sejenak",
  },
  {
    id: "look_down",
    label: "Hadap Bawah",
    description: "Tundukkan kepala Anda menghadap ke bawah sejenak",
  },
];

const HEAD_POSE_RULES = {
  turn_left: { axis: "yaw", direction: 1, threshold: 0.16, feedback: "Toleh kiri terdeteksi ✓" },
  turn_right: { axis: "yaw", direction: -1, threshold: 0.16, feedback: "Toleh kanan terdeteksi ✓" },
  look_up: { axis: "pitch", direction: -1, threshold: 0.12, feedback: "Hadap atas terdeteksi ✓" },
  look_down: { axis: "pitch", direction: 1, threshold: 0.12, feedback: "Hadap bawah terdeteksi ✓" },
};

function pickRandomChallenges(count = 2) {
  const shuffled = [...CHALLENGES].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

// ─── Hook ─────────────────────────────────────────────────────────────────
export function useLivenessDetection({ onPass, onFail, timeoutMs = 12000 } = {}) {
  const [isLivenessActive, setIsLivenessActive] = useState(false);
  const [challenges, setChallenges] = useState([]);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [livenessStatus, setLivenessStatus] = useState("idle"); // idle | active | passed | failed
  const [failureReason, setFailureReason] = useState("");
  const [challengeFeedback, setChallengeFeedback] = useState("");

  // Per-challenge state tracked via refs (avoids stale closures in animation loop)
  const stateRef = useRef({
    active: false,
    challenges: [],
    challengeIndex: 0,
    // Baseline resting face calibration (first 5 frames)
    baselineFrames: 0,
    baselineYaw: 0,
    baselinePitch: 0,
    // Turn tracking
    turnDetected: false,
  });

  const timeoutHandleRef = useRef(null);

  const clearLivenessTimeout = useCallback(() => {
    if (timeoutHandleRef.current) {
      clearTimeout(timeoutHandleRef.current);
      timeoutHandleRef.current = null;
    }
  }, []);

  // ── Fail liveness session explicitly ──────────────────────────────────
  const failLiveness = useCallback(
    (reason = "Waktu verifikasi habis. Silakan coba lagi.") => {
      clearLivenessTimeout();
      const st = stateRef.current;
      if (st.active) {
        st.active = false;
        setIsLivenessActive(false);
        setLivenessStatus("failed");
        setFailureReason(reason);
        setChallengeFeedback("");
        if (onFail) onFail(reason);
      }
    },
    [clearLivenessTimeout, onFail]
  );

  // ── Advance to next challenge or declare pass ──────────────────────────
  const advanceChallenge = useCallback(() => {
    const st = stateRef.current;
    const next = st.challengeIndex + 1;

    if (next >= st.challenges.length) {
      // All challenges completed
      clearLivenessTimeout();
      st.active = false;
      setIsLivenessActive(false);
      setLivenessStatus("passed");
      setFailureReason("");
      setChallengeFeedback("Verifikasi berhasil ✓");
      if (onPass) onPass();
    } else {
      // Reset per-challenge state for next task
      st.challengeIndex = next;
      st.turnDetected = false;
      setChallengeFeedback("");
      setChallengeIndex(next);
    }
  }, [clearLivenessTimeout, onPass]);

  // ── Start a new liveness session ──────────────────────────────────────
  const startLiveness = useCallback(() => {
    clearLivenessTimeout();

    const picked = pickRandomChallenges(2);

    stateRef.current = {
      active: true,
      challenges: picked,
      challengeIndex: 0,
      baselineFrames: 0,
      baselineYaw: 0,
      baselinePitch: 0,
      turnDetected: false,
    };

    setChallenges(picked);
    setChallengeIndex(0);
    setFailureReason("");
    setChallengeFeedback("");
    setLivenessStatus("active");
    setIsLivenessActive(true);

    // Start timeout countdown
    timeoutHandleRef.current = setTimeout(() => {
      failLiveness("Waktu verifikasi habis. Silakan coba lagi.");
    }, timeoutMs);
  }, [clearLivenessTimeout, failLiveness, timeoutMs]);

  // ── Feed detection landmarks every frame ─────────────────────────────
  const feedLandmarks = useCallback(
    (landmarks) => {
      const st = stateRef.current;
      if (!st.active || !landmarks) return;

      const challenge = st.challenges[st.challengeIndex];
      if (!challenge) return;

      try {
        // 1. Calibrate resting face baseline on the first 5 frames
        const currentYaw = getNormalizedHeadYaw(landmarks);
        const currentPitch = getNormalizedHeadPitch(landmarks);

        if (st.baselineFrames < 5) {
          st.baselineYaw =
            (st.baselineYaw * st.baselineFrames + currentYaw) / (st.baselineFrames + 1);
          st.baselinePitch =
            (st.baselinePitch * st.baselineFrames + currentPitch) / (st.baselineFrames + 1);
          st.baselineFrames += 1;
        }

        // 2. Head pose challenges (turn_left, turn_right, look_up, look_down)
        const rule = HEAD_POSE_RULES[challenge.id];
        if (rule && !st.turnDetected) {
          const delta =
            rule.axis === "yaw"
              ? currentYaw - st.baselineYaw
              : currentPitch - st.baselinePitch;
          if (delta * rule.direction > rule.threshold) {
            st.turnDetected = true;
            setChallengeFeedback(rule.feedback);
            advanceChallenge();
            return;
          }
        }
      } catch {
        // Landmark parsing edge-case — skip single frame
      }
    },
    [advanceChallenge]
  );

  // ── Reset everything ───────────────────────────────────────────────────
  const resetLiveness = useCallback(() => {
    clearLivenessTimeout();
    stateRef.current = {
      active: false,
      challenges: [],
      challengeIndex: 0,
      baselineFrames: 0,
      baselineYaw: 0,
      baselinePitch: 0,
      turnDetected: false,
    };
    setChallenges([]);
    setChallengeIndex(0);
    setFailureReason("");
    setChallengeFeedback("");
    setLivenessStatus("idle");
    setIsLivenessActive(false);
  }, [clearLivenessTimeout]);

  const getIsActive = useCallback(() => stateRef.current.active, []);
  const getCurrentChallenge = useCallback(
    () => stateRef.current.challenges[stateRef.current.challengeIndex] || null,
    []
  );

  return {
    isLivenessActive,
    currentChallenge: challenges[challengeIndex] ?? null,
    completedCount: challengeIndex,
    totalChallenges: challenges.length,
    livenessStatus,
    failureReason,
    challengeFeedback,
    startLiveness,
    failLiveness,
    feedLandmarks,
    resetLiveness,
    getIsActive,
    getCurrentChallenge,
  };
}