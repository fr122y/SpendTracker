import { isServerReachable } from '../server-reachable'

describe('isServerReachable', () => {
  const originalFetch = global.fetch
  const mockFetch = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = mockFetch as unknown as typeof fetch
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('answers false at once when the browser is offline', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await expect(isServerReachable()).resolves.toBe(false)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('answers false when the probe request fails', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('fetch failed'))

    await expect(isServerReachable()).resolves.toBe(false)
  })

  it('answers true when the server responds', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200 })

    await expect(isServerReachable()).resolves.toBe(true)
    expect(mockFetch).toHaveBeenCalledWith(
      '/icon.svg',
      expect.objectContaining({ method: 'HEAD', cache: 'no-store' })
    )
  })

  it('counts an error status as reachable', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 })

    await expect(isServerReachable()).resolves.toBe(true)
  })

  it('answers false when the server does not respond in time', async () => {
    jest.useFakeTimers()
    mockFetch.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError'))
          )
        })
    )

    const result = isServerReachable()
    jest.advanceTimersByTime(5000)

    await expect(result).resolves.toBe(false)
  })
})
