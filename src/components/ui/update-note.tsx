import { StickyNote } from "lucide-react";

export function UpdateNote({
  note,
  compact = false,
}: {
  note?: string | null;
  compact?: boolean;
}) {
  const text = note?.trim();
  if (!text) return null;

  return (
    <p
      className={`flex min-w-0 items-start gap-2 rounded-lg border text-xs leading-relaxed ${
        compact ? "mt-2 px-2.5 py-1.5" : "mt-3 px-3 py-2"
      }`}
      style={{
        backgroundColor: "var(--accent-soft)",
        borderColor: "var(--accent-border)",
        color: "var(--fg)",
      }}
    >
      <StickyNote
        className="mt-0.5 h-3.5 w-3.5 shrink-0"
        style={{ color: "var(--accent)" }}
      />
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
        <strong style={{ color: "var(--accent)" }}>Update note:</strong>{" "}
        {text}
      </span>
    </p>
  );
}
