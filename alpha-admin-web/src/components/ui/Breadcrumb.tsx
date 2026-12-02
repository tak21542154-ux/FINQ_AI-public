/**
 * Breadcrumb.tsx — Breadcrumb navigation component
 * Usage:
 * <Breadcrumb items={[
 *   { label: "대시보드", href: "/admin" },
 *   { label: "회원관리", href: "/admin/members" },
 *   { label: "회원목록", active: true }
 * ]} />
 */

import React from "react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  active?: boolean;
  icon?: React.ReactNode;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
  separator?: React.ReactNode;
}

export default function Breadcrumb({ items, className = "", separator = <span className="text-[#666]">/</span> }: BreadcrumbProps) {
  if (!items.length) return null;

  return (
    <nav aria-label="Breadcrumb" className={`breadcrumb ${className}`.trim()}>
      {items.map((item, index) => (
        <React.Fragment key={index}>
          {index > 0 && <span className="breadcrumb-separator">{separator}</span>}
          {item.href && !item.active ? (
            <a href={item.href} className="breadcrumb-item" aria-current={item.active ? "page" : undefined}>
              {item.icon && <span className="mr-1">{item.icon}</span>}
              {item.label}
            </a>
          ) : (
            <span className={`breadcrumb-item ${item.active ? "active" : ""}`} aria-current={item.active ? "page" : undefined}>
              {item.icon && <span className="mr-1">{item.icon}</span>}
              {item.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
