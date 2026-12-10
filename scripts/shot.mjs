/**
 * Small screenshot helper: node scripts/shot.mjs <url> <out> [theme] [width] [height] [full] [clickSelector]
 * Handy for eyeballing a page in light or dark mode.
 */
import os from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const [, , url, out, theme = 'light', width = '1440', height = '1000', full = 'true', click = ''] = process.argv

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  userDataDir: path.join(os.tmpdir(), 'gather-chrome-profile'),
  args: ['--no-sandbox', '--disable-breakpad', '--disable-crash-reporter', '--hide-scrollbars'],
  defaultViewport: { width: Number(width), height: Number(height), deviceScaleFactor: 2 },
})

const page = await browser.newPage()
await page.evaluateOnNewDocument((value) => {
  try {
    localStorage.setItem('gather.theme', value)
  } catch {
    /* ignore */
  }
}, theme)
await page.goto(url, { waitUntil: 'networkidle2' })
await page.evaluate(() => document.fonts.ready)
if (click) {
  for (const selector of click.split('|')) {
    await page.waitForSelector(selector, { visible: true, timeout: 8000 })
    await page.evaluate((sel) => document.querySelector(sel)?.click(), selector)
    await new Promise((resolve) => setTimeout(resolve, 900))
  }
}
await new Promise((resolve) => setTimeout(resolve, 400))
await page.screenshot({ path: out, fullPage: full === 'true' })
await browser.close()
console.log(`saved ${out} (${theme})`)
