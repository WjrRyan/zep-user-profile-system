import type { ReactNode } from "react";

export type StatusBadgeTone =
  | "neutral"
  | "verified"
  | "risk"
  | "confirm"
  | "hypothetical";

interface StatusBadgeProps {
  children: ReactNode;
  tone?: StatusBadgeTone;
  className?: string;
}

export function StatusBadge({
  children,
  tone = "neutral",
  className = "",
}: StatusBadgeProps) {
  return (
    <span
      className={["status-badge", `status-badge--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
      data-tone={tone}
    >
      <span className="status-badge__mark" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}
