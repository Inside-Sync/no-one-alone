import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** The Safety calls tab shows real InsideSync data only: no demo data layer, no Firebase, no raw clock. */
const ROOT = join('src', 'features', 'individual', 'safety')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []
  })
}

/** Source without comments, so a comment that names a forbidden call is not a use. */
const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

test('every folder of the tab is checked (roles, shared, hospital, government)', () => {
  const dirs = new Set(files(ROOT).map((f) => f.split(/[\\/]/).at(-2)))
  for (const d of ['safety', 'roles', 'shared', 'hospital', 'government']) expect(dirs).toContain(d)
})

test.each([
  ['the demo data layer (@/data)', /from\s+['"]@\/data\b|import\(\s*['"]@\/data\b/],
  ['firebase/*', /from\s+['"]firebase\/|import\(\s*['"]firebase\//],
  ['the demo state or Firebase setup', /from\s+['"]@\/(state|lib\/firebase)\b/],
  ['the raw clock (Date.now)', /\bDate\.now\(/],
])('nothing in the tab uses %s', (_name, re) => {
  expect(files(ROOT).filter((f) => re.test(code(f)))).toEqual([])
})
