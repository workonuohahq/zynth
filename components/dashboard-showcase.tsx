"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Compass, ShieldCheck, Sparkles, WalletCards } from "lucide-react";

const slides = [
  {
    eyebrow: "YOUR NEXT MOVE",
    title: "Make your money feel organised.",
    copy: "See your cash, active positions and recent activity without hunting through menus.",
    action: "Explore your portfolio",
    href: "/dashboard/investments",
    icon: WalletCards,
    tone: "gold",
  },
  {
    eyebrow: "BUILT AROUND CLARITY",
    title: "Know what is happening. Always.",
    copy: "Your vault and activity views keep the important details close and easy to understand.",
    action: "Open your vault",
    href: "/dashboard/vaults",
    icon: Compass,
    tone: "green",
  },
  {
    eyebrow: "SECURITY, YOUR WAY",
    title: "A little peace of mind goes a long way.",
    copy: "Manage your app lock and keep your ZYNTH session protected on this device.",
    action: "Review app lock",
    href: "/dashboard/app-lock",
    icon: ShieldCheck,
    tone: "blue",
  },
];

export default function DashboardShowcase() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (paused || reduceMotion) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setActive((value) => (value + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const slide = slides[active];
  const Icon = slide.icon;
  const move = (direction: number) => setActive((value) => (value + direction + slides.length) % slides.length);

  return (
    <section className={`zynth-showcase zynth-showcase-${slide.tone}`} aria-label="ZYNTH highlights">
      <div className="zynth-showcase-copy" key={active}>
        <span className="zynth-showcase-eyebrow"><Sparkles size={13} /> {slide.eyebrow}</span>
        <h2>{slide.title}</h2>
        <p>{slide.copy}</p>
        <Link href={slide.href} className="zynth-showcase-link">{slide.action} <ArrowUpRight size={15} /></Link>
      </div>
      <div className="zynth-showcase-art" aria-hidden="true">
        <span className="zynth-showcase-orbit orbit-one" />
        <span className="zynth-showcase-orbit orbit-two" />
        <span className="zynth-showcase-icon"><Icon size={34} strokeWidth={1.5} /></span>
        <span className="zynth-showcase-spark spark-one">✦</span>
        <span className="zynth-showcase-spark spark-two">✧</span>
      </div>
      <div className="zynth-showcase-controls">
        <div className="zynth-showcase-dots" aria-label={`Slide ${active + 1} of ${slides.length}`}>
          {slides.map((item, index) => <button key={item.eyebrow} type="button" className={index === active ? "active" : ""} aria-label={`Show slide ${index + 1}`} aria-current={index === active ? "true" : undefined} onClick={() => setActive(index)} />)}
        </div>
        <button type="button" className="zynth-showcase-pause" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Resume slideshow" : "Pause slideshow"}>{paused ? "Play" : "Pause"}</button>
        <button type="button" className="zynth-showcase-arrow" onClick={() => move(-1)} aria-label="Previous highlight"><ChevronLeft size={16} /></button>
        <button type="button" className="zynth-showcase-arrow" onClick={() => move(1)} aria-label="Next highlight"><ChevronRight size={16} /></button>
      </div>
    </section>
  );
}
