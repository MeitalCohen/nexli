// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ItemsView } from '../src/components/ItemsView'
import { formatPrice } from '../src/lib/utils'
import { ThemeProvider } from '../src/state/ThemeContext'
import { makeItem, makeList } from './fixtures'

const items = [
  makeItem({ title: 'Milk', note: 'Oat milk', price: 4.5 }),
  makeItem({ title: 'Tent', checked: true, store: 'Decathlon', price: 89, purchasedAt: '2025-02-01' }),
]

function renderView(view: 'list' | 'grid', overrides: Partial<Parameters<typeof ItemsView>[0]> = {}) {
  const props = {
    items,
    list: makeList(),
    canEdit: true,
    onToggle: vi.fn(),
    onOpen: vi.fn(),
    onReorder: vi.fn(),
    ...overrides,
  }
  render(
    <ThemeProvider>
      <ItemsView view={view} {...props} />
    </ThemeProvider>,
  )
  return props
}

describe('ItemsView', () => {
  it('shows rows in list view, with notes and purchase details', () => {
    renderView('list')

    expect(screen.getByText('Milk')).toBeInTheDocument()
    expect(screen.getByText('Oat milk')).toBeInTheDocument()
    expect(screen.getByText('Tent')).toBeInTheDocument()
    expect(screen.getByText('Decathlon')).toBeInTheDocument()
    // The grid-only "Open …" button is not used for rows.
    expect(screen.queryByRole('button', { name: 'Open Milk' })).not.toBeInTheDocument()
  })

  it('shows picture tiles in grid view', () => {
    renderView('grid')

    expect(screen.getByRole('button', { name: 'Open Milk' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Tent' })).toBeInTheDocument()
    expect(screen.getByText('Milk')).toBeInTheDocument()
    // Prices are shown under the name in the picture view.
    expect(screen.getByText(formatPrice(4.5, 'USD'))).toBeInTheDocument()
    expect(screen.getByText(formatPrice(89, 'USD'))).toBeInTheDocument()
  })

  it('opens an item from its picture tile', async () => {
    const user = userEvent.setup()
    const props = renderView('grid')

    await user.click(screen.getByRole('button', { name: 'Open Milk' }))
    expect(props.onOpen).toHaveBeenCalledWith(items[0])
  })

  it('opens an item from its row', async () => {
    const user = userEvent.setup()
    const props = renderView('list')

    await user.click(screen.getByText('Milk'))
    expect(props.onOpen).toHaveBeenCalledWith(items[0])
  })

  it('ticks an item from either view', async () => {
    const user = userEvent.setup()
    const props = renderView('grid')

    await user.click(screen.getAllByRole('checkbox')[0])
    expect(props.onToggle).toHaveBeenCalledWith(items[0])
  })

  it('hides editing affordances for viewers', () => {
    renderView('grid', { canEdit: false })

    expect(screen.queryByRole('button', { name: 'Reorder Milk' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')[0]).toBeDisabled()
  })

  it('shows the drag handle only when the list can be reordered', () => {
    renderView('list', { canEdit: true, sortable: true })
    expect(screen.getByRole('button', { name: 'Reorder Milk' })).toBeInTheDocument()
  })
})
