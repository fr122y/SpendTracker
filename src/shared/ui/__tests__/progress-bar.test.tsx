import { render, screen } from '@testing-library/react'

import { ProgressBar } from '../progress-bar'

describe('ProgressBar', () => {
  it('renders with correct ARIA attributes', () => {
    render(<ProgressBar value={50} max={100} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '50')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
  })

  it('displays label when provided', () => {
    render(<ProgressBar value={50} max={100} label="Progress" />)
    expect(screen.getByText('Progress')).toBeInTheDocument()
  })

  it('shows percentage text when showPercentage is true', () => {
    render(<ProgressBar value={75} max={100} showPercentage />)
    expect(screen.getByText('75%')).toBeInTheDocument()
  })

  it('keeps the value within the range and states the real share when over max', () => {
    // The bar does not know the unit of its values, so it names the share,
    // not raw amounts; a caller with money passes formatted aria-valuetext.
    render(<ProgressBar value={1500.5} max={1000} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '1000')
    expect(bar).toHaveAttribute('aria-valuetext', '150%')
  })

  it('has no value text within the range', () => {
    render(<ProgressBar value={50} max={100} />)
    expect(screen.getByRole('progressbar')).not.toHaveAttribute(
      'aria-valuetext'
    )
  })

  it('takes its name from the visible label', () => {
    render(<ProgressBar value={50} max={100} label="Бюджет проекта" />)
    expect(
      screen.getByRole('progressbar', { name: 'Бюджет проекта' })
    ).toBeInTheDocument()
  })

  it('takes its name from aria-label without a visible label', () => {
    render(<ProgressBar value={50} max={100} aria-label="Бюджет проекта" />)
    expect(
      screen.getByRole('progressbar', { name: 'Бюджет проекта' })
    ).toBeInTheDocument()
  })

  it('uses the caller value text', () => {
    render(
      <ProgressBar
        value={150}
        max={100}
        aria-label="Бюджет"
        aria-valuetext="150 ₽ из 100 ₽"
      />
    )
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      '150 ₽ из 100 ₽'
    )
  })
})
