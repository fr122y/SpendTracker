import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockRegisterUser = jest.fn()
const mockSignIn = jest.fn()
const mockReplace = jest.fn()
const mockRefresh = jest.fn()

jest.mock('@/shared/api', () => ({
  registerUser: (...args: unknown[]) => mockRegisterUser(...args),
}))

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

import { RegisterForm } from '@/features/auth/ui/register-form'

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

describe('RegisterForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockRegisterUser.mockResolvedValue({ success: true })
    mockSignIn.mockResolvedValue({ ok: true })
    mockIsServerReachable.mockResolvedValue(true)
  })

  it('renders all registration fields', () => {
    render(<RegisterForm />)

    expect(screen.getByPlaceholderText('Имя')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Email')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Пароль')).toBeInTheDocument()
    expect(
      screen.getByPlaceholderText('Подтвердите пароль')
    ).toBeInTheDocument()
  })

  it('toggles password fields independently without clearing values', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)

    const passwordInput = screen.getByPlaceholderText('Пароль')
    const confirmPasswordInput =
      screen.getByPlaceholderText('Подтвердите пароль')

    await user.type(passwordInput, 'password123')
    await user.type(confirmPasswordInput, 'password124')

    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(confirmPasswordInput).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Показать пароль' }))

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(confirmPasswordInput).toHaveAttribute('type', 'password')
    expect(passwordInput).toHaveValue('password123')
    expect(confirmPasswordInput).toHaveValue('password124')

    await user.click(
      screen.getByRole('button', { name: 'Показать подтверждение пароля' })
    )

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(confirmPasswordInput).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Скрыть пароль' }))
    await user.click(
      screen.getByRole('button', { name: 'Скрыть подтверждение пароля' })
    )

    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(confirmPasswordInput).toHaveAttribute('type', 'password')
    expect(passwordInput).toHaveValue('password123')
    expect(confirmPasswordInput).toHaveValue('password124')
  })

  it('shows mismatch error and does not call register action', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password124'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(await screen.findByText('Пароли не совпадают')).toBeInTheDocument()
    expect(mockRegisterUser).not.toHaveBeenCalled()
  })

  it('calls registerUser with form payload on valid submit', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    await waitFor(() => {
      expect(mockRegisterUser).toHaveBeenCalledWith({
        name: 'Тест',
        email: 'test@example.com',
        password: 'password123',
      })
    })
  })

  it('shows server-returned error', async () => {
    mockRegisterUser.mockResolvedValueOnce({
      success: false,
      error: 'Пользователь с таким email уже существует',
    })

    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(
      await screen.findByText('Пользователь с таким email уже существует')
    ).toBeInTheDocument()
  })

  it('shows a network error and re-enables submit when registration rejects', async () => {
    mockRegisterUser.mockRejectedValueOnce(new Error('fetch failed'))

    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(
      await screen.findByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Зарегистрироваться' })
    ).toBeEnabled()
    expect(mockSignIn).not.toHaveBeenCalled()
  })

  it('shows a network error and re-enables submit when auto sign-in rejects', async () => {
    mockSignIn.mockRejectedValueOnce(new Error('fetch failed'))

    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(
      await screen.findByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Зарегистрироваться' })
    ).toBeEnabled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
  })

  it('shows a network error without calling signIn when the server is unreachable after registration', async () => {
    mockIsServerReachable.mockResolvedValueOnce(false)

    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    expect(
      await screen.findByText(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Зарегистрироваться' })
    ).toBeEnabled()
    expect(mockRegisterUser).toHaveBeenCalled()
    expect(mockSignIn).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockLocationReplace).not.toHaveBeenCalled()
  })

  it('auto-signs in after successful registration', async () => {
    const user = userEvent.setup()
    render(<RegisterForm />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'test@example.com',
        password: 'password123',
        redirect: false,
      })
      // Replace, so browser Back does not return to /login.
      expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      expect(mockLocationReplace).toHaveBeenCalledWith('/')
      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  it('auto-signs in with callback URL after successful registration', async () => {
    const user = userEvent.setup()
    render(<RegisterForm callbackUrl="/invite/token-1" />)

    await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
    await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
    await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
    await user.type(
      screen.getByPlaceholderText('Подтвердите пароль'),
      'password123'
    )
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'test@example.com',
        password: 'password123',
        redirect: false,
      })
      // Replace, so browser Back does not return to /login.
      expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      expect(mockLocationReplace).toHaveBeenCalledWith('/invite/token-1')
      expect(mockReplace).not.toHaveBeenCalled()
    })
  })

  it('disables submit button while submitting', async () => {
    let resolveRegister: (value: unknown) => void = () => {}
    mockRegisterUser.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRegister = resolve
        })
    )

    render(<RegisterForm />)

    fireEvent.change(screen.getByPlaceholderText('Имя'), {
      target: { value: 'Тест' },
    })
    fireEvent.change(screen.getByPlaceholderText('Email'), {
      target: { value: 'test@example.com' },
    })
    fireEvent.change(screen.getByPlaceholderText('Пароль'), {
      target: { value: 'password123' },
    })
    fireEvent.change(screen.getByPlaceholderText('Подтвердите пароль'), {
      target: { value: 'password123' },
    })
    fireEvent.submit(
      screen
        .getByRole('button', { name: 'Зарегистрироваться' })
        .closest('form')!
    )

    expect(
      screen.getByRole('button', { name: 'Регистрация...' })
    ).toBeDisabled()

    resolveRegister({ success: false, error: 'error' })
    await screen.findByRole('button', { name: 'Зарегистрироваться' })
  })
  it.each(['/\\evil.com', '//evil.com', '/..//evil.com', 'https://evil.com'])(
    'navigates to the fallback, never off-site, for callback %s',
    async (callbackUrl) => {
      const user = userEvent.setup()
      render(<RegisterForm callbackUrl={callbackUrl} />)

      await user.type(screen.getByPlaceholderText('Имя'), 'Тест')
      await user.type(screen.getByPlaceholderText('Email'), 'test@example.com')
      await user.type(screen.getByPlaceholderText('Пароль'), 'password123')
      await user.type(
        screen.getByPlaceholderText('Подтвердите пароль'),
        'password123'
      )
      await user.click(
        screen.getByRole('button', { name: 'Зарегистрироваться' })
      )

      await waitFor(() => {
        expect(mockLocationReplace).toHaveBeenCalledTimes(1)
      })
      expect(mockLocationReplace).toHaveBeenCalledWith('/')
      expect(mockReplace).not.toHaveBeenCalled()
    }
  )
})
