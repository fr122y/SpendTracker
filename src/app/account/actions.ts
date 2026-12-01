'use server'

import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import {
  auth,
  authFresh,
  keepCurrentSessionAfterVersionBump,
  nextSessionVersion,
  revokeCurrentSession,
  signOut,
  unstable_update,
} from '@/shared/auth'
import { db, users } from '@/shared/db'
import { accountNameSchema, accountPasswordSchema } from '@/shared/lib'

export type AccountActionResult =
  | { success: true }
  | { success: false; error: string }

const GENERIC_ERROR = 'Не удалось сохранить изменения. Попробуйте ещё раз.'
const UNAUTHORIZED_ERROR = 'Сессия истекла. Войдите снова.'

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Введите текущий пароль'),
    newPassword: accountPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Новые пароли не совпадают',
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'Новый пароль должен отличаться от текущего',
  })

export type SignOutResult = { ok: true } | { ok: false; error: string }

const SIGN_OUT_ERROR = 'Не удалось выйти — попробуйте ещё раз'

/**
 * Ends this browser's session on the server first (with one retry), then
 * clears the cookie. If the revocation is not recorded, the cookie stays and
 * the user stays signed in with an error. Other devices stay signed in. The
 * client does a full page load of /login after `{ ok: true }`.
 */
export async function signOutCurrentUser(): Promise<SignOutResult> {
  try {
    await revokeCurrentSession()
  } catch (error) {
    console.error('[account] sign-out failed', error)
    return { ok: false, error: SIGN_OUT_ERROR }
  }

  try {
    await signOut({ redirect: false })
  } catch (error) {
    // The token is already dead on the server; the client reloads /login.
    console.error('[account] clearing the session cookie failed', error)
  }
  return { ok: true }
}

/**
 * The same sign-out for a form submitted before hydration (native POST):
 * the server redirects to /login, or back to /account with the error shown.
 */
export async function signOutCurrentUserFallback(): Promise<void> {
  const result = await signOutCurrentUser()
  redirect(result.ok ? '/login' : '/account?signOutFailed=1')
}

export async function updateAccountName(formData: {
  name: string
}): Promise<AccountActionResult> {
  const session = await auth()
  const userId = session?.user?.id

  if (!userId) {
    return { success: false, error: UNAUTHORIZED_ERROR }
  }

  const parsed = accountNameSchema.safeParse(formData?.name ?? '')

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  try {
    await db
      .update(users)
      .set({ name: parsed.data })
      .where(eq(users.id, userId))
  } catch {
    return { success: false, error: GENERIC_ERROR }
  }

  try {
    await unstable_update({ user: { name: parsed.data } })
  } catch {
    // The database is the source of truth; a stale JWT name is not fatal.
  }

  revalidatePath('/account')
  revalidatePath('/')

  return { success: true }
}

export async function changeAccountPassword(formData: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}): Promise<AccountActionResult> {
  const session = await authFresh()
  const userId = session?.user?.id

  if (!userId) {
    return { success: false, error: UNAUTHORIZED_ERROR }
  }

  const parsed = changePasswordSchema.safeParse(formData)

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { currentPassword, newPassword } = parsed.data

  try {
    const [user] = await db
      .select({ password: users.password })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user?.password) {
      return {
        success: false,
        error: 'Для этого аккаунта вход по паролю не настроен',
      }
    }

    const isValid = await bcrypt.compare(currentPassword, user.password)

    if (!isValid) {
      return { success: false, error: 'Текущий пароль указан неверно' }
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12)

    // The version bump ends every other session of the user.
    await db
      .update(users)
      .set({ password: hashedPassword, sessionVersion: nextSessionVersion() })
      .where(eq(users.id, userId))
  } catch {
    return { success: false, error: GENERIC_ERROR }
  }

  try {
    await keepCurrentSessionAfterVersionBump(userId)
  } catch {
    // The password is changed; this browser will be asked to sign in again.
  }

  return { success: true }
}
