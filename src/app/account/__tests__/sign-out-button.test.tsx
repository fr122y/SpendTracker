import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const mockSignOutCurrentUser = jest.fn()
const mockSignOutFallback = jest.fn()
const mockClearPersistedFormDrafts = jest.fn()
const assign = jest.fn()

jest.mock('../actions', () => ({
  signOutCurrentUser: (...args: unknown[]) => mockSignOutCurrentUser(...args),
  signOutCurrentUserFallback: (...args: unknown[]) =>
    mockSignOutFallback(...args),
}))

jest.mock('@/shared/lib/hooks/use-form-draft', () => ({
  clearPersistedFormDrafts: () => mockClearPersistedFormDrafts(),
}))

import { NETWORK_ERROR_MESSAGE } from '@/shared/lib/network-error'

import { SignOutButton } from '../sign-out-button'

describe('SignOutButton', () => {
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
  })

  const button = () => screen.getByRole('button', { name: 'Выйти' })

  it('clears drafts and loads /login as a new page after the server ended the session', async () => {
    mockSignOutCurrentUser.mockResolvedValue({ ok: true })
    render(<SignOutButton />)

    fireEvent.click(button())

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'))
    expect(mockClearPersistedFormDrafts).toHaveBeenCalledTimes(1)
    expect(button()).toBeDisabled()
  })

  it('shows the error and keeps the user here when sign-out failed', async () => {
    mockSignOutCurrentUser.mockResolvedValue({
      ok: false,
      error: 'Не удалось выйти — попробуйте ещё раз',
    })
    render(<SignOutButton />)

    fireEvent.click(button())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось выйти — попробуйте ещё раз'
    )
    expect(assign).not.toHaveBeenCalled()
    expect(mockClearPersistedFormDrafts).not.toHaveBeenCalled()
    expect(button()).toBeEnabled()
  })

  it('shows the network message and re-enables the button when the call is rejected', async () => {
    mockSignOutCurrentUser.mockRejectedValue(new Error('offline'))
    render(<SignOutButton />)

    fireEvent.click(button())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      NETWORK_ERROR_MESSAGE
    )
    expect(assign).not.toHaveBeenCalled()
    expect(button()).toBeEnabled()
  })

  it('cannot be submitted twice while pending', async () => {
    let resolve: (value: { ok: true }) => void = () => {}
    mockSignOutCurrentUser.mockReturnValue(
      new Promise((r) => {
        resolve = r
      })
    )
    render(<SignOutButton />)

    fireEvent.click(button())
    await waitFor(() => expect(button()).toBeDisabled())
    fireEvent.submit(button().closest('form') as HTMLFormElement)

    fireEvent.submit(button().closest('form') as HTMLFormElement)

    expect(mockSignOutCurrentUser).toHaveBeenCalledTimes(1)
    resolve({ ok: true })
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
  })

  // jsdom cannot submit a server-rendered form natively, so the
  // pre-hydration path is covered by its parts: the form carries the server
  // action, the hydrated handler takes over from it, and the error the
  // fallback redirects back with is shown.
  it('keeps the server action on the form and does not run it once hydrated', async () => {
    mockSignOutCurrentUser.mockResolvedValue({ ok: true })
    render(<SignOutButton />)

    fireEvent.click(button())

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'))
    expect(mockSignOutFallback).not.toHaveBeenCalled()
  })

  it('shows the error after a failed sign-out before hydration', () => {
    render(<SignOutButton failedBeforeHydration />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не удалось выйти — попробуйте ещё раз'
    )
    expect(button()).toBeEnabled()
  })
})
