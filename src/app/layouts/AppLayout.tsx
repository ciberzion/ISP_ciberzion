import { Outlet } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { Sidebar } from '../../components/layout/Sidebar'

export const AppLayout = () => {
  const { profile, session } = useCurrentUser()
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const touchStartX = useRef<number | null>(null)

  useEffect(() => {
    const shouldLock = isSidebarOpen
    document.body.style.overflow = shouldLock ? 'hidden' : ''
    document.documentElement.style.overflow = shouldLock ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
      document.documentElement.style.overflow = ''
    }
  }, [isSidebarOpen])

  return (
    <div
      className="notranslate min-h-screen bg-slate-950 lg:flex"
      translate="no"
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        const start = touchStartX.current
        const end = e.changedTouches[0]?.clientX ?? null
        if (start === null || end === null) return

        const delta = end - start
        // Mobile/tablet: horizontal swipes anywhere toggle sidebar
        if (!isSidebarOpen && delta > 70) setIsSidebarOpen(true)
        if (isSidebarOpen && delta < -70) setIsSidebarOpen(false)

        touchStartX.current = null
      }}
    >
      <Sidebar
        profile={profile}
        loginEmail={session?.user?.email ?? profile?.email}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />
      <main
        className="min-w-0 flex-1 bg-slate-950 p-3 sm:p-4 lg:p-6"
      >
        <div className="mb-4 flex items-center sm:mb-6">
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className={`rounded bg-slate-800 p-2 text-slate-100 hover:bg-slate-700 lg:hidden ${
              isSidebarOpen ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
            aria-label="Open navigation menu"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-5 w-5"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </div>
        <Outlet />
      </main>
    </div>
  )
}
