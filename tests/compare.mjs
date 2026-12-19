import { chromium } from 'playwright-core'
import {readFile} from 'node:fs/promises'
const browser=await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'})})
try {
  const page=await browser.newPage({viewport:{width:1648,height:1030}})
  const rooms=[['01-gym-art','A','Pixel arcade'],['02-diorama','B','Sports diorama'],['03-comic','C','Inked sports comic'],['04-nordic','D','Nordic daylight']]
  const images=await Promise.all(rooms.map(async ([key,n,label])=>`<section><div><b>${n}</b>${label}</div><img src="data:image/png;base64,${(await readFile(`captures/${key}.png`)).toString('base64')}"></section>`))
  await page.setContent(`<style>body{margin:0;background:#11121b;display:grid;padding:16px;gap:12px 16px;grid-template-columns:1fr 1fr;color:#fff;font:bold 23px/43px Arial}b{color:#ffcc49;margin-right:13px}img{width:800px;height:450px;display:block;object-fit:contain}section:first-child img{image-rendering:pixelated}</style>${images.join('')}`)
  await page.screenshot({path:'captures/compare.png'})
}finally{await browser.close()}
