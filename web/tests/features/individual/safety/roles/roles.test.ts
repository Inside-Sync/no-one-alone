import { TOKEN_KEY } from '@/features/individual/safety/api'
import { roleFromSearch, searchWithRole, SAFETY_ROLES } from '@/features/individual/safety/roles/roles'
import {
  clearToken, readToken, readTokens, saveToken, sharesToken, TOKEN_KEYS, tokensAfterSignIn, tokensAfterSignOut, tokensWithoutRole,
  writeTokens, type RoleTokens,
} from '@/features/individual/safety/roles/roleSession'

afterEach(() => { sessionStorage.clear() })

describe('role from the URL', () => {
  test('each known value opens its role', () => {
    expect(roleFromSearch('?view=family')).toBe('family')
    expect(roleFromSearch('?view=hospital')).toBe('hospital')
    expect(roleFromSearch('?view=government')).toBe('government')
    expect(roleFromSearch('?x=1&view=hospital')).toBe('hospital')
  })
  test('missing, empty or unknown values are family', () => {
    for (const s of ['', '?', '?view=', '?view=admin', '?view=HOSPITAL', '?role=hospital']) expect(roleFromSearch(s), s).toBe('family')
  })
  test('writing a role keeps the other parameters', () => {
    expect(searchWithRole('', 'hospital')).toBe('?view=hospital')
    expect(searchWithRole('?a=1&view=family', 'government')).toBe('?a=1&view=government')
  })
})

describe('one key per role', () => {
  test('three different keys; the family key is the one the family view always used', () => {
    expect(TOKEN_KEYS).toEqual({
      family: 'insidesync-safety-token',
      hospital: 'insidesync-safety-token-hospital',
      government: 'insidesync-safety-token-government',
    })
    expect(TOKEN_KEY).toBe(TOKEN_KEYS.family)
  })
  test('saving or clearing one role leaves the others alone', () => {
    for (const r of SAFETY_ROLES) saveToken(r, `tok-${r}`)
    expect(SAFETY_ROLES.map(readToken)).toEqual(['tok-family', 'tok-hospital', 'tok-government'])
    clearToken('hospital')
    expect(SAFETY_ROLES.map(readToken)).toEqual(['tok-family', null, 'tok-government'])
    for (const key of Object.values(TOKEN_KEYS)) expect(localStorage.getItem(key)).toBeNull()
  })
})

describe('sign-in and sign-out rules (pure)', () => {
  const none: RoleTokens = { family: null, hospital: null, government: null }
  const t = (family: string | null, hospital: string | null, government: string | null): RoleTokens => ({ family, hospital, government })

  test('a sign-in fills every role without a token and overwrites none', () => {
    expect(tokensAfterSignIn(none, 'family', 'a', 'fill-empty')).toEqual(t('a', 'a', 'a'))
    expect(tokensAfterSignIn(t(null, 'b', null), 'government', 'a', 'fill-empty')).toEqual(t('a', 'b', 'a'))
    // The role signing in takes the new token even if it had one.
    expect(tokensAfterSignIn(t('x', 'b', null), 'family', 'a', 'fill-empty')).toEqual(t('a', 'b', 'a'))
  })
  test('"this-role" (after choosing another account) sets this role only', () => {
    expect(tokensAfterSignIn(t('a', null, null), 'hospital', 'b', 'this-role')).toEqual(t('a', 'b', null))
  })
  test('a sign-out clears every role with the same token, and only those', () => {
    expect(tokensAfterSignOut(t('a', 'b', 'a'), 'family')).toEqual(t(null, 'b', null))
    expect(tokensAfterSignOut(t('a', 'b', 'a'), 'hospital')).toEqual(t('a', null, 'a'))
    expect(tokensAfterSignOut(t(null, null, 'a'), 'family')).toEqual(t(null, null, 'a'))
  })
  test('another account for one role clears that role only', () => {
    expect(tokensWithoutRole(t('a', 'a', 'a'), 'hospital')).toEqual(t('a', null, 'a'))
  })
  test('shared: signed in with a token another role also holds', () => {
    expect(sharesToken(t('a', 'a', null), 'family')).toBe(true)
    expect(sharesToken(t('a', 'b', null), 'family')).toBe(false)
    expect(sharesToken(t(null, null, null), 'family')).toBe(false)
    expect(sharesToken(t('a', null, null), 'hospital')).toBe(false)
  })
  test('the rules do not change their input', () => {
    const before = t('a', 'b', null)
    tokensAfterSignIn(before, 'government', 'c', 'fill-empty')
    tokensAfterSignOut(before, 'family')
    tokensWithoutRole(before, 'hospital')
    expect(before).toEqual(t('a', 'b', null))
  })
})

describe('the store', () => {
  test('writes the three keys in sessionStorage only, and gives the same snapshot while nothing changed', () => {
    writeTokens({ family: 'a', hospital: 'a', government: 'b' })
    expect(Object.values(TOKEN_KEYS).map((k) => sessionStorage.getItem(k))).toEqual(['a', 'a', 'b'])
    for (const key of Object.values(TOKEN_KEYS)) expect(localStorage.getItem(key)).toBeNull()
    expect(readTokens()).toBe(readTokens())
    writeTokens(tokensAfterSignOut(readTokens(), 'hospital'))
    expect(readTokens()).toEqual({ family: null, hospital: null, government: 'b' })
  })
})
