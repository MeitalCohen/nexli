// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  Avatar,
  AvatarStack,
  ConfirmDialog,
  CurrencyPicker,
  Menu,
  Modal,
  Segmented,
  Switch,
} from '../src/components/ui'
import type { Contributor } from '../src/lib/types'

describe('Modal', () => {
  it('renders nothing when closed', () => {
    render(
      <Modal open={false} onClose={() => {}} title="Hidden">
        body
      </Modal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders the title, children and footer in a labelled dialog', () => {
    render(
      <Modal open onClose={() => {}} title="Add an item" subtitle="Groceries" footer={<button>Save</button>}>
        <p>body</p>
      </Modal>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Add an item' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('Groceries')).toBeInTheDocument()
    expect(screen.getByText('body')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('closes on Escape and on the close button', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="Add an item">
        body
      </Modal>,
    )

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('locks page scrolling while open and restores it on unmount', () => {
    document.body.style.overflow = 'auto'
    const { unmount } = render(
      <Modal open onClose={() => {}} title="Add an item">
        body
      </Modal>,
    )
    expect(document.body.style.overflow).toBe('hidden')

    unmount()
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })

  it('focuses the first field after opening', async () => {
    render(
      <Modal open onClose={() => {}} title="Add an item">
        <input aria-label="Name" />
      </Modal>,
    )

    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus())
  })
})

describe('ConfirmDialog', () => {
  it('calls onConfirm and onClose from the right buttons', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(
      <ConfirmDialog
        open
        title="Delete list?"
        description="It will be gone."
        confirmLabel="Delete list"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    )

    expect(screen.getByText('It will be gone.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete list' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Menu', () => {
  it('opens from the trigger, runs an action and closes', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(
      <Menu
        trigger={<button type="button">Options</button>}
        actions={[
          { label: 'Edit', onSelect },
          { label: 'Archive', onSelect: vi.fn(), disabled: true },
        ]}
      />,
    )

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Options' }))

    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Archive' })).toBeDisabled()

    await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes on Escape and on an outside click', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <button type="button">Outside</button>
        <Menu
          trigger={<button type="button">Options</button>}
          actions={[{ label: 'Edit', onSelect: vi.fn() }]}
        />
      </div>,
    )

    await user.click(screen.getByRole('button', { name: 'Options' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Options' }))
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('small controls', () => {
  it('Switch reports the next value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} label="Already bought" />)

    await user.click(screen.getByRole('switch', { name: 'Already bought' }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('Segmented reports the picked value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Segmented
        label="Sort"
        value="manual"
        onChange={onChange}
        options={[
          { value: 'manual', label: 'Manual' },
          { value: 'name', label: 'Name' },
        ]}
      />,
    )

    expect(screen.getByRole('radio', { name: 'Manual' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: 'Name' }))
    expect(onChange).toHaveBeenCalledWith('name')
  })

  it('CurrencyPicker marks the active currency', () => {
    const onChange = vi.fn()
    render(<CurrencyPicker value="USD" onChange={onChange} currencies={['USD', 'ILS', 'EUR']} />)

    const usd = screen.getByRole('button', { name: 'US dollars' })
    expect(usd).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Shekels' }))
    expect(onChange).toHaveBeenCalledWith('ILS')
    // Unknown currencies keep their code as the label.
    expect(screen.getByRole('button', { name: 'EUR' })).toBeInTheDocument()
  })

  it('Avatar shows initials and a stable label', () => {
    render(<Avatar name="Meital Cohen" email="meital@example.com" />)
    const avatar = screen.getByRole('img', { name: 'Meital Cohen' })
    expect(avatar).toHaveTextContent('MC')
    expect(avatar).toHaveAttribute('title', 'Meital Cohen · meital@example.com')
  })

  it('AvatarStack shows the first people and the overflow count', () => {
    const people: Contributor[] = [
      { id: '1', name: 'Meital Cohen', count: 2 },
      { id: '2', name: 'Nimrod Wainberg', count: 1 },
      { id: '3', name: 'Dana Levi', count: 1 },
      { id: '4', name: 'Noa Cohen', count: 1 },
      { id: '5', name: 'Amit Bar', count: 1 },
    ]
    render(<AvatarStack people={people} max={3} />)

    expect(screen.getByRole('img', { name: 'Meital Cohen' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Dana Levi' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Noa Cohen' })).not.toBeInTheDocument()
    expect(screen.getByText('+2')).toHaveAttribute('title', 'Noa Cohen, Amit Bar')
  })
})
