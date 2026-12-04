import { getAppOrigin } from '../app-origin'

const originalEnv = process.env

function setEnv(env: Record<string, string>): void {
  const next: NodeJS.ProcessEnv = { ...originalEnv }
  for (const key of [
    'APP_ORIGIN',
    'VERCEL_ENV',
    'VERCEL_BRANCH_URL',
    'VERCEL_URL',
  ]) {
    delete next[key]
  }
  process.env = { ...next, ...env }
}

describe('getAppOrigin', () => {
  afterEach(() => {
    process.env = originalEnv
  })

  it('prefers APP_ORIGIN on a Preview', () => {
    setEnv({
      NODE_ENV: 'production',
      VERCEL_ENV: 'preview',
      APP_ORIGIN: 'https://app.example.com/some/path',
      VERCEL_BRANCH_URL: 'branch.vercel.app',
      VERCEL_URL: 'deploy.vercel.app',
    })

    expect(getAppOrigin('invite URLs')).toBe('https://app.example.com')
  })

  it('uses VERCEL_BRANCH_URL on a Preview without APP_ORIGIN', () => {
    setEnv({
      NODE_ENV: 'production',
      VERCEL_ENV: 'preview',
      VERCEL_BRANCH_URL: 'app-git-task-x.vercel.app',
      VERCEL_URL: 'app-abc123.vercel.app',
    })

    expect(getAppOrigin('invite URLs')).toBe(
      'https://app-git-task-x.vercel.app'
    )
  })

  it('falls back to VERCEL_URL on a Preview without a branch URL', () => {
    setEnv({
      NODE_ENV: 'production',
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'app-abc123.vercel.app',
    })

    expect(getAppOrigin('invite URLs')).toBe('https://app-abc123.vercel.app')
  })

  it('throws in production without APP_ORIGIN even when VERCEL_URL is set', () => {
    setEnv({
      NODE_ENV: 'production',
      VERCEL_ENV: 'production',
      VERCEL_BRANCH_URL: 'app-git-main.vercel.app',
      VERCEL_URL: 'app-abc123.vercel.app',
    })

    expect(() => getAppOrigin('password reset URLs')).toThrow(
      'APP_ORIGIN is required to generate password reset URLs'
    )
  })

  it('falls back to localhost outside production', () => {
    setEnv({ NODE_ENV: 'development' })

    expect(getAppOrigin('invite URLs')).toBe('http://localhost:3000')
  })
})
