import React, { useEffect, useState } from "react";
import { Timer, ShieldCheck } from "lucide-react";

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

  // Countdown colour: green → yellow → red
  const timerColor =
    secondsLeft > 7
      ? "text-green-600"
      : secondsLeft > 4
        ? "text-amber-500"
        : "text-red-500";

  const timerRing =
    secondsLeft > 7
      ? "border-green-400"
      : secondsLeft > 4
        ? "border-amber-400"
        : "border-red-400";

  return (
    <div className="w-full mb-6 p-4 bg-white text-black border border-blue-200 rounded-xl text-center shadow-sm">
      {/* Header row: avatar + countdown */}
      <div className="flex items-center justify-between mb-2">
        {/* Candidate avatar */}
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center font-bold text-base shadow-sm flex-shrink-0">
            {candidateName?.charAt(0) ?? "?"}
          </div>
          <div className="text-left">
            <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider leading-none">
              Verifikasi Liveness
            </p>
            <h3 className="text-sm font-bold text-gray-900 mt-0.5 truncate max-w-[140px]">
              {candidateName}
            </h3>
          </div>
        </div>

        {/* Countdown ring */}
        <div
          className={`w-12 h-12 rounded-full border-4 ${timerRing} flex flex-col items-center justify-center flex-shrink-0 transition-colors duration-500`}
        >
          <span className={`text-lg font-bold leading-none ${timerColor}`}>
            {secondsLeft}
          </span>
          <span className="text-[9px] text-gray-400 leading-none">detik</span>
        </div>
      </div>

      {/* Progress dots */}
      <div className="flex items-center justify-center gap-1.5 mb-2">
        {Array.from({ length: totalChallenges }).map((_, i) => (
          <div
            key={i}
            className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${i < completedCount
                ? "bg-green-500 scale-110"
                : "bg-gray-300"
              }`}
          />
        ))}
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden mb-3">
        <div
          className="h-full bg-green-500 rounded-full transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Challenge instruction */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-3 mb-3 animate-pulse-slow">
        <p className="text-2xl mb-1">{currentChallenge.label.split(" ")[0]}</p>
        <p className="text-blue-700 font-bold text-sm mb-0.5">
          {currentChallenge.label.replace(/^\S+\s/, "")}
        </p>
        <p className="text-blue-600 text-xs">{currentChallenge.description}</p>
        {challengeFeedback && (
          <div className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-300">
            {challengeFeedback}
          </div>
        )}
      </div>

      {/* Steps indicator */}
      <p className="text-xs text-gray-500 mb-3 flex items-center justify-center gap-1">
        <ShieldCheck size={12} className="text-green-500" />
        Langkah {completedCount + 1} dari {totalChallenges} — Anti-Spoofing Aktif
      </p>

      {/* Cancel button */}
      <button
        onClick={onCancel}
        className="w-full py-1.5 rounded-lg border border-gray-300 text-gray-500 text-xs font-medium hover:bg-gray-50 hover:text-gray-700 transition-colors"
      >
        Bukan Saya / Batal
      </button>
    </div>
  );
};

export default LivenessChallengeCard;
