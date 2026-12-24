import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE_URL ?? process.argv[2] ?? 'http://localhost:5180'
const EXPECTED_VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version

function defaultChrome() {
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  return '/usr/bin/google-chrome'
}

const CHROME = process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? defaultChrome()
const SHOTS = path.resolve(process.env.SHOTS_DIR ?? '.shots')
const PROFILE = path.join(os.tmpdir(), 'nexli-chrome-profile')

try {
  const response = await fetch(BASE, { redirect: 'follow' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
} catch (error) {
  console.error(`No app at ${BASE} (${String(error)}).`)
  console.error('Start it with `npm run dev` or `npm run preview`, or pass BASE_URL=<url>.')
  process.exit(1)
}

rmSync(PROFILE, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })


const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  userDataDir: PROFILE,
  args: ['--no-sandbox', '--disable-breakpad', '--disable-crash-reporter', '--hide-scrollbars', '--force-color-profile=srgb'],
  defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 2 },
})

const page = await browser.newPage()
const errors = []
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
page.on('pageerror', (err) => errors.push(String(err)))

const text = (sel) => page.$eval(sel, (el) => el.textContent?.trim() ?? '')
const bodyText = () => page.evaluate(() => document.body.innerText)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function clickByText(selector, needle, root = null) {
  const handle = await page.evaluateHandle(
    (sel, txt, scopeSel) => {
      const scope = scopeSel ? document.querySelector(scopeSel) : document
      if (!scope) return null
      return [...scope.querySelectorAll(sel)].find((el) => (el.textContent ?? '').includes(txt)) ?? null
    },
    selector,
    needle,
    root,
  )
  const element = handle.asElement()
  if (!element) throw new Error(`No ${selector} containing “${needle}”${root ? ` inside ${root}` : ''}`)
  await element.click()
}

async function settle() {
  await page.evaluate(() => document.fonts.ready)
  await wait(450)
}

async function openList(name) {
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await settle()
  await page.click(`a[aria-label="Open ${name}"]`)
  await page.waitForSelector('h1')
  await settle()
}

try {
  // ------------------------------------------------------------------- home
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await settle()
  await page.screenshot({ path: path.join(SHOTS, 'home.png'), fullPage: true })

  const cards = await page.$$eval('article h3', (nodes) => nodes.map((n) => n.textContent?.trim()))
  check('home lists the seeded lists', cards.length === 3, cards.join(' | '))
  check('home shows progress copy', (await page.content()).includes('bought · 6 total'))
  check(
    'the footer shows the app version',
    (await bodyText()).includes(`v${EXPECTED_VERSION}`),
    `v${EXPECTED_VERSION}`,
  )

  // ------------------------------------------------------- search the lists
  await page.type('input[aria-label="Search lists"]', 'groc')
  await wait(350)
  const filteredCards = await page.$$eval('article h3', (els) => els.map((el) => el.textContent?.trim() ?? ''))
  check('searching filters the list cards', filteredCards.length === 1 && filteredCards[0] === 'Weekly groceries', filteredCards.join(', '))
  await page.click('button[aria-label="Clear search"]')
  await wait(300)
  const restoredCards = await page.$$eval('article h3', (els) => els.length)
  check('clearing the search shows every list', restoredCards === 3, `${restoredCards} cards`)

  // ---------------------------------------- old demo data survives the rename
  // Move the seeded data back to each previous name and check it migrates.
  for (const oldKey of ['tally.local.v1', 'gather.local.v1']) {
    const demoDb = await page.evaluate(() => localStorage.getItem('nexli.local.v1'))
    await page.evaluate(
      (key, value) => {
        localStorage.setItem(key, value)
        localStorage.removeItem('nexli.local.v1')
      },
      oldKey,
      demoDb,
    )
    await page.reload({ waitUntil: 'networkidle2' })
    await settle()
    const migrated = await page.evaluate(
      (key) => Boolean(localStorage.getItem('nexli.local.v1')) && !localStorage.getItem(key),
      oldKey,
    )
    const migratedCards = await page.$$eval('article h3', (els) => els.length)
    check(`lists survive the rename migration from ${oldKey}`, migrated && migratedCards === 3)
  }

  // --------------------------------------------------------- reorder the lists
  const cardsBefore = await page.$$eval('article h3', (els) => els.map((el) => el.textContent?.trim() ?? ''))
  const listHandles = await page.$$('button[aria-label^="Reorder "]')
  const fromBox = await listHandles[0].boundingBox()
  const toBox = await listHandles[2].boundingBox()
  if (fromBox && toBox) {
    await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(fromBox.x + 12, fromBox.y + 12, { steps: 6 })
    await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2 + 30, { steps: 18 })
    await page.mouse.up()
    await wait(1000)
  }
  const cardsAfter = await page.$$eval('article h3', (els) => els.map((el) => el.textContent?.trim() ?? ''))
  check(
    'lists can be dragged into a new order',
    cardsAfter[0] !== cardsBefore[0] && cardsAfter.length === cardsBefore.length,
    `${cardsBefore.join(', ')} → ${cardsAfter.join(', ')}`,
  )

  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  const cardsReloaded = await page.$$eval('article h3', (els) => els.map((el) => el.textContent?.trim() ?? ''))
  check('the list order is saved', cardsReloaded.join('|') === cardsAfter.join('|'), cardsReloaded.join(', '))

  // -------------------------------------------------------------- list page
  await page.click('a[aria-label="Open Board games"]')
  await page.waitForSelector('h1')
  await settle()
  const title = await text('h1')
  check('opens the list', title === 'Board games', title)

  const totalsText = () =>
    page.evaluate(() => {
      const label = [...document.querySelectorAll('span')].find(
        (el) => el.textContent?.trim() === 'Bought so far',
      )
      return label?.parentElement?.textContent ?? ''
    })
  check(
    'the totals split shekels and dollars',
    (await totalsText()).includes('₪120') && (await totalsText()).includes('$44.90'),
    await totalsText(),
  )
  check('the browser tab names the list', (await page.title()).includes('Board games · Nexli'), await page.title())
  const rows = await page.$$('li')
  check('list renders six items', rows.length === 6, `${rows.length} rows`)
  await page.screenshot({ path: path.join(SHOTS, 'list.png'), fullPage: true })

  // ------------------------------------------------------------- add an item
  const beforeDuplicate = await page.$$eval('li', (els) => els.length)
  await page.type('input[aria-label="New item"]', 'catan')
  await page.keyboard.press('Enter')
  await wait(400)
  const duplicateWarning = await bodyText()
  const afterDuplicate = await page.$$eval('li', (els) => els.length)
  check(
    'a duplicate name is refused with a warning',
    duplicateWarning.includes('already on this list') && afterDuplicate === beforeDuplicate,
    `${beforeDuplicate} → ${afterDuplicate} rows`,
  )
  await page.click('input[aria-label="New item"]')
  await page.keyboard.press('End')
  for (let i = 0; i < 10; i++) await page.keyboard.press('Backspace')

  await page.type('input[aria-label="New item"]', 'Everdell')
  await page.keyboard.press('Enter')
  await wait(600)
  const afterAdd = await page.$eval('ul', (el) => el.textContent ?? '')
  check('adds an item from the quick bar', afterAdd.includes('Everdell'))

  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  const afterReload = await page.$eval('ul', (el) => el.textContent ?? '')
  check('the new item survives a reload', afterReload.includes('Everdell'))

  // -------------------------------------------------------------- reordering
  const orderBefore = await page.$$eval('li', (els) => els.map((el) => el.querySelector('p')?.textContent ?? ''))
  const handles = await page.$$('li button[aria-label^="Reorder"]')
  const first = await handles[0].boundingBox()
  const third = await handles[2].boundingBox()
  if (first && third) {
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
    await page.mouse.down()
    await page.mouse.move(first.x + first.width / 2, first.y + 10, { steps: 5 })
    await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2, { steps: 15 })
    await page.mouse.up()
    await wait(900)
  }
  const orderAfter = await page.$$eval('li', (els) => els.map((el) => el.querySelector('p')?.textContent ?? ''))
  check(
    'dragging an item reorders the list',
    orderAfter[0] !== orderBefore[0] && orderAfter.includes(orderBefore[0]),
    `${orderBefore.slice(0, 3).join(', ')} → ${orderAfter.slice(0, 3).join(', ')}`,
  )

  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  const orderReloaded = await page.$$eval('li', (els) => els.map((el) => el.querySelector('p')?.textContent ?? ''))
  check('the new order is saved', orderReloaded.join('|') === orderAfter.join('|'), orderReloaded.slice(0, 3).join(', '))

  // ---------------------------------------------------------------- toggling
  const firstUnchecked = await page.$$eval('li [role="checkbox"]', (nodes) =>
    nodes.findIndex((n) => n.getAttribute('aria-checked') === 'false'),
  )
  const boxes = await page.$$('li [role="checkbox"]')
  const tickedTitle = await boxes[firstUnchecked].evaluate(
    (el) => el.closest('li')?.querySelector('p')?.textContent?.trim() ?? '',
  )
  await boxes[firstUnchecked].click()
  await wait(500)

  // Ticking opens the "where and when" popup straight away.
  await page.waitForSelector('[role="dialog"]')
  const buyTitle = await text('[role="dialog"] h2')
  check('ticking opens the buy details popup', buyTitle.includes(tickedTitle), buyTitle)
  await page.screenshot({ path: path.join(SHOTS, 'purchase-popup.png') })
  await clickByText('button', 'Skip for now', '[role="dialog"]')
  await wait(500)

  // The row moves to the Bought group, so look it up again by title.
  const checkedNow = await page.$$eval(
    'li',
    (els, title) => {
      const row = els.find((el) => el.querySelector('p')?.textContent?.trim() === title)
      return row?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') ?? null
    },
    tickedTitle,
  )
  check('skipping still marks it bought', checkedNow === 'true', tickedTitle)
  check('skipping keeps the where & when link', (await bodyText()).includes('Where & when?'))

  const layout = await page.$$eval('li', (els) =>
    els.map((el) => ({
      title: el.querySelector('p')?.textContent?.trim() ?? '',
      checked: el.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true',
    })),
  )
  const lastOpen = layout.map((row) => row.checked).lastIndexOf(false)
  const firstBought = layout.findIndex((row) => row.checked)
  check(
    'bought items sink to the end of the list',
    firstBought === -1 || firstBought > lastOpen,
    `${firstBought} checked, last open at ${lastOpen}`,
  )
  const boughtRows = layout.filter((row) => row.checked)
  check(
    'the last item marked is first in Bought',
    boughtRows[0]?.title === tickedTitle,
    boughtRows.map((row) => row.title).join(', '),
  )
  const hasBoughtHeading = await page.evaluate(() =>
    [...document.querySelectorAll('span')].some((el) => el.textContent?.trim() === 'Bought'),
  )
  check('the bought group has its own heading', hasBoughtHeading)

  // ------------------------------------------- filling the popup saves details
  const nextBox = await page.$('li [role="checkbox"][aria-checked="false"]')
  const nextTitle = await nextBox.evaluate(
    (el) => el.closest('li')?.querySelector('p')?.textContent?.trim() ?? '',
  )
  await nextBox.click()
  await page.waitForSelector('[role="dialog"]')
  // The modal focuses its first field after a short delay; let that settle before typing.
  await wait(350)
  await page.click('#purchase-store')
  await page.type('#purchase-store', 'eBay')
  await page.click('#purchase-price')
  await page.type('#purchase-price', '12')
  await clickByText('button', 'Save details', '[role="dialog"]')
  await wait(700)
  const savedRow = await page.evaluate((title) => {
    const row = [...document.querySelectorAll('li')].find(
      (el) => el.querySelector('p')?.textContent?.trim() === title,
    )
    return row?.textContent ?? ''
  }, nextTitle)
  check('the popup saves where and how much', savedRow.includes('eBay') && savedRow.includes('$12'), savedRow.trim())

  // --------------------------------------------------- sort and search items
  const openTitles = () =>
    page.$$eval('li', (els) =>
      els
        .filter((el) => el.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'false')
        .map((el) => el.querySelector('p')?.textContent?.trim() ?? ''),
    )

  await page.click('button[aria-label="Sort items"]')
  await clickByText('button', 'Name (A–Z)')
  await wait(350)
  const nameOrder = await openTitles()
  const alphabetical = [...nameOrder].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  check('open items can be sorted by name', nameOrder.join('|') === alphabetical.join('|'), nameOrder.join(', '))

  await page.click('button[aria-label="Sort items"]')
  await clickByText('button', 'Date added')
  await wait(350)
  const dateOrder = await openTitles()
  check(
    'open items can be sorted by date added',
    dateOrder[0] === 'Everdell' && dateOrder.join('|') !== nameOrder.join('|'),
    dateOrder.join(', '),
  )

  await page.click('button[aria-label="Sort items"]')
  await clickByText('button', 'Manual order')
  await wait(300)

  await page.type('input[aria-label="Search items"]', 'cat')
  await wait(350)
  const openMatch = await page.$$eval('li', (els) => els.map((el) => el.querySelector('p')?.textContent?.trim() ?? ''))
  check('searching filters the open items', openMatch.length === 1 && openMatch[0] === 'Catan', openMatch.join(', '))

  await page.click('input[aria-label="Search items"]')
  await page.keyboard.press('End')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Backspace')
  await page.type('input[aria-label="Search items"]', 'ticket')
  await wait(350)
  const boughtMatch = await page.$$eval('li', (els) => els.map((el) => el.querySelector('p')?.textContent?.trim() ?? ''))
  check(
    'searching also finds bought items',
    boughtMatch.length === 1 && boughtMatch[0] === 'Ticket to Ride',
    boughtMatch.join(', '),
  )
  await page.click('button[aria-label="Clear search"]')
  await wait(300)

  // ------------------------------------------------------------ picture view
  const rowCount = await page.$$eval('li', (els) => els.length)
  await page.click('button[aria-label="Picture view"]')
  await wait(500)
  const tiles = await page.$$eval('ul.grid > li', (els) =>
    els.map((el) => ({
      name: el.querySelector('span.line-clamp-2')?.textContent?.trim() ?? '',
      picture: Boolean(el.querySelector('span.aspect-square img')),
    })),
  )
  check(
    'picture view shows a tile for every item',
    tiles.length === rowCount,
    `${tiles.length} tiles, ${rowCount} rows`,
  )
  check(
    'each tile keeps its picture and a small name',
    tiles.every((tile) => tile.name) && tiles.some((tile) => tile.picture),
    tiles.map((tile) => tile.name).slice(0, 3).join(', '),
  )
  await page.screenshot({ path: path.join(SHOTS, 'pictures.png'), fullPage: true })

  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  check('the picture view is remembered', (await page.$$('ul.grid')).length > 0)

  await page.click('ul.grid > li:first-child button[aria-label^="Open "]')
  await page.waitForSelector('[role="dialog"]')
  check('a picture opens the item', (await text('[role="dialog"] h2')) === 'Item details')
  await page.keyboard.press('Escape')
  await wait(400)

  await page.click('button[aria-label="List view"]')
  await wait(500)
  check(
    'switching back to rows works',
    (await page.$$('ul.grid')).length === 0 && (await page.$$('li')).length === rowCount,
    `${(await page.$$('li')).length} rows`,
  )

  // ------------------------------------------------------------- item dialog
  await clickByText('li [role="button"]', 'Catan')
  await page.waitForSelector('[role="dialog"]')
  await settle()
  check('item dialog opens', (await text('[role="dialog"] h2')) === 'Item details')
  await page.screenshot({ path: path.join(SHOTS, 'item-dialog.png') })

  await page.click('#item-title')
  await page.keyboard.press('End')
  for (let i = 0; i < 30; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('Wingspan')
  await clickByText('button', 'Save changes', '[role="dialog"]')
  await wait(600)
  const renameError = await text('[role="dialog"]')
  check('renaming an item to an existing name is refused', renameError.includes('already on this list'))

  await page.keyboard.press('Escape')
  await wait(400)

  // --------------------------------------------------- delete, restore, purge
  await clickByText('li [role="button"]', 'Dixit')
  await page.waitForSelector('[role="dialog"]')
  await clickByText('button', 'Delete', '[role="dialog"]')
  await wait(700)
  const afterDelete = await bodyText()
  check('deleting keeps the item in a Deleted section', afterDelete.includes('Kept for 30 days') && afterDelete.includes('Dixit'))
  await page.screenshot({ path: path.join(SHOTS, 'deleted.png'), fullPage: true })

  await page.click('button[title="Put it back on the list"]')
  await wait(600)
  const restored = await page.$$eval('li', (els) => els.some((el) => (el.textContent ?? '').includes('Dixit')))
  check('restoring brings an item back', restored)

  await clickByText('li [role="button"]', 'Dixit')
  await page.waitForSelector('[role="dialog"]')
  await clickByText('button', 'Delete', '[role="dialog"]')
  await wait(600)
  await page.click('button[aria-label="Delete Dixit permanently"]')
  await page.waitForSelector('[role="dialog"]')
  await clickByText('button', 'Delete forever', '[role="dialog"]')
  await wait(700)
  const stillThere = await page.$$eval('li', (els) => els.some((el) => (el.textContent ?? '').includes('Dixit')))
  check('permanent delete removes it for good', !stillThere)

  // ------------------------------------------------------------ share dialog
  await clickByText('button', 'Share')
  await page.waitForSelector('[role="dialog"]')
  await wait(700)
  await settle()
  const shareHeading = await text('[role="dialog"] h2')
  check('share dialog opens', shareHeading.includes('Share'), shareHeading)
  const snapshotUrl = await page.$eval('[data-share-url]', (el) => el.getAttribute('data-share-url') ?? '')
  check('a snapshot link is generated', snapshotUrl.includes('#/p/'), `${snapshotUrl.length} chars`)

  // ----------------------------------------------- people and permissions
  const shareText = () => text('[role="dialog"]')
  const firstShareText = await shareText()
  check(
    'the share dialog names the owner',
    firstShareText.includes('People with access') &&
      firstShareText.includes('You · owner') &&
      firstShareText.includes('Only you have access so far'),
    firstShareText.slice(0, 120),
  )

  await page.type('input[aria-label="Invite email address"]', 'meital@example.com')
  await clickByText('button', 'Invite', '[role="dialog"]')
  await wait(600)
  const invited = await shareText()
  check('the owner can invite someone to the list', invited.includes('meital@example.com'), invited.slice(0, 160))
  check(
    'an invited person starts as a viewer',
    (await page.$eval('select[aria-label="Access for meital@example.com"]', (el) => el.value)) === 'viewer',
  )

  await page.select('select[aria-label="Access for meital@example.com"]', 'editor')
  await wait(500)
  check(
    'the owner can change what a person can do',
    (await page.$eval('select[aria-label="Access for meital@example.com"]', (el) => el.value)) === 'editor',
  )
  await page.screenshot({ path: path.join(SHOTS, 'share-dialog.png') })

  // The permission survives closing the dialog and reloading the app.
  await page.keyboard.press('Escape')
  await wait(300)
  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  await clickByText('button', 'Share')
  await page.waitForSelector('[role="dialog"]')
  await wait(500)
  const persisted = await page.$eval('select[aria-label="Access for meital@example.com"]', (el) => el.value)
  check('permissions are saved', persisted === 'editor', persisted)

  await page.click('button[aria-label="Remove meital@example.com"]')
  await wait(500)
  const afterRemove = await shareText()
  check(
    'the owner can remove someone',
    !afterRemove.includes('meital@example.com') && afterRemove.includes('Only you have access so far'),
  )
  await page.keyboard.press('Escape')
  await wait(300)

  // ----------------------------------------------------------- snapshot page
  await page.goto(snapshotUrl, { waitUntil: 'networkidle2' })
  await settle()
  const snapshotTitle = await text('h1')
  check('snapshot page renders the shared copy', snapshotTitle === 'Board games', snapshotTitle)
  await page.screenshot({ path: path.join(SHOTS, 'snapshot.png'), fullPage: true })

  // ------------------------------------------------------------- profile name
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await wait(500)
  await page.click('button[aria-label="Account menu"]')
  await clickByText('button', 'Your name')
  await page.waitForSelector('#profile-name')
  check(
    'the profile dialog shows the build version',
    (await text('[role="dialog"]')).includes(`v${EXPECTED_VERSION}`),
    `v${EXPECTED_VERSION}`,
  )
  await page.click('#profile-name')
  await page.keyboard.press('End')
  for (let i = 0; i < 40; i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('Nimrod Vein')
  await page.screenshot({ path: path.join(SHOTS, 'profile-dialog.png') })
  await clickByText('button', 'Save', '[role="dialog"]')
  await wait(800)
  const profileSet = await page.evaluate(() =>
    [...document.querySelectorAll('[role="img"]')].some((el) => el.getAttribute('aria-label') === 'Nimrod Vein'),
  )
  check('the profile name drives the initials', profileSet)

  // -------------------------------------------------------------- new list
  await clickByText('button', 'New list')
  await page.waitForSelector('[role="dialog"]')
  await wait(300)
  await page.type('#list-name', 'Camping trip')
  await page.type('#list-subject', 'Summer')
  await page.screenshot({ path: path.join(SHOTS, 'new-list.png') })
  await clickByText('button', 'Create list')
  await wait(900)
  check('creating a list navigates to it', (await text('h1')) === 'Camping trip', await text('h1'))

  const creatorLabel = await page.evaluate(() => {
    const header = document.querySelector('h1')?.closest('section')
    return header?.querySelector('[role="img"]')?.getAttribute('aria-label') ?? ''
  })
  check('a new list records who created it', creatorLabel === 'Nimrod Vein', creatorLabel)
  check('the list shows a creation date and contributor count', (await bodyText()).includes('Created by'))
  await page.screenshot({ path: path.join(SHOTS, 'authors.png'), fullPage: true })


  // ------------------------------------------------ photos are shrunk on upload
  await page.click('button[aria-label="Add with a photo or details"]')
  await page.waitForSelector('[role="dialog"]')
  await page.type('#item-title', 'Big poster')
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 2600
    canvas.height = 1800
    const ctx = canvas.getContext('2d')
    const gradient = ctx.createLinearGradient(0, 0, 2600, 1800)
    gradient.addColorStop(0, '#c4553a')
    gradient.addColorStop(0.5, '#f2e9dc')
    gradient.addColorStop(1, '#37667f')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 2600, 1800)
    ctx.fillStyle = 'rgba(255,255,255,0.6)'
    for (let i = 0; i < 120; i++) {
      ctx.fillRect(Math.random() * 2600, Math.random() * 1800, 40, 40)
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
    const file = new File([blob], 'big.jpg', { type: 'image/jpeg' })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    const input = document.querySelector('input[type=file]')
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await wait(1600)
  await clickByText('button', 'Add item', '[role="dialog"]')
  await wait(900)

  const photo = await page.evaluate(async () => {
    const db = JSON.parse(localStorage.getItem('nexli.local.v1') ?? '{}')
    const item = (db.items ?? []).find((entry) => entry.title === 'Big poster')
    if (!item?.imageUrl) return null
    const image = new Image()
    image.src = item.imageUrl
    await image.decode()
    return { chars: item.imageUrl.length, width: image.naturalWidth, height: image.naturalHeight }
  })
  check(
    'uploaded photos are resized and small',
    Boolean(photo) && Math.max(photo.width, photo.height) <= 720 && photo.chars < 260_000,
    photo ? `${photo.width}×${photo.height}, ${Math.round(photo.chars / 1024)} KB in storage` : 'no photo saved',
  )

  await clickByText('li [role="button"]', 'Big poster')
  await page.waitForSelector('[role="dialog"]')
  const itemAuthor = await text('[role="dialog"]')
  check('items show who added them', itemAuthor.includes('Added by') && itemAuthor.includes('Nimrod Vein'))

  // --------------------------------------------- price an item in shekels
  await page.click('[role="dialog"] [role="switch"]')
  await wait(250)
  await page.click('[role="dialog"] button[aria-label="Shekels"]')
  await page.type('#item-price', '100')
  await clickByText('button', 'Save changes', '[role="dialog"]')
  await wait(800)
  const shekelTotal = await page.evaluate(() => {
    const label = [...document.querySelectorAll('span')].find(
      (el) => el.textContent?.trim() === 'Bought so far',
    )
    return label?.parentElement?.textContent ?? ''
  })
  check('an item can be priced in shekels', shekelTotal.includes('₪100') && !shekelTotal.includes('$'), shekelTotal)

  // ------------------------------------------------------- all bought → archive
  await openList('Birthday for Noa')
  for (let attempt = 0; attempt < 12; attempt++) {
    const box = await page.$('li [role="checkbox"][aria-checked="false"]')
    if (!box) break
    await box.click()
    await wait(320)
    const popup = await page.$('[role="dialog"]')
    if (popup && (await text('[role="dialog"] h2')).startsWith('Bought')) {
      await clickByText('button', 'Skip for now', '[role="dialog"]')
      await wait(260)
    }
  }
  await page.waitForSelector('[role="dialog"]')
  const promptTitle = await text('[role="dialog"] h2')
  check('finishing a list offers the archive', promptTitle.includes("Everything's bought"), promptTitle)
  await page.screenshot({ path: path.join(SHOTS, 'archive-prompt.png') })

  await clickByText('button', 'Move to archive', '[role="dialog"]')
  await wait(1000)
  const homeAfterArchive = await bodyText()
  check('archiving removes it from the main page', !homeAfterArchive.includes('Birthday for Noa'))

  await page.click('a[href="#/archive"]')
  await wait(700)
  await settle()
  const archiveText = await bodyText()
  check('the archive page lists it', archiveText.includes('Birthday for Noa'))
  check('the browser tab names the archive', (await page.title()).includes('Archive · Nexli'), await page.title())
  await page.screenshot({ path: path.join(SHOTS, 'archive.png'), fullPage: true })

  await clickByText('button', 'Restore')
  await wait(1000)
  check('restoring from the archive brings it back', (await bodyText()).includes('Birthday for Noa'))

  // ------------------------------------------------------------------ themes
  await page.evaluate(() => localStorage.setItem('nexli.theme', 'dark'))
  await page.reload({ waitUntil: 'networkidle2' })
  await settle()
  const themeAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  check('dark theme is applied from storage', themeAttr === 'dark', String(themeAttr))
  await page.screenshot({ path: path.join(SHOTS, 'dark-home.png'), fullPage: true })

  await page.click('a[aria-label="Open Board games"]')
  await wait(800)
  await page.screenshot({ path: path.join(SHOTS, 'dark-list.png'), fullPage: true })

  await page.click('button[aria-label^="Switch to"]')
  await wait(400)
  const themeAfterToggle = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  check('the theme toggle switches themes', themeAfterToggle === 'light', String(themeAfterToggle))

  // ----------------------------------------- a shared list is not yours to delete
  // Demo mode has no second account, so plant a list owned by somebody else.
  await page.evaluate(() => {
    const key = 'nexli.local.v1'
    const db = JSON.parse(localStorage.getItem(key) ?? '{"lists":[],"items":[]}')
    db.lists.unshift({
      id: 'shared-demo-list',
      title: 'Shared by Meital',
      subject: 'From a friend',
      emoji: '🎁',
      color: 'amber',
      currency: 'USD',
      ownerId: 'demo-meital',
      ownerName: 'Meital Cohen',
      role: 'editor',
      archivedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    localStorage.setItem(key, JSON.stringify(db))
  })
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await settle()
  const sharedCards = () => page.$$eval('article h3', (els) => els.map((el) => el.textContent?.trim() ?? ''))
  check('a list shared with you appears in your lists', (await sharedCards()).includes('Shared by Meital'))

  await page.click('button[aria-label="Actions for Shared by Meital"]')
  await clickByText('button[role="menuitem"]', 'Remove from my lists')
  await page.waitForSelector('[role="dialog"]')
  await settle()
  const leaveText = await text('[role="dialog"]')
  check(
    'removing a shared list asks first and says the list stays',
    leaveText.includes('Meital Cohen') &&
      leaveText.includes('only they can delete it') &&
      leaveText.includes('Keep it'),
    leaveText.slice(0, 160),
  )
  await page.screenshot({ path: path.join(SHOTS, 'leave-shared-list.png') })

  await clickByText('button', 'Keep it', '[role="dialog"]')
  await wait(500)
  check('cancelling keeps the shared list', (await sharedCards()).includes('Shared by Meital'))

  await page.click('button[aria-label="Actions for Shared by Meital"]')
  await clickByText('button[role="menuitem"]', 'Remove from my lists')
  await page.waitForSelector('[role="dialog"]')
  await clickByText('button', 'Remove from my lists', '[role="dialog"]')
  await wait(900)
  const afterLeave = await sharedCards()
  check(
    'leaving removes only the shared list',
    !afterLeave.includes('Shared by Meital') && afterLeave.includes('Board games'),
    afterLeave.join(', '),
  )

  // ------------------------------------------------------------------ mobile
  const mobile = await browser.newPage()
  await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 3 })
  await mobile.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await mobile.evaluate(() => document.fonts.ready)
  await wait(500)
  await mobile.screenshot({ path: path.join(SHOTS, 'mobile-home.png'), fullPage: true })
  await mobile.click('a[aria-label="Open Board games"]')
  await wait(800)
  await mobile.screenshot({ path: path.join(SHOTS, 'mobile-list.png') })

  // The add-item sheet has to fit a phone screen, and its fields must stay at
  // 16px: iOS Safari force-zooms the page on a smaller field, which is what used
  // to push the right half of the sheet off screen.
  const measureSheet = () =>
    mobile.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]')
      if (!dialog) return null
      const box = dialog.getBoundingClientRect()
      const spills = [...dialog.querySelectorAll('*')].filter((el) => {
        const rect = el.getBoundingClientRect()
        return rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1)
      })
      return {
        width: box.width,
        viewport: window.innerWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
        spills: spills.length,
        fields: [...dialog.querySelectorAll('input:not([type="file"]), textarea, select')].map((el) =>
          parseFloat(getComputedStyle(el).fontSize),
        ),
      }
    })

  await mobile.click('button[aria-label="Add with a photo or details"]')
  await mobile.waitForSelector('[role="dialog"]')
  await wait(600)
  const sheet = await measureSheet()
  check(
    'the add-item sheet fits a phone screen',
    Boolean(sheet) &&
      sheet.width <= sheet.viewport &&
      sheet.spills === 0 &&
      sheet.pageScrollWidth <= sheet.viewport,
    sheet ? `${Math.round(sheet.width)}/${sheet.viewport}px wide, ${sheet.spills} elements spilling` : 'no sheet',
  )
  check(
    'phone form fields are 16px so iOS does not zoom the page',
    Boolean(sheet) && sheet.fields.length > 0 && sheet.fields.every((size) => size >= 16),
    sheet?.fields.join(', ') ?? '',
  )
  await mobile.screenshot({ path: path.join(SHOTS, 'mobile-add-item.png') })

  // The narrowest phones still have to show every control inside the sheet.
  await mobile.setViewport({ width: 320, height: 700, deviceScaleFactor: 2 })
  await wait(500)
  const narrowSheet = await measureSheet()
  check(
    'the add-item sheet fits a 320px screen',
    Boolean(narrowSheet) && narrowSheet.spills === 0 && narrowSheet.pageScrollWidth <= narrowSheet.viewport,
    narrowSheet ? `${narrowSheet.spills} elements spilling, page ${narrowSheet.pageScrollWidth}px` : 'no sheet',
  )
  await mobile.screenshot({ path: path.join(SHOTS, 'mobile-add-item-320.png') })
  await mobile.click('button[aria-label="Close"]')
  await wait(300)

  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' || '))

  // Production and preview builds emit /version.json; the Vite dev server does not.
  const versionUrl = new URL('version.json', `${BASE}/`).href
  const versionResponse = await fetch(versionUrl).catch(() => null)
  const versionType = versionResponse?.headers.get('content-type') ?? ''
  if (versionResponse?.ok && versionType.includes('application/json')) {
    const build = await versionResponse.json()
    check(
      'the build reports its version',
      build.version === EXPECTED_VERSION,
      `${build.version} (${build.commit ?? 'no commit'})`,
    )
  } else {
    console.log(`SKIP  the build reports its version — ${versionUrl} is only served by a build`)
  }
} catch (error) {
  check('script completed', false, String(error))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
