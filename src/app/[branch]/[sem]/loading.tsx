export default function StudentLoading() {
  return (
    <div role="status" className="space-y-6" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2 border-b pb-5" style={{ borderColor: "var(--border)" }}>
        <div className="skeleton h-3.5 w-44" />
        <div className="skeleton h-8 w-64" />
        <div className="skeleton h-4 w-40" />
      </div>
      <div className="grid gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="surface-card space-y-3 p-5">
            <div className="flex gap-2">
              <div className="skeleton h-5 w-20 rounded-full" />
              <div className="skeleton h-5 w-24 rounded-full" />
            </div>
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  );
}
