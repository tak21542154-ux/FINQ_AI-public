/**
 * Skeleton.tsx — Skeleton loading placeholders
 * Usage:
 * <Skeleton count={3} className="skeleton-text" />
 * <Skeleton circle size={40} />
 * <Skeleton width={200} height={100} />
 */

import React from "react";

interface SkeletonProps {
  count?: number;
  circle?: boolean;
  width?: string | number;
  height?: string | number;
  className?: string;
  style?: React.CSSProperties;
}

export default function Skeleton({
  count = 1,
  circle = false,
  width,
  height,
  className = "",
  style = {}
}: SkeletonProps) {
  const baseClasses = "skeleton";
  const shapeClass = circle ? "skeleton-circle" : "";

  const combinedStyle: React.CSSProperties = {
    ...(width && { width: typeof width === "number" ? `${width}px` : width }),
    ...(height && { height: typeof height === "number" ? `${height}px` : height }),
    ...(circle && { borderRadius: "50%" }),
    ...style
  };

  const skeletons = Array.from({ length: count }, (_, i) => (
    <div
      key={i}
      className={`${baseClasses} ${shapeClass} ${className}`.trim()}
      style={combinedStyle}
      aria-hidden="true"
    />
  ));

  return <>{skeletons}</>;
}

// Convenience component for text lines
export function SkeletonText({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton skeleton-text" style={{ width: i === lines - 1 ? "75%" : "100%" }} />
      ))}
    </div>
  );
}

// Skeleton for cards
export function SkeletonCard() {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-3 mb-3">
        <Skeleton circle width={40} height={40} />
        <div className="flex-1">
          <SkeletonText lines={2} />
        </div>
      </div>
      <Skeleton height={8} className="mb-2" />
      <Skeleton height={8} width="60%" />
    </div>
  );
}
