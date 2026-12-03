import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server.node'

const mockSignIn = jest.fn()
const mockReplace = jest.fn()
const mockRefresh = jest.fn()

const mockIsServerReachable = jest.fn()

jest.mock('@/shared/lib/server-reachable', () => ({
  isServerReachable: (...args: unknown[]) => mockIsServerReachable(...args),
}))

jest.mock('next-auth/react', () => ({
  signIn: (...args: unknown[]) => mockSignIn(...args),
}))

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: (...args: unknown[]) => mockReplace(...args),
    refresh: (...args: unknown[]) => mockRefresh(...args),
  }),
}))

import { CredentialsSignInForm } from '@/features/auth/ui/credentials-sign-in-form'

const mockLocationReplace = jest.fn()
const originalLocation = window.location

beforeAll(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, replace: mockLocationReplace },
  })
})

afterAll(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: originalLocation,
  })
})

describe('CredentialsSignInForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsServerReachable.mockResolvedValue(true)
  })

  it('renders email and password inputs', () => {
    render(<CredentialsSignInForm />)

    expect(screen.getByPlaceholderText('Email')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Пароль')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Забыли пароль?' })
    ).toHaveAttribute('href', '/forgot-password')
  })

  it('toggles password visibility without clearing the value', async () => {
    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    const passwordInput = screen.getByPlaceholderText('Пароль')

    await user.type(passwordInput, 'password123')

    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(passwordInput).toHaveValue('password123')

    await user.click(screen.getByRole('button', { name: 'Показать пароль' }))

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(passwordInput).toHaveValue('password123')

    await user.click(screen.getByRole('button', { name: 'Скрыть пароль' }))

    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(passwordInput).toHaveValue('password123')
  })

  it('signs in with what the fields show, even if typed before hydration', async () => {
    mockSignIn.mockResolvedValueOnce({ ok: true })
    render(<CredentialsSignInForm />)

    // Text typed into server-rendered HTML before React hydrated it reaches
    // the DOM but fires no change event React sees.
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!
    setValue.call(screen.getByPlaceholderText('Email'), 'test@example.com')
    setValue.call(screen.getByPlaceholderText('Пароль'), 'password123')
    fireEvent.submit(
      screen.getByRole('button', { name: 'Войти' }).closest('form')!
    )

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'test@example.com',
        password: 'password123',
        redirect: false,
        callbackUrl: '/',
      })
    )
  })

  it('keeps the server-rendered form from submitting natively', () => {
    const container = document.createElement('div')
    container.innerHTML = renderToString(<CredentialsSignInForm />)

    // A native submit before hydration must not put credentials in a URL.
    expect(container.querySelector('form')).toHaveAttribute('method', 'post')
    expect(container.querySelector('button[type="submit"]')).toBeDisabled()
  })

  it('shows error on failed sign-in', async () => {
    mockSignIn.mockResolvedValueOnce({ error: 'CredentialsSignin', ok: false })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText('Неверный email или пароль')
    ).toBeInTheDocument()
  })

  it('redirects to root on successful sign-in', async () => {
    mockSignIn.mockResolvedValueOnce({ ok: true })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    await waitFor(() => {
      expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      expect(mockLocationReplace).toHaveBeenCalledWith('/')
      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  it('redirects to callback URL on successful sign-in', async () => {
    mockSignIn.mockResolvedValueOnce({ ok: true })

    const user = userEvent.setup()
    render(<CredentialsSignInForm callbackUrl="/invite/token-1" />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    await waitFor(() => {
      expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      expect(mockLocationReplace).toHaveBeenCalledWith('/invite/token-1')
      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  it('disables submit button while submitting', async () => {
    let resolveSignIn: (value: unknown) => void = () => {}
    mockSignIn.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve
        })
    )

    render(<CredentialsSignInForm />)

    fireEvent.change(screen.getByPlaceholderText('Email'), {
      target: { value: 'test@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Пароль'), {
      target: { value: 'password123' },
    })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Войти' }).closest('form')!
    )

    expect(screen.getByRole('button', { name: 'Вход...' })).toBeDisabled()

    // signIn starts after the reachability probe settles.
    await waitFor(() => expect(mockSignIn).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Вход...' })).toBeDisabled()
    resolveSignIn({ error: 'CredentialsSignin' })
    await screen.findByRole('button', { name: 'Войти' })
  })

  it('shows a network error and re-enables submit when sign-in rejects', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('fetch failed'))

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
    expect(screen.getByPlaceholderText('Email')).toHaveValue('test@example.com')
  })

  it('shows a network error without calling signIn when the server is unreachable', async () => {
    // next-auth's signIn navigates to its error page instead of rejecting
    // when it cannot reach the server, so the form must not call it.
    mockIsServerReachable.mockResolvedValueOnce(false)

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
    expect(mockSignIn).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
  })

  it('keeps the wrong-credentials path when the server is reachable', async () => {
    mockSignIn.mockResolvedValueOnce({ error: 'CredentialsSignin' })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText('Неверный email или пароль')
    ).toBeInTheDocument()
    expect(mockIsServerReachable).toHaveBeenCalled()
    expect(
      screen.queryByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
  })

  it('calls onSwitchToRegister when footer link clicked', async () => {
    const onSwitchToRegister = jest.fn()
    const user = userEvent.setup()

    render(<CredentialsSignInForm onSwitchToRegister={onSwitchToRegister} />)

    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(onSwitchToRegister).toHaveBeenCalledTimes(1)
  })

  it('shows the too-many-attempts message when sign-in is rate limited', async () => {
    mockSignIn.mockResolvedValueOnce({
      error: 'CredentialsSignin',
      code: 'rate_limited',
      ok: false,
    })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText(
        'Слишком много попыток. Попробуйте через 15 минут.'
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Неверный email или пароль')
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
  })

  it('keeps the wrong-credentials message for the default credentials code', async () => {
    mockSignIn.mockResolvedValueOnce({
      error: 'CredentialsSignin',
      code: 'credentials',
      ok: false,
    })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText('Неверный email или пароль')
    ).toBeInTheDocument()
  })

  it('signs in on a /login?error= page instead of reporting the old error', async () => {
    // Without an explicit callbackUrl next-auth uses the current URL and
    // returns its error parameter as result.error even after a good password.
    mockSignIn.mockImplementationOnce(
      async (_provider: string, options: { callbackUrl?: string }) =>
        options.callbackUrl === undefined
          ? {
              ok: true,
              error: 'Configuration',
              url: '/login?error=Configuration',
            }
          : { ok: true, error: undefined, url: options.callbackUrl }
    )

    const user = userEvent.setup()
    render(<CredentialsSignInForm callbackUrl="/invite/token-1" />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    await waitFor(() =>
      expect(mockLocationReplace).toHaveBeenCalledWith('/invite/token-1')
    )
    expect(mockSignIn).toHaveBeenCalledWith(
      'credentials',
      expect.objectContaining({ callbackUrl: '/invite/token-1' })
    )
    expect(screen.queryByText('Неверный email или пароль')).toBeNull()
  })

  it('passes only the safe callback URL to signIn', async () => {
    mockSignIn.mockResolvedValueOnce({ ok: true })

    const user = userEvent.setup()
    render(<CredentialsSignInForm callbackUrl="//evil.com" />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith(
        'credentials',
        expect.objectContaining({ callbackUrl: '/' })
      )
    )
  })

  it('tells a server failure from a wrong password', async () => {
    mockSignIn.mockResolvedValueOnce({ error: 'Configuration', ok: false })

    const user = userEvent.setup()
    render(<CredentialsSignInForm />)

    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Войти' }))

    expect(
      await screen.findByText('Не удалось войти. Попробуйте позже.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Неверный email или пароль')).toBeNull()
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
  })

  it.each(['/\\evil.com', '//evil.com', '/..//evil.com', 'https://evil.com'])(
    'navigates to the fallback, never off-site, for callback %s',
    async (callbackUrl) => {
      mockSignIn.mockResolvedValueOnce({ ok: true })
      const user = userEvent.setup()
      render(<CredentialsSignInForm callbackUrl={callbackUrl} />)

      await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
      await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
      await user.click(screen.getByRole('button', { name: 'Войти' }))

      await waitFor(() => {
        expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      })
      expect(mockLocationReplace).toHaveBeenCalledWith('/')
      expect(mockReplace).not.toHaveBeenCalled()
    }
  )
})
