export const PlaceholderPage = ({ title, phase }: { title: string; phase: string }) => {
  return (
    <section className="rounded border border-dashed border-slate-700 bg-slate-900/40 p-8">
      <h2 className="text-2xl font-semibold text-slate-100">{title}</h2>
      <p className="mt-2 text-slate-300">
        Placeholder wired in Phase 1. Full implementation is planned for {phase}.
      </p>
    </section>
  )
}
