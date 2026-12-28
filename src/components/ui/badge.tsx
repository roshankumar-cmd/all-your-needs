import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "accent" | "success" | "warn" | "danger";

const BADGE_STYLES: Record<BadgeTone, React.CSSProperties> = {
  neutral: {
    backgroundColor: "var(--surface-muted)",
    color: "var(--fg-muted)",
    borderColor: "var(--border)",
  },
  accent: {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent)",
    borderColor: "var(--accent-border)",
  },
  success: {
    backgroundColor: "var(--status-success-bg)",
    color: "var(--status-success)",
    borderColor: "color-mix(in srgb, var(--status-success) 25%, transparent)",
  },
  warn: {
    backgroundColor: "var(--status-warn-bg)",
    color: "var(--status-warn)",
    borderColor: "color-mix(in srgb, var(--status-warn) 28%, transparent)",
  },
  danger: {
    backgroundColor: "var(--status-danger-bg)",
    color: "var(--status-danger)",
    borderColor: "color-mix(in srgb, var(--status-danger) 28%, transparent)",
  },
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium",
        className
      )}
      style={BADGE_STYLES[tone]}
    >
      {typeof children === "string" ? (
        <span className="min-w-0 truncate">{children}</span>
      ) : (
        children
      )}
    </span>
  );
}
