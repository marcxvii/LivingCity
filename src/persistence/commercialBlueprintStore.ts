/**
 * Independent local commercial blueprint library (`02-08`).
 * Stored separately from city saves and house blueprints so commercial designs are
 * reusable across saves and deleting a blueprint never harms existing shops.
 */
import type { CommercialBlueprint } from '../content/commercial';

const DB_NAME = 'living_city_commercial_blueprints';
const DB_VERSION = 1;
const STORE_NAME = 'commercial_blueprints';
const LS_PREFIX = 'living_city_cbp_';

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveCommercialBlueprint(bp: CommercialBlueprint): Promise<boolean> {
  const clean = structuredClone(bp);
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(clean);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }
  try {
    localStorage.setItem(LS_PREFIX + clean.id, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export async function listCommercialBlueprints(): Promise<CommercialBlueprint[]> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          db.close();
          const all = (req.result as CommercialBlueprint[]) ?? [];
          resolve(all.sort((a, b) => b.updatedAt - a.updatedAt));
        };
        req.onerror = () => {
          db.close();
          resolve([]);
        };
      } catch {
        db.close();
        resolve([]);
      }
    });
  }
  const out: CommercialBlueprint[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (raw) out.push(JSON.parse(raw) as CommercialBlueprint);
      }
    }
  } catch {
    // ignore
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteCommercialBlueprint(id: string): Promise<boolean> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }
  try {
    localStorage.removeItem(LS_PREFIX + id);
    return true;
  } catch {
    return false;
  }
}
