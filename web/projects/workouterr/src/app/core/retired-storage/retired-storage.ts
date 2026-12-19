// The IndexedDB database the offline support kept the session data in (removed: project scope, Non-functional
// requirements → Online only). Nothing reads it any more, so every start deletes it, and the device keeps no copy of a
// user's sessions. Keep this until no device can still hold the database, like `public/ngsw-worker.js`.
export const retiredDatabaseName = 'workouterr';

// Asks the browser to delete the database, without waiting: deleting a database that isn't there does nothing, and a
// failed deletion (a tab of an older build still holding it open blocks it until that tab closes) is tried again on the
// next start. `indexedDB` is the window's, absent where the browser has none (or blocks it).
export function deleteRetiredDatabase(indexedDB: IDBFactory | undefined) {
  try {
    indexedDB?.deleteDatabase(retiredDatabaseName);
  } catch {
    // Storage the browser refuses (a SecurityError): there is nothing to delete then.
  }
}
