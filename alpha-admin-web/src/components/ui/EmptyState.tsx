/**
 * EmptyState.tsx — Empty state display component
 * Usage:
 * <EmptyState
 *   icon="📭"
 *   title="데이터가 없습니다"
 *   description="현재 표시할 데이터가 없습니다. 새로운 데이터를 생성해보세요."
 *   action={<button className="btn btn-primary">생성하기</button>}
 * />
 */

import React from "react";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export default function EmptyState({
  icon = "📭",
  title,
  description,
  action,
  className = ""
}: EmptyStateProps) {
  return (
    <div className={`empty-state ${className}`.trim()}>
      <div className="empty-state-icon">{icon}</div>
      <div className="empty-state-title">{title}</div>
      {description && <div className="empty-state-description">{description}</div>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}
