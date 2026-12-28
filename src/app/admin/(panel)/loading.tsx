export default function AdminLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading admin view">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="skeleton h-7 w-56" />
          <div className="skeleton h-4 w-72" />
        </div>
        <div className="skeleton h-9 w-28" />
      </div>
      <div className="surface-card divide-y divide-[var(--border)]" style={{ borderColor: "var(--border)" }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 p-4">
            <div className="flex-1 space-y-2">
              <div className="flex gap-2">
                <div className="skeleton h-5 w-16 rounded-full" />
                <div className="skeleton h-5 w-24 rounded-full" />
              </div>
              <div className="skeleton h-4 w-1/2" />
            </div>
            <div className="skeleton h-8 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
