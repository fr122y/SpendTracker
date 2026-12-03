import {
  assertProjectNameLength,
  assertSharedBudgetNameLength,
  getTextLimitMessage,
  isCategoryNameTooLong,
  isExpenseDescriptionTooLong,
  isProjectNameTooLong,
  isSharedBudgetNameTooLong,
} from '../text-limits'

describe('text limits', () => {
  it('allows 200-character descriptions and rejects 201', () => {
    expect(isExpenseDescriptionTooLong('а'.repeat(200))).toBe(false)
    expect(isExpenseDescriptionTooLong('а'.repeat(201))).toBe(true)
    expect(isExpenseDescriptionTooLong(` ${'а'.repeat(200)} `)).toBe(false)
  })

  it('allows 40-character category names and rejects 41', () => {
    expect(isCategoryNameTooLong('к'.repeat(40))).toBe(false)
    expect(isCategoryNameTooLong('к'.repeat(41))).toBe(true)
  })

  it('reports a reached limit and an over-limit change', () => {
    expect(getTextLimitMessage('abc', 40, 'long')).toBeUndefined()
    expect(getTextLimitMessage('к'.repeat(40), 40, 'long')).toBe(
      'Достигнут лимит: 40 символов'
    )
    expect(getTextLimitMessage('к'.repeat(41), 40, 'long')).toBe('long')
  })

  it('accepts an unchanged legacy value over the limit', () => {
    const legacy = 'л'.repeat(90)
    expect(getTextLimitMessage(legacy, 40, 'long', legacy)).toBeUndefined()
    expect(getTextLimitMessage(legacy.slice(1), 40, 'long', legacy)).toBe(
      'long'
    )
  })

  it('allows 80-character project and shared budget names and rejects 81', () => {
    expect(isProjectNameTooLong(` ${'п'.repeat(80)} `)).toBe(false)
    expect(isProjectNameTooLong('п'.repeat(81))).toBe(true)
    expect(isSharedBudgetNameTooLong('о'.repeat(80))).toBe(false)
    expect(isSharedBudgetNameTooLong('о'.repeat(81))).toBe(true)
    expect(() => assertProjectNameLength('п'.repeat(81))).toThrow(
      'Название проекта не длиннее 80 символов'
    )
    expect(() => assertSharedBudgetNameLength('о'.repeat(81))).toThrow(
      'Название общего бюджета не длиннее 80 символов'
    )
  })
})
