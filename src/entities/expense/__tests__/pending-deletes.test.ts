import { act, renderHook, waitFor } from '@testing-library/react'

import { showMutationRollbackToast } from '@/shared/lib'
import { resetPendingIds, trackPendingId } from '@/shared/lib/pending-ids'

import {
  commitExpenseDelete,
  EXPENSE_FLUSH_DELETES_URL,
  ExpenseDeleteNotOwnedError,
  flushExpenseDeletes,
  flushExpenseDeletesOnHide,
  PENDING_EXPENSE_DELETES_STORAGE_KEY,
  recoverExpenseDeletes,
  resetPendingExpenseDeletes,
  scheduleExpenseDelete,
  setExpenseDeletesOwner,
  FOREIGN_DELETE_MAX_AGE_MS,
  undoExpenseDelete,
  usePendingExpenseDeleteIds,
} from '../model/pending-deletes'

jest.mock('@/shared/lib', () => ({
  showMutationRollbackToast: jest.fn(),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const USER_A = 'user-a'
const USER_B = 'user-b'

const fetchMock = jest.fn()

function stored(): { id: string; dueAt: number; ownerId?: string }[] {
  return JSON.parse(
    window.localStorage.getItem(PENDING_EXPENSE_DELETES_STORAGE_KEY) ?? '[]'
  )
}

function sentIds(call = 0): string[] {
  return JSON.parse(fetchMock.mock.calls[call][1].body).ids
}

/** The flush route's answer: 200 with the ids it deleted and skipped. */
function flushAnswer(deleted: string[], skipped: string[] = []) {
  return { ok: true, json: async () => ({ deleted, skipped }) }
}

function answerAllDeleted(_url: string, init: { body: string }) {
  return Promise.resolve(flushAnswer(JSON.parse(init.body).ids))
}

describe('deferred expense deletes', () => {
  beforeEach(() => {
    resetPendingExpenseDeletes()
    setExpenseDeletesOwner(USER_A)
    window.localStorage.clear()
    resetPendingIds()
    fetchMock.mockReset()
    fetchMock.mockImplementation(answerAllDeleted)
    global.fetch = fetchMock
    jest.clearAllMocks()
  })

  it('stores a waiting delete until it is undone', () => {
    scheduleExpenseDelete(ID, jest.fn(), 5000)
    expect(stored()).toEqual([
      { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
    ])
    expect(undoExpenseDelete(ID)).toBe(true)
    expect(stored()).toEqual([])
  })

  it('forgets a delete the server action committed', async () => {
    jest.useFakeTimers()
    const commit = jest.fn().mockResolvedValue(undefined)
    scheduleExpenseDelete(ID, commit, 5000)
    await act(async () => {
      jest.advanceTimersByTime(5000)
    })
    jest.useRealTimers()
    await waitFor(() => expect(stored()).toEqual([]))
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('sends waiting deletes with a keepalive request when the page hides', async () => {
    const commit = jest.fn()
    const onConfirmed = jest.fn()
    scheduleExpenseDelete(ID, commit, 5000)
    const { result } = renderHook(() => usePendingExpenseDeleteIds())
    expect(result.current.has(ID)).toBe(true)

    act(() => flushExpenseDeletesOnHide(onConfirmed))

    expect(fetchMock).toHaveBeenCalledWith(
      EXPENSE_FLUSH_DELETES_URL,
      expect.objectContaining({
        method: 'POST',
        keepalive: true,
        credentials: 'same-origin',
      })
    )
    expect(sentIds()).toEqual([ID])
    await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith([ID]))
    expect(stored()).toEqual([])
    expect(commit).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.has(ID)).toBe(false))
    // The undo window has closed.
    expect(undoExpenseDelete(ID)).toBe(false)
  })

  it('falls back to the server action when the keepalive request fails', async () => {
    fetchMock.mockResolvedValue({ ok: false })
    const commit = jest.fn().mockResolvedValue(undefined)
    scheduleExpenseDelete(ID, commit, 5000)

    flushExpenseDeletesOnHide(jest.fn())

    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1))
  })

  it('keeps the entry of an insert still running hidden and resends after it lands', async () => {
    const insert = trackPendingId(ID)
    const onConfirmed = jest.fn()
    scheduleExpenseDelete(ID, jest.fn(), 5000)
    const { result } = renderHook(() => usePendingExpenseDeleteIds())

    act(() => flushExpenseDeletesOnHide(onConfirmed))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(stored()).toEqual([
      { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
    ])
    // The first request may have run before the insert: the row stays hidden
    // and unconfirmed, or the insert's refetch would bring it back.
    expect(result.current.has(ID)).toBe(true)
    expect(onConfirmed).not.toHaveBeenCalled()

    act(() => insert.resolve(ID))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(sentIds(1)).toEqual([ID])
    await waitFor(() => expect(stored()).toEqual([]))
    expect(onConfirmed).toHaveBeenCalledWith([ID])
    await waitFor(() => expect(result.current.has(ID)).toBe(false))
  })

  it('commits a skipped delete through the server action, which reports the refusal', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(flushAnswer([OTHER], [ID]))
    )
    const commit = jest.fn().mockRejectedValue(new Error('refused'))
    const onConfirmed = jest.fn()
    scheduleExpenseDelete(ID, commit, 5000)
    scheduleExpenseDelete(OTHER, jest.fn(), 5000)
    const { result } = renderHook(() => usePendingExpenseDeleteIds())

    act(() => flushExpenseDeletesOnHide(onConfirmed))

    await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith([OTHER]))
    expect(onConfirmed).not.toHaveBeenCalledWith(expect.arrayContaining([ID]))
    await waitFor(() => expect(commit).toHaveBeenCalledWith(USER_A))
    await waitFor(() => expect(result.current.has(ID)).toBe(false))
    expect(result.current.has(OTHER)).toBe(false)
  })

  it('falls back to the server action when the flush answer cannot be read', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => {
        throw new Error('not json')
      },
    })
    const commit = jest.fn().mockResolvedValue(undefined)
    scheduleExpenseDelete(ID, commit, 5000)

    flushExpenseDeletesOnHide(jest.fn())

    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1))
  })

  it('waits for the toast to commit when it has no own timer', async () => {
    jest.useFakeTimers()
    const commit = jest.fn().mockResolvedValue(undefined)
    scheduleExpenseDelete(ID, commit, 5000, { ownTimer: false })
    expect(stored()).toEqual([
      { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
    ])
    await act(async () => {
      jest.advanceTimersByTime(60_000)
    })
    jest.useRealTimers()
    expect(commit).not.toHaveBeenCalled()

    commitExpenseDelete(ID)
    commitExpenseDelete(ID)

    expect(commit).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(stored()).toEqual([]))
    expect(undoExpenseDelete(ID)).toBe(false)
  })

  it('keeps a held toast delete out of another tab recovery until it closes', async () => {
    jest.useFakeTimers()
    const fetchCalls = fetchMock.mock.calls.length
    scheduleExpenseDelete(ID, jest.fn().mockResolvedValue(undefined), 5000, {
      ownTimer: false,
    })
    // The pointer holds the toast well past its 5 s.
    await act(async () => {
      jest.advanceTimersByTime(20_000)
    })
    expect(stored()[0].dueAt).toBeGreaterThan(Date.now())

    // Another tab loads now: the held delete is not past due, so it is not sent.
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const otherTab = require('../model/pending-deletes')
      otherTab.setExpenseDeletesOwner(USER_A)
      otherTab.recoverExpenseDeletes(jest.fn(), Date.now())
    })
    expect(fetchMock.mock.calls.length).toBe(fetchCalls)
    expect(undoExpenseDelete(ID)).toBe(true)
    expect(stored()).toEqual([])

    // Hiding closes the window: the entry falls due and is not renewed.
    fetchMock.mockImplementation(() => new Promise(() => {}))
    scheduleExpenseDelete(OTHER, jest.fn().mockResolvedValue(undefined), 5000, {
      ownTimer: false,
    })
    flushExpenseDeletesOnHide(jest.fn())
    await act(async () => {
      jest.advanceTimersByTime(20_000)
    })
    expect(stored()).toEqual([
      { id: OTHER, dueAt: expect.any(Number), ownerId: USER_A },
    ])
    expect(stored()[0].dueAt).toBeLessThanOrEqual(Date.now() - 20_000)
    jest.useRealTimers()
  })

  it('returns the ids each flush commits', () => {
    scheduleExpenseDelete(ID, jest.fn().mockResolvedValue(undefined), 5000, {
      ownTimer: false,
    })
    expect(flushExpenseDeletesOnHide(jest.fn())).toEqual([ID])
    expect(flushExpenseDeletesOnHide(jest.fn())).toEqual([])

    scheduleExpenseDelete(OTHER, jest.fn().mockResolvedValue(undefined), 5000)
    expect(flushExpenseDeletes()).toEqual([OTHER])
    expect(flushExpenseDeletes()).toEqual([])
  })

  it('resends past-due deletes of an earlier page load and hides them until confirmed', async () => {
    let finish!: (value: unknown) => void
    fetchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const now = Date.now()
    window.localStorage.setItem(
      PENDING_EXPENSE_DELETES_STORAGE_KEY,
      JSON.stringify([
        { id: ID, dueAt: now - 1, ownerId: USER_A },
        { id: OTHER, dueAt: now + 4000, ownerId: USER_A },
      ])
    )
    const onConfirmed = jest.fn()
    const { result } = renderHook(() => usePendingExpenseDeleteIds())

    act(() => recoverExpenseDeletes(onConfirmed, now))

    expect(sentIds()).toEqual([ID])
    expect(result.current.has(ID)).toBe(true)
    expect(result.current.has(OTHER)).toBe(false)

    await act(async () => finish(flushAnswer([ID])))

    expect(onConfirmed).toHaveBeenCalledWith([ID])
    expect(result.current.has(ID)).toBe(false)
    // Another tab's delete inside its undo window is left to that tab.
    expect(stored()).toEqual([
      { id: OTHER, dueAt: now + 4000, ownerId: USER_A },
    ])
  })

  it('resends and hides on the next load a delete whose keepalive request has not returned', async () => {
    // The keepalive request of the hidden page never answers before reload.
    fetchMock.mockImplementationOnce(() => new Promise(() => undefined))
    const scheduledAt = Date.now()
    scheduleExpenseDelete(ID, jest.fn(), 5000)
    flushExpenseDeletesOnHide(jest.fn())
    expect(stored()).toEqual([
      { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
    ])
    expect(stored()[0].dueAt).toBeLessThan(scheduledAt + 5000)

    // Reload inside the original undo window.
    resetPendingExpenseDeletes()
    setExpenseDeletesOwner(USER_A)
    let finish!: (value: unknown) => void
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const onConfirmed = jest.fn()
    const { result } = renderHook(() => usePendingExpenseDeleteIds())

    act(() => recoverExpenseDeletes(onConfirmed))

    expect(sentIds(1)).toEqual([ID])
    expect(result.current.has(ID)).toBe(true)
    await act(async () => finish(flushAnswer([ID])))
    expect(onConfirmed).toHaveBeenCalledWith([ID])
    expect(result.current.has(ID)).toBe(false)
    expect(stored()).toEqual([])
  })

  it('shows a skipped recovered delete again and reports the refusal', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(flushAnswer([], [ID])))
    window.localStorage.setItem(
      PENDING_EXPENSE_DELETES_STORAGE_KEY,
      JSON.stringify([{ id: ID, dueAt: 0, ownerId: USER_A }])
    )
    const onConfirmed = jest.fn()
    const { result } = renderHook(() => usePendingExpenseDeleteIds())

    act(() => recoverExpenseDeletes(onConfirmed))
    expect(result.current.has(ID)).toBe(true)

    await waitFor(() => expect(result.current.has(ID)).toBe(false))
    expect(onConfirmed).not.toHaveBeenCalled()
    expect(showMutationRollbackToast).toHaveBeenCalledTimes(1)
    // The server refused it for good: nothing is left to resend.
    expect(stored()).toEqual([])
  })

  it('keeps unconfirmed deletes for the next load', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    window.localStorage.setItem(
      PENDING_EXPENSE_DELETES_STORAGE_KEY,
      JSON.stringify([{ id: ID, dueAt: 0, ownerId: USER_A }])
    )
    const onConfirmed = jest.fn()
    recoverExpenseDeletes(onConfirmed)
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(onConfirmed).not.toHaveBeenCalled()
    expect(stored()).toEqual([{ id: ID, dueAt: 0, ownerId: USER_A }])
  })

  it('recovers once per page', () => {
    window.localStorage.setItem(
      PENDING_EXPENSE_DELETES_STORAGE_KEY,
      JSON.stringify([{ id: ID, dueAt: 0, ownerId: USER_A }])
    )
    recoverExpenseDeletes(jest.fn())
    recoverExpenseDeletes(jest.fn())
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  describe('owner scoping', () => {
    function seed(items: unknown) {
      window.localStorage.setItem(
        PENDING_EXPENSE_DELETES_STORAGE_KEY,
        JSON.stringify(items)
      )
    }

    it("leaves another user's deletes unsent and stored, and recovers them for their owner", async () => {
      const now = Date.now()
      seed([
        { id: ID, dueAt: now - 1, ownerId: USER_A },
        { id: OTHER, dueAt: now - 1, ownerId: USER_B },
      ])
      resetPendingExpenseDeletes()
      setExpenseDeletesOwner(USER_B)
      const onConfirmed = jest.fn()
      recoverExpenseDeletes(onConfirmed, now)
      expect(sentIds()).toEqual([OTHER])
      await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith([OTHER]))
      expect(stored()).toEqual([{ id: ID, dueAt: now - 1, ownerId: USER_A }])

      resetPendingExpenseDeletes()
      setExpenseDeletesOwner(USER_A)
      recoverExpenseDeletes(onConfirmed, now)
      expect(sentIds(1)).toEqual([ID])
      await waitFor(() => expect(stored()).toEqual([]))
    })

    it("does not touch another user's entries when the current user schedules, undoes or flushes", async () => {
      const now = Date.now()
      const foreign = { id: OTHER, dueAt: now + 4000, ownerId: USER_A }
      seed([foreign])
      setExpenseDeletesOwner(USER_B)
      scheduleExpenseDelete(OTHER, jest.fn(), 5000)
      expect(stored()).toEqual([
        foreign,
        { id: OTHER, dueAt: expect.any(Number), ownerId: USER_B },
      ])
      undoExpenseDelete(OTHER)
      expect(stored()).toEqual([foreign])

      scheduleExpenseDelete(ID, jest.fn(), 5000)
      flushExpenseDeletesOnHide(jest.fn())
      expect(sentIds()).toEqual([ID])
      await waitFor(() => expect(stored()).toEqual([foreign]))
    })

    it('recovers, sends and erases nothing while the user is unknown', async () => {
      seed([{ id: ID, dueAt: 0, ownerId: USER_A }])
      setExpenseDeletesOwner(null)
      recoverExpenseDeletes(jest.fn())
      expect(fetchMock).not.toHaveBeenCalled()
      expect(stored()).toEqual([{ id: ID, dueAt: 0, ownerId: USER_A }])

      setExpenseDeletesOwner(USER_A)
      recoverExpenseDeletes(jest.fn())
      expect(sentIds()).toEqual([ID])
    })

    it('never sends old-format entries without an owner and drops them', () => {
      seed([{ id: ID, dueAt: 0 }])
      recoverExpenseDeletes(jest.fn())
      expect(fetchMock).not.toHaveBeenCalled()
      expect(stored()).toEqual([])
    })

    it("drops another user's entries past the maximum age, but not the current user's", () => {
      const now = Date.now()
      const old = now - FOREIGN_DELETE_MAX_AGE_MS - 1
      const recent = { id: OTHER, dueAt: now - 1000, ownerId: USER_B }
      seed([{ id: ID, dueAt: old, ownerId: USER_B }, recent])
      setExpenseDeletesOwner(USER_A)
      recoverExpenseDeletes(jest.fn(), now)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(stored()).toEqual([recent])

      seed([{ id: ID, dueAt: old, ownerId: USER_A }])
      resetPendingExpenseDeletes()
      setExpenseDeletesOwner(USER_A)
      recoverExpenseDeletes(jest.fn(), now)
      expect(sentIds()).toEqual([ID])
    })

    it.each(['not json', '{"a":1}', '[null,1,"x",{"id":5}]'])(
      'reads malformed storage %s without throwing',
      (raw) => {
        window.localStorage.setItem(PENDING_EXPENSE_DELETES_STORAGE_KEY, raw)
        expect(() => recoverExpenseDeletes(jest.fn())).not.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
      }
    )
  })

  describe('server refusal', () => {
    it('sends the owner with the keepalive flush and keeps entries on 409 or 401', async () => {
      for (const status of [409, 401]) {
        resetPendingExpenseDeletes()
        setExpenseDeletesOwner(USER_A)
        fetchMock.mockReset()
        fetchMock.mockResolvedValue({ ok: false, status })
        const commit = jest
          .fn()
          .mockRejectedValue(new ExpenseDeleteNotOwnedError())
        scheduleExpenseDelete(ID, commit, 5000)
        flushExpenseDeletesOnHide(jest.fn())
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
          ids: [ID],
          ownerId: USER_A,
        })
        await waitFor(() => expect(commit).toHaveBeenCalledWith(USER_A))
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
        expect(stored()).toEqual([
          { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
        ])
      }
    })

    it('keeps the entry when the timer commit is refused for its owner', async () => {
      jest.useFakeTimers()
      const commit = jest
        .fn()
        .mockRejectedValue(new ExpenseDeleteNotOwnedError())
      scheduleExpenseDelete(ID, commit, 5000)
      await act(async () => {
        jest.advanceTimersByTime(5000)
      })
      jest.useRealTimers()
      expect(commit).toHaveBeenCalledWith(USER_A)
      expect(stored()).toEqual([
        { id: ID, dueAt: expect.any(Number), ownerId: USER_A },
      ])
    })

    it('forgets the entry after any other commit failure, as before', async () => {
      jest.useFakeTimers()
      const commit = jest.fn().mockRejectedValue(new Error('rolled back'))
      scheduleExpenseDelete(ID, commit, 5000)
      await act(async () => {
        jest.advanceTimersByTime(5000)
      })
      jest.useRealTimers()
      expect(stored()).toEqual([])
    })

    it('keeps recovered entries on a refused resend and sends the owner', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 409 })
      const entry = { id: ID, dueAt: 0, ownerId: USER_A }
      window.localStorage.setItem(
        PENDING_EXPENSE_DELETES_STORAGE_KEY,
        JSON.stringify([entry])
      )
      const onConfirmed = jest.fn()
      recoverExpenseDeletes(onConfirmed)
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).ownerId).toBe(USER_A)
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
      expect(onConfirmed).not.toHaveBeenCalled()
      expect(stored()).toEqual([entry])
    })
  })
})
