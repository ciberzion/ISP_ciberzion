import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { signInWithPassword } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

type LoginForm = z.infer<typeof loginSchema>

export const LoginPage = () => {
  const { session, isLoading } = useCurrentUser()
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  if (!isLoading && session) {
    return <Navigate to="/dashboard" replace />
  }

  const onSubmit = async (values: LoginForm) => {
    setAuthError(null)
    setIsSubmitting(true)
    try {
      await signInWithPassword(values.email, values.password)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo iniciar sesión'
      setAuthError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-semibold text-white">Iniciar sesión</h1>
      <p className="mt-2 text-sm text-slate-300">Solo correo y contraseña (regla de Fase 1).</p>
      <form
        className="mt-8 space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <label className="block space-y-1 text-sm">
          <span>Correo</span>
          <input
            type="email"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('email')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Contraseña</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('password')}
          />
        </label>
        {authError ? <p className="text-sm text-red-400">{authError}</p> : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Iniciando sesión...' : 'Entrar'}
        </button>
      </form>
      <p className="mt-3 text-sm text-slate-300">
        <Link className="text-indigo-400 hover:text-indigo-300" to="/forgot-password">
          ¿Olvidaste tu contraseña?
        </Link>
      </p>
      <p className="mt-4 text-sm text-slate-300">
        ¿Necesitas una cuenta?{' '}
        <Link className="text-indigo-400 hover:text-indigo-300" to="/register">
          Crear cuenta
        </Link>
      </p>
    </main>
  )
}
