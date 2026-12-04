import {
  getDefaultReassignTarget,
  isSharedCategoryNameDuplicate,
} from '../model/queries'

import type { Category, SharedBudgetCategory } from '@/shared/types'

// The helpers are pure; the server actions the module imports never run.
jest.mock('@/shared/api', () => ({}))

const personal: Category[] = [
  { id: '1', name: 'Продукты', emoji: '🛒' },
  { id: '2', name: 'Транспорт', emoji: '🚕' },
  { id: '6', name: 'Другое', emoji: '📝' },
]

const shared: SharedBudgetCategory[] = [
  {
    id: 'shared-category-1',
    sharedBudgetId: 'shared-1',
    name: 'Продукты',
    emoji: '🛒',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'shared-category-2',
    sharedBudgetId: 'shared-1',
    name: 'Кафе',
    emoji: '☕',
    createdAt: '2026-01-02T00:00:00.000Z',
  },
]

describe('getDefaultReassignTarget', () => {
  it('moves expenses to «Другое» when it remains', () => {
    expect(getDefaultReassignTarget(personal, '1')?.id).toBe('6')
  })

  it('falls back to the first remaining category when «Другое» is deleted', () => {
    expect(getDefaultReassignTarget(personal, '6')?.id).toBe('1')
  })

  it('never offers the deleted category itself', () => {
    const withoutOther = personal.filter((category) => category.id !== '6')
    expect(getDefaultReassignTarget(withoutOther, '1')?.id).toBe('2')
  })

  it('returns nothing when no other category remains', () => {
    expect(getDefaultReassignTarget([personal[0]], '1')).toBeUndefined()
  })
})

describe('isSharedCategoryNameDuplicate', () => {
  it('finds a taken name regardless of case and outer spaces', () => {
    expect(isSharedCategoryNameDuplicate('  кафе ', shared)).toBe(true)
  })

  it('accepts a free name', () => {
    expect(isSharedCategoryNameDuplicate('Аптека', shared)).toBe(false)
  })

  it('lets a category keep its own name while it is edited', () => {
    expect(
      isSharedCategoryNameDuplicate('Кафе', shared, 'shared-category-2')
    ).toBe(false)
  })

  it('still rejects the name of another category while one is edited', () => {
    expect(
      isSharedCategoryNameDuplicate('Кафе', shared, 'shared-category-1')
    ).toBe(true)
  })
})
