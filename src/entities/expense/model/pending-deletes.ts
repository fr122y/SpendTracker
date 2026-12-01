'use client'

import { useEffect, useSyncExternalStore } from 'react'

import {
  getKnownId,
  isPendingId,
  isTempId,
  resolveId,
  subscribePendingIds,
} from '@/shared/lib/pending-ids'

/**
 * Deletes that wait for the undo window to close. A pending record is hidden
 * from every expense read (see `useExpenses`) but still exists on the server
 * until its commit runs. The id stays pending until the commit settles, so the
 * row does not flash back between the timer and the optimistic cache removal.
 *
 * Every waiting delete is also written to `localStorage` until the server
 * confirms it. A page that unloads sends them with a keepalive request, and
 * the next app load sends again any that are past due and unconfirmed: a
 * delete is never lost to a reload or a closed tab. Hiding the page closes
 * the undo window, so its deletes count as past due from then on.
 *
 * Every stored entry names the user who made it. A page only sends, resends or
 * erases the entries of its signed-in user: another user's entries stay for
 * their owner's next sign-in on this browser, up to `FOREIGN_DELETE_MAX_AGE_MS`
 * after they fell due. Entries of the old format name no owner and cannot be
 * attributed, so the first read drops them unsent. Until the dashboard names
 * its user (`useExpenseDeletesOwner`), nothing is recovered or stored.
 */
interface PendingDelete {
  timer: ReturnType<typeof setTimeout> | null
  commit: (ownerId: string | null) => Promise<unknown>
  ownerId: string | null
}

/**
 * A commit rejects with this when the server refused the delete because the
 * session is not the delete's owner (another tab switched users) or is gone.
 * Nothing was deleted, so the stored entry stays for its owner.
 */
export class ExpenseDeleteNotOwnedError extends Error {
  constructor() {
    super('Expense delete was refused: the session is not its owner')
    this.name = 'ExpenseDeleteNotOwnedError'
  }
}

export const EXPENSE_FLUSH_DELETES_URL = '/api/expenses/flush-deletes'
export const PENDING_EXPENSE_DELETES_STORAGE_KEY =
  'spendtracker:pending-expense-deletes'

/** Another user's stored deletes are dropped this long after falling due. */
export const FOREIGN_DELETE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

interface StoredDelete {
  id: string
  dueAt: number
  ownerId: string
}

/** The signed-in user of this page; `null` while it is unknown. */
let ownerId: string | null = null
const ownerListeners = new Set<() => void>()

const pending = new Map<string, PendingDelete>()
/** Ids from an earlier page load, hidden until the server confirms them. */
const recovering = new Set<string>()
const listeners = new Set<() => void>()
const EMPTY: ReadonlySet<string> = new Set()
let snapshot: ReadonlySet<string> = EMPTY

function emit() {
  if (pending.size === 0 && recovering.size === 0) {
    snapshot = EMPTY
  } else {
    const ids = new Set<string>(recovering)
    for (const id of pending.keys()) {
      ids.add(id)
      const knownId = getKnownId(id)
      if (knownId) ids.add(knownId)
    }
    snapshot = ids
  }
  listeners.forEach((listener) => listener())
}

function isStoredDelete(item: unknown): item is StoredDelete {
  const value = item as Partial<StoredDelete> | null
  return (
    typeof value?.id === 'string' &&
    typeof value?.dueAt === 'number' &&
    typeof value?.ownerId === 'string' &&
    value.ownerId !== ''
  )
}

/**
 * Every stored entry, of every user. Drops on the way entries without an
 * owner (old format) and entries of other users past their maximum age.
 */
function readStored(now: number = Date.now()): StoredDelete[] {
  let parsed: unknown
  try {
    const raw = window.localStorage.getItem(PENDING_EXPENSE_DELETES_STORAGE_KEY)
    if (!raw) return []
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const items = parsed
    .filter(isStoredDelete)
    .filter(
      (item) =>
        item.ownerId === ownerId || item.dueAt > now - FOREIGN_DELETE_MAX_AGE_MS
    )
  if (items.length !== parsed.length) writeStored(items)
  return items
}

function writeStored(items: StoredDelete[]) {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(PENDING_EXPENSE_DELETES_STORAGE_KEY)
    } else {
      window.localStorage.setItem(
        PENDING_EXPENSE_DELETES_STORAGE_KEY,
        JSON.stringify(items)
      )
    }
  } catch {
    // Storage may be unavailable; the keepalive request still runs.
  }
}

function storeDelete(id: string, dueAt: number, owner: string | null) {
  // Without a known user the entry could not be attributed; the keepalive
  // request on page hide still sends it.
  if (!owner) return
  writeStored([
    ...readStored().filter(
      (item) => !(item.id === id && item.ownerId === owner)
    ),
    { id, dueAt, ownerId: owner },
  ])
}

function forgetStored(ids: readonly string[], owner: string | null) {
  if (!owner) return
  const forget = new Set(ids)
  const items = readStored()
  const kept = items.filter(
    (item) => !(item.ownerId === owner && forget.has(item.id))
  )
  if (kept.length !== items.length) writeStored(kept)
}

/**
 * Moves the due time of stored deletes to `now`. A page that hides commits its
 * waiting deletes at once, so their undo window has closed: the next load must
 * resend them and keep them hidden, not leave them to another tab.
 */
function markStoredDue(
  targets: readonly { id: string; ownerId: string | null }[],
  now: number
) {
  const due = new Set(targets.map((item) => `${item.ownerId}\u0000${item.id}`))
  const isDue = (item: StoredDelete) =>
    due.has(`${item.ownerId}\u0000${item.id}`) && item.dueAt > now
  const items = readStored(now)
  if (!items.some(isDue)) return
  writeStored(
    items.map((item) => (isDue(item) ? { ...item, dueAt: now } : item))
  )
}

/** The id the server knows for a waiting delete, when it is known. */
function serverId(id: string): string | undefined {
  const knownId = getKnownId(id)
  return knownId && !isTempId(knownId) ? knownId : undefined
}

function finish(id: string, entry: PendingDelete) {
  if (pending.get(id) === entry) {
    pending.delete(id)
    emit()
  }
}

function runCommit(id: string) {
  const entry = pending.get(id)
  if (!entry || entry.timer === null) return
  clearTimeout(entry.timer)
  entry.timer = null
  const forget = () => forgetStored([id, serverId(id) ?? id], entry.ownerId)
  void entry
    .commit(entry.ownerId)
    .then(forget, (error: unknown) => {
      // The delete mutation rolls back and shows its own toast. A delete the
      // server refused for its owner stays stored for that owner's next load;
      // any other failure is final and nothing is left to resend.
      if (!(error instanceof ExpenseDeleteNotOwnedError)) forget()
    })
    .finally(() => finish(id, entry))
}

/** POSTs ids to the flush route with a request that survives page unload. */
export async function sendExpenseDeletes(
  ids: string[],
  ownerId?: string | null
): Promise<boolean> {
  try {
    const response = await fetch(EXPENSE_FLUSH_DELETES_URL, {
      method: 'POST',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      // The server refuses (409) when the session is not `ownerId`; any
      // non-2xx answer, 401 included, leaves the stored entries in place.
      body: JSON.stringify(ownerId ? { ids, ownerId } : { ids }),
    })
    return response.ok
  } catch {
    return false
  }
}

/** Hides the record now and commits `commit` after `delayMs` unless undone. */
export function scheduleExpenseDelete(
  id: string,
  commit: (ownerId: string | null) => Promise<unknown>,
  delayMs: number
) {
  if (pending.has(id)) return
  const entry: PendingDelete = { timer: null, commit, ownerId }
  entry.timer = setTimeout(() => runCommit(id), delayMs)
  pending.set(id, entry)
  storeDelete(id, Date.now() + delayMs, ownerId)
  emit()
}

/** Cancels a delete that has not been committed yet; true when it was. */
export function undoExpenseDelete(id: string): boolean {
  const entry = pending.get(id)
  if (!entry || entry.timer === null) return false
  clearTimeout(entry.timer)
  pending.delete(id)
  forgetStored([id], entry.ownerId)
  emit()
  return true
}

/** Commits every waiting delete immediately (unmount). */
export function flushExpenseDeletes() {
  for (const id of [...pending.keys()]) runCommit(id)
}

/**
 * Commits every waiting delete with one keepalive request (page hide or
 * unload). `onConfirmed` receives the ids the server confirmed; a failed
 * request falls back to the regular commit, and the stored entries stay for
 * the next app load.
 */
export function flushExpenseDeletesOnHide(
  onConfirmed: (ids: string[]) => void
) {
  const waiting = [...pending.entries()].filter(
    ([, entry]) => entry.timer !== null
  )
  if (waiting.length === 0) return
  const targets = waiting.map(([id, entry]) => ({
    id,
    entry,
    // A client id is the server id even before its insert returns.
    sendId: isTempId(id) ? serverId(id) : id,
    isSaved: !isPendingId(id),
  }))
  for (const { entry } of targets) {
    clearTimeout(entry.timer!)
    entry.timer = null
  }
  // The keepalive request may land after the next load has read the list,
  // or not at all; that load resends these deletes and hides them meanwhile.
  markStoredDue(
    targets.map((item) => ({ id: item.id, ownerId: item.entry.ownerId })),
    Date.now()
  )
  // A temporary id has nothing to send yet: its regular commit waits for the
  // create to return.
  for (const { id, entry, sendId } of targets) {
    if (!sendId) entry.timer = setTimeout(() => runCommit(id), 0)
  }
  const sendable = targets.filter(
    (item): item is typeof item & { sendId: string } => Boolean(item.sendId)
  )
  if (sendable.length === 0) return

  // Nothing leaves storage before the server confirms; one request per owner.
  const owners = new Set(sendable.map((item) => item.entry.ownerId))
  for (const owner of owners) {
    sendOnHide(
      sendable.filter((item) => item.entry.ownerId === owner),
      owner,
      onConfirmed
    )
  }
}

function sendOnHide(
  sendable: {
    id: string
    entry: PendingDelete
    sendId: string
    isSaved: boolean
  }[],
  owner: string | null,
  onConfirmed: (ids: string[]) => void
) {
  void sendExpenseDeletes(
    sendable.map((item) => item.sendId),
    owner
  ).then((ok) => {
    if (!ok) {
      for (const { id, entry } of sendable) {
        entry.timer = setTimeout(() => runCommit(id), 0)
      }
      return
    }
    // An insert still running may land after the delete. Its stored entry
    // stays, the delete is sent again once the insert returns, and a page
    // that unloads first resends it on the next load.
    const saved = sendable.filter((item) => item.isSaved)
    for (const { id, sendId, entry } of saved) {
      forgetStored([id, sendId], entry.ownerId)
    }
    for (const { id, sendId, isSaved, entry } of sendable) {
      if (isSaved) continue
      void resolveId(id)
        .then(() => sendExpenseDeletes([sendId], owner))
        .then((resent) => {
          if (resent) forgetStored([id, sendId], entry.ownerId)
        })
        .catch(() => forgetStored([id, sendId], entry.ownerId))
    }
    onConfirmed(sendable.map((item) => item.sendId))
    for (const { id, entry } of sendable) finish(id, entry)
  })
}

/** Users whose stored deletes this page has already recovered. */
const recoveredOwners = new Set<string>()

/**
 * Sends again the stored deletes of an earlier page load that are past due,
 * once per page and user, and only those of the signed-in user. They stay
 * hidden until the server confirms them. Entries of another tab that are
 * still inside their undo window are left alone. Does nothing while the user
 * is unknown.
 */
export function recoverExpenseDeletes(
  onConfirmed: (ids: string[]) => void,
  now: number = Date.now()
) {
  const owner = ownerId
  if (!owner || recoveredOwners.has(owner)) return
  recoveredOwners.add(owner)
  const due = readStored(now)
    .filter(
      (item) =>
        item.ownerId === owner && item.dueAt <= now && !pending.has(item.id)
    )
    .map((item) => item.id)
    .filter((id) => !isTempId(id))
  if (due.length === 0) return
  due.forEach((id) => recovering.add(id))
  emit()
  void sendExpenseDeletes(due, owner).then((ok) => {
    if (ok) {
      forgetStored(due, owner)
      onConfirmed(due)
    }
    due.forEach((id) => recovering.delete(id))
    emit()
  })
}

/** Test helper: forget waiting deletes and allow another recovery. */
export function resetPendingExpenseDeletes() {
  for (const entry of pending.values()) {
    if (entry.timer !== null) clearTimeout(entry.timer)
  }
  pending.clear()
  recovering.clear()
  recoveredOwners.clear()
  setExpenseDeletesOwner(null)
  emit()
}

/** Names the signed-in user whose deletes this page stores and recovers. */
export function setExpenseDeletesOwner(userId: string | null) {
  const next = userId || null
  if (next === ownerId) return
  ownerId = next
  ownerListeners.forEach((listener) => listener())
}

function subscribeOwner(listener: () => void) {
  ownerListeners.add(listener)
  return () => {
    ownerListeners.delete(listener)
  }
}

const getOwner = () => ownerId
const getServerOwner = () => null

/** The signed-in user named by `useExpenseDeletesOwner`, or `null`. */
export function useExpenseDeletesOwnerId(): string | null {
  return useSyncExternalStore(subscribeOwner, getOwner, getServerOwner)
}

/**
 * Names the signed-in user for deferred deletes while the calling component
 * is mounted. Mount it once, above every expense reader.
 */
export function useExpenseDeletesOwner(userId: string | null | undefined) {
  useEffect(() => {
    setExpenseDeletesOwner(userId ?? null)
    return () => setExpenseDeletesOwner(null)
  }, [userId])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// A temporary id that gets its stored id must hide the stored row too.
subscribePendingIds(() => {
  if (pending.size > 0) emit()
})

const getSnapshot = () => snapshot
const getServerSnapshot = () => EMPTY

export function usePendingExpenseDeleteIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
