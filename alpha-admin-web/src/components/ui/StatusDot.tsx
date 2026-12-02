/**
 * StatusDot.tsx — Status indicator dot component
 * Usage:
 * <StatusDot status="online" /> | <StatusDot status="degraded" /> | <StatusDot status="offline" />
 */

import React from "react";

export type Status = "online" | "degraded" | "offline" | "warning" | "busy";

interface StatusDotProps {
  status: Status;
  size?: "sm" | "md" | "lg";
  pulse?: boolean;
  className?: string;
}

const sizeClasses = {
  sm: "w-2 h-2",
  md: "w-3 h-3",
  lg: "w-4 h-4"
};

export default function StatusDot({ status, size = "md", pulse = true, className = "" }: StatusDotProps) {
  const statusClass = status === "online" ? "status-dot--online" :
                      status === "degraded" || status === "warning" ? "status-dot--degraded" :
                      "status-dot--offline";

  return (
    <span
      className={`status-dot ${sizeClasses[size]} ${statusClass} ${pulse ? "animate-pulse-soft" : ""} ${className}`.trim()}
      aria-label={`상태: ${status}`}
      role="status"
    />
  );
}
