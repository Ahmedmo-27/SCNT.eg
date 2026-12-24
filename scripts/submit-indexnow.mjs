// Tells Bing and the other IndexNow engines which pages exist. Run after a deploy: npm run indexnow
const HOST = 'www.scnt-eg.me'
const KEY = '050a79e43d0837d9d6dfcfd0a636ae0e' // Public by design: client/public/050a79e43d0837d9d6dfcfd0a636ae0e.txt proves we own the site.

const get = async (path) => {
  const res = await fetch(`https://${HOST}${path}`)
  if (!res.ok) throw new Error(`${path} answered ${res.status}`)
  return res.text()
}

if ((await get(`/${KEY}.txt`)).trim() !== KEY) throw new Error('The key file is not live yet. Deploy first.')
const urlList = [...(await get('/sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
if (!urlList.length) throw new Error('The live sitemap has no pages.')

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
})
if (!res.ok) throw new Error(`IndexNow answered ${res.status}: ${await res.text()}`)
console.log(`Submitted ${urlList.length} pages (HTTP ${res.status}).`)
