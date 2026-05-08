import { useEffect, useState } from 'react'

interface PaginationProps {
  page: number
  totalItems: number
  pageSize: number
  onPageChange: (page: number) => void
}

export const Pagination = ({
  page,
  totalItems,
  pageSize,
  onPageChange,
}: PaginationProps) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const [targetPage, setTargetPage] = useState(String(page))

  useEffect(() => {
    setTargetPage(String(page))
  }, [page])

  if (totalItems <= pageSize) return null

  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, totalItems)
  const goToTargetPage = () => {
    const parsed = Number(targetPage)
    if (!Number.isFinite(parsed)) return
    const safePage = Math.min(totalPages, Math.max(1, Math.trunc(parsed)))
    onPageChange(safePage)
    setTargetPage(String(safePage))
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
      <p className="text-xs text-slate-400">
        Mostrando {start}-{end} de {totalItems}
      </p>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Anterior
        </button>
        <span className="text-xs text-slate-400">
          {page} / {totalPages}
        </span>
        <button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Siguiente
        </button>
        <div className="ml-1 flex items-center gap-1">
          <input
            type="number"
            min={1}
            max={totalPages}
            value={targetPage}
            onChange={(e) => setTargetPage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                goToTargetPage()
              }
            }}
            className="w-16 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            aria-label="Página"
          />
          <button
            onClick={goToTargetPage}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            Ir
          </button>
        </div>
      </div>
    </div>
  )
}
