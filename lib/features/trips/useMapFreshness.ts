"use client";
import { useEffect, useState } from "react";
import { isLiveSnapshot } from "./tripMapModel";

export function useMapFreshness(
  receivedAt: number | undefined,
  failed: boolean,
) {
  const [clock, setClock] = useState({ now: Date.now(), online: true });
  useEffect(() => {
    const update = () =>
      setClock({ now: Date.now(), online: navigator.onLine });
    update();
    const timer = window.setInterval(update, 1000);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return {
    now: clock.now,
    fresh: isLiveSnapshot(receivedAt, clock.now, clock.online, failed),
    online: clock.online,
  };
}
