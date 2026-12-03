jest.mock('@/providers', () => ({
  Providers: ({ children }: { children: unknown }) => children,
}))

import { metadata } from '../layout'

describe('root layout metadata', () => {
  it('describes the app in Russian, like the rest of the interface', () => {
    expect(metadata.title).toBe('SpendTracker')
    expect(metadata.description).toBe(
      'Учёт расходов, бюджеты и контроль трат в одном месте'
    )
    expect(metadata.description).not.toMatch(/[A-Za-z]/)
  })
})
