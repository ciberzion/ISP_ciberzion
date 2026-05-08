import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { updateMyPassword } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
    confirmPassword: z.string().min(8, 'La confirmación debe tener al menos 8 caracteres'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })

type ResetPasswordForm = z.infer<typeof resetPasswordSchema>

export const ResetPasswordPage = () => {
  const { session, isLoading } = useCurrentUser()
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [didReset, setDidReset] = useState(false)

  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  })

  if (!isLoading && !session) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
        <h1 className="text-3xl font-semibold text-white">Restablecer contraseña</h1>
        <p className="mt-2 text-sm text-slate-300">
          Abre esta página desde el enlace enviado a tu correo.
        </p>
        <p className="mt-4 text-sm text-slate-300">
          ¿Necesitas un nuevo enlace?{' '}
          <Link className="text-indigo-400 hover:text-indigo-300" to="/forgot-password">
            Solicitar restablecimiento
          </Link>
        </p>
      </main>
    )
  }

  if (didReset) {
    return <Navigate to="/login" replace />
  }

  const onSubmit = async (values: ResetPasswordForm) => {
    setAuthError(null)
    setIsSubmitting(true)
    try {
      await updateMyPassword(values.password)
      setDidReset(true)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'No se pudo restablecer la contraseña')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-semibold text-white">Crear nueva contraseña</h1>
      <p className="mt-2 text-sm text-slate-300">Elige una nueva contraseña para tu cuenta.</p>
      <form
        className="mt-8 space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <label className="block space-y-1 text-sm">
          <span>Nueva contraseña</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('password')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Confirmar nueva contraseña</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('confirmPassword')}
          />
        </label>
        {authError ? <p className="text-sm text-red-400">{authError}</p> : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Guardando...' : 'Restablecer contraseña'}
        </button>
      </form>
    </main>
  )
}
