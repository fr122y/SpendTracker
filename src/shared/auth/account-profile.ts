import 'server-only'

import { eq } from 'drizzle-orm'

import { db, users } from '@/shared/db'

export interface AccountProfile {
  id: string
  name: string | null
  email: string | null
  provider: string
  hasPassword: boolean
}

/** Every account signs in by email and password; a missing hash is unexpected. */
function formatProvider(hasPassword: boolean) {
  return hasPassword ? 'Email и пароль' : 'Неизвестно'
}

export async function getAccountProfile(
  userId: string
): Promise<AccountProfile | null> {
  const [profile] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      password: users.password,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!profile) {
    return null
  }

  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    provider: formatProvider(Boolean(profile.password)),
    hasPassword: Boolean(profile.password),
  }
}
