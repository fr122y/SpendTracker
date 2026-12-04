// Mock all widgets to avoid importing the entire widget tree
jest.mock('@/widgets/analysis', () => ({
  AnalysisDashboard: () => null,
}))
jest.mock('@/widgets/calendar', () => ({
  Calendar: () => null,
}))
jest.mock('@/widgets/categories-settings', () => ({
  CategoriesSection: () => null,
}))
jest.mock('@/widgets/dynamics-chart', () => ({
  DailySpendingChart: () => null,
}))
jest.mock('@/widgets/expense-log', () => ({
  ExpenseLog: () => null,
}))
jest.mock('@/widgets/projects', () => ({
  ProjectsSection: () => null,
}))
jest.mock('@/widgets/pockets', () => ({
  PocketsSection: () => null,
}))
jest.mock('@/widgets/savings', () => ({
  SavingsSection: () => null,
}))
jest.mock('@/widgets/weekly-budget', () => ({
  WeeklyBudget: () => null,
}))

import { WIDGET_REGISTRY } from '../index'

describe('Widget Registry', () => {
  describe('widget titles', () => {
    it('should have unique titles for all widgets', () => {
      const titles = Object.values(WIDGET_REGISTRY).map((entry) => entry.title)
      const uniqueTitles = new Set(titles)
      expect(uniqueTitles.size).toBe(titles.length)
    })

    it('should have Russian titles', () => {
      // Check that titles contain Cyrillic characters
      const cyrillicRegex = /[а-яА-ЯёЁ]/
      Object.values(WIDGET_REGISTRY).forEach((entry) => {
        expect(cyrillicRegex.test(entry.title)).toBe(true)
      })
    })
  })
})
