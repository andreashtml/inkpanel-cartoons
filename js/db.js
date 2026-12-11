/* ==========================================================================
   InkPanel IndexedDB Storage (js/db.js)
   Stores uploaded PDF cartoons, multi-image chapters, and metadata locally
   with no 5MB localStorage limit.
   ========================================================================== */

(function (global) {
  const DB_NAME = 'InkPanelDB';
  const DB_VERSION = 1;
  const STORE_CARTOONS = 'cartoons';
  const STORE_CHAPTERS = 'chapters';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_CARTOONS)) {
          db.createObjectStore(STORE_CARTOONS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CHAPTERS)) {
          const chStore = db.createObjectStore(STORE_CHAPTERS, { keyPath: 'key' });
          chStore.createIndex('byCartoon', 'cartoonId', { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function runTx(storeName, mode, operation) {
    return openDB().then((db) => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  }

  const InkDB = {
    async getAllCartoons() {
      return runTx(STORE_CARTOONS, 'readonly', (store) => store.getAll());
    },

    async saveCartoon(cartoon) {
      return runTx(STORE_CARTOONS, 'readwrite', (store) => store.put(cartoon));
    },

    async deleteCartoon(cartoonId) {
      await runTx(STORE_CARTOONS, 'readwrite', (store) => store.delete(cartoonId));
      const chapters = await this.getChaptersByCartoon(cartoonId);
      for (const ch of chapters) {
        await this.deleteChapter(ch.cartoonId, ch.id);
      }
    },

    async getAllChapters() {
      return runTx(STORE_CHAPTERS, 'readonly', (store) => store.getAll());
    },

    async getChaptersByCartoon(cartoonId) {
      return openDB().then((db) => {
        return new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_CHAPTERS, 'readonly');
          const index = tx.objectStore(STORE_CHAPTERS).index('byCartoon');
          const req = index.getAll(cartoonId);
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        });
      });
    },

    async getChapter(cartoonId, chapterId) {
      const key = `${cartoonId}::${chapterId}`;
      return runTx(STORE_CHAPTERS, 'readonly', (store) => store.get(key));
    },

    async saveChapter(chapter) {
      const record = {
        ...chapter,
        key: `${chapter.cartoonId}::${chapter.id}`
      };
      return runTx(STORE_CHAPTERS, 'readwrite', (store) => store.put(record));
    },

    async deleteChapter(cartoonId, chapterId) {
      const key = `${cartoonId}::${chapterId}`;
      return runTx(STORE_CHAPTERS, 'readwrite', (store) => store.delete(key));
    },

    async clearAllLocal() {
      await runTx(STORE_CARTOONS, 'readwrite', (store) => store.clear());
      await runTx(STORE_CHAPTERS, 'readwrite', (store) => store.clear());
    }
  };

  global.InkDB = InkDB;
})(window);
