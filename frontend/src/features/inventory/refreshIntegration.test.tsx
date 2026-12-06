import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { act, renderHook, render, screen } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  InventoryRefreshProvider,
  INVENTORY_REFRESH_INTERVAL_MS,
} from './InventoryRefreshProvider'
import { useResource } from './hooks/useResource'
import { colomboDate } from './utils/colomboDate'
import {
  notifyInventoryMutation,
  refreshInventory,
} from './services/inventoryEvents'
import { DataFreshness } from './components/DataFreshness'

const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <InventoryRefreshProvider>{children}</InventoryRefreshProvider>
  </StrictMode>
)
const visibility = (value: string) =>
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value,
  })
const flush = async () => {
  await act(async () => {
    await Promise.resolve()
  })
}
const tick = async (ms = 60_000) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const event = async (name: string) => {
  await act(async () => {
    ;(name === 'visibilitychange' ? document : window).dispatchEvent(
      new Event(name),
    )
  })
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
  visibility('visible')
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    value: true,
  })
})
afterEach(() => {
  vi.useRealTimers()
  visibility('visible')
})

describe('Colombo scheduling date (not expiry classification)', () => {
  it('uses Colombo when an independent runtime is in America/Los_Angeles', () => {
    const compiled = ts.transpileModule(
      readFileSync('src/features/inventory/utils/colomboDate.ts', 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText
    const output = execFileSync(
      process.execPath,
      [
        '-e',
        compiled +
          `
const instant = new Date('2026-12-06T18:30:00Z');console.log(JSON.stringify({zone:new Intl.DateTimeFormat().resolvedOptions().timeZone,localDay:instant.getDate(),colombo:colomboDate(instant)}));`,
      ],
      { env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8' },
    )
    expect(JSON.parse(output)).toEqual({
      zone: 'America/Los_Angeles',
      localDay: 6,
      colombo: '2026-12-07',
    })
  })
  it.each([
    ['2026-12-06T18:29:59.999Z', '2026-12-06'],
    ['2026-12-06T18:30:00.000Z', '2026-12-07'],
    ['2026-12-06T18:31:00Z', '2026-12-07'],
    ['2026-01-31T18:30:00Z', '2026-02-01'],
    ['2026-12-31T18:30:00Z', '2027-01-01'],
    ['2028-02-28T18:30:00Z', '2028-02-29'],
    ['2028-02-29T18:30:00Z', '2028-03-01'],
  ])('%s resolves to %s independently of machine timezone', (utc, expected) => {
    expect(colomboDate(new Date(utc))).toBe(expected)
  })
})
describe('coordinated mounted resources', () => {
  it('uses the 60 second default, one Strict Mode timer, no category polling or rerender duplication', async () => {
    const business = vi.fn().mockResolvedValue(1)
    const categories = vi.fn().mockResolvedValue([])
    const hook = renderHook(
      () => ({
        business: useResource('list', business, true, true),
        categories: useResource('categories', categories),
      }),
      { wrapper },
    )
    await flush()
    expect(business).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    expect(INVENTORY_REFRESH_INTERVAL_MS).toBe(60_000)
    hook.rerender()
    await tick(59_999)
    expect(business).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(business).toHaveBeenCalledTimes(2)
    expect(categories).toHaveBeenCalledTimes(1)
    hook.unmount()
    expect(vi.getTimerCount()).toBe(0)
    await tick()
    await event('focus')
    expect(business).toHaveBeenCalledTimes(2)
  })
  it('pauses hidden reads and resumes once for overlapping visibility/focus events', async () => {
    const load = vi.fn().mockResolvedValue(1)
    renderHook(() => useResource('summary', load, true, true), { wrapper })
    await flush()
    visibility('hidden')
    await tick(180_000)
    expect(load).toHaveBeenCalledTimes(1)
    visibility('visible')
    await event('visibilitychange')
    await event('focus')
    expect(load).toHaveBeenCalledTimes(2)
    await tick()
    expect(load).toHaveBeenCalledTimes(3)
  })
  it('coalesces completed timer/focus/visibility reads within one cycle', async () => {
    const load = vi.fn().mockResolvedValue(1)
    renderHook(() => useResource('summary', load, true, true), { wrapper })
    await flush()
    await tick()
    await event('focus')
    await event('visibilitychange')
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('does not queue unlimited routine refreshes behind an in-flight read', async () => {
    let resolve!: (value: number) => void
    const load = vi.fn().mockImplementation(
      () =>
        new Promise<number>((r) => {
          resolve = r
        }),
    )
    const { result } = renderHook(
      () => useResource('summary', load, true, true),
      { wrapper },
    )
    await flush()
    await tick(300_000)
    await event('focus')
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => resolve(8))
    expect(result.current.data).toBe(8)
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('queues one fresh read after mutations and rejects the pre-mutation response', async () => {
    let resolve!: (value: number) => void
    const load = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<number>((r) => {
            resolve = r
          }),
      )
      .mockResolvedValue(9)
    const { result } = renderHook(
      () => useResource('summary', load, true, true),
      { wrapper },
    )
    await flush()
    act(() => {
      notifyInventoryMutation()
      notifyInventoryMutation()
      refreshInventory()
    })
    await act(async () => resolve(1))
    expect(load).toHaveBeenCalledTimes(2)
    expect(result.current.data).toBe(9)
  })
  it('keeps data stale across offline, online and failed recovery until a successful retrieval', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(4)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(5)
    const { result } = renderHook(
      () => useResource('summary', load, true, true),
      { wrapper },
    )
    await flush()
    const first = result.current.lastSuccess
    await event('offline')
    expect(result.current.stale).toBe(true)
    await tick(180_000)
    expect(load).toHaveBeenCalledTimes(1)
    await event('online')
    await event('focus')
    expect(load).toHaveBeenCalledTimes(2)
    expect(result.current.data).toBe(4)
    expect(result.current.stale).toBe(true)
    expect(result.current.lastSuccess).toBe(first)
    await tick()
    expect(result.current.data).toBe(5)
    expect(result.current.stale).toBe(false)
  })
  it('queues recovery behind an older request and never marks that response fresh', async () => {
    let resolve!: (value: number) => void
    const load = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<number>((r) => {
            resolve = r
          }),
      )
      .mockResolvedValue(7)
    const { result } = renderHook(
      () => useResource('summary', load, true, true),
      { wrapper },
    )
    await flush()
    await event('offline')
    await tick(1000)
    await event('online')
    await act(async () => resolve(1))
    expect(result.current.data).toBe(7)
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('retains required recovery while hidden and queues it when the tab resumes', async () => {
    let resolve!: (value: number) => void
    const load = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<number>((r) => {
            resolve = r
          }),
      )
      .mockResolvedValue(7)
    const { result } = renderHook(
      () => useResource('summary', load, true, true),
      { wrapper },
    )
    await flush()
    visibility('hidden')
    await event('offline')
    await tick(1000)
    await event('online')
    expect(load).toHaveBeenCalledTimes(1)
    visibility('visible')
    await event('visibilitychange')
    await act(async () => resolve(1))
    expect(load).toHaveBeenCalledTimes(2)
    expect(result.current.data).toBe(7)
  })
  it('does not restart resource requests when connection context changes', async () => {
    const load = vi.fn().mockResolvedValue(1)
    renderHook(() => useResource('summary', load, true, true), { wrapper })
    await flush()
    await event('offline')
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('ignores obsolete queries during background refresh and preserves new query ownership', async () => {
    let old!: (value: string) => void
    const a = vi
      .fn()
      .mockResolvedValueOnce('a')
      .mockImplementationOnce(
        () =>
          new Promise<string>((r) => {
            old = r
          }),
      )
    const b = vi.fn().mockResolvedValue('b')
    const { result, rerender } = renderHook(
      ({ query }) => useResource(query, query === 'a' ? a : b, true, true),
      { wrapper, initialProps: { query: 'a' } },
    )
    await flush()
    await tick()
    rerender({ query: 'b' })
    await flush()
    await act(async () => old('obsolete'))
    expect(result.current.data).toBe('b')
  })
  it('ignores late protected data after unmount and leaves no subscriptions', async () => {
    let resolve!: (value: number) => void
    const load = vi.fn().mockImplementation(
      () =>
        new Promise<number>((r) => {
          resolve = r
        }),
    )
    const hook = renderHook(() => useResource('summary', load, true, true), {
      wrapper,
    })
    await flush()
    hook.unmount()
    await act(async () => resolve(8))
    act(() => {
      notifyInventoryMutation()
      refreshInventory()
    })
    await tick()
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('detects midnight before periodic due time, deduplicates the same date and catches up after missed dates', async () => {
    vi.setSystemTime(new Date('2026-12-06T18:29:59.500Z'))
    const load = vi.fn().mockResolvedValue(1)
    renderHook(() => useResource('summary', load, true, true), { wrapper })
    await flush()
    await event('focus')
    vi.setSystemTime(new Date('2026-12-06T18:30:00Z'))
    await event('focus')
    expect(load).toHaveBeenCalledTimes(3)
    await event('visibilitychange')
    expect(load).toHaveBeenCalledTimes(3)
    visibility('hidden')
    vi.setSystemTime(new Date('2026-12-09T19:00:00Z'))
    await event('focus')
    expect(load).toHaveBeenCalledTimes(3)
    visibility('visible')
    await event('visibilitychange')
    expect(load).toHaveBeenCalledTimes(4)
  })
  it('handles a clock moving backward by retrieving again, not classifying locally', async () => {
    const load = vi.fn().mockResolvedValue({
      as_of_date: 'server-date',
      expiry_status: 'expired',
      remaining_days: -2,
    })
    const { result } = renderHook(
      () =>
        useResource<{
          as_of_date: string
          expiry_status: string
          remaining_days: number
        }>('summary', load, true, true),
      { wrapper },
    )
    await flush()
    await event('focus')
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    await event('focus')
    expect(load).toHaveBeenCalledTimes(3)
    expect(
      (result.current.data as { expiry_status: string } | undefined)
        ?.expiry_status,
    ).toBe('expired')
  })
  it('reports retrieval time and stale data without live repeated announcements', () => {
    const { container } = render(
      <DataFreshness lastSuccess={Date.now()} stale offline pending />,
    )
    expect(screen.getByText(/Connection appears offline/)).toHaveTextContent(
      'Retrieval time, not record modification time',
    )
    expect(
      container.querySelector('[role="alert"], [role="status"], [aria-live]'),
    ).toBeNull()
  })
})
