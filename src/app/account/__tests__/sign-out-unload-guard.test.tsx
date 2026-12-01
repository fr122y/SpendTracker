import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'

import { UnsavedChangesGuard } from '@/providers/unsaved-changes-guard'
import { resetFormDrafts, useFormDraft } from '@/shared/lib'
import { resetSessionExpiry } from '@/shared/lib/session-expiry'

import { SignOutButton } from '../sign-out-button'

const mockSignOutCurrentUser = jest.fn()
const assign = jest.fn()
let defaultPreventedAtAssign: boolean | undefined

jest.mock('../actions', () => ({
  signOutCurrentUser: (...args: unknown[]) => mockSignOutCurrentUser(...args),
  signOutCurrentUserFallback: jest.fn(),
}))

function dispatchBeforeUnload() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

function renderWithDirtyDraft() {
  const { result } = renderHook(() =>
    useFormDraft('expense', 'description', '', { input: true })
  )
  act(() => result.current[1]('Кофе'))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UnsavedChangesGuard />
      <SignOutButton />
    </QueryClientProvider>
  )
}

describe('sign-out and the unsaved-changes guard', () => {
  const originalLocation = window.location

  beforeAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { assign },
    })
  })

  afterAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
  })

  beforeEach(() => {
    jest.clearAllMocks()
    resetFormDrafts()
    resetSessionExpiry()
    defaultPreventedAtAssign = undefined
    assign.mockImplementation(() => {
      defaultPreventedAtAssign = dispatchBeforeUnload()
    })
  })

  it('leaves for /login without the prompt after a successful sign-out', async () => {
    mockSignOutCurrentUser.mockResolvedValue({ ok: true })
    renderWithDirtyDraft()
    expect(dispatchBeforeUnload()).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }))

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'))
    expect(defaultPreventedAtAssign).toBe(false)
  })

  it('keeps the guard armed when sign-out failed', async () => {
    mockSignOutCurrentUser.mockResolvedValue({
      ok: false,
      error: 'Не удалось выйти — попробуйте ещё раз',
    })
    renderWithDirtyDraft()

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }))

    await screen.findByRole('alert')
    expect(assign).not.toHaveBeenCalled()
    expect(dispatchBeforeUnload()).toBe(true)
  })

  it('keeps the guard armed when the sign-out call is rejected (offline)', async () => {
    mockSignOutCurrentUser.mockRejectedValue(new TypeError('Failed to fetch'))
    renderWithDirtyDraft()

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }))

    await screen.findByRole('alert')
    expect(assign).not.toHaveBeenCalled()
    expect(dispatchBeforeUnload()).toBe(true)
  })
})
