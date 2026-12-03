'use server'

import { createHash, randomBytes } from 'crypto'

import bcrypt from 'bcryptjs'
import { and, eq, gt, isNull, lte } from 'drizzle-orm'
import { after } from 'next/server'
import { z } from 'zod'

import {
  auth,
  forgetUserSessionChecks,
  nextSessionVersion,
} from '@/shared/auth'
import { consumeRateLimit, RATE_LIMITS } from '@/shared/auth/rate-limit'
import { seedUserDefaults } from '@/shared/auth/seed-defaults'
import {
  db,
  emailVerificationTokens,
  passwordResetTokens,
  users,
} from '@/shared/db'
import { accountNameSchema, accountPasswordSchema } from '@/shared/lib'
import {
  EMAIL_VERIFICATION_TTL_HOURS,
  enqueueAccountEmail,
  PASSWORD_RESET_TTL_MINUTES,
  processAccountEmailOutbox,
} from '@/shared/lib/account-email-outbox'
import {
  createEmailVerificationEmail,
  createPasswordResetEmail,
} from '@/shared/lib/account-email-templates'

const registerSchema = z.object({
  name: accountNameSchema,
  email: z.string().email('Некорректный email').trim().toLowerCase(),
  password: accountPasswordSchema,
})

const passwordResetRequestSchema = z.object({
  email: z.string().email('Некорректный email').trim().toLowerCase(),
})

const passwordResetSchema = z.object({
  token: z.string().min(1),
  password: accountPasswordSchema,
})

const SUPERSEDED_LINK_MESSAGE = 'Ссылка устарела. Откройте самое свежее письмо'
const PASSWORD_RESET_SUCCESS_MESSAGE =
  'Если аккаунт с таким email существует, мы отправили ссылку для сброса пароля.'
const EMAIL_VERIFICATION_RESEND_MESSAGE =
  'Мы отправили письмо для подтверждения email.'

export type RegisterUserResult =
  | { success: true }
  | { success: false; error: string }

export type RequestPasswordResetResult =
  | { success: true; message: string }
  | { success: false; error: string }

export type ResetPasswordResult =
  | { success: true }
  | { success: false; error: string }

// 'superseded': a newer link of the same user replaced this one.
export type PasswordResetTokenStatus =
  | 'valid'
  | 'invalid'
  | 'expired'
  | 'used'
  | 'superseded'
export type EmailVerificationTokenStatus =
  | 'success'
  | 'invalid'
  | 'expired'
  | 'used'
  | 'superseded'

export type EmailVerificationStatus =
  | {
      requiresVerification: true
      email: string
    }
  | {
      requiresVerification: false
      email?: string
    }

export type ResendEmailVerificationResult =
  | { success: true; message: string }
  | { success: false; error: string }

// Drizzle wraps the driver error, so the Postgres code may sit in `cause`.
function getErrorCode(error: unknown): string | undefined {
  let current: unknown = error

  for (let depth = 0; depth <= 3; depth += 1) {
    if (!current || typeof current !== 'object') {
      return undefined
    }

    const { code, cause } = current as { code?: unknown; cause?: unknown }

    if (typeof code === 'string') {
      return code
    }

    current = cause
  }

  return undefined
}

function isRetriableDbError(error: unknown): boolean {
  const code = getErrorCode(error)
  return code === 'CONNECTION_CLOSED' || code === 'ECONNRESET'
}

function hashPasswordResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function hashEmailVerificationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function createPasswordResetToken(): string {
  return randomBytes(32).toString('base64url')
}

function createEmailVerificationToken(): string {
  return randomBytes(32).toString('base64url')
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000)
}

function scheduleAccountEmailOutboxProcessing(): void {
  after(async () => {
    try {
      await processAccountEmailOutbox({ limit: 5 })
    } catch (error) {
      console.error('Account email outbox processing failed', error)
    }
  })
}

function getAppOrigin(): string {
  const configuredOrigin = process.env.APP_ORIGIN?.trim()

  if (configuredOrigin) {
    return new URL(configuredOrigin).origin
  }

  if (process.env.NODE_ENV !== 'production') {
    return 'http://localhost:3000'
  }

  throw new Error('APP_ORIGIN is required to generate password reset URLs')
}

function createPasswordResetUrl(token: string): string {
  return `${getAppOrigin()}/reset-password/${encodeURIComponent(token)}`
}

function createEmailVerificationUrl(token: string): string {
  return `${getAppOrigin()}/verify-email/${encodeURIComponent(token)}`
}

async function issueEmailVerificationToken(input: {
  userId: string
  email: string
}) {
  const token = createEmailVerificationToken()
  const tokenHash = hashEmailVerificationToken(token)
  const now = new Date()
  const expiresAt = addHours(now, EMAIL_VERIFICATION_TTL_HOURS)
  const verifyUrl = createEmailVerificationUrl(token)
  const emailPayload = createEmailVerificationEmail({
    verifyUrl,
    expiresInHours: EMAIL_VERIFICATION_TTL_HOURS,
  })

  // The token and its email are saved together or not at all.
  await db.transaction(async (tx) => {
    await tx
      .update(emailVerificationTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailVerificationTokens.userId, input.userId),
          isNull(emailVerificationTokens.usedAt)
        )
      )

    await tx.insert(emailVerificationTokens).values({
      userId: input.userId,
      tokenHash,
      expiresAt,
    })

    await enqueueAccountEmail(
      {
        type: 'auth.verify_email',
        to: input.email,
        userId: input.userId,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        idempotencyKey: `auth.verify_email:${input.userId}:${tokenHash}`,
      },
      tx
    )
  })

  scheduleAccountEmailOutboxProcessing()
}

async function getPasswordResetRecord(token: string): Promise<
  | {
      id: string
      userId: string
      userEmail: string | null
      userPassword: string | null
      expiresAt: Date
      usedAt: Date | null
      createdAt: Date
    }
  | undefined
> {
  const tokenHash = hashPasswordResetToken(token)
  const [record] = await db
    .select({
      id: passwordResetTokens.id,
      userId: passwordResetTokens.userId,
      userEmail: users.email,
      userPassword: users.password,
      expiresAt: passwordResetTokens.expiresAt,
      usedAt: passwordResetTokens.usedAt,
      createdAt: passwordResetTokens.createdAt,
    })
    .from(passwordResetTokens)
    .innerJoin(users, eq(passwordResetTokens.userId, users.id))
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1)

  return record
}

// A used reset token is either consumed or replaced. Issuing a new token
// retires the older ones and is stamped with that same time, so this one was
// replaced only by a token created no later than it was retired. A token
// requested after the link was used for a reset does not count.
async function hasNewerPasswordResetToken(record: {
  userId: string
  createdAt: Date
  usedAt: Date
}): Promise<boolean> {
  const [newer] = await db
    .select({ id: passwordResetTokens.id })
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.userId, record.userId),
        gt(passwordResetTokens.createdAt, record.createdAt),
        lte(passwordResetTokens.createdAt, record.usedAt)
      )
    )
    .limit(1)

  return Boolean(newer)
}

async function getEmailVerificationRecord(token: string): Promise<
  | {
      id: string
      userId: string
      userEmail: string | null
      userPassword: string | null
      userEmailVerified: Date | null
      expiresAt: Date
      usedAt: Date | null
    }
  | undefined
> {
  const tokenHash = hashEmailVerificationToken(token)
  const [record] = await db
    .select({
      id: emailVerificationTokens.id,
      userId: emailVerificationTokens.userId,
      userEmail: users.email,
      userPassword: users.password,
      userEmailVerified: users.emailVerified,
      expiresAt: emailVerificationTokens.expiresAt,
      usedAt: emailVerificationTokens.usedAt,
    })
    .from(emailVerificationTokens)
    .innerJoin(users, eq(emailVerificationTokens.userId, users.id))
    .where(eq(emailVerificationTokens.tokenHash, tokenHash))
    .limit(1)

  return record
}

export async function registerUser(formData: {
  name: string
  email: string
  password: string
}): Promise<RegisterUserResult> {
  const parsed = registerSchema.safeParse(formData)

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { name, email, password } = parsed.data

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1)

      if (existing) {
        return {
          success: false,
          error: 'Пользователь с таким email уже существует',
        }
      }

      const hashedPassword = await bcrypt.hash(password, 12)
      const userId = crypto.randomUUID()

      await db.transaction(async (tx) => {
        await tx.insert(users).values({
          id: userId,
          name,
          email,
          password: hashedPassword,
        })

        await seedUserDefaults(tx, userId)
      })

      try {
        await issueEmailVerificationToken({ userId, email })
      } catch (error) {
        console.error('Email verification request failed', error)
      }

      return { success: true }
    } catch (error) {
      const code = getErrorCode(error)

      if (code === '23505') {
        return {
          success: false,
          error: 'Пользователь с таким email уже существует',
        }
      }

      if (attempt === 0 && isRetriableDbError(error)) {
        continue
      }

      console.error('Registration failed', error)
      return { success: false, error: 'Произошла ошибка. Попробуйте ещё раз' }
    }
  }

  return { success: false, error: 'Произошла ошибка. Попробуйте ещё раз' }
}

export async function getCurrentEmailVerificationStatus(): Promise<EmailVerificationStatus> {
  const session = await auth()
  const userId = session?.user?.id

  if (!userId) {
    return { requiresVerification: false }
  }

  const [user] = await db
    .select({
      email: users.email,
      password: users.password,
      emailVerified: users.emailVerified,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user?.email || !user.password || user.emailVerified) {
    return { requiresVerification: false, email: user?.email ?? undefined }
  }

  return { requiresVerification: true, email: user.email }
}

export async function resendEmailVerification(): Promise<ResendEmailVerificationResult> {
  const session = await auth()
  const userId = session?.user?.id

  if (!userId) {
    return { success: false, error: 'Войдите, чтобы подтвердить email' }
  }

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      password: users.password,
      emailVerified: users.emailVerified,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user?.email || !user.password) {
    return { success: false, error: 'Подтверждение email недоступно' }
  }

  if (user.emailVerified) {
    return { success: true, message: 'Email уже подтверждён.' }
  }

  try {
    const { allowed } = await consumeRateLimit(
      RATE_LIMITS.emailVerification,
      user.id
    )

    if (!allowed) {
      return { success: false, error: 'Слишком много писем. Попробуйте позже' }
    }

    await issueEmailVerificationToken({ userId: user.id, email: user.email })
    return { success: true, message: EMAIL_VERIFICATION_RESEND_MESSAGE }
  } catch (error) {
    console.error('Email verification resend failed', error)
    return {
      success: false,
      error: 'Не удалось отправить письмо. Попробуйте ещё раз',
    }
  }
}

export async function verifyEmail(
  token: string
): Promise<EmailVerificationTokenStatus> {
  if (!token) {
    return 'invalid'
  }

  const record = await getEmailVerificationRecord(token)

  if (!record?.userPassword) {
    return 'invalid'
  }

  // Using a link verifies the email; replacing it does not.
  if (record.usedAt) {
    return record.userEmailVerified ? 'used' : 'superseded'
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    return 'expired'
  }

  const verifiedAt = new Date()

  if (record.userEmailVerified) {
    await db
      .update(emailVerificationTokens)
      .set({ usedAt: verifiedAt })
      .where(
        and(
          eq(emailVerificationTokens.id, record.id),
          isNull(emailVerificationTokens.usedAt)
        )
      )

    return 'success'
  }

  const wasUpdated = await db.transaction(async (tx) => {
    const claimedTokens = await tx
      .update(emailVerificationTokens)
      .set({ usedAt: verifiedAt })
      .where(
        and(
          eq(emailVerificationTokens.id, record.id),
          isNull(emailVerificationTokens.usedAt)
        )
      )
      .returning({ id: emailVerificationTokens.id })

    if (claimedTokens.length === 0) {
      return false
    }

    await tx
      .update(users)
      .set({ emailVerified: verifiedAt })
      .where(eq(users.id, record.userId))

    return true
  })

  return wasUpdated ? 'success' : 'used'
}

export async function requestPasswordReset(formData: {
  email: string
}): Promise<RequestPasswordResetResult> {
  const parsed = passwordResetRequestSchema.safeParse(formData)

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { email } = parsed.data

  try {
    // Every request counts, known email or not. A refusal looks like success
    // and leaves the user's live reset links alone.
    const { allowed } = await consumeRateLimit(RATE_LIMITS.passwordReset, email)

    if (!allowed) {
      return { success: true, message: PASSWORD_RESET_SUCCESS_MESSAGE }
    }

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        password: users.password,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)

    if (!user?.password || !user.email) {
      return { success: true, message: PASSWORD_RESET_SUCCESS_MESSAGE }
    }

    const recipientEmail = user.email
    const token = createPasswordResetToken()
    const tokenHash = hashPasswordResetToken(token)
    const now = new Date()
    const expiresAt = addMinutes(now, PASSWORD_RESET_TTL_MINUTES)
    const resetUrl = createPasswordResetUrl(token)
    const emailPayload = createPasswordResetEmail({
      resetUrl,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    })

    // The token and its email are saved together or not at all.
    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, user.id),
            isNull(passwordResetTokens.usedAt)
          )
        )

      await tx.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash,
        expiresAt,
        createdAt: now,
      })

      await enqueueAccountEmail(
        {
          type: 'auth.reset_password',
          to: recipientEmail,
          userId: user.id,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
          idempotencyKey: `auth.reset_password:${user.id}:${tokenHash}`,
        },
        tx
      )
    })

    scheduleAccountEmailOutboxProcessing()

    return { success: true, message: PASSWORD_RESET_SUCCESS_MESSAGE }
  } catch (error) {
    console.error('Password reset request failed', error)
    return { success: true, message: PASSWORD_RESET_SUCCESS_MESSAGE }
  }
}

export async function getPasswordResetTokenStatus(
  token: string
): Promise<PasswordResetTokenStatus> {
  if (!token) {
    return 'invalid'
  }

  const record = await getPasswordResetRecord(token)

  if (!record?.userPassword) {
    return 'invalid'
  }

  if (record.usedAt) {
    return (await hasNewerPasswordResetToken({
      ...record,
      usedAt: record.usedAt,
    }))
      ? 'superseded'
      : 'used'
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    return 'expired'
  }

  return 'valid'
}

export async function resetPassword(formData: {
  token: string
  password: string
}): Promise<ResetPasswordResult> {
  const parsed = passwordResetSchema.safeParse(formData)

  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message }
  }

  const { token, password } = parsed.data
  const record = await getPasswordResetRecord(token)

  if (!record?.userPassword) {
    return { success: false, error: 'Ссылка для сброса пароля недействительна' }
  }

  if (record.usedAt) {
    return {
      success: false,
      error: (await hasNewerPasswordResetToken({
        ...record,
        usedAt: record.usedAt,
      }))
        ? SUPERSEDED_LINK_MESSAGE
        : 'Ссылка уже была использована',
    }
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    return { success: false, error: 'Срок действия ссылки истёк' }
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 12)
    const usedAt = new Date()

    const wasUpdated = await db.transaction(async (tx) => {
      const claimedTokens = await tx
        .update(passwordResetTokens)
        .set({ usedAt })
        .where(
          and(
            eq(passwordResetTokens.id, record.id),
            isNull(passwordResetTokens.usedAt)
          )
        )
        .returning({ id: passwordResetTokens.id })

      if (claimedTokens.length === 0) {
        return false
      }

      // The version bump ends every session of the user.
      await tx
        .update(users)
        .set({ password: hashedPassword, sessionVersion: nextSessionVersion() })
        .where(eq(users.id, record.userId))

      return true
    })

    if (!wasUpdated) {
      return { success: false, error: 'Ссылка уже была использована' }
    }

    forgetUserSessionChecks(record.userId)

    return { success: true }
  } catch (error) {
    console.error('Password reset failed', error)
    return { success: false, error: 'Произошла ошибка. Попробуйте ещё раз' }
  }
}
