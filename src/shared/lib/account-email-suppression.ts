import 'server-only'

import { eq } from 'drizzle-orm'

import { accountEmailSuppressions, db } from '@/shared/db'

export type AccountEmailSuppressionReason =
  | 'bounced'
  | 'complained'
  | 'suppressed'

type SuppressionTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]

export type SuppressAccountEmailRecipientInput = {
  email: string
  reason: AccountEmailSuppressionReason
  source: string
  providerMessageId?: string
  now?: Date
}

export function normalizeAccountEmailRecipient(email: string): string {
  return email.trim().toLowerCase()
}

export async function isAccountEmailSuppressed(
  email: string
): Promise<boolean> {
  const normalizedEmail = normalizeAccountEmailRecipient(email)

  if (!normalizedEmail) {
    return false
  }

  const rows = await db
    .select({ email: accountEmailSuppressions.email })
    .from(accountEmailSuppressions)
    .where(eq(accountEmailSuppressions.email, normalizedEmail))
    .limit(1)

  return rows.length > 0
}

/**
 * Pass `executor` to write inside the caller's transaction; without it the
 * write runs on its own.
 */
export async function suppressAccountEmailRecipient(
  input: SuppressAccountEmailRecipientInput,
  executor: typeof db | SuppressionTransaction = db
): Promise<void> {
  const now = input.now ?? new Date()
  const email = normalizeAccountEmailRecipient(input.email)

  if (!email) {
    return
  }

  await executor
    .insert(accountEmailSuppressions)
    .values({
      email,
      reason: input.reason,
      source: input.source,
      providerMessageId: input.providerMessageId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: accountEmailSuppressions.email,
      set: {
        reason: input.reason,
        source: input.source,
        providerMessageId: input.providerMessageId ?? null,
        updatedAt: now,
      },
    })
}
