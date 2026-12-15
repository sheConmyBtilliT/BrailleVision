/**
 * Keep a chosen photograph safe across a page reload.
 *
 * On a phone, taking a picture hands the screen to the camera app, and the
 * page is left in the background. Coming back it may be reloaded rather than
 * resumed — Android can discard a backgrounded tab when it wants the memory,
 * and the Vite development server will refresh a page whose connection to it
 * dropped while the tab was away. Either way React state is gone, the file
 * input is empty, and the learner is looking at a form that has forgotten the
 * picture they just took. They cannot tell which of those happened, and
 * should not have to: the answer is to put the picture somewhere that
 * survives a reload the moment it arrives.
 *
 * IndexedDB rather than sessionStorage because a photograph from a phone
 * camera is measured in megabytes, and sessionStorage holds strings in a
 * quota that is usually around five. IndexedDB stores the Blob itself with
 * no base64 round trip.
 *
 * Everything here fails quietly. A stash that does not work costs the learner
 * one retaken photograph; an exception thrown out of it would cost them the
 * page. Private browsing modes and storage-blocking settings make that a real
 * case, not a theoretical one.
 */

const DB_NAME = 'braillevision';
const STORE = 'pending-photo';

/* Long enough to survive a camera trip and a reload, short enough that a
   picture from a previous sitting is never silently attached to new work. */
const MAX_AGE_MS = 30 * 60 * 1000;

const openDb = () => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const run = (db, mode, fn) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORE, mode);
  const req = fn(tx.objectStore(STORE));
  tx.oncomplete = () => resolve(req?.result);
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

/** Put the photograph away. Returns true only if it is actually stored. */
export async function stashPhoto(assignmentId, file) {
  try {
    const db = await openDb();
    await run(db, 'readwrite', (store) => store.put({
      blob: file, name: file.name, type: file.type, at: Date.now(),
    }, String(assignmentId)));
    db.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Take it back out, as a File ready to send again.
 *
 * A stash older than MAX_AGE_MS is discarded rather than returned: attaching
 * yesterday's photograph to today's attempt would be worse than asking for a
 * new one, because nobody would notice it had happened.
 */
export async function recoverPhoto(assignmentId) {
  try {
    const db = await openDb();
    const found = await run(db, 'readonly', (store) => store.get(String(assignmentId)));
    if (!found) { db.close(); return null; }
    if (Date.now() - found.at > MAX_AGE_MS) {
      await run(db, 'readwrite', (store) => store.delete(String(assignmentId)));
      db.close();
      return null;
    }
    db.close();
    return new File([found.blob], found.name || 'photo.jpg',
      { type: found.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

/** Forget it, once the work has been sent or the learner has chosen another. */
export async function clearPhoto(assignmentId) {
  try {
    const db = await openDb();
    await run(db, 'readwrite', (store) => store.delete(String(assignmentId)));
    db.close();
  } catch {
    /* Nothing to do: a stash that cannot be cleared expires on its own. */
  }
}
