import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const mockAuth = jest.fn()
const mockGetAccountProfile = jest.fn()
const mockRedirect = jest.fn()
const mockUpdateAccountName = jest.fn()
const mockRefresh = jest.fn()
const mockChangeAccountPassword = jest.fn()
const mockHandleRequestFailure = jest.fn()

jest.mock('@/shared/lib/session-expiry', () => ({
  handleRequestFailure: (...args: unknown[]) =>
    mockHandleRequestFailure(...args),
}))

jest.mock('@/features/auth', () => ({
  PasswordInput: ({ placeholder }: { placeholder: string }) => (
    <input placeholder={placeholder} readOnly />
  ),
}))

jest.mock('@/shared/auth', () => ({
  authFresh: (...args: unknown[]) => mockAuth(...args),
  getAccountProfile: (...args: unknown[]) => mockGetAccountProfile(...args),
}))

jest.mock('../actions', () => ({
  signOutCurrentUser: jest.fn(),
  signOutCurrentUserFallback: jest.fn(),
  updateAccountName: (...args: unknown[]) => mockUpdateAccountName(...args),
  changeAccountPassword: (...args: unknown[]) =>
    mockChangeAccountPassword(...args),
}))

jest.mock('next/navigation', () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
  useRouter: () => ({ refresh: mockRefresh }),
}))

import AccountPage from '../page'

describe('AccountPage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    // Not a gone session: the caller's own failure handling runs.
    mockHandleRequestFailure.mockImplementation(
      async (onOtherFailure?: () => void) => onOtherFailure?.()
    )
    mockRedirect.mockImplementation((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`)
    })
    mockAuth.mockResolvedValue({ user: { id: 'user-1' } })
    mockGetAccountProfile.mockResolvedValue({
      id: 'user-1',
      name: 'Ilya',
      email: 'ilya@example.com',
      provider: 'Email и пароль',
      hasPassword: true,
    })
  })

  it('renders current account information', async () => {
    render(await AccountPage())

    expect(
      screen.getByRole('heading', { name: 'Личный кабинет' })
    ).toBeInTheDocument()
    expect(screen.getByText('Ilya')).toBeInTheDocument()
    expect(screen.getByText('ilya@example.com')).toBeInTheDocument()
    expect(screen.getByText('Email и пароль')).toBeInTheDocument()
    expect(screen.getByText('Аккаунт')).toBeInTheDocument()
    expect(screen.queryByText('Account')).not.toBeInTheDocument()
    expect(screen.getByText(/вернёт вас на страницу входа/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ilya')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Текущий пароль')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Новый пароль')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('Повторите новый пароль')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument()
  })

  it('shows the saved name in the summary without a reload', async () => {
    mockUpdateAccountName.mockResolvedValueOnce({ success: true })
    render(await AccountPage())

    fireEvent.change(screen.getByDisplayValue('Ilya'), {
      target: { value: '  Новое имя  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }))

    await waitFor(() =>
      expect(screen.getByText('Имя сохранено')).toBeInTheDocument()
    )
    expect(mockUpdateAccountName).toHaveBeenCalledWith({
      name: '  Новое имя  ',
    })
    expect(
      screen.getByText('Новое имя', { selector: 'dd' })
    ).toBeInTheDocument()
    expect(screen.queryByText('Ilya', { selector: 'dd' })).toBeNull()
    expect(mockRefresh).toHaveBeenCalled()
  })

  it('shows a network error and re-enables saving when the name update rejects', async () => {
    mockUpdateAccountName.mockRejectedValueOnce(new Error('fetch failed'))
    render(await AccountPage())

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
    )
    expect(screen.getByRole('button', { name: 'Сохранить имя' })).toBeEnabled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('shows a network error and re-enables saving when the password change rejects', async () => {
    mockChangeAccountPassword.mockRejectedValueOnce(new Error('fetch failed'))
    render(await AccountPage())

    fireEvent.submit(
      screen.getByPlaceholderText('Текущий пароль').closest('form')!
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
    )
    expect(mockChangeAccountPassword).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Сменить пароль' })).toBeEnabled()
  })

  it('leaves a rejected name update to session handling when the session is gone', async () => {
    // A gone session: handleRequestFailure redirects and skips the callback.
    mockHandleRequestFailure.mockImplementationOnce(async () => {})
    mockUpdateAccountName.mockRejectedValueOnce(new Error('fetch failed'))
    render(await AccountPage())

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить имя' }))

    await waitFor(() => expect(mockHandleRequestFailure).toHaveBeenCalled())
    expect(
      screen.queryByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeNull()
  })

  it('leaves a rejected password change to session handling when the session is gone', async () => {
    mockHandleRequestFailure.mockImplementationOnce(async () => {})
    mockChangeAccountPassword.mockRejectedValueOnce(new Error('fetch failed'))
    render(await AccountPage())

    fireEvent.submit(
      screen.getByPlaceholderText('Текущий пароль').closest('form')!
    )

    await waitFor(() => expect(mockHandleRequestFailure).toHaveBeenCalled())
    expect(
      screen.queryByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeNull()
  })

  it('hides the password form for accounts without a password', async () => {
    mockGetAccountProfile.mockResolvedValueOnce({
      id: 'user-1',
      name: 'Ilya',
      email: 'ilya@example.com',
      provider: 'Неизвестно',
      hasPassword: false,
    })

    render(await AccountPage())

    expect(screen.queryByPlaceholderText('Текущий пароль')).toBeNull()
  })

  it('redirects logged-out users to login', async () => {
    mockAuth.mockResolvedValueOnce(null)

    await expect(AccountPage()).rejects.toThrow('NEXT_REDIRECT:/login')

    expect(mockRedirect).toHaveBeenCalledWith('/login?callbackUrl=%2Faccount')
    expect(mockGetAccountProfile).not.toHaveBeenCalled()
  })

  it('redirects when account profile is missing', async () => {
    mockGetAccountProfile.mockResolvedValueOnce(null)

    await expect(AccountPage()).rejects.toThrow('NEXT_REDIRECT:/login')

    expect(mockRedirect).toHaveBeenCalledWith('/login?callbackUrl=%2Faccount')
  })

  it('shows the sign-out error after a failed pre-hydration sign-out', async () => {
    render(
      await AccountPage({
        searchParams: Promise.resolve({ signOutFailed: '1' }),
      })
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не удалось выйти — попробуйте ещё раз'
    )
  })
})
