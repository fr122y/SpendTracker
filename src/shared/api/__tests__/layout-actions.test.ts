jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  eq: jest.fn((...args: unknown[]) => args),
}))

jest.mock('@/shared/db', () => {
  const mocks = {
    selectRows: jest.fn(),
    updateReturning: jest.fn(),
    updateWhere: jest.fn(),
    updateSet: jest.fn(),
  }
  mocks.updateWhere.mockImplementation(() => {
    const result = Promise.resolve(undefined) as Promise<undefined> & {
      returning: jest.Mock
    }
    result.returning = mocks.updateReturning
    return result
  })
  mocks.updateSet.mockImplementation(() => ({ where: mocks.updateWhere }))

  return {
    __mocks: mocks,
    layoutConfigs: {
      userId: 'layout_config.userId',
      config: 'layout_config.config',
    },
    db: {
      select: jest.fn(() => ({
        from: () => ({ where: () => mocks.selectRows() }),
      })),
      update: jest.fn(() => ({ set: mocks.updateSet })),
    },
  }
})

import { auth } from '@/shared/auth'
import { DEFAULT_LAYOUT, normalizeLayoutConfig } from '@/shared/lib'

import { getLayoutConfig, updateLayoutConfig } from '../layout-actions'

import type { LayoutConfig } from '@/shared/types'

describe('layout actions', () => {
  const dbModule = jest.requireMock('@/shared/db') as {
    db: { update: jest.Mock }
    __mocks: {
      selectRows: jest.Mock
      updateReturning: jest.Mock
      updateSet: jest.Mock
      updateWhere: jest.Mock
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    dbModule.__mocks.updateReturning.mockResolvedValue([{ userId: 'user-1' }])
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('rejects an unauthenticated save before any write', async () => {
    ;(auth as jest.Mock).mockResolvedValueOnce(null)

    await expect(updateLayoutConfig(DEFAULT_LAYOUT)).rejects.toThrow(
      'Unauthorized'
    )
    expect(dbModule.db.update).not.toHaveBeenCalled()
  })

  it('saves the normalized layout of the signed-in user', async () => {
    await updateLayoutConfig(DEFAULT_LAYOUT)

    expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith({
      config: normalizeLayoutConfig(DEFAULT_LAYOUT),
    })
  })

  it('fails instead of reporting success when the user has no stored layout', async () => {
    dbModule.__mocks.updateReturning.mockResolvedValueOnce([])

    await expect(updateLayoutConfig(DEFAULT_LAYOUT)).rejects.toThrow(
      'Layout row not found'
    )
  })

  it('returns the default layout when the user has no stored layout', async () => {
    dbModule.__mocks.selectRows.mockResolvedValueOnce([])

    await expect(getLayoutConfig()).resolves.toEqual(
      normalizeLayoutConfig(DEFAULT_LAYOUT)
    )
    expect(dbModule.db.update).not.toHaveBeenCalled()
  })

  it('returns a stored layout that needs no repair without writing', async () => {
    const stored = normalizeLayoutConfig(DEFAULT_LAYOUT)
    dbModule.__mocks.selectRows.mockResolvedValueOnce([{ config: stored }])

    await expect(getLayoutConfig()).resolves.toEqual(stored)
    expect(dbModule.db.update).not.toHaveBeenCalled()
  })

  it('writes the repaired layout back when the stored one misses a widget', async () => {
    const stale = {
      columns: DEFAULT_LAYOUT.columns.map((column) => ({
        ...column,
        widgets: column.widgets.filter((widget) => widget !== 'POCKETS'),
      })),
    }
    const repaired = normalizeLayoutConfig(stale)
    expect(repaired).not.toEqual(stale)
    dbModule.__mocks.selectRows.mockResolvedValueOnce([{ config: stale }])

    await expect(getLayoutConfig()).resolves.toEqual(repaired)
    expect(dbModule.db.update).toHaveBeenCalledTimes(1)
    expect(dbModule.__mocks.updateSet).toHaveBeenCalledWith({
      config: repaired,
    })
    expect(dbModule.__mocks.updateWhere).toHaveBeenCalledWith([
      'layout_config.userId',
      'user-1',
    ])
  })

  it.each([
    ['not an array', 'CALENDAR', 'hidden must be an array'],
    [
      'an unknown widget',
      ['NOT_A_WIDGET'],
      'hidden contains an unknown widget',
    ],
  ])(
    'rejects hidden that is %s before any write',
    async (_label, hidden, message) => {
      await expect(
        updateLayoutConfig({
          ...DEFAULT_LAYOUT,
          hidden: hidden as unknown as LayoutConfig['hidden'],
        })
      ).rejects.toThrow(message)
      expect(dbModule.db.update).not.toHaveBeenCalled()
    }
  )
})
