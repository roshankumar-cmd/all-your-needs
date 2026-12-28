"use client";

import { useEffect, useState } from "react";

/**
 * Private browser-local completion toggle stored in localStorage.
 * Lets students check off homework and assignments without needing a login.
 */
export function LocalCheck({
  storageKey,
  label,
}: {
  storageKey: string;
  label: string;
}) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    try {
      setChecked(localStorage.getItem(storageKey) === "1");
    } catch {
      // Ignore storage access errors in private browsing modes.
    }
  }, [storageKey]);

  const handleChange = (next: boolean) => {
    setChecked(next);
    try {
      if (next) localStorage.setItem(storageKey, "1");
      else localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <label className="inline-flex min-h-[28px] cursor-pointer items-center gap-2 py-1 text-xs font-medium select-none" style={{ color: checked ? "var(--status-success)" : "var(--fg-muted)" }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => handleChange(e.target.checked)}
        className="h-4 w-4 rounded"
      />
      <span>{checked ? "Done (saved on device)" : label}</span>
    </label>
  );
}

