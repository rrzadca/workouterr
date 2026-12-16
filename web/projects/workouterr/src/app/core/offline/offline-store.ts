import { Injectable } from '@angular/core';
import type {
  CurrentUserResponseOutput,
  ExercisePrefillResponse,
  SessionPreloadResponse,
  SessionResponse,
  SessionStartResponse,
} from '@workouterr/api-client';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

// The session data kept on this device (IndexedDB, through `idb`'s promises), so a session starts, goes on and finishes
// without a connection (project scope, Non-functional requirements → flaky connectivity). Every record names the user
// it belongs to: another user's is never read, and a login as another user deletes it (`keepOnlyUser`), like deleting
// the account deletes the user's own (`forgetUser`).

// The preload (`GET /api/sessions/preload`): routines, exercises, the active plan and the history prefill reads.
export interface StoredPreload {
  readonly userId: string;
  readonly preload: SessionPreloadResponse;
}

// The session in progress as the screen holds it, with what it started from, and whether it has a change the API
// hasn't stored yet.
export interface StoredLiveSession {
  readonly userId: string;
  readonly session: SessionResponse;
  readonly start: SessionStartResponse | null;
  readonly prefills: readonly ExercisePrefillResponse[];
  readonly unsaved: boolean;
}

// A session finished on this device: until `sent`, its finishing save is still to be sent; once sent, it stays until a
// preload that holds it arrives, as the next prefill reads it.
export interface StoredFinishedSession {
  readonly userId: string;
  readonly session: SessionResponse;
  readonly sent: boolean;
}

const databaseName = 'workouterr';
// The one key of the stores that hold a single record.
const currentKey = 'current';

interface OfflineSchema extends DBSchema {
  preload: { key: string; value: StoredPreload };
  liveSession: { key: string; value: StoredLiveSession };
  finishedSessions: { key: string; value: StoredFinishedSession };
  // The user the API last said is logged in on this device, so a load without a connection (a reload offline) still
  // knows whose data to show. Kept until logout, a 401 with nothing unsent, or another user's login.
  rememberedUser: { key: string; value: CurrentUserResponseOutput };
}

@Injectable({ providedIn: 'root' })
export class OfflineStore {
  private database: Promise<IDBPDatabase<OfflineSchema>> | null = null;

  async readPreload(userId: string) {
    return ofUser(await (await this.open()).get('preload', currentKey), userId);
  }

  async writePreload(record: StoredPreload) {
    await (await this.open()).put('preload', record, currentKey);
  }

  async readLiveSession(userId: string) {
    return ofUser(await (await this.open()).get('liveSession', currentKey), userId);
  }

  async writeLiveSession(record: StoredLiveSession) {
    await (await this.open()).put('liveSession', record, currentKey);
  }

  async deleteLiveSession() {
    await (await this.open()).delete('liveSession', currentKey);
  }

  // The user's finished sessions, by start.
  async readFinishedSessions(userId: string) {
    const records = await (await this.open()).getAll('finishedSessions');
    return records
      .filter((record) => record.userId === userId)
      .sort((first, second) => Date.parse(first.session.startedAt) - Date.parse(second.session.startedAt));
  }

  async writeFinishedSession(record: StoredFinishedSession) {
    await (await this.open()).put('finishedSessions', record, record.session.id);
  }

  async deleteFinishedSession(sessionId: string) {
    await (await this.open()).delete('finishedSessions', sessionId);
  }

  async readRememberedUser() {
    return (await (await this.open()).get('rememberedUser', currentKey)) ?? null;
  }

  // Remembers the user, or (null) that nobody is logged in.
  async rememberUser(user: CurrentUserResponseOutput | null) {
    const database = await this.open();
    await (user ? database.put('rememberedUser', user, currentKey) : database.delete('rememberedUser', currentKey));
  }

  // Whether the user has something the API hasn't stored: a change to the session in progress, or a finished session.
  async hasUnsent(userId: string) {
    const live = await this.readLiveSession(userId);
    const finished = await this.readFinishedSessions(userId);
    return !!live?.unsaved || finished.some((record) => !record.sent);
  }

  // Deletes every record of any other user, unsent ones included: a different user logged in on this device, and the
  // previous one's data must never be sent to their account (project scope, Accounts → expired login).
  async keepOnlyUser(userId: string) {
    await this.deleteRecords((recordUserId) => recordUserId !== userId);
  }

  // Deletes every record of the user, unsent ones included: their account is gone, and nothing of it stays on the device.
  async forgetUser(userId: string) {
    await this.deleteRecords((recordUserId) => recordUserId === userId);
  }

  private async deleteRecords(isDeleted: (recordUserId: string) => boolean) {
    const transaction = (await this.open()).transaction(['preload', 'liveSession', 'finishedSessions'], 'readwrite');
    const stores = [
      transaction.objectStore('preload'),
      transaction.objectStore('liveSession'),
      transaction.objectStore('finishedSessions'),
    ];
    await Promise.all(
      stores.map(async (store) => {
        for (let cursor = await store.openCursor(); cursor; cursor = await cursor.continue()) {
          if (isDeleted(cursor.value.userId)) {
            await cursor.delete();
          }
        }
      }),
    );
    await transaction.done;
  }

  // Opened once, on first use. A new store is a new version, created in `upgrade` from the version the device has
  // (0 when it has no database yet), so a device on any older version gets every store it lacks.
  // Version 1: the session data. Version 2: the remembered user.
  private open() {
    this.database ??= openDB<OfflineSchema>(databaseName, 2, {
      upgrade(database, oldVersion) {
        if (oldVersion < 1) {
          database.createObjectStore('preload');
          database.createObjectStore('liveSession');
          database.createObjectStore('finishedSessions');
        }
        if (oldVersion < 2) {
          database.createObjectStore('rememberedUser');
        }
      },
      // A newer build (another tab, after a deploy) needs a newer version: this connection closes so its upgrade isn't
      // blocked. This build can't open that version, so its next calls fail; the newer build has the data.
      blocking: () => {
        void this.database?.then((database) => database.close());
        this.database = null;
      },
    });
    return this.database;
  }
}

function ofUser<Record extends { readonly userId: string }>(record: Record | undefined, userId: string) {
  return record?.userId === userId ? record : null;
}
