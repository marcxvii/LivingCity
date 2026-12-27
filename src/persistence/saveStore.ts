import type { CitySimState } from '../simulation/types';

export interface SaveSlotRecord {
  slotId: string;
  cityName: string;
  day: number;
  population: number;
  treasury: number;
  savedAt: number;
  schemaVersion: number;
  simState: CitySimState;
  cameraState?: {
    targetX: number;
    targetZ: number;
    distance: number;
    yaw: number;
    pitch: number;
  };
}

const DB_NAME = 'living_city_saves';
const DB_VERSION = 1;
const STORE_NAME = 'slots';
const LS_PREFIX = 'living_city_save_';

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
          db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function migrateState(raw: CitySimState): CitySimState {
  // Placeholder for future schemaVersion migrations (v1 -> v2, etc.)
  return {
    ...raw,
    schemaVersion: 1,
    history: raw.history ?? [],
    unlockedMilestones: raw.unlockedMilestones ?? [],
    cityEvents: raw.cityEvents ?? [],
  };
}

export async function saveGameSlot(record: SaveSlotRecord): Promise<boolean> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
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
    localStorage.setItem(LS_PREFIX + record.slotId, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export async function loadGameSlot(slotId: string): Promise<SaveSlotRecord | null> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(slotId);
        req.onsuccess = () => {
          db.close();
          const rec = req.result as SaveSlotRecord | undefined;
          if (!rec || !rec.simState) {
            resolve(null);
            return;
          }
          resolve({ ...rec, simState: migrateState(rec.simState) });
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
    const text = localStorage.getItem(LS_PREFIX + slotId);
    if (!text) return null;
    const rec = JSON.parse(text) as SaveSlotRecord;
    return rec?.simState ? { ...rec, simState: migrateState(rec.simState) } : null;
  } catch {
    return null;
  }
}

export async function listSaveSlots(): Promise<Array<Omit<SaveSlotRecord, 'simState'>>> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          db.close();
          const all = (req.result as SaveSlotRecord[]) || [];
          resolve(
            all
              .map(({ simState: _drop, ...meta }) => meta)
              .sort((a, b) => b.savedAt - a.savedAt),
          );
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
  const out: Array<Omit<SaveSlotRecord, 'simState'>> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const { simState: _drop, ...meta } = JSON.parse(raw) as SaveSlotRecord;
        out.push(meta);
      }
    }
  } catch {
    // ignore
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

export async function deleteSaveSlot(slotId: string): Promise<void> {
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slotId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
    return;
  }
  try {
    localStorage.removeItem(LS_PREFIX + slotId);
  } catch {
    // ignore
  }
}
