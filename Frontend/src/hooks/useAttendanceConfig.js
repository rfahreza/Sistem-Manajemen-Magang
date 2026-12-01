import { useEffect, useState } from "react";

const DEFAULT_CONFIG = {
  qrEnabled: true,
  faceEnabled: true,
  loaded: false,
};

/**
 * Fetches backend attendance feature flags (QR_ENABLED, FACE_ENABLED)
 * so UI buttons and scan routes stay in sync with Backend/.env.
 */
export function useAttendanceConfig() {
  const [config, setConfig] = useState(DEFAULT_CONFIG);

  useEffect(() => {
    let cancelled = false;

    fetch("http://localhost:3000/api/absen/config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelled || !payload?.success || !payload?.data) return;
        setConfig({
          qrEnabled: Boolean(payload.data.qrEnabled),
          faceEnabled: Boolean(payload.data.faceEnabled),
          loaded: true,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setConfig((prev) => ({ ...prev, loaded: true }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return config;
}
