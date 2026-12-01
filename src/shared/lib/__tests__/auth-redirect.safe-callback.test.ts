import { getSafeCallbackUrl } from '../auth-redirect'

describe('getSafeCallbackUrl', () => {
  it.each([
    ['/\\evil.com'],
    ['/\t/evil.com'],
    ['//evil.com'],
    ['https://evil.com'],
    ['javascript:alert(1)'],
    // Dot segments collapse into a `//host` path on the same origin.
    ['/..//evil.com'],
    ['/.//evil.com'],
    ['/a/..//evil.com'],
    ['/%2e%2e//evil.com'],
    ['///evil.com'],
    ['/\\/evil.com'],
    [''],
    [null],
    [undefined],
  ])('falls back for %j', (value) => {
    expect(getSafeCallbackUrl(value)).toBe('/')
  })

  it.each([['/'], ['/account'], ['/account?x=1#h']])(
    'keeps same-site path %j unchanged',
    (value) => {
      expect(getSafeCallbackUrl(value)).toBe(value)
    }
  )

  // Browsers never decode %5C or %2F in a path into a separator, so these
  // stay single same-site paths.
  it.each([['/%5Cevil.com'], ['/%2F%2Fevil.com']])(
    'keeps encoded separators in %j as a same-site path',
    (value) => {
      expect(getSafeCallbackUrl(value)).toBe(value)
    }
  )

  it('returns a same-site path with dot segments in normalised form', () => {
    expect(getSafeCallbackUrl('/account/../account?x=1')).toBe('/account?x=1')
  })

  it('honours a custom fallback', () => {
    expect(getSafeCallbackUrl('//evil.com', '/home')).toBe('/home')
    expect(getSafeCallbackUrl(null, '/home')).toBe('/home')
  })
})
