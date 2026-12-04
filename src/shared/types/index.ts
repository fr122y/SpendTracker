// Shared Types - Global TypeScript Definitions

export type MoneyOperationType =
  | 'expense'
  | 'project_withdrawal'
  | 'project_return'
  | 'pocket_transfer'

// Expense entity
export interface Expense {
  id: string
  description: string
  amount: number
  date: string // ISO date string
  category: string // Name of the category
  emoji: string
  projectId?: string // Optional
  pocketId?: string // Optional personal pocket link
  sharedBudgetId?: string
  sharedBudgetCategoryId?: string
  authorUserId?: string
  authorName?: string
  sharedBudgetName?: string
  operationType?: MoneyOperationType
  /**
   * When the server stored the record, as an ISO string. A record not saved
   * yet has none and counts as the newest of its day.
   */
  createdAt?: string
}

/**
 * `id` is an optional client-generated UUID. A repeated request with the same
 * id stores nothing new, so a retried submit cannot create a duplicate.
 */
export type AddExpenseInput = Omit<Expense, 'id' | 'category' | 'emoji'> &
  Partial<Pick<Expense, 'id' | 'category' | 'emoji'>>

export type SharedBudgetRole = 'owner' | 'member'

export interface SharedBudgetMember {
  userId: string
  name?: string
  email?: string
  role: SharedBudgetRole
  isActive: boolean
  joinedAt: string
}

export interface SharedWeeklyLimitSetting {
  effectiveWeekStart: string
  amount: number
}

export interface SharedBudget {
  id: string
  name: string
  createdByUserId: string
  archivedAt?: string
  createdAt: string
  role: SharedBudgetRole
  isActive: boolean
  members: SharedBudgetMember[]
  weeklyLimits: SharedWeeklyLimitSetting[]
}

export interface CreateSharedBudgetInput {
  name: string
  initialWeeklyLimit: number
  effectiveWeekStart: string
}

export type SharedBudgetInviteStatus =
  | 'valid'
  | 'invalid'
  | 'expired'
  | 'used'
  | 'archived'
  | 'duplicate-member'
  | 'accepted'

export interface SharedBudgetInvitePreview {
  status: SharedBudgetInviteStatus
  sharedBudgetName?: string
}

export interface SharedBudgetInviteResult {
  inviteUrl: string
  expiresAt: string
}

export interface SharedBudgetCategory {
  id: string
  sharedBudgetId: string
  name: string
  emoji: string
  /** Palette color; null or absent shows the fallback color by name. */
  color?: string | null
  archivedAt?: string
  createdAt: string
}

// Category entity
export interface Category {
  id: string
  name: string
  emoji: string
  /** Palette color; null or absent shows the fallback color by name. */
  color?: string | null
}

// Project entity
export interface Project {
  id: string
  name: string
  budget: number
  color: string
  createdAt: string
}

export interface Pocket {
  id: string
  name: string
  archivedAt?: string
  createdAt: string
}

export interface PocketMonthBudget {
  pocketId: string
  period: string // YYYY-MM
  budget: number
}

// Savings bucket
export interface AllocationBucket {
  id: string
  label: string
  percentage: number
}

// Dashboard Config
export type WidgetId =
  | 'CALENDAR'
  | 'EXPENSE_LOG'
  | 'ANALYSIS'
  | 'DYNAMICS'
  | 'WEEKLY_BUDGET'
  | 'SAVINGS'
  | 'PROJECTS'
  | 'POCKETS'
  | 'CATEGORIES'

export interface ColumnConfig {
  id: string
  width: number
  widgets: WidgetId[]
}

export interface LayoutConfig {
  columns: ColumnConfig[]
  /** Widgets the user hid. Missing means none are hidden. */
  hidden?: WidgetId[]
}

/**
 * `exact` matches only the whole normalized description (rules created by a
 * manual category choice); `fuzzy` matches a whole word of the description,
 * tolerating small typos (default and legacy rules).
 */
export type KeywordMatchType = 'exact' | 'fuzzy'

export interface KeywordMapping {
  id: string
  keyword: string
  matchType: KeywordMatchType
  categoryId: string
  categoryName: string
  categoryEmoji: string
}

export interface SharedKeywordMapping {
  id: string
  keyword: string
  matchType: KeywordMatchType
  categoryId: string
  categoryName: string
  categoryEmoji: string
}
