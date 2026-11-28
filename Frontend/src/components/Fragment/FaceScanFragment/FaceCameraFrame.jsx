import React from "react";
import { CircularProgress } from "@mui/material";

/**
 * Corner bracket decorations — colour changes based on liveness/scan state
 */
export const FaceCorners = ({ color = "bg-red-500" }) => (
  <div className="absolute inset-0 pointer-events-none">
    <div className="absolute top-0 left-0 w-10 h-10">
      <div className={`absolute top-0 left-0 w-full h-2 ${color} transition-colors duration-500`} />
      <div className={`absolute top-0 left-0 w-2 h-full ${color} transition-colors duration-500`} />
    </div>
    <div className="absolute top-0 right-0 w-10 h-10">
      <div className={`absolute top-0 right-0 w-full h-2 ${color} transition-colors duration-500`} />
      <div className={`absolute top-0 right-0 w-2 h-full ${color} transition-colors duration-500`} />
    </div>
    <div className="absolute bottom-0 left-0 w-10 h-10">
      <div className={`absolute bottom-0 left-0 w-full h-2 ${color} transition-colors duration-500`} />
      <div className={`absolute bottom-0 left-0 w-2 h-full ${color} transition-colors duration-500`} />
    </div>
    <div className="absolute bottom-0 right-0 w-10 h-10">
      <div className={`absolute bottom-0 right-0 w-full h-2 ${color} transition-colors duration-500`} />
      <div className={`absolute bottom-0 right-0 w-2 h-full ${color} transition-colors duration-500`} />
    </div>
  </div>
);

/**
 * FaceCameraFrame
 *
 * Props:
 *  - videoRef, canvasRef   : React refs
 *  - isLoading             : bool — show spinner while models load
 *  - statusMessage         : string — message under spinner
 *  - cooldown              : bool — post-attendance cooldown
 *  - isProcessing          : bool — API call in-flight
 *  - livenessState         : "idle" | "active" | "passed" | "failed"
 */
const FaceCameraFrame = ({
  videoRef,
  canvasRef,
  isLoading,
  statusMessage,
  cooldown,
  isProcessing,
  livenessState = "idle",
}) => {
  // Corner bracket colour reflects current liveness state
  const cornerColor =
    livenessState === "active"
      ? "bg-blue-500"
      : livenessState === "passed"
      ? "bg-green-500"
      : livenessState === "failed"
      ? "bg-red-600"
      : "bg-red-500";

  // Camera border glow ring
  const borderStyle =
    livenessState === "active"
      ? "border-blue-400 shadow-[0_0_0_2px_rgba(96,165,250,0.35)]"
      : livenessState === "passed"
      ? "border-green-400 shadow-[0_0_0_2px_rgba(74,222,128,0.35)]"
      : livenessState === "failed"
      ? "border-red-500 shadow-[0_0_0_2px_rgba(239,68,68,0.35)]"
      : "border-gray-200";

  return (
    <div className="relative mb-6 flex items-center justify-center">
      <div className="relative w-80 h-80">
        <div
          className={`absolute inset-5 rounded-2xl overflow-hidden bg-gray-950 shadow-inner border-2 flex items-center justify-center transition-all duration-500 ${borderStyle}`}
        >
          {isLoading ? (
            <div className="flex flex-col items-center justify-center p-4 text-center text-white space-y-3">
              <CircularProgress size={40} style={{ color: "#2563EB" }} />
              <span className="text-xs font-medium text-gray-300">{statusMessage}</span>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover transform scale-x-[-1]"
              />
              <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none transform scale-x-[-1]"
              />

              {/* Liveness-active scan line animation */}
              {livenessState === "active" && (
                <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl">
                  <div className="absolute w-full h-0.5 bg-blue-400/60 animate-scan-line" />
                </div>
              )}

              {/* Overlay Status Pill */}
              {cooldown ? (
                <div className="absolute bottom-3 bg-black/80 px-3.5 py-1.5 rounded-full text-green-500 font-medium text-xs flex items-center gap-1.5 backdrop-blur-sm border border-green-500/30">
                  Absensi tercatat
                </div>
              ) : isProcessing ? (
                <div className="absolute bottom-3 bg-black/80 px-3.5 py-1.5 rounded-full text-blue-400 font-medium text-xs flex items-center gap-2 backdrop-blur-sm border border-blue-500/30">
                  <CircularProgress size={13} color="inherit" /> Memproses absensi...
                </div>
              ) : livenessState === "active" ? (
                <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 bg-black/70 text-blue-300 text-xs rounded-full backdrop-blur-sm border border-blue-500/30">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                  Verifikasi…
                </div>
              ) : (
                <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 bg-black/60 text-white text-xs rounded-full backdrop-blur-sm">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  Live
                </div>
              )}
            </>
          )}
        </div>

        <FaceCorners color={cornerColor} />
      </div>
    </div>
  );
};

export default FaceCameraFrame;
