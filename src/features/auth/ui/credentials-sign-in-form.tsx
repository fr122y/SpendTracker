'use client'

import Link from 'next/link'
import { signIn } from 'next-auth/react'
import { useEffect, useState } from 'react'

import { SIGN_IN_RATE_LIMITED_CODE } from '@/shared/auth/sign-in-errors'
import { getSafeCallbackUrl } from '@/shared/lib/auth-redirect'
import { NETWORK_ERROR_MESSAGE } from '@/shared/lib/network-error'
import { isServerReachable } from '@/shared/lib/server-reachable'

import { PasswordInput } from './password-input'

const WRONG_CREDENTIALS_MESSAGE = 'Неверный email или пароль'
const RATE_LIMITED_MESSAGE = 'Слишком много попыток. Попробуйте через 15 минут.'
const SIGN_IN_FAILED_MESSAGE = 'Не удалось войти. Попробуйте позже.'

interface CredentialsSignInFormProps {
  onSwitchToRegister?: () => void
  callbackUrl?: string
}

function signInErrorMessage(error: string, code: string | undefined): string {
  if (code === SIGN_IN_RATE_LIMITED_CODE) return RATE_LIMITED_MESSAGE
  // Auth.js reports a rejected password as CredentialsSignin; anything else
  // (a thrown error in authorize, a misconfiguration) is a server failure.
  if (error === 'CredentialsSignin') return WRONG_CREDENTIALS_MESSAGE
  return SIGN_IN_FAILED_MESSAGE
}

export function CredentialsSignInForm({
  onSwitchToRegister,
  callbackUrl = '/',
}: CredentialsSignInFormProps) {
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Until React hydrates the form, a click would submit it natively and put
  // the credentials into a URL; the button waits for hydration instead.
  const [isHydrated, setIsHydrated] = useState(false)
  useEffect(() => setIsHydrated(true), [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Read the fields, not React state: text typed into the server-rendered
    // form before hydration is in the DOM but never reached state.
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '')
    const password = String(fields.get('password') ?? '')

    setError('')
    setIsSubmitting(true)

    // next-auth's signIn navigates to its error page instead of rejecting when
    // the server is unreachable, so check first.
    if (!(await isServerReachable())) {
      setError(NETWORK_ERROR_MESSAGE)
      setIsSubmitting(false)
      return
    }

    // The target is sanitised here because the final sink is a raw browser
    // navigation. It is also passed to signIn: without it next-auth uses the
    // current URL, and on /login?error=… returns that stale error parameter
    // as result.error even after a correct password.
    const safeCallbackUrl = getSafeCallbackUrl(callbackUrl)

    let result: Awaited<ReturnType<typeof signIn>>
    try {
      result = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl: safeCallbackUrl,
      })
    } catch {
      setError(NETWORK_ERROR_MESSAGE)
      setIsSubmitting(false)
      return
    }

    if (result?.error) {
      setError(signInErrorMessage(result.error, result.code))
      setIsSubmitting(false)
      return
    }

    // A full page load, so no client state of a previous user survives in
    // the tab; replace, so browser Back does not return to /login.
    window.location.replace(safeCallbackUrl)
  }

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-4">
      <input
        type="email"
        name="email"
        placeholder="Email"
        required
        className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm text-zinc-200 placeholder-zinc-500 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
      />

      <PasswordInput
        placeholder="Пароль"
        name="password"
        showLabel="Показать пароль"
        hideLabel="Скрыть пароль"
      />

      <div className="text-right">
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center text-sm text-emerald-400 transition-colors hover:text-emerald-300 wide:min-h-0"
        >
          Забыли пароль?
        </Link>
      </div>

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <button
        type="submit"
        disabled={!isHydrated || isSubmitting}
        className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? 'Вход...' : 'Войти'}
      </button>

      {onSwitchToRegister ? (
        <p className="text-center text-sm text-zinc-400">
          Нет аккаунта?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="inline-flex min-h-11 min-w-11 items-center justify-center text-emerald-400 transition-colors hover:text-emerald-300 wide:min-h-0 wide:min-w-0"
          >
            Зарегистрироваться
          </button>
        </p>
      ) : null}
    </form>
  )
}
