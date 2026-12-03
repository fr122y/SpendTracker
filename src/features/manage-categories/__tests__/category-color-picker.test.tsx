import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'

import { CategoryColorPicker } from '../ui/category-color-picker'

function ControlledPicker({
  initial,
  onChange,
}: {
  initial: string | null
  onChange?: (color: string | null) => void
}) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <CategoryColorPicker
      name="Продукты"
      value={value}
      onChange={(color) => {
        setValue(color)
        onChange?.(color)
      }}
    />
  )
}

function radioTabIndexes() {
  return screen
    .getAllByRole('radio')
    .filter((radio) => radio.tabIndex === 0)
    .map((radio) => radio.getAttribute('aria-label'))
}

describe('CategoryColorPicker keyboard', () => {
  it('makes only the selected color a Tab stop', () => {
    render(<ControlledPicker initial="#4338ca" />)

    expect(radioTabIndexes()).toEqual(['Индиго'])
  })

  it('makes the first option a Tab stop when the value is not in the palette', () => {
    render(<ControlledPicker initial="#123456" />)

    expect(radioTabIndexes()).toEqual(['Автоматически'])
  })

  it('moves the choice and focus with the arrow keys', () => {
    const onChange = jest.fn()
    render(<ControlledPicker initial="#4338ca" onChange={onChange} />)

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Индиго' }), {
      key: 'ArrowRight',
    })

    const next = screen.getByRole('radio', { name: 'Фиолетовый' })
    expect(onChange).toHaveBeenLastCalledWith('#7e22ce')
    expect(next).toHaveAttribute('aria-checked', 'true')
    expect(next).toHaveFocus()

    fireEvent.keyDown(next, { key: 'ArrowUp' })
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Индиго' }), {
      key: 'ArrowLeft',
    })

    expect(onChange).toHaveBeenLastCalledWith('#0369a1')
    expect(screen.getByRole('radio', { name: 'Голубой' })).toHaveFocus()
    expect(radioTabIndexes()).toEqual(['Голубой'])
  })

  it('wraps around at both ends', () => {
    const onChange = jest.fn()
    render(<ControlledPicker initial={null} onChange={onChange} />)

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Автоматически' }), {
      key: 'ArrowLeft',
    })
    expect(onChange).toHaveBeenLastCalledWith('#4d7c0f')
    expect(screen.getByRole('radio', { name: 'Оливковый' })).toHaveFocus()

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Оливковый' }), {
      key: 'ArrowDown',
    })
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('radio', { name: 'Автоматически' })).toHaveFocus()
  })

  it('jumps to the first and last option with Home and End', () => {
    const onChange = jest.fn()
    render(<ControlledPicker initial="#4338ca" onChange={onChange} />)

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Индиго' }), {
      key: 'End',
    })
    expect(onChange).toHaveBeenLastCalledWith('#4d7c0f')

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Оливковый' }), {
      key: 'Home',
    })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('ignores other keys', () => {
    const onChange = jest.fn()
    render(<ControlledPicker initial="#4338ca" onChange={onChange} />)

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Индиго' }), {
      key: 'a',
    })

    expect(onChange).not.toHaveBeenCalled()
  })
})
