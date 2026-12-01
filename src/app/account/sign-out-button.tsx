'use client'

import { useRef, useState } from 'react'

import { clearPersistedFormDrafts } from '@/shared/lib/hooks/use-form-draft'
import { NETWORK_ERROR_MESSAGE } from '@/shared/lib/network-error'
import { markLeavingForLogin } from '@/shared/lib/session-expiry'
import { Button } from '@/shared/ui'

import { signOutCurrentUser, signOutCurrentUserFallback } from './actions'

// Same text as the action's error; shown when the pre-hydration fallback
// came back to /account.
const SIGN_OUT_FAILED_MESSAGE = 'Не удалось выйти — попробуйте ещё раз'

interface SignOutButtonProps {
  /** The pre-hydration sign-out failed and redirected back here. */
  failedBeforeHydration?: boolean
}

/**
 * Signs out after the server has ended the session, then loads /login as a
 * new page so nothing of this user stays in the tab's memory. Before
 * hydration the form posts to the server action, which redirects itself.
 */
export function SignOutButton({ failedBeforeHydration }: SignOutButtonProps) {
  const [error, setError] = useState(
    failedBeforeHydration ? SIGN_OUT_FAILED_MESSAGE : ''
  )
  const [isPending, setIsPending] = useState(false)
  // Two submits in one frame both see the old `isPending`.
  const pendingRef = useRef(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    // Hydrated: the client handler replaces the native fallback.
    event.preventDefault()
    if (pendingRef.current) return
    pendingRef.current = true
    setError('')
    setIsPending(true)

    let result: Awaited<ReturnType<typeof signOutCurrentUser>>
    try {
      result = await signOutCurrentUser()
    } catch {
      result = { ok: false, error: NETWORK_ERROR_MESSAGE }
    }

    if (!result.ok) {
      setError(result.error)
      setIsPending(false)
      pendingRef.current = false
      return
    }

    // The button stays disabled while the page is replaced. The user chose to
    // leave: no "Leave site?" prompt, which could cancel the reload.
    markLeavingForLogin()
    clearPersistedFormDrafts()
    window.location.assign('/login')
  }

  return (
    <form
      action={signOutCurrentUserFallback}
      onSubmit={handleSubmit}
      className="flex flex-col gap-2"
    >
      <Button type="submit" variant="danger" disabled={isPending}>
        Выйти
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      ) : null}
    </form>
  )
}
