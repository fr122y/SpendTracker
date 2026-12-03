import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockSignInSwitch = jest.fn()
const mockRegisterSwitch = jest.fn()
const mockSearchParamsGet = jest.fn<string | null, [string]>(() => null)
const mockSignInFormProps = jest.fn()

jest.mock('next/navigation', () => ({
  useSearchParams: () => ({
    get: (key: string) => mockSearchParamsGet(key),
  }),
}))

jest.mock('@/features/auth/ui/credentials-sign-in-form', () => ({
  CredentialsSignInForm: (props: {
    onSwitchToRegister?: () => void
    defaultError?: string
  }) => {
    mockSignInFormProps(props)
    const { onSwitchToRegister } = props
    return (
      <div>
        <p>signin-form</p>
        <button
          type="button"
          onClick={() => {
            mockSignInSwitch()
            onSwitchToRegister?.()
          }}
        >
          switch-to-register
        </button>
      </div>
    )
  },
}))

jest.mock('@/features/auth/ui/register-form', () => ({
  RegisterForm: ({ onSwitchToSignIn }: { onSwitchToSignIn?: () => void }) => (
    <div>
      <p>register-form</p>
      <button
        type="button"
        onClick={() => {
          mockRegisterSwitch()
          onSwitchToSignIn?.()
        }}
      >
        switch-to-signin
      </button>
    </div>
  ),
}))

jest.mock('@/features/auth/ui/sign-in-button', () => ({
  SignInButton: () => <button type="button">google-button</button>,
}))

import { AuthTabs } from '@/features/auth/ui/auth-tabs'

describe('AuthTabs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSearchParamsGet.mockReturnValue(null)
  })

  it('makes both tabs at least 44px tall on phones only', () => {
    render(<AuthTabs />)

    for (const name of ['Вход', 'Регистрация']) {
      expect(screen.getByRole('button', { name })).toHaveClass(
        'min-h-11',
        'wide:min-h-0'
      )
    }
  })

  it('shows sign-in tab as active by default', () => {
    render(<AuthTabs />)

    expect(screen.getByRole('button', { name: 'Вход' })).toHaveClass(
      'text-emerald-400'
    )
    expect(screen.getByText('signin-form')).toBeInTheDocument()
  })

  it('switches to register form when register tab clicked', async () => {
    const user = userEvent.setup()
    render(<AuthTabs />)

    await user.click(screen.getByRole('button', { name: 'Регистрация' }))

    expect(screen.getByText('register-form')).toBeInTheDocument()
  })

  it('renders no Google button on either tab', async () => {
    const user = userEvent.setup()
    render(<AuthTabs />)

    expect(
      screen.queryByRole('button', { name: 'google-button' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('или')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Регистрация' }))
    expect(
      screen.queryByRole('button', { name: 'google-button' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('или')).not.toBeInTheDocument()
  })

  it('switches from sign-in child callback to register', async () => {
    const user = userEvent.setup()
    render(<AuthTabs />)

    await user.click(screen.getByRole('button', { name: 'switch-to-register' }))

    expect(mockSignInSwitch).toHaveBeenCalledTimes(1)
    expect(screen.getByText('register-form')).toBeInTheDocument()
  })

  it('switches from register child callback to sign-in', async () => {
    const user = userEvent.setup()
    render(<AuthTabs />)
    await user.click(screen.getByRole('button', { name: 'Регистрация' }))
    await user.click(screen.getByRole('button', { name: 'switch-to-signin' }))

    expect(mockRegisterSwitch).toHaveBeenCalledTimes(1)
    expect(screen.getByText('signin-form')).toBeInTheDocument()
  })

  it('shows reset success message on login redirect', () => {
    mockSearchParamsGet.mockImplementation((key: string) => {
      if (key === 'reset') {
        return 'success'
      }

      return null
    })

    render(<AuthTabs />)

    expect(
      screen.getByText('Пароль обновлён. Войдите с новым паролем.')
    ).toBeInTheDocument()
  })
  it('passes no account-linking error to the sign-in form', () => {
    mockSearchParamsGet.mockImplementation((key: string) =>
      key === 'error' ? 'OAuthAccountNotLinked' : null
    )

    render(<AuthTabs />)

    expect(mockSignInFormProps).toHaveBeenCalled()
    for (const [props] of mockSignInFormProps.mock.calls) {
      expect(props).not.toHaveProperty('defaultError')
    }
  })

  it('explains the redirect after an expired session', () => {
    mockSearchParamsGet.mockImplementation((key: string) =>
      key === 'reason' ? 'session-expired' : null
    )

    render(<AuthTabs />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Сессия истекла — войдите снова'
    )
  })
})
