/**
 * ScrollTop.tsx — Scroll to top button
 * Usage:
 * <ScrollTop />
 */

import React, { useState, useEffect } from "react";

interface ScrollTopProps {
  threshold?: number;
  className?: string;
}

export default function ScrollTop({ threshold = 300, className = "" }: ScrollTopProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setVisible(window.scrollY > threshold);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, [threshold]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <button
      className={`scroll-top ${visible ? "visible" : ""} ${className}`.trim()}
      onClick={scrollToTop}
      aria-label="맨 위로 스크롤"
      title="맨 위로"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m18 15-6-6-6 6" />
      </svg>
    </button>
  );
}
