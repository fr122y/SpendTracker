'use client'

import { useExpenseDeletesOwner } from '@/entities/expense'
import { EmailVerificationBanner } from '@/features/auth'
import { CalculatorLauncherDynamic } from '@/features/calculator'
import { DashboardGrid } from '@/widgets/dashboard-grid'
import { DashboardHeader } from '@/widgets/dashboard-header'

interface DashboardProps {
  /** The signed-in user; scopes deferred expense deletes kept in storage. */
  userId?: string
  emailVerification?: {
    requiresVerification: boolean
    email?: string
  }
}

export function Dashboard({ emailVerification, userId }: DashboardProps) {
  useExpenseDeletesOwner(userId)
  return (
    // Phones scroll the page as a whole; on wider screens the dashboard fills the
    // screen and its columns scroll on their own.
    <div className="flex min-h-dvh flex-col wide:h-screen wide:min-h-0">
      <DashboardHeader />
      {emailVerification?.requiresVerification && emailVerification.email ? (
        <EmailVerificationBanner email={emailVerification.email} />
      ) : null}
      <main className="flex-1 wide:min-h-0 wide:overflow-hidden">
        <DashboardGrid />
      </main>
      <CalculatorLauncherDynamic />
    </div>
  )
}
