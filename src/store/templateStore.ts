import { create } from 'zustand';
import type { SavedTemplate } from '@/types';
import {
  fetchTemplates,
  createTemplate as svcCreate,
  rateTemplate as svcRate,
  deleteTemplate as svcDelete,
  updateRating as svcUpdateRating,
  recordTemplateUse as svcRecordUse,
} from '@/services/templatesService';
import { useAuthStore } from '@/store/authStore';

interface TemplateState {
  templates: SavedTemplate[];
  total: number;
  loading: boolean;
  error: string | null;
  loadTemplates: (search?: string) => Promise<void>;
  addTemplate: (t: Omit<SavedTemplate, 'id' | 'createdAt' | 'isApproved'>) => Promise<string | null>;
  updateRating: (id: string, rating: number) => Promise<boolean>;
  rateTemplate: (id: string, rating: number) => Promise<boolean>;
  recordTemplateUse: (id: string) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  getTemplate: (id: string) => SavedTemplate | undefined;
}

export const useTemplateStore = create<TemplateState>((set, get) => ({
  templates: [],
  total: 0,
  loading: false,
  error: null,

  loadTemplates: async (search?: string) => {
    set({ loading: true, error: null });
    const currentUserId = useAuthStore.getState().user?.id;
    try {
      const { templates, total } = await fetchTemplates(search, currentUserId);
      set({ templates, total, loading: false });
    } catch {
      set({ templates: [], total: 0, loading: false, error: 'بارگذاری قالب‌ها انجام نشد.' });
    }
  },

  addTemplate: async (t) => {
    const created = await svcCreate(t);
    if (created) {
      set((s) => ({ templates: [created, ...s.templates], total: s.total + 1 }));
      return created.id;
    }
    return null;
  },

  rateTemplate: async (id, rating) => {
    const prev = get().templates;
    // Optimistic update so the UI responds immediately
    set((s) => ({
      templates: s.templates.map((t) => {
        if (t.id !== id) return t;
        const hadMyRating = (t.myRating ?? 0) > 0;
        const prevCount = t.ratingCount || 0;
        const nextCount = hadMyRating ? prevCount : prevCount + 1;
        const prevSum = (t.rating || 0) * prevCount - (hadMyRating ? (t.myRating ?? 0) : 0);
        const nextAvg = nextCount > 0 ? Math.round(((prevSum + rating) / nextCount) * 10) / 10 : rating;
        return { ...t, rating: nextAvg, ratingCount: nextCount, myRating: rating };
      }),
    }));

    const result = await svcRate(id, rating);
    if (result) {
      set((s) => ({
        templates: s.templates.map((t) =>
          t.id === id
            ? { ...t, rating: result.avg, ratingCount: result.count, myRating: result.myRating }
            : t,
        ),
      }));
      return true;
    }
    set({ templates: prev });
    return false;
  },

  recordTemplateUse: async (id) => {
    set((s) => ({
      templates: s.templates.map((t) =>
        t.id === id ? { ...t, usageCount: (t.usageCount ?? 0) + 1 } : t,
      ),
    }));
    const updatedCount = await svcRecordUse(id);
    set((s) => ({
      templates: s.templates.map((t) =>
        t.id === id ? { ...t, usageCount: Math.max(t.usageCount ?? 0, updatedCount) } : t,
      ),
    }));
  },

  deleteTemplate: async (id) => {
    const ok = await svcDelete(id);
    if (ok) {
      set((s) => ({
        templates: s.templates.filter((t) => t.id !== id),
        total: Math.max(0, s.total - 1),
      }));
    }
  },

  updateRating: async (id, rating) => {
    const result = await svcUpdateRating(id, rating);
    if (result) {
      set((s) => ({
        templates: s.templates.map((t) =>
          t.id === id
            ? { ...t, rating: result.avg, ratingCount: result.count, myRating: result.myRating }
            : t,
        ),
      }));
      return true;
    }
    return false;
  },

  getTemplate: (id) => get().templates.find((t) => t.id === id),
}));
