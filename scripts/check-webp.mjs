// A missing .webp shows as a broken image: <picture> does not fall back when a file fails to load.
import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const publicDir = fileURLToPath(new URL('../client/public/', import.meta.url))
const pngs = ['Products', 'collections/covers'].flatMap((dir) =>
  readdirSync(publicDir + dir).filter((f) => f.endsWith('.png')).map((f) => `${dir}/${f}`),
)
pngs.push('Hero Section Image.png', 'Brand Heritage.png')

const missing = pngs.filter((f) => !existsSync(publicDir + f.replace(/\.png$/, '.webp')))
if (missing.length) {
  console.error(`Missing .webp copies. Run "python scripts/generate_webp.py", then commit:\n${missing.join('\n')}`)
  process.exit(1)
}
