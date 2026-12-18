"use client";

import { useEffect, useState } from "react";
import { Orbit, Sparkles } from "lucide-react";

const messages = [
  "Counting the good decisions…",
  "Giving your portfolio a tiny pep talk…",
  "Checking that every number is in its lane…",
  "Polishing the vault doors…",
  "Almost there. The dashboard is putting on its good outfit…",
];

export default function ZynthLoadingScreen({ compact = false }: { compact?: boolean }) {
  const [messageIndex, setMessageIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setMessageIndex((value) => (value + 1) % messages.length), 2300);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className={`zynth-loading-screen ${compact ? "is-compact" : ""}`} role="status" aria-live="polite">
      <span className="zynth-loader-mark"><Orbit size={22} /><i /></span>
      <span className="zynth-loader-brand">ZYNTH</span>
      <strong>{messages[messageIndex]}</strong>
      <span className="zynth-loader-track"><i /></span>
      <small><Sparkles size={11} /> Securely preparing your workspace</small>
    </div>
  );
}
