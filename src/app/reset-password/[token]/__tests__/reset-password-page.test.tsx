import { render, screen } from '@testing-library/react'

const mockGetPasswordResetTokenStatus = jest.fn()

jest.mock('@/shared/api', () => ({
  getPasswordResetTokenStatus: (...args: unknown[]) =>
    mockGetPasswordResetTokenStatus(...args),
}))

jest.mock('@/features/auth', () => ({
  ResetPasswordForm: ({ token }: { token: string }) => (
    <div>reset form {token}</div>
  ),
}))

import ResetPasswordPage from '../page'

async function renderPage(token: string) {
  render(await ResetPasswordPage({ params: Promise.resolve({ token }) }))
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows the form for a valid link', async () => {
    mockGetPasswordResetTokenStatus.mockResolvedValueOnce('valid')

    await renderPage('token-1')

    expect(mockGetPasswordResetTokenStatus).toHaveBeenCalledWith('token-1')
    expect(screen.getByText('reset form token-1')).toBeInTheDocument()
  })

  it('tells the user to open the newest email for a replaced link', async () => {
    mockGetPasswordResetTokenStatus.mockResolvedValueOnce('superseded')

    await renderPage('old-token')

    expect(screen.getByText('Ссылка устарела')).toBeInTheDocument()
    expect(
      screen.getByText('Откройте самое свежее письмо.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Ссылка уже использована')
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Запросить новую ссылку' })
    ).toHaveAttribute('href', '/forgot-password')
  })

  it('keeps the used-link text for a consumed link', async () => {
    mockGetPasswordResetTokenStatus.mockResolvedValueOnce('used')

    await renderPage('used-token')

    expect(screen.getByText('Ссылка уже использована')).toBeInTheDocument()
  })
})
