import { ROLE_CAPABILITIES } from '../../types'
import { useCurrentUser } from '../../hooks/useCurrentUser'

export const DashboardPage = () => {
  const { profile } = useCurrentUser()
  const capabilities = profile ? ROLE_CAPABILITIES[profile.role] : []

  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold text-slate-100">Phase 1 Dashboard</h2>
      <p className="text-slate-300">
        Foundation is active. Inventory, agenda, and service workflows are scaffolded as
        placeholders and will be implemented in later phases.
      </p>
      <div className="rounded border border-slate-800 bg-slate-900 p-4">
        <p className="mb-2 text-sm text-slate-400">Role capabilities matrix (current role)</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200">
          {capabilities.map((capability) => (
            <li key={capability}>{capability}</li>
          ))}
        </ul>
      </div>
    </section>
  )
}
