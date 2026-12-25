// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ViewToggle } from '../src/components/ViewToggle'

describe('ViewToggle', () => {
  it('shows both options and marks the active one', () => {
    render(<ViewToggle value="list" onChange={() => {}} />)

    expect(screen.getByRole('radiogroup', { name: 'How to show this list' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'List view' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Picture view' })).toHaveAttribute('aria-checked', 'false')
  })

  it('reports the view that was picked', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ViewToggle value="list" onChange={onChange} />)

    await user.click(screen.getByRole('radio', { name: 'Picture view' }))
    expect(onChange).toHaveBeenLastCalledWith('grid')

    await user.click(screen.getByRole('radio', { name: 'List view' }))
    expect(onChange).toHaveBeenLastCalledWith('list')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('reflects the grid selection in the radio state', () => {
    render(<ViewToggle value="grid" onChange={() => {}} />)

    expect(screen.getByRole('radio', { name: 'Picture view' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'List view' })).toHaveAttribute('aria-checked', 'false')
  })
})
