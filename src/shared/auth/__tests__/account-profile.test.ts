const mockEq = jest.fn((left: unknown, right: unknown) => {
  void left
  void right
  return 'eq'
})
const mockLimit = jest.fn()
const mockWhere = jest.fn(() => ({ limit: mockLimit }))
const mockFrom = jest.fn((table: unknown) => {
  void table
  return { where: mockWhere }
})
const mockSelect = jest.fn((fields: unknown) => {
  void fields
  return { from: mockFrom }
})

jest.mock('server-only', () => ({}), { virtual: true })

jest.mock('drizzle-orm', () => ({
  eq: (left: unknown, right: unknown) => mockEq(left, right),
}))

jest.mock('@/shared/db', () => ({
  db: {
    select: (fields: unknown) => mockSelect(fields),
  },
  users: {
    table: 'users',
    id: 'users.id',
    name: 'users.name',
    email: 'users.email',
    password: 'users.password',
  },
}))

import { getAccountProfile } from '../account-profile'

describe('getAccountProfile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockLimit.mockResolvedValue([])
  })

  it('returns credentials provider for users with password', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        name: 'Ilya',
        email: 'ilya@example.com',
        password: 'hashed-password',
        provider: null,
      },
    ])

    await expect(getAccountProfile('user-1')).resolves.toEqual({
      id: 'user-1',
      name: 'Ilya',
      email: 'ilya@example.com',
      provider: 'Email и пароль',
      hasPassword: true,
    })
  })

  it('reports an account without a password and reads no OAuth accounts', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-2',
        name: 'No Password',
        email: 'nopassword@example.com',
        password: null,
      },
    ])

    await expect(getAccountProfile('user-2')).resolves.toEqual({
      id: 'user-2',
      name: 'No Password',
      email: 'nopassword@example.com',
      provider: 'Неизвестно',
      hasPassword: false,
    })
    expect(mockSelect).toHaveBeenCalledWith({
      id: 'users.id',
      name: 'users.name',
      email: 'users.email',
      password: 'users.password',
    })
    expect(mockFrom).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'users' })
    )
  })

  it('returns null when the user cannot be found', async () => {
    mockLimit.mockResolvedValueOnce([])

    await expect(getAccountProfile('missing-user')).resolves.toBeNull()
  })
})
