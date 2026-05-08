import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { requestPasswordReset } from '../../lib/auth'

const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

type ForgotPasswordForm = z.infer<typeof forgotPasswordSchema>

export const ForgotPasswordPage = () => {
  const [authError, setAuthError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const form = useForm<ForgotPasswordForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: '',
    },
  })

  const onSubmit = async (values: ForgotPasswordForm) => {
    setAuthError(null)
    setFeedback(null)
    setIsSubmitting(true)
    try {
      await requestPasswordReset(values.email)
      setFeedback('Enlace de recuperación enviado. Revisa tu bandeja y carpeta de spam.')
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'No se pudo enviar el correo de recuperación')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-semibold text-white">Olvidé mi contraseña</h1>
      <p className="mt-2 text-sm text-slate-300">
        Ingresa el correo de tu cuenta y te enviaremos un enlace para restablecer la contraseña.
      </p>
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
        {authError ? <p className="text-sm text-red-400">{authError}</p> : null}
        {feedback ? <p className="text-sm text-emerald-400">{feedback}</p> : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Enviando...' : 'Enviar enlace de recuperación'}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-300">
        Volver a{' '}
        <Link className="text-indigo-400 hover:text-indigo-300" to="/login">
          iniciar sesión
        </Link>
      </p>
    </main>
  )
}
