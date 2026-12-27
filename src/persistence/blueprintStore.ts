/**
 * Independent local blueprint library storage (`02-03`).
 * Stored separately from city saves (`living_city_saves`) so blueprints are reusable
 * across cities and saves, and deleting a blueprint entry never damages existing cities.
 */
import type { HouseBlueprint } from '../house/blueprintTypes';

const DB_NAME = 'living_city_blueprints';
const DB_VERSION = 1;
const STORE_NAME = 'blueprints';
const LS_PREFIX = 'living_city_bp_';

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

export async function saveBlueprint(blueprint: HouseBlueprint): Promise<boolean> {
  const clean = structuredClone(blueprint);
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

export async function getBlueprint(id: string): Promise<HouseBlueprint | null> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as HouseBlueprint | undefined) ?? null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
  }
  try {
    const raw = localStorage.getItem(LS_PREFIX + id);
    return raw ? (JSON.parse(raw) as HouseBlueprint) : null;
  } catch {
    return null;
  }
}

export async function listBlueprints(): Promise<HouseBlueprint[]> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          db.close();
          const all = (req.result as HouseBlueprint[]) ?? [];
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
  const out: HouseBlueprint[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        out.push(JSON.parse(raw) as HouseBlueprint);
      }
    }
  } catch {
    // ignore
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteBlueprint(id: string): Promise<boolean> {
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
