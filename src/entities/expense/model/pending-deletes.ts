'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { showMutationRollbackToast } from '@/shared/lib'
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
 * A delete waits either for its own timer or, with `ownTimer: false`, for
 * {@link commitExpenseDelete}: the undo toast is then the only timer. Such a
 * delete renews its stored due time while it waits, since a held toast keeps
 * the undo window open past `delayMs`: another tab's load recovery must not
 * send it meanwhile. A tab that dies stops renewing, and the entry falls due.
 *
 * Every stored entry names the user who made it. A page only sends, resends or
 * erases the entries of its signed-in user: another user's entries stay for
 * their owner's next sign-in on this browser, up to `FOREIGN_DELETE_MAX_AGE_MS`
 * after they fell due. Entries of the old format name no owner and cannot be
 * attributed, so the first read drops them unsent. Until the dashboard names
 * its user (`useExpenseDeletesOwner`), nothing is recovered or stored.
 */
interface PendingDelete {
  /** Inside the undo window: not committed yet and still undoable. */
  waiting: boolean
  /** The own timer of a waiting delete, or the commit retry after a flush. */
  timer: ReturnType<typeof setTimeout> | null
  /** Renews the stored due time of a delete that waits for its toast. */
  lease: ReturnType<typeof setInterval> | null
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

/** Ends the undo window of an entry: it no longer renews its due time. */
function closeWindow(entry: PendingDelete) {
  entry.waiting = false
  if (entry.lease !== null) clearInterval(entry.lease)
  entry.lease = null
}

function runCommit(id: string) {
  const entry = pending.get(id)
  if (!entry || !entry.waiting) return
  closeWindow(entry)
  startCommit(id, entry)
}

/** Runs the regular commit (Server Action) of a delete that left its window. */
function startCommit(id: string, entry: PendingDelete) {
  if (entry.timer !== null) clearTimeout(entry.timer)
  entry.timer = null
  if (pending.get(id) !== entry) return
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

/** Commits through the Server Action on the next tick; reports its refusal. */
function retryCommit(id: string, entry: PendingDelete) {
  closeWindow(entry)
  if (entry.timer !== null) clearTimeout(entry.timer)
  entry.timer = setTimeout(() => startCommit(id, entry), 0)
}

/** The flush route's answer; `null` when the request failed or was refused. */
export interface FlushedExpenseDeletes {
  deleted: string[]
  skipped: string[]
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

/** POSTs ids to the flush route with a request that survives page unload. */
export async function sendExpenseDeletes(
  ids: string[],
  ownerId?: string | null
): Promise<FlushedExpenseDeletes | null> {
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
    if (!response.ok) return null
    // A skipped id was not deleted (a guard refused it, or it is not the
    // user's); an answer that cannot be read confirms nothing.
    const body = (await response.json()) as Partial<FlushedExpenseDeletes>
    if (!isStringArray(body?.deleted) || !isStringArray(body?.skipped)) {
      return null
    }
    return { deleted: body.deleted, skipped: body.skipped }
  } catch {
    return null
  }
}

/**
 * Hides the record now and commits `commit` after `delayMs` unless undone.
 * With `ownTimer: false` nothing commits on its own: the caller's undo toast
 * calls {@link commitExpenseDelete} when it closes, and the stored entry is
 * kept `delayMs` ahead of now until then. With its own timer the stored entry
 * falls due after `delayMs`, for the reload recovery.
 */
export function scheduleExpenseDelete(
  id: string,
  commit: (ownerId: string | null) => Promise<unknown>,
  delayMs: number,
  { ownTimer = true }: { ownTimer?: boolean } = {}
) {
  if (pending.has(id)) return
  const entry: PendingDelete = {
    waiting: true,
    timer: null,
    lease: null,
    commit,
    ownerId,
  }
  if (ownTimer) {
    entry.timer = setTimeout(() => runCommit(id), delayMs)
  } else {
    entry.lease = setInterval(() => {
      if (entry.waiting && pending.get(id) === entry) {
        storeDelete(id, Date.now() + delayMs, entry.ownerId)
      }
    }, delayMs / 2)
  }
  pending.set(id, entry)
  storeDelete(id, Date.now() + delayMs, ownerId)
  emit()
}

/** Commits a waiting delete now; does nothing once it is undone or committed. */
export function commitExpenseDelete(id: string) {
  runCommit(id)
}

/** Cancels a delete that has not been committed yet; true when it was. */
export function undoExpenseDelete(id: string): boolean {
  const entry = pending.get(id)
  if (!entry || !entry.waiting) return false
  closeWindow(entry)
  if (entry.timer !== null) clearTimeout(entry.timer)
  pending.delete(id)
  forgetStored([id], entry.ownerId)
  emit()
  return true
}

function waitingIds(): string[] {
  return [...pending.entries()]
    .filter(([, entry]) => entry.waiting)
    .map(([id]) => id)
}

/** Commits every waiting delete immediately (unmount); returns their ids. */
export function flushExpenseDeletes(): string[] {
  const ids = waitingIds()
  for (const id of ids) runCommit(id)
  return ids
}

/**
 * Commits every waiting delete with one keepalive request (page hide or
 * unload) and returns their ids. `onConfirmed` receives the ids the server
 * confirmed; a failed request falls back to the regular commit, and the stored
 * entries stay for the next app load. An id the server skipped is committed
 * again through the regular commit, which reports the refusal.
 */
export function flushExpenseDeletesOnHide(
  onConfirmed: (ids: string[]) => void
): string[] {
  const waiting = [...pending.entries()].filter(([, entry]) => entry.waiting)
  if (waiting.length === 0) return []
  const targets = waiting.map(([id, entry]) => ({
    id,
    entry,
    // A client id is the server id even before its insert returns.
    sendId: isTempId(id) ? serverId(id) : id,
    isSaved: !isPendingId(id),
  }))
  for (const { entry } of targets) {
    closeWindow(entry)
    if (entry.timer !== null) clearTimeout(entry.timer)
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
    if (!sendId) retryCommit(id, entry)
  }
  const ids = targets.map((item) => item.id)
  const sendable = targets.filter(
    (item): item is typeof item & { sendId: string } => Boolean(item.sendId)
  )
  if (sendable.length === 0) return ids

  // Nothing leaves storage before the server confirms; one request per owner.
  const owners = new Set(sendable.map((item) => item.entry.ownerId))
  for (const owner of owners) {
    sendOnHide(
      sendable.filter((item) => item.entry.ownerId === owner),
      owner,
      onConfirmed
    )
  }
  return ids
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
  ).then((result) => {
    if (!result) {
      for (const { id, entry } of sendable) retryCommit(id, entry)
      return
    }
    const deleted = new Set(result.deleted)
    // An insert still running may land after the delete. Its row stays hidden
    // and its stored entry stays; the delete is sent again once the insert
    // returns, and a page that unloads first resends it on the next load.
    const unsaved = sendable.filter((item) => !item.isSaved)
    const confirmed = sendable.filter(
      (item) => item.isSaved && deleted.has(item.sendId)
    )
    // A skipped id was not deleted: the regular commit reports the refusal.
    for (const { id, entry, isSaved, sendId } of sendable) {
      if (isSaved && !deleted.has(sendId)) retryCommit(id, entry)
    }
    for (const { id, sendId, entry } of confirmed) {
      forgetStored([id, sendId], entry.ownerId)
    }
    for (const { id, sendId, entry } of unsaved) {
      void resolveId(id)
        .then(() => sendExpenseDeletes([sendId], owner))
        .then(
          (resent) => {
            if (!resent?.deleted.includes(sendId)) {
              retryCommit(id, entry)
              return
            }
            forgetStored([id, sendId], entry.ownerId)
            onConfirmed([sendId])
            finish(id, entry)
          },
          // The create failed: there is no record to delete.
          () => {
            forgetStored([id, sendId], entry.ownerId)
            finish(id, entry)
          }
        )
    }
    if (confirmed.length > 0) {
      onConfirmed(confirmed.map((item) => item.sendId))
    }
    for (const { id, entry } of confirmed) finish(id, entry)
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
  void sendExpenseDeletes(due, owner).then((result) => {
    if (result) {
      const deleted = new Set(result.deleted)
      // A skipped delete was refused for good (a guard, or not this user's
      // record): the row shows again and is not resent.
      forgetStored(due, owner)
      const confirmed = due.filter((id) => deleted.has(id))
      if (confirmed.length > 0) onConfirmed(confirmed)
      if (confirmed.length < due.length) showMutationRollbackToast()
    }
    due.forEach((id) => recovering.delete(id))
    emit()
  })
}

/** Test helper: forget waiting deletes and allow another recovery. */
export function resetPendingExpenseDeletes() {
  for (const entry of pending.values()) {
    closeWindow(entry)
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
