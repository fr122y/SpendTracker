'use client'

import { signIn } from 'next-auth/react'
import { useState } from 'react'

import { registerUser } from '@/shared/api'
import { getSafeCallbackUrl } from '@/shared/lib/auth-redirect'
import { NETWORK_ERROR_MESSAGE } from '@/shared/lib/network-error'
import { isServerReachable } from '@/shared/lib/server-reachable'

import { PasswordInput } from './password-input'

interface RegisterFormProps {
  onSwitchToSignIn?: () => void
  callbackUrl?: string
}

export function RegisterForm({
  onSwitchToSignIn,
  callbackUrl = '/',
}: RegisterFormProps) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setError('')

    if (password !== confirmPassword) {
      setError('Пароли не совпадают')
      return
    }

    setIsSubmitting(true)

    let result: Awaited<ReturnType<typeof registerUser>>
    try {
      result = await registerUser({
        name,
        email,
        password,
      })
    } catch {
      setError(NETWORK_ERROR_MESSAGE)
      setIsSubmitting(false)
      return
    }

    if (!result.success) {
      setError(result.error)
      setIsSubmitting(false)
      return
    }

    // next-auth's signIn navigates to its error page instead of rejecting when
    // the server is unreachable, so check first.
    if (!(await isServerReachable())) {
      setError(NETWORK_ERROR_MESSAGE)
      setIsSubmitting(false)
      return
    }

    let signInResult: Awaited<ReturnType<typeof signIn>>
    try {
      signInResult = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })
    } catch {
      setError(NETWORK_ERROR_MESSAGE)
      setIsSubmitting(false)
      return
    }

    if (signInResult?.error) {
      setError('Аккаунт создан, но войти не удалось. Войдите вручную.')
      setIsSubmitting(false)
      return
    }

    // A full page load, so no client state of a previous user survives in
    // the tab; replace, so browser Back does not return to /login. The
    // target is sanitised here because the sink is a raw browser navigation.
    window.location.replace(getSafeCallbackUrl(callbackUrl))
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input
        type="text"
        placeholder="Имя"
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
        className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
      />

      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
        className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
      />

      <PasswordInput
        placeholder="Пароль"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        showLabel="Показать пароль"
        hideLabel="Скрыть пароль"
      />

      <PasswordInput
        placeholder="Подтвердите пароль"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        showLabel="Показать подтверждение пароля"
        hideLabel="Скрыть подтверждение пароля"
      />

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? 'Регистрация...' : 'Зарегистрироваться'}
      </button>

      {onSwitchToSignIn ? (
        <p className="text-center text-sm text-zinc-400">
          Уже есть аккаунт?{' '}
          <button
            type="button"
            onClick={onSwitchToSignIn}
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-emerald-400 transition-colors hover:text-emerald-300 wide:min-h-0 wide:min-w-0"
          >
            Войти
          </button>
        </p>
      ) : null}
    </form>
  )
}
