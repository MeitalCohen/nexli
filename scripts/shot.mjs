/**
 * Small screenshot helper: node scripts/shot.mjs <url> <out> [theme] [width] [height] [full] [clickSelector]
 * Handy for eyeballing a page in light or dark mode.
 */
import os from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const [, , url, out, theme = 'light', width = '1440', height = '1000', full = 'true', click = ''] = process.argv

function defaultChrome() {
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  return '/usr/bin/google-chrome'
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? defaultChrome(),
  headless: true,
  userDataDir: path.join(os.tmpdir(), 'nexli-chrome-profile'),
  args: ['--no-sandbox', '--disable-breakpad', '--disable-crash-reporter', '--hide-scrollbars'],
  defaultViewport: { width: Number(width), height: Number(height), deviceScaleFactor: 2 },
})

const page = await browser.newPage()
await page.evaluateOnNewDocument((value) => {
  try {
    localStorage.setItem('nexli.theme', value)
  } catch {
    /* ignore */
  }
}, theme)
await page.goto(url, { waitUntil: 'networkidle2' })
await page.evaluate(() => document.fonts.ready)
if (click) {
  for (const selector of click.split('|')) {
    if (selector.startsWith('text=')) {
      const needle = selector.slice(5)
      await page.evaluate((txt) => {
        const rows = [...document.querySelectorAll('li [role="button"][tabindex="0"]')]
        rows.find((row) => (row.textContent ?? '').includes(txt))?.click()
      }, needle)
    } else {
      await page.waitForSelector(selector, { visible: true, timeout: 8000 })
      await page.evaluate((sel) => document.querySelector(sel)?.click(), selector)
    }
    await new Promise((resolve) => setTimeout(resolve, 900))
  }
}
await new Promise((resolve) => setTimeout(resolve, 400))
await page.screenshot({ path: out, fullPage: full === 'true' })
await browser.close()
console.log(`saved ${out} (${theme})`)
