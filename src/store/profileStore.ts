import { create } from 'zustand';
import type { Profile } from '@/types';
import { getItem, setItem } from '@/lib/safeStorage';
import {
  fetchProfiles,
  createProfile as svcCreate,
  updateProfile as svcUpdate,
  deleteProfile as svcDelete,
  setDefaultProfile as svcSetDefault,
} from '@/services/profilesService';

const LOCAL_PROFILES_KEY = 'kateb_offline_profiles_v1';

function loadCachedProfiles(): Profile[] {
  try {
    const raw = getItem(LOCAL_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Profile[]) : [];
  } catch {
    return [];
  }
}

function saveCachedProfiles(profiles: Profile[]): void {
  try {
    setItem(LOCAL_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage quota errors
  }
}

interface ProfileState {
  profiles: Profile[];
  loading: boolean;
  loadProfiles: () => Promise<void>;
  ensureDefaultProfile: (user: { id: string; full_name?: string; phone?: string } | null) => Promise<void>;
  addProfile: (p: Omit<Profile, 'id' | 'createdAt'>) => Promise<boolean>;
  updateProfile: (id: string, p: Partial<Profile>) => Promise<boolean>;
  deleteProfile: (id: string) => Promise<boolean>;
  setDefault: (id: string) => Promise<boolean>;
  getDefault: () => Profile | undefined;
}

export const useProfileStore = create<ProfileState>((set, get) => ({
  profiles: loadCachedProfiles(),
  loading: false,

  loadProfiles: async () => {
    set({ loading: true });
    try {
      const profiles = await fetchProfiles();
      if (profiles.length > 0) {
        // Ensure at least one profile is marked default if none is
        if (!profiles.some((x) => x.isDefault)) {
          profiles[0] = { ...profiles[0], isDefault: true };
        }
        saveCachedProfiles(profiles);
        set({ profiles, loading: false });
        return;
      }
      // If offline, fall back to cached profiles; if online and truly empty, clear cache
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        set({ profiles: loadCachedProfiles(), loading: false });
      } else {
        saveCachedProfiles([]);
        set({ profiles: [], loading: false });
      }
    } catch {
      set({ profiles: loadCachedProfiles(), loading: false });
    }
  },

  ensureDefaultProfile: async (user) => {
    if (!user?.id) return;
    const current = get().profiles;
    const seedKey = `kateb_default_profile_seeded_${user.id}`;
    if (current.length > 0) {
      setItem(seedKey, '1');
      return;
    }
    if (getItem(seedKey) === '1') return;

    const fullName = (user.full_name || '').trim() || 'کاربر کاتب';
    const extraFields: Record<string, string> = {};
    if (user.phone && user.phone.trim()) {
      extraFields['شماره تماس'] = user.phone.trim();
    }

    const baseProfile: Omit<Profile, 'id' | 'createdAt'> = {
      fullName,
      nationalId: '',
      employeeCode: '',
      organization: '',
      jobTitle: '',
      extraFields,
      isDefault: true,
    };

    setItem(seedKey, '1');
    const createdOk = await get().addProfile(baseProfile);
    if (!createdOk) {
      // Offline fallback: create locally so user immediately has their default profile
      const localProfile: Profile = {
        ...baseProfile,
        id: crypto.randomUUID(),
        createdAt: Date.now(),
      };
      set((s) => {
        if (s.profiles.length > 0) return s;
        const profiles = [localProfile];
        saveCachedProfiles(profiles);
        return { profiles };
      });
    }
  },

  addProfile: async (p) => {
    const existing = get().profiles;
    // Automatically make the first profile default
    const shouldBeDefault = p.isDefault || existing.length === 0;
    const payload = { ...p, isDefault: shouldBeDefault };
    const created = await svcCreate(payload);
    if (!created) return false;

    // If newly created profile is default, clear isDefault on previously default profiles
    if (shouldBeDefault && existing.some((x) => x.isDefault)) {
      const prevDefaults = existing.filter((x) => x.isDefault);
      await Promise.all(prevDefaults.map((x) => svcUpdate(x.id, { isDefault: false }))).catch(() => {});
    }

    set((s) => {
      let profiles = [...s.profiles, { ...created, isDefault: shouldBeDefault }];
      if (shouldBeDefault) {
        profiles = profiles.map((x) => (x.id === created.id ? x : { ...x, isDefault: false }));
      }
      saveCachedProfiles(profiles);
      return { profiles };
    });
    return true;
  },

  updateProfile: async (id, p) => {
    const ok = await svcUpdate(id, p);
    if (!ok) return false;

    if (p.isDefault) {
      const others = get().profiles.filter((x) => x.id !== id && x.isDefault);
      await Promise.all(others.map((x) => svcUpdate(x.id, { isDefault: false }))).catch(() => {});
    }

    set((s) => {
      let profiles = s.profiles.map((x) => (x.id === id ? { ...x, ...p } : x));
      if (p.isDefault) {
        profiles = profiles.map((x) => (x.id === id ? x : { ...x, isDefault: false }));
      }
      saveCachedProfiles(profiles);
      return { profiles };
    });
    return true;
  },

  deleteProfile: async (id) => {
    const ok = await svcDelete(id);
    if (!ok) return false;

    const remaining = get().profiles.filter((x) => x.id !== id);
    let nextProfiles = remaining;
    if (remaining.length > 0 && !remaining.some((x) => x.isDefault)) {
      const promoted = { ...remaining[0], isDefault: true };
      nextProfiles = [promoted, ...remaining.slice(1)];
      // Persist the promoted default profile on the server too
      await svcUpdate(promoted.id, { isDefault: true }).catch(() => {});
    }

    saveCachedProfiles(nextProfiles);
    set({ profiles: nextProfiles });
    return true;
  },

  setDefault: async (id) => {
    const current = get().profiles;
    // Only update profiles whose isDefault flag actually changes
    const toUpdate = current.filter((p) => (p.id === id) !== Boolean(p.isDefault)).map((p) => p.id);
    if (toUpdate.length === 0) return true;

    const ok = await svcSetDefault(id, toUpdate);
    if (!ok) return false;

    set((s) => {
      const profiles = s.profiles.map((x) => ({ ...x, isDefault: x.id === id }));
      saveCachedProfiles(profiles);
      return { profiles };
    });
    return true;
  },

  getDefault: () => get().profiles.find((x) => x.isDefault) ?? get().profiles[0],
}));
