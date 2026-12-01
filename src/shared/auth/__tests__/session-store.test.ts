const mockOnConflictDoNothing = jest.fn()
const mockDeleteWhere = jest.fn()

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('@/shared/db', () => ({
  revokedSessions: { expiresAt: 'expiresAt' },
  users: {},
  db: {
    insert: jest.fn(() => ({
      values: () => ({ onConflictDoNothing: mockOnConflictDoNothing }),
    })),
    delete: jest.fn(() => ({ where: mockDeleteWhere })),
  },
}))

import { insertRevokedSession } from '../session-store'

const EXPIRES = new Date('2027-01-01T00:00:00Z')

describe('insertRevokedSession', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockOnConflictDoNothing.mockResolvedValue(undefined)
    mockDeleteWhere.mockResolvedValue(undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('resolves when only the cleanup of expired rows fails', async () => {
    mockDeleteWhere.mockRejectedValue(new Error('cleanup down'))

    await expect(
      insertRevokedSession('sid-1', 'user-1', EXPIRES)
    ).resolves.toBeUndefined()

    expect(mockOnConflictDoNothing).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalled()
  })

  it('rejects when the revocation itself is not recorded', async () => {
    mockOnConflictDoNothing.mockRejectedValue(new Error('insert down'))

    await expect(
      insertRevokedSession('sid-1', 'user-1', EXPIRES)
    ).rejects.toThrow('insert down')
  })
})
