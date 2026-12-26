"use client";

import { Children, ReactNode, TransitionEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

type Props = { children: ReactNode; label: string; interval?: number; className?: string };

export default function HorizontalLoopCarousel({ children, label, interval = 6500, className = "" }: Props) {
  const slides = useMemo(() => Children.toArray(children), [children]);
  const [position, setPosition] = useState(1);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [height, setHeight] = useState<number>();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [transitioning, setTransitioning] = useState(true);
  const activeRef = useRef<HTMLDivElement | null>(null);\n  const touchStartX = useRef<number | null>(null);
  const count = slides.length;
  const canSlide = count > 1;
  const current = count ? (position === 0 ? count - 1 : position === count + 1 ? 0 : position - 1) : 0;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const node = activeRef.current;
    if (!node) return;
    const measure = () => setHeight(node.getBoundingClientRect().height);
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }
  }, [current, count, slides]);

  useEffect(() => {
    if (!canSlide || paused || hovered || focused || reducedMotion) return;
    const timer = window.setInterval(() => setPosition(value => value + 1), interval);
    return () => window.clearInterval(timer);
  }, [canSlide, paused, hovered, focused, reducedMotion, interval]);

  const move = (direction: number) => {
    if (!canSlide) return;
    setTransitioning(true);
    setPosition(value => value + direction);
  };

  const finishTransition = () => {
    if (position !== 0 && position !== count + 1) return;
    setTransitioning(false);
    setPosition(position === 0 ? count : 1);
    requestAnimationFrame(() => requestAnimationFrame(() => setTransitioning(true)));
  };

  if (!count) return null;
  const trackSlides = canSlide ? [slides[count - 1], ...slides, slides[0]] : slides;

  return (
    <div
      className={`horizontal-loop ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div className="horizontal-loop-viewport" style={{ height: height ? `${height}px` : undefined }} aria-label={label}>
        <div
          className="horizontal-loop-track"
          style={{
            transform: `translate3d(-${(canSlide ? position : 0) * 100}%, 0, 0)`,
            transition: transitioning && !reducedMotion ? "transform 720ms cubic-bezier(.22,.78,.2,1)" : "none",
          }}
          onTransitionEnd={finishTransition}
        >
          {trackSlides.map((slide, index) => {
            const isClone = canSlide && (index === 0 || index === trackSlides.length - 1);
            const slideIndex = canSlide ? index - 1 : index;
            const isActive = !isClone && slideIndex === current;
            return (
              <div
                className={`horizontal-loop-slide${isActive ? " is-active" : ""}`}
                key={isClone ? `clone-${index}` : slideIndex}
                ref={isActive ? activeRef : undefined}
                aria-hidden={!isActive}
                inert={!isActive}
              >
                {slide}
              </div>
            );
          })}
        </div>
      </div>
      {canSlide && (
        <div className="horizontal-loop-controls">
          <div className="horizontal-loop-dots" aria-label={`Slide ${current + 1} of ${count}`}>
            {slides.map((_, index) => (
              <button
                key={index}
                type="button"
                className={index === current ? "active" : ""}
                aria-label={`Show ${label} ${index + 1}`}
                aria-current={index === current ? "true" : undefined}
                onClick={() => { setTransitioning(true); setPosition(index + 1); }}
              />
            ))}
          </div>
          <div className="horizontal-loop-actions">
            <span>{String(current + 1).padStart(2, "0")} <i>/</i> {String(count).padStart(2, "0")}</span>
            <button type="button" aria-label="Previous slide" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Next slide" onClick={() => move(1)}><ChevronRight size={16} /></button>
            <button type="button" aria-label={paused ? "Resume automatic slides" : "Pause automatic slides"} onClick={() => setPaused(value => !value)}>
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
