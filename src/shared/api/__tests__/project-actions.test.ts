jest.mock('@/shared/auth', () => ({
  auth: jest.fn(),
}))

jest.mock('drizzle-orm', () => ({
  and: jest.fn((...args: unknown[]) => args),
  eq: jest.fn((...args: unknown[]) => args),
}))

jest.mock('@/shared/db', () => {
  const insertValues = jest.fn()
  // Every transaction step is recorded in order, so a test can check that
  // the project row is locked before the project's expenses are deleted.
  const steps: string[] = []
  // The where condition of every transaction step, keyed by the step name.
  const wheres: Record<string, unknown> = {}
  const lockFor = jest.fn(async (strength: string) => {
    steps.push(`lock project for ${strength}`)
    return [{ id: 'project-1' }]
  })
  const tx = {
    select: jest.fn(() => ({
      from: jest.fn(() => ({
        where: jest.fn((condition: unknown) => {
          wheres['lock projects'] = condition
          return { for: lockFor }
        }),
      })),
    })),
    delete: jest.fn((table: { table: string }) => ({
      where: jest.fn(async (condition: unknown) => {
        wheres[`delete ${table.table}`] = condition
        steps.push(`delete ${table.table}`)
      }),
    })),
  }
  return {
    __mocks: { insertValues, lockFor, steps, wheres },
    db: {
      insert: jest.fn(() => ({ values: insertValues })),
      transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    expenses: {
      table: 'expenses',
      projectId: 'expense.projectId',
      userId: 'expense.userId',
    },
    projects: { table: 'projects', id: 'project.id', userId: 'project.userId' },
  }
})

import { auth } from '@/shared/auth'

import { addProject, deleteProject } from '../project-actions'

const dbModule = jest.requireMock('@/shared/db') as {
  __mocks: {
    insertValues: jest.Mock
    lockFor: jest.Mock
    steps: string[]
    wheres: Record<string, unknown>
  }
  db: { transaction: jest.Mock }
}

describe('addProject budget validation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('stores a budget up to 100 000 000', async () => {
    await addProject({ name: 'Ремонт', budget: 100_000_000 })

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', budget: 100_000_000 })
    )
  })

  it('rounds the budget to kopecks before storing it', async () => {
    await expect(
      addProject({ name: 'Ремонт', budget: 1500.005 })
    ).resolves.toMatchObject({ budget: 1500.01 })

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ budget: 1500.01 })
    )
  })

  it.each([0, -1, 100_000_000.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects budget %p before any write',
    async (budget) => {
      await expect(addProject({ name: 'Ремонт', budget })).rejects.toThrow(
        'Project budget must be a positive finite number'
      )
      expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
    }
  )
})

describe('addProject name validation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('stores and returns the trimmed name', async () => {
    await expect(
      addProject({ name: '  Ремонт  ', budget: 1000 })
    ).resolves.toMatchObject({ name: 'Ремонт' })

    expect(dbModule.__mocks.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ремонт' })
    )
  })

  it.each(['', '   '])(
    'rejects the empty name %p before any write',
    async (name) => {
      await expect(addProject({ name, budget: 1000 })).rejects.toThrow(
        'Project name is required'
      )
      expect(dbModule.__mocks.insertValues).not.toHaveBeenCalled()
    }
  )

  it('accepts an 80-character name and rejects 81 with a Russian message', async () => {
    await addProject({ name: 'п'.repeat(80), budget: 1000 })
    expect(dbModule.__mocks.insertValues).toHaveBeenCalledTimes(1)

    await expect(
      addProject({ name: 'п'.repeat(81), budget: 1000 })
    ).rejects.toThrow('Название проекта не длиннее 80 символов')
    expect(dbModule.__mocks.insertValues).toHaveBeenCalledTimes(1)
  })
})

describe('deleteProject', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    dbModule.__mocks.steps.length = 0
    for (const key of Object.keys(dbModule.__mocks.wheres)) {
      delete dbModule.__mocks.wheres[key]
    }
    ;(auth as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
  })

  it('locks the project row for update before deleting its expenses', async () => {
    await deleteProject('project-1')

    expect(dbModule.__mocks.steps).toEqual([
      'lock project for update',
      'delete expenses',
      'delete projects',
    ])
  })

  it("deletes nothing when the project is not the user's", async () => {
    dbModule.__mocks.lockFor.mockImplementationOnce(async () => [])

    await deleteProject('project-1')

    expect(dbModule.__mocks.steps).toEqual([])
  })

  it('limits the lock and both deletes to rows of the signed-in user', async () => {
    await deleteProject('project-1')

    expect(dbModule.__mocks.wheres).toEqual({
      'lock projects': [
        ['project.id', 'project-1'],
        ['project.userId', 'user-1'],
      ],
      'delete expenses': [
        ['expense.projectId', 'project-1'],
        ['expense.userId', 'user-1'],
      ],
      'delete projects': [
        ['project.id', 'project-1'],
        ['project.userId', 'user-1'],
      ],
    })
  })

  it('opens no transaction for a project that is not saved yet', async () => {
    await deleteProject('temp-project-1')

    expect(dbModule.db.transaction).not.toHaveBeenCalled()
    expect(dbModule.__mocks.steps).toEqual([])
  })
})
