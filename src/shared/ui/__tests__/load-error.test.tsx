import { fireEvent, render, screen } from '@testing-library/react'

import { LoadError } from '../load-error'

describe('LoadError', () => {
  it('announces the message as an alert', () => {
    render(<LoadError>Не удалось загрузить операции.</LoadError>)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не удалось загрузить операции.'
    )
  })

  it('shows no retry button without a retry handler', () => {
    render(<LoadError>Не удалось загрузить операции.</LoadError>)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('retries the load from its button', () => {
    const onRetry = jest.fn()
    render(
      <LoadError onRetry={onRetry}>
        Не удалось загрузить общие бюджеты.
      </LoadError>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
