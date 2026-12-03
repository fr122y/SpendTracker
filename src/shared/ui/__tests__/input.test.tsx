import { render, screen, fireEvent } from '@testing-library/react'

import { Input } from '../input'

describe('Input', () => {
  it('renders input element', () => {
    render(<Input placeholder="Enter text" />)
    expect(screen.getByPlaceholderText('Enter text')).toBeInTheDocument()
  })

  it('handles value changes', () => {
    const handleChange = jest.fn()
    render(<Input onChange={handleChange} />)

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'test' } })

    expect(handleChange).toHaveBeenCalled()
  })

  it('shows error message', () => {
    render(<Input error="Required field" />)
    expect(screen.getByText('Required field')).toBeInTheDocument()
  })

  it('links the error message to the field', () => {
    render(<Input label="Email" error="Required field" />)
    const input = screen.getByRole('textbox', { name: 'Email' })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Required field')
    expect(screen.getByRole('alert')).toHaveTextContent('Required field')
  })

  it('keeps a caller description next to the error', () => {
    render(
      <>
        <span id="hint">Hint text</span>
        <Input aria-describedby="hint" error="Required field" />
      </>
    )
    const input = screen.getByRole('textbox')
    expect(input).toHaveAccessibleDescription('Hint text Required field')
  })

  it('is not marked invalid without an error', () => {
    render(<Input aria-describedby="hint" />)
    const input = screen.getByRole('textbox')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).toHaveAttribute('aria-describedby', 'hint')
  })

  it('renders label when provided', () => {
    render(<Input label="Email" />)
    expect(screen.getByText('Email')).toBeInTheDocument()
  })

  it('is disabled when disabled prop is passed', () => {
    render(<Input disabled />)
    expect(screen.getByRole('textbox')).toBeDisabled()
  })

  it('is at least 44px tall on phones and compact on wide screens', () => {
    render(<Input />)
    expect(screen.getByRole('textbox')).toHaveClass('min-h-11', 'wide:min-h-0')
  })
})
