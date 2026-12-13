import { create } from 'zustand';
import type { GeneratedLetter } from '@/types';
import { getItem, setItem } from '@/lib/safeStorage';
import {
  fetchLetters,
  createLetter as svcCreate,
  updateLetter as svcUpdate,
  deleteLetter as svcDelete,
} from '@/services/lettersService';

const LOCAL_LETTERS_KEY = 'kateb_offline_letters_v1';

function loadCachedLetters(): GeneratedLetter[] {
  try {
    const raw = getItem(LOCAL_LETTERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneratedLetter[]) : [];
  } catch {
    return [];
  }
}

function saveCachedLetters(letters: GeneratedLetter[]): void {
  try {
    // Keep up to 100 most recent letters cached locally for offline access
    setItem(LOCAL_LETTERS_KEY, JSON.stringify(letters.slice(0, 100)));
  } catch {
    // ignore storage quota errors
  }
}

interface ArchiveState {
  letters: GeneratedLetter[];
  loading: boolean;
  loadLetters: () => Promise<void>;
  addLetter: (l: GeneratedLetter) => Promise<GeneratedLetter>;
  updateLetter: (id: string, patch: Partial<GeneratedLetter>) => Promise<void>;
  deleteLetter: (id: string) => Promise<void>;
  getLetter: (id: string) => GeneratedLetter | undefined;
}

export const useArchiveStore = create<ArchiveState>((set, get) => ({
  letters: loadCachedLetters(),
  loading: false,

  loadLetters: async () => {
    set({ loading: true });
    const cached = loadCachedLetters();
    try {
      const remote = await fetchLetters();
      if (remote.length > 0) {
        // Merge remote letters with any local-only offline manual letters not yet on server
        const remoteIds = new Set(remote.map((l) => l.id));
        const localOnly = cached.filter((l) => !remoteIds.has(l.id) && l.templateId === 'manual');
        const syncedLocal: GeneratedLetter[] = [];
        for (const loc of localOnly) {
          const uploaded = await svcCreate(loc);
          syncedLocal.push(uploaded ?? loc);
        }
        const merged = [...syncedLocal, ...remote].sort((a, b) => b.updatedAt - a.updatedAt);
        saveCachedLetters(merged);
        set({ letters: merged, loading: false });
        return;
      }
      // If server returned empty, still sync any local manual letters if online
      if (cached.length > 0 && (typeof navigator === 'undefined' || navigator.onLine)) {
        const synced: GeneratedLetter[] = [];
        for (const loc of cached) {
          if (loc.templateId === 'manual') {
            const uploaded = await svcCreate(loc);
            synced.push(uploaded ?? loc);
          } else {
            synced.push(loc);
          }
        }
        saveCachedLetters(synced);
        set({ letters: synced, loading: false });
        return;
      }
      set({ letters: cached, loading: false });
    } catch {
      set({ letters: cached, loading: false });
    }
  },

  addLetter: async (l) => {
    const created = await svcCreate(l);
    // Keep the letter locally even if the server save fails (offline / API error)
    const saved = created ?? l;
    set((s) => {
      const next = [saved, ...s.letters.filter((x) => x.id !== saved.id)];
      saveCachedLetters(next);
      return { letters: next };
    });
    return saved;
  },

  updateLetter: async (id, patch) => {
    // Always update local state & cache immediately so offline edits are never lost
    set((s) => {
      const next = s.letters.map((x) =>
        x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x,
      );
      saveCachedLetters(next);
      return { letters: next };
    });
    try {
      await svcUpdate(id, patch);
    } catch {
      // offline — local state & cache already updated
    }
  },

  deleteLetter: async (id) => {
    set((s) => {
      const next = s.letters.filter((x) => x.id !== id);
      saveCachedLetters(next);
      return { letters: next };
    });
    try {
      await svcDelete(id);
    } catch {
      // offline — removed locally
    }
  },

  getLetter: (id) => get().letters.find((x) => x.id === id),
}));
