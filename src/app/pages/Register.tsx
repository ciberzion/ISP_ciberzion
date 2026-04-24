import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { registerPublicUser } from '../../lib/auth'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { PUBLIC_REGISTER_ROLES, type PublicRegisterRole } from '../../types'

const registerSchema = z
  .object({
    fullName: z.string().min(3),
    email: z.string().email(),
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
    role: z.enum(PUBLIC_REGISTER_ROLES),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

type RegisterForm = z.infer<typeof registerSchema>

export const RegisterPage = () => {
  const { session, isLoading } = useCurrentUser()
  const [feedback, setFeedback] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [registerSuccess, setRegisterSuccess] = useState(false)

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: 'user',
    },
  })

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
      })
      setFeedback('Account created successfully! Redirecting to login...')
      setRegisterSuccess(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to register'
      setAuthError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6">
      <h1 className="text-3xl font-semibold text-white">Register</h1>
      <p className="mt-2 text-sm text-slate-300">
        Public sign-up is restricted to technician and normal user.
      </p>
      <form
        className="mt-8 space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <label className="block space-y-1 text-sm">
          <span>Full name</span>
          <input
            type="text"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('fullName')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Email</span>
          <input
            type="email"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('email')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Password</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('password')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Confirm password</span>
          <input
            type="password"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('confirmPassword')}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Account type</span>
          <select
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            {...form.register('role')}
          >
            <option value="technician">Technician</option>
            <option value="user">Normal User</option>
          </select>
        </label>
        {authError ? <p className="text-sm text-red-400">{authError}</p> : null}
        {feedback ? <p className="text-sm text-emerald-400">{feedback}</p> : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {isSubmitting ? 'Creating account...' : 'Register'}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-300">
        Already have an account?{' '}
        <Link className="text-indigo-400 hover:text-indigo-300" to="/login">
          Login
        </Link>
      </p>
    </main>
  )
}
