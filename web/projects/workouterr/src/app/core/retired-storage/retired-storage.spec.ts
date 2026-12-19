import { deleteRetiredDatabase } from './retired-storage';

describe('deleteRetiredDatabase', () => {
  it("deletes the offline support's database", () => {
    const indexedDB = { deleteDatabase: vi.fn() };

    deleteRetiredDatabase(indexedDB as unknown as IDBFactory);

    expect(indexedDB.deleteDatabase).toHaveBeenCalledExactlyOnceWith('workouterr');
  });

  it('does nothing where the browser has no IndexedDB', () => {
    expect(() => deleteRetiredDatabase(undefined)).not.toThrow();
  });

  it('starts the app even when the browser refuses the storage', () => {
    const indexedDB = {
      deleteDatabase: vi.fn(() => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      }),
    };

    expect(() => deleteRetiredDatabase(indexedDB as unknown as IDBFactory)).not.toThrow();
  });
});
