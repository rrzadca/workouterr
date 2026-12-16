import { TestBed } from '@angular/core/testing';
import type { SessionPreloadResponse, SessionResponse } from '@workouterr/api-client';
import { openDB } from 'idb';
import { OfflineStore } from './offline-store';

const me = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';
const someoneElse = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e02';
const preload: SessionPreloadResponse = { routines: [], exercises: [], activePlan: null, history: [] };

function session(id: string, startedAt: string): SessionResponse {
  return {
    id,
    version: 1,
    startedAt,
    timeZone: 'Europe/Warsaw',
    finishedAt: null,
    routineId: '7a1c2b3d-0000-4000-8000-000000000001',
    routineName: 'Legs',
    planName: null,
    planEntryId: null,
    exercises: [],
  };
}

describe('OfflineStore', () => {
  let store: OfflineStore;

  beforeEach(() => {
    store = TestBed.inject(OfflineStore);
  });

  it("keeps the preload and the session in progress, and never reads another user's", async () => {
    await store.writePreload({ userId: me, preload });
    await store.writeLiveSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000001', '2026-11-22T17:00:00Z'),
      start: null,
      prefills: [],
      unsaved: true,
    });

    expect(await store.readPreload(me)).toEqual({ userId: me, preload });
    expect((await store.readLiveSession(me))?.unsaved).toBe(true);
    expect(await store.readPreload(someoneElse)).toBeNull();
    expect(await store.readLiveSession(someoneElse)).toBeNull();

    await store.deleteLiveSession();
    expect(await store.readLiveSession(me)).toBeNull();
  });

  it("lists the user's finished sessions by start, one record per session", async () => {
    const later = session('3b000000-0000-4000-8000-000000000002', '2026-11-23T17:00:00Z');
    const earlier = session('3b000000-0000-4000-8000-000000000003', '2026-11-21T17:00:00Z');
    await store.writeFinishedSession({ userId: me, session: later, sent: false });
    await store.writeFinishedSession({ userId: me, session: earlier, sent: false });
    await store.writeFinishedSession({ userId: me, session: later, sent: true });
    await store.writeFinishedSession({
      userId: someoneElse,
      session: session('3b000000-0000-4000-8000-000000000004', '2026-11-22T17:00:00Z'),
      sent: false,
    });

    const finished = await store.readFinishedSessions(me);

    expect(finished.map((record) => [record.session.id, record.sent])).toEqual([
      [earlier.id, false],
      [later.id, true],
    ]);
    await store.deleteFinishedSession(earlier.id);
    expect(await store.readFinishedSessions(me)).toHaveLength(1);
  });

  it('knows whether the user has something the API has not stored', async () => {
    const inProgress = session('3b000000-0000-4000-8000-000000000001', '2026-11-22T17:00:00Z');
    expect(await store.hasUnsent(me)).toBe(false);

    await store.writeLiveSession({ userId: me, session: inProgress, start: null, prefills: [], unsaved: false });
    await store.writeFinishedSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000002', '2026-11-21T17:00:00Z'),
      sent: true,
    });
    expect(await store.hasUnsent(me)).toBe(false);

    await store.writeLiveSession({ userId: me, session: inProgress, start: null, prefills: [], unsaved: true });
    expect(await store.hasUnsent(me)).toBe(true);
    expect(await store.hasUnsent(someoneElse)).toBe(false);

    await store.writeLiveSession({ userId: me, session: inProgress, start: null, prefills: [], unsaved: false });
    await store.writeFinishedSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000003', '2026-11-20T17:00:00Z'),
      sent: false,
    });
    expect(await store.hasUnsent(me)).toBe(true);
  });

  it("deletes every other user's records, unsent ones included, and keeps the user's own", async () => {
    await store.writePreload({ userId: someoneElse, preload });
    await store.writeLiveSession({
      userId: someoneElse,
      session: session('3b000000-0000-4000-8000-000000000001', '2026-11-22T17:00:00Z'),
      start: null,
      prefills: [],
      unsaved: true,
    });
    await store.writeFinishedSession({
      userId: someoneElse,
      session: session('3b000000-0000-4000-8000-000000000002', '2026-11-21T17:00:00Z'),
      sent: false,
    });
    await store.writeFinishedSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000003', '2026-11-20T17:00:00Z'),
      sent: false,
    });

    await store.keepOnlyUser(me);

    expect(await store.readPreload(someoneElse)).toBeNull();
    expect(await store.readLiveSession(someoneElse)).toBeNull();
    expect(await store.readFinishedSessions(someoneElse)).toEqual([]);
    expect(await store.readFinishedSessions(me)).toHaveLength(1);
  });

  it("deletes every record of a deleted account's user, unsent ones included, and keeps everyone else's", async () => {
    await store.writePreload({ userId: me, preload });
    await store.writeLiveSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000001', '2026-11-22T17:00:00Z'),
      start: null,
      prefills: [],
      unsaved: true,
    });
    await store.writeFinishedSession({
      userId: me,
      session: session('3b000000-0000-4000-8000-000000000002', '2026-11-21T17:00:00Z'),
      sent: false,
    });
    await store.writeFinishedSession({
      userId: someoneElse,
      session: session('3b000000-0000-4000-8000-000000000003', '2026-11-20T17:00:00Z'),
      sent: false,
    });

    await store.forgetUser(me);

    expect(await store.readPreload(me)).toBeNull();
    expect(await store.readLiveSession(me)).toBeNull();
    expect(await store.readFinishedSessions(me)).toEqual([]);
    expect(await store.readFinishedSessions(someoneElse)).toHaveLength(1);
  });

  it('remembers the logged-in user until told nobody is', async () => {
    expect(await store.readRememberedUser()).toBeNull();

    await store.rememberUser({ id: me, email: 'me@example.com' });
    expect(await store.readRememberedUser()).toEqual({ id: me, email: 'me@example.com' });

    await store.rememberUser(null);
    expect(await store.readRememberedUser()).toBeNull();
  });

  it("upgrades a device's version 1 database, keeping its session data", async () => {
    // The database as the builds before version 2 left it.
    const versionOne = await openDB('workouterr', 1, {
      upgrade(database) {
        database.createObjectStore('preload');
        database.createObjectStore('liveSession');
        database.createObjectStore('finishedSessions');
      },
    });
    await versionOne.put('preload', { userId: me, preload }, 'current');
    versionOne.close();

    await store.rememberUser({ id: me, email: 'me@example.com' });

    expect(await store.readPreload(me)).toEqual({ userId: me, preload });
    expect(await store.readRememberedUser()).toEqual({ id: me, email: 'me@example.com' });
  });

  it('closes its connection when a newer build needs to upgrade the database', async () => {
    await store.readRememberedUser();

    const newer = await openDB('workouterr', 3);

    expect(newer.version).toBe(3);
    newer.close();
  });
});
