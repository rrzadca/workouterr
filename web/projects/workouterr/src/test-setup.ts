// Runs before every spec file (angular.json, the test target's `setupFiles`). jsdom has no IndexedDB: fake-indexeddb is
// one in memory, and each test gets an empty one, so nothing a test stores reaches the next.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
