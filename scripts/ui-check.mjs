import { mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.argv[2] ?? 'http://localhost:5180'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SHOTS = path.resolve('.shots')
const PROFILE = path.join(os.tmpdir(), 'gather-chrome-profile')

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
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function clickByText(selector, needle) {
  const handle = await page.evaluateHandle(
    (sel, txt) => [...document.querySelectorAll(sel)].find((el) => (el.textContent ?? '').includes(txt)),
    selector,
    needle,
  )
  const element = handle.asElement()
  if (!element) throw new Error(`No ${selector} containing “${needle}”`)
  await element.click()
}

async function settle() {
  await page.evaluate(() => document.fonts.ready)
  await wait(450)
}

try {
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await settle()
  await page.screenshot({ path: path.join(SHOTS, 'home.png'), fullPage: true })

  const cards = await page.$$eval('article h3', (nodes) => nodes.map((n) => n.textContent?.trim()))
  check('home lists the seeded lists', cards.length === 3, cards.join(' | '))
  check('home shows progress copy', (await page.content()).includes('bought · 6 total'))

  // ---------------------------------------------------------------- list page
  await page.click('a[aria-label="Open Board games"]')
  await page.waitForSelector('h1')
  await settle()
  const title = await text('h1')
  check('opens the list', title === 'Board games', title)
  const rows = await page.$$('li')
  check('list renders six items', rows.length === 6, `${rows.length} rows`)
  await page.screenshot({ path: path.join(SHOTS, 'list.png'), fullPage: true })

  // ------------------------------------------------------------- add an item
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
  await boxes[firstUnchecked].click()
  await wait(500)
  const checkedNow = await boxes[firstUnchecked].evaluate((el) => el.getAttribute('aria-checked'))
  check('ticking an item updates it', checkedNow === 'true')

  // ------------------------------------------------------------- item dialog
  await clickByText('li [role="button"]', 'Catan')
  await page.waitForSelector('[role="dialog"]')
  await settle()
  check('item dialog opens', (await text('[role="dialog"] h2')) === 'Item details')
  await page.screenshot({ path: path.join(SHOTS, 'item-dialog.png') })
  await page.keyboard.press('Escape')
  await wait(300)

  // ------------------------------------------------------------ share dialog
  await clickByText('button', 'Share')
  await page.waitForSelector('[role="dialog"]')
  await wait(700)
  await settle()
  const shareHeading = await text('[role="dialog"] h2')
  check('share dialog opens', shareHeading.includes('Share'), shareHeading)
  const snapshotUrl = await page.$eval('[data-share-url]', (el) => el.getAttribute('data-share-url') ?? '')
  check('a snapshot link is generated', snapshotUrl.includes('#/p/'), `${snapshotUrl.length} chars`)
  await page.screenshot({ path: path.join(SHOTS, 'share-dialog.png') })
  await page.keyboard.press('Escape')
  await wait(300)

  // ----------------------------------------------------------- snapshot page
  await page.goto(snapshotUrl, { waitUntil: 'networkidle2' })
  await settle()
  const snapshotTitle = await text('h1')
  check('snapshot page renders the shared copy', snapshotTitle === 'Board games', snapshotTitle)
  await page.screenshot({ path: path.join(SHOTS, 'snapshot.png'), fullPage: true })

  // -------------------------------------------------------------- new list
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle2' })
  await wait(400)
  await clickByText('button', 'New list')
  await page.waitForSelector('[role="dialog"]')
  await wait(300)
  await page.type('#list-name', 'Camping trip')
  await page.type('#list-subject', 'Summer')
  await page.screenshot({ path: path.join(SHOTS, 'new-list.png') })
  await clickByText('button', 'Create list')
  await wait(900)
  check('creating a list navigates to it', (await text('h1')) === 'Camping trip', await text('h1'))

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

  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' || '))
} catch (error) {
  check('script completed', false, String(error))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
