import React, { useEffect, useState } from "react";
import WhiteButton from "../../Elements/Button/WhiteButton";

/**
 * LivenessChallengeCard
 *
 * Shown inside the ScanFace page while a liveness challenge is active.
 * Displays the current challenge instruction, a live countdown, and progress indicator.
 *
 * Props:
 *  - candidateName     : string  — matched student name
 *  - currentChallenge  : object  — { id, label, description }
 *  - completedCount    : number  — challenges completed so far
 *  - totalChallenges   : number  — total challenges in this session
 *  - timeoutMs         : number  — total ms before session expires (default 12000)
 *  - onCancel          : fn      — called when user clicks "Bukan Saya"
 */
const LivenessChallengeCard = ({
  candidateName,
  currentChallenge,
  completedCount,
  totalChallenges,
  timeoutMs = 15000,
  challengeFeedback,
  onCancel,
}) => {
  // Live countdown in seconds
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(timeoutMs / 1000));

  // Reset countdown whenever a new challenge starts (completedCount changes or card mounts)
  useEffect(() => {
    setSecondsLeft(Math.ceil(timeoutMs / 1000));
    const interval = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(interval);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [completedCount, timeoutMs]);

  if (!currentChallenge) return null;

  const progress = totalChallenges > 0 ? (completedCount / totalChallenges) * 100 : 0;

  const timerStyle =
    secondsLeft > 7
      ? "bg-gray-50 text-gray-700 border-gray-200"
      : secondsLeft > 4
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : "bg-red-50 text-red-700 border-red-200";

  return (
    <div className="w-full mb-4 p-4 bg-white border border-gray-200 rounded-lg shadow-sm">
      {/* Header row: avatar + name + countdown */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center font-semibold text-sm flex-shrink-0">
            {candidateName?.charAt(0)?.toUpperCase() ?? "?"}
          </div>
          <div className="text-left min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 truncate">
              {candidateName}
            </h3>
            <p className="text-xs text-gray-500">Verifikasi Liveness</p>
          </div>
        </div>

        <span
          className={`text-xs font-medium px-2.5 py-1 rounded-md border flex-shrink-0 ${timerStyle}`}
        >
          {secondsLeft} detik
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden mb-3">
        <div
          className="h-full bg-green-600 rounded-full transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Challenge instruction */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 text-center mb-3">
        <p className="text-sm font-semibold text-gray-900">
          {currentChallenge.label}
        </p>
        <p className="text-xs text-gray-600 mt-1">{currentChallenge.description}</p>
        {challengeFeedback && (
          <div className="mt-2 inline-block px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 text-green-700 border border-green-200">
            {challengeFeedback}
          </div>
        )}
      </div>

      {/* Cancel button */}
      <WhiteButton variant="w-full text-xs font-medium" onClick={onCancel}>
        Bukan Saya / Batal
      </WhiteButton>
    </div>
  );
};

export default LivenessChallengeCard;
