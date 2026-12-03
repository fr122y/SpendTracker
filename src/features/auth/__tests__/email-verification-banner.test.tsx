import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockResendEmailVerification = jest.fn()

jest.mock('@/shared/api', () => ({
  resendEmailVerification: (...args: unknown[]) =>
    mockResendEmailVerification(...args),
}))

const mockHandleRequestFailure = jest.fn(async (onOtherFailure?: () => void) =>
  onOtherFailure?.()
)

jest.mock('@/shared/lib/session-expiry', () => ({
  handleRequestFailure: (onOtherFailure?: () => void) =>
    mockHandleRequestFailure(onOtherFailure),
}))

import {
  EMAIL_BANNER_DISMISSED_KEY,
  EmailVerificationBanner,
} from '@/features/auth/ui/email-verification-banner'
import { NETWORK_ERROR_MESSAGE } from '@/shared/lib/network-error'

describe('EmailVerificationBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    window.sessionStorage.clear()
    mockResendEmailVerification.mockResolvedValue({
      success: true,
      message: 'Мы отправили письмо для подтверждения email.',
    })
  })

  it('renders unverified email state', () => {
    render(<EmailVerificationBanner email="user@example.com" />)

    expect(screen.getByText('Подтвердите email')).toBeInTheDocument()
    expect(screen.getByText(/user@example.com/)).toBeInTheDocument()
  })

  it('resends verification email and shows success', async () => {
    const user = userEvent.setup()
    render(<EmailVerificationBanner email="user@example.com" />)

    await user.click(screen.getByRole('button', { name: 'Отправить ещё раз' }))

    expect(mockResendEmailVerification).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText('Мы отправили письмо для подтверждения email.')
    ).toBeInTheDocument()
  })

  it('shows resend errors', async () => {
    mockResendEmailVerification.mockResolvedValueOnce({
      success: false,
      error: 'Не удалось отправить письмо. Попробуйте ещё раз',
    })
    const user = userEvent.setup()
    render(<EmailVerificationBanner email="user@example.com" />)

    await user.click(screen.getByRole('button', { name: 'Отправить ещё раз' }))

    expect(
      await screen.findByText('Не удалось отправить письмо. Попробуйте ещё раз')
    ).toBeInTheDocument()
  })

  it('shows the network message when the request fails and allows a retry', async () => {
    mockResendEmailVerification.mockRejectedValueOnce(
      new TypeError('Failed to fetch')
    )
    const user = userEvent.setup()
    render(<EmailVerificationBanner email="user@example.com" />)

    await user.click(screen.getByRole('button', { name: 'Отправить ещё раз' }))

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument()
    expect(mockHandleRequestFailure).toHaveBeenCalledTimes(1)
    const resend = screen.getByRole('button', { name: 'Отправить ещё раз' })
    expect(resend).toBeEnabled()

    await user.click(resend)

    expect(
      await screen.findByText('Мы отправили письмо для подтверждения email.')
    ).toBeInTheDocument()
    expect(screen.queryByText(NETWORK_ERROR_MESSAGE)).not.toBeInTheDocument()
  })

  it('hides for the rest of the session when dismissed', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <EmailVerificationBanner email="user@example.com" />
    )

    await user.click(screen.getByRole('button', { name: 'Скрыть напоминание' }))

    expect(screen.queryByText('Подтвердите email')).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(EMAIL_BANNER_DISMISSED_KEY)).toBe('1')

    // A later page view in the same session keeps it hidden
    unmount()
    render(<EmailVerificationBanner email="user@example.com" />)
    expect(screen.queryByText('Подтвердите email')).not.toBeInTheDocument()
  })

  it('shows again in a new session', () => {
    window.sessionStorage.removeItem(EMAIL_BANNER_DISMISSED_KEY)

    render(<EmailVerificationBanner email="user@example.com" />)

    expect(screen.getByText('Подтвердите email')).toBeInTheDocument()
  })
})
