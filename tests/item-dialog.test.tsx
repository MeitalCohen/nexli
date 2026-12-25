// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ItemDialog } from '../src/components/ItemDialog'
import { todayInput } from '../src/lib/utils'
import { makeItem, makeList } from './fixtures'

const mocks = vi.hoisted(() => ({
  notify: vi.fn(),
  uploadImage: vi.fn(),
  canLoadImage: vi.fn(),
}))

vi.mock('../src/state/AppContext', () => ({
  useApp: () => ({
    backend: { uploadImage: mocks.uploadImage },
    notify: mocks.notify,
  }),
}))

vi.mock('../src/lib/image', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/image')>()
  return { ...actual, canLoadImage: mocks.canLoadImage }
})

type Props = ComponentProps<typeof ItemDialog>

async function renderDialog(overrides: Partial<Props> = {}) {
  const props: Props = {
    open: true,
    mode: 'new',
    item: null,
    list: makeList(),
    canEdit: true,
    onClose: vi.fn(),
    onSubmit: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn(),
    ...overrides,
  }
  const view = render(<ItemDialog {...props} />)
  // The modal moves focus to the first field shortly after opening; wait for
  // that so typing later in a test cannot be redirected back to the name.
  if (props.open && props.canEdit) {
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus())
  }
  return { ...view, ...props }
}

beforeEach(() => {
  mocks.notify.mockReset()
  mocks.uploadImage.mockReset()
  mocks.canLoadImage.mockReset()
})

describe('ItemDialog', () => {
  it('refuses to save an item without a name', async () => {
    const user = userEvent.setup()
    const props = await renderDialog()

    await user.click(screen.getByRole('button', { name: 'Add item' }))

    expect(screen.getByText('Give it a name first.')).toBeInTheDocument()
    expect(props.onSubmit).not.toHaveBeenCalled()
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('submits a new item with trimmed name, note and purchase details', async () => {
    const user = userEvent.setup()
    const props = await renderDialog()

    await user.type(screen.getByLabelText('Name'), '  Catan  ')
    await user.type(screen.getByLabelText('Note'), '  Board game  ')
    await user.click(screen.getByRole('switch', { name: 'Already bought' }))

    expect(screen.getByLabelText('Date')).toHaveValue(todayInput())

    await user.clear(screen.getByLabelText('Store'))
    await user.type(screen.getByLabelText('Store'), ' Target ')
    await user.clear(screen.getByLabelText('Date'))
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2025-03-01' } })
    await user.type(screen.getByLabelText('Price'), '42.50')
    await user.click(screen.getByRole('button', { name: 'Shekels' }))

    await user.click(screen.getByRole('button', { name: 'Add item' }))

    expect(props.onSubmit).toHaveBeenCalledWith({
      title: 'Catan',
      note: 'Board game',
      imageUrl: null,
      checked: true,
      store: 'Target',
      purchasedAt: '2025-03-01',
      price: 42.5,
      currency: 'ILS',
    })
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1))
  })

  it('prefills an existing item and deletes it from edit mode', async () => {
    const user = userEvent.setup()
    const item = makeItem({
      title: 'Milk',
      note: 'Oat milk',
      checked: true,
      store: "Trader Joe's",
      purchasedAt: '2025-02-01',
      price: 4.5,
      currency: 'ILS',
      createdByName: 'Nimrod',
    })
    const props = await renderDialog({ mode: 'edit', item })

    expect(screen.getByLabelText('Name')).toHaveValue('Milk')
    expect(screen.getByLabelText('Note')).toHaveValue('Oat milk')
    expect(screen.getByLabelText('Store')).toHaveValue("Trader Joe's")
    expect(screen.getByLabelText('Price')).toHaveValue('4.5')
    expect(screen.getByRole('switch', { name: 'Already bought' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Shekels' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Nimrod')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Oat milk')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(props.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Oat milk', price: 4.5, currency: 'ILS' }),
    )

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(props.onDelete).toHaveBeenCalledTimes(1)
    expect(props.onClose).toHaveBeenCalled()
  })

  it('locks the form for viewers', async () => {
    await renderDialog({ mode: 'edit', item: makeItem({ title: 'Milk' }), canEdit: false })

    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByLabelText('Note')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()

  })

  it('uses a pasted image link, converting Google Images links', async () => {
    const user = userEvent.setup()
    mocks.canLoadImage.mockResolvedValue(true)
    const props = await renderDialog()

    await user.type(screen.getByLabelText('Name'), 'Catan')
    await user.click(screen.getByRole('button', { name: /Paste a link/ }))
    await user.type(
      screen.getByLabelText('Image link'),
      'https://www.google.com/imgres?imgurl=https%3A%2F%2Fexample.com%2Freal.jpg',
    )
    await user.click(screen.getByRole('button', { name: 'Use' }))

    await waitFor(() => expect(mocks.canLoadImage).toHaveBeenCalledWith('https://example.com/real.jpg'))
    expect(screen.getByRole('button', { name: 'Replace photo' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Image link')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add item' }))
    expect(props.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ imageUrl: 'https://example.com/real.jpg' }),
    )
  })

  it('explains when a pasted link does not load as an image', async () => {
    const user = userEvent.setup()
    mocks.canLoadImage.mockResolvedValue(false)
    await renderDialog()

    await user.click(screen.getByRole('button', { name: /Paste a link/ }))
    await user.type(screen.getByLabelText('Image link'), 'https://example.com/page')
    await user.click(screen.getByRole('button', { name: 'Use' }))

    expect(
      await screen.findByText(
        'That link did not load as an image. Try “Copy image address” from the picture itself.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Image link')).toBeInTheDocument()
  })

  it('removes a picture that was found or pasted', async () => {
    const user = userEvent.setup()
    const item = makeItem({ title: 'Tent', imageUrl: 'https://example.com/tent.jpg' })
    await renderDialog({ mode: 'edit', item })

    expect(screen.getByRole('button', { name: 'Replace photo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Remove/ }))
    expect(screen.queryByRole('button', { name: 'Replace photo' })).not.toBeInTheDocument()
    expect(screen.getByText('Add photo')).toBeInTheDocument()
  })

  it('uploads a chosen photo through the backend', async () => {
    mocks.uploadImage.mockResolvedValue('data:image/jpeg;base64,abc')
    render(<ItemDialog
      open
      mode="new"
      item={null}
      list={makeList()}
      canEdit
      onClose={vi.fn()}
      onSubmit={vi.fn().mockResolvedValue(undefined)}
    />)

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'tent.jpg', { type: 'image/jpeg' })] } })

    await waitFor(() => expect(mocks.uploadImage).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('button', { name: 'Replace photo' })).toBeInTheDocument()
  })

  it('shows a friendly error and notifies when saving fails', async () => {
    const user = userEvent.setup()
    const props = await renderDialog({ onSubmit: vi.fn().mockRejectedValue(new Error('That did not save.')) })

    await user.type(screen.getByLabelText('Name'), 'Catan')
    await user.click(screen.getByRole('button', { name: 'Add item' }))

    expect(await screen.findByText('That did not save.')).toBeInTheDocument()
    expect(mocks.notify).toHaveBeenCalledWith('That did not save. Try again?', 'error')
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('saves with Ctrl+Enter', async () => {
    const user = userEvent.setup()
    const props = await renderDialog()

    const name = screen.getByLabelText('Name')
    await user.type(name, 'Catan')
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true })

    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1))
  })

  it('does not render while closed', async () => {
    await renderDialog({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
