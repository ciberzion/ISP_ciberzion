import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { registerPublicUser } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { PUBLIC_REGISTER_ROLES, type PublicRegisterRole } from '../../types'
import { fetchOffices, type Office } from '../../lib/offices'

const registerSchema = z
  .object({
    fullName: z.string().min(3),
    email: z.string().email(),
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
    role: z.enum(PUBLIC_REGISTER_ROLES),
    officeId: z.string().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })
  .superRefine((data, ctx) => {
    if (data.role === 'technician' && !data.officeId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['officeId'],
        message: 'Selecciona una oficina para técnico',
      })
    }
  })

type RegisterForm = z.infer<typeof registerSchema>

export const RegisterPage = () => {
  const { session, isLoading } = useCurrentUser()
  const [feedback, setFeedback] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [registerSuccess, setRegisterSuccess] = useState(false)
  const [offices, setOffices] = useState<Office[]>([])
  const [officesError, setOfficesError] = useState<string | null>(null)

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: 'user',
      officeId: '',
    },
  })
  const selectedRole = form.watch('role')

  useEffect(() => {
    const loadOffices = async () => {
      try {
        setOfficesError(null)
        const officeList = await fetchOffices()
        setOffices(officeList.filter((office) => office.is_active))
      } catch {
        setOffices([])
        setOfficesError('No se pudieron cargar las oficinas. Intenta nuevamente en unos segundos.')
      }
    }
    void loadOffices()
  }, [])

  if (!isLoading && session) {
    return <Navigate to="/login" replace />
  }

  if (registerSuccess) {
    return <Navigate to="/login" replace />
  }

  const onSubmit = async (values: RegisterForm) => {
    setFeedback(null)
    setAuthError(null)
    setIsSubmitting(true)
    try {
      await registerPublicUser({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        role: values.role as PublicRegisterRole,
        officeId: values.role === 'technician' ? values.officeId : undefined,
      })
      setFeedback('Cuenta creada correctamente. Redirigiendo al inicio de sesión...')
      setRegisterSuccess(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo registrar la cuenta'
      setAuthError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-semibold text-white">Registro</h1>
      <p className="mt-2 text-sm text-slate-300">
        El registro público está limitado a perfiles operativos.
      </p>
      <form
        className="mt-8 space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <label className="block space-y-1 text-sm">
          <span>Nombre completo</span>
          <input
            type="text"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('fullName')}
          />
        </label>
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
        <label className="block space-y-1 text-sm">
          <span>Confirmar contraseña</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('confirmPassword')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Tipo de cuenta</span>
          <select
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('role')}
          >
            <option value="technician">Técnico</option>
            <option value="user">Usuario (solo agenda)</option>
          </select>
        </label>
        {selectedRole === 'technician' ? (
          <label className="block space-y-1 text-sm">
            <span>Oficina</span>
            <select
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('officeId')}
            >
              <option value="">Selecciona una oficina</option>
              {offices.map((office) => (
                <option key={office.id} value={office.id}>
                  {office.code} - {office.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {selectedRole === 'technician' && offices.length === 0 && !officesError ? (
          <p className="text-xs text-amber-300">No hay oficinas activas disponibles.</p>
        ) : null}
        {officesError ? <p className="text-xs text-red-400">{officesError}</p> : null}
        {form.formState.errors.officeId ? (
          <p className="text-sm text-red-400">{form.formState.errors.officeId.message}</p>
        ) : null}
        <p className="text-xs text-slate-400">
          Los roles <span className="font-semibold">Superusuario</span>,{' '}
          <span className="font-semibold">Administrador</span> y{' '}
          <span className="font-semibold">Supervisor</span> se asignan únicamente desde
          Gestión de usuarios.
        </p>
        {authError ? <p className="text-sm text-red-400">{authError}</p> : null}
        {feedback ? <p className="text-sm text-emerald-400">{feedback}</p> : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Creando cuenta...' : 'Registrar'}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-300">
        ¿Ya tienes una cuenta?{' '}
        <Link className="text-indigo-400 hover:text-indigo-300" to="/login">
          Iniciar sesión
        </Link>
      </p>
    </main>
  )
}
