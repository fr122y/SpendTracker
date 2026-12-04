import { act, render, screen, waitFor } from '@testing-library/react'
import { useRef } from 'react'

import { useRowRemovalFocus } from '../use-row-removal-focus'

function Row({ id }: { id: string }) {
  const rowRef = useRef<HTMLDivElement>(null)
  useRowRemovalFocus(rowRef)

  return (
    <div ref={rowRef} data-focus-row="" tabIndex={-1} data-testid={`row-${id}`}>
      <button type="button">Удалить {id}</button>
    </div>
  )
}

function Rows({
  ids,
  keepEmptyList = false,
}: {
  ids: string[]
  keepEmptyList?: boolean
}) {
  return (
    <div data-focus-row-list="" tabIndex={-1} data-testid="outer-list">
      {ids.length > 0 || keepEmptyList ? (
        <div data-focus-row-list="" tabIndex={-1} data-testid="inner-list">
          {ids.map((id) => (
            <Row key={id} id={id} />
          ))}
        </div>
      ) : (
        <p>Пусто</p>
      )}
      <button type="button">Другая кнопка</button>
    </div>
  )
}

function focusDeleteButton(id: string) {
  act(() => screen.getByRole('button', { name: `Удалить ${id}` }).focus())
}

describe('useRowRemovalFocus', () => {
  it('moves focus to the next row when the focused row leaves', async () => {
    const { rerender } = render(<Rows ids={['a', 'b', 'c']} />)
    focusDeleteButton('b')

    rerender(<Rows ids={['a', 'c']} />)

    await waitFor(() => expect(screen.getByTestId('row-c')).toHaveFocus())
  })

  it('moves focus to the previous row when the last row leaves', async () => {
    const { rerender } = render(<Rows ids={['a', 'b']} />)
    focusDeleteButton('b')

    rerender(<Rows ids={['a']} />)

    await waitFor(() => expect(screen.getByTestId('row-a')).toHaveFocus())
  })

  it('moves focus to the list when no row is left', async () => {
    const { rerender } = render(<Rows ids={['a']} keepEmptyList />)
    focusDeleteButton('a')

    rerender(<Rows ids={[]} keepEmptyList />)

    await waitFor(() => expect(screen.getByTestId('inner-list')).toHaveFocus())
  })

  it('moves focus to the outer list when the inner one leaves too', async () => {
    const { rerender } = render(<Rows ids={['a']} />)
    focusDeleteButton('a')

    rerender(<Rows ids={[]} />)

    await waitFor(() => expect(screen.getByTestId('outer-list')).toHaveFocus())
  })

  it('leaves focus alone when it was outside the row', async () => {
    const { rerender } = render(<Rows ids={['a', 'b']} />)
    const other = screen.getByRole('button', { name: 'Другая кнопка' })
    act(() => other.focus())
    act(() => other.blur())

    rerender(<Rows ids={['a']} />)
    await act(async () => {})

    expect(document.body).toHaveFocus()
  })
})
