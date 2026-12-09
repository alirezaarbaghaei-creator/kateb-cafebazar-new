import * as api from '@/lib/api';
import { looksLikeHtml } from '@/lib/richtext';
import { getItem, setItem } from '@/lib/safeStorage';
import type { SavedTemplate, LetterType } from '@/types';

const LOCAL_USAGE_KEY = 'kateb_template_usage_counts';

function readLocalUsageMap(): Record<string, number> {
  try {
    const raw = getItem(LOCAL_USAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function bumpLocalUsage(templateId: string, serverCount?: number): number {
  const map = readLocalUsageMap();
  const next = Math.max((map[templateId] ?? 0) + 1, serverCount ?? 0);
  map[templateId] = next;
  try {
    setItem(LOCAL_USAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
  return next;
}

export interface TemplateRow {
  id: string;
  user_id: string;
  letter_type: Record<string, unknown>;
  title: string;
  raw_request: string;
  creator_name: string;
  rating: number;
  rating_count: number;
  usage_count?: number;
  my_rating: number;
  created_at: string;
  is_approved: boolean;
  sample_content: string;
}

function maskSensitiveText(text: string): string {
  // Replace obvious Iranian phone number / national ID / card patterns in-place
  let sanitized = text
    .replace(/\bIR[0-9۰-۹]{22,24}\b/gi, '{{شماره شبا}}')
    .replace(/(?:\+98|0098|0|۰)\s*9\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]\s*[۰-۹0-9]/g, '{{شماره تماس}}')
    .replace(/09\d{9}/g, '{{شماره تماس}}')
    .replace(/0\d{2,3}-?\d{7,8}/g, '{{شماره تماس}}')
    .replace(/(کد\s*ملی\s*[:：]?\s*)([0-9۰-۹]{10})/g, '$1{{کد ملی}}')
    .replace(/((?:کد|شماره)\s*(?:پرسنلی|کارمندی)\s*[:：]?\s*)([0-9۰-۹]{3,12})/g, '$1{{کد پرسنلی}}')
    .replace(/\b\d{10,11}\b/g, '{{شماره تماس}}')
    .replace(/[۰-۹]{10,11}/g, '{{شماره تماس}}');

  return sanitized;
}

function sanitizeExistingContent(content: string): string {
  if (!content) return '';

  // For rich HTML, only mask text segments outside HTML tags so tags/tables/styles stay intact
  if (looksLikeHtml(content)) {
    return content
      .split(/(<[^>]+>)/g)
      .map((segment) => (segment.startsWith('<') ? segment : maskSensitiveText(segment)))
      .join('');
  }

  let sanitized = maskSensitiveText(content);

  // Legacy plain-text labeled lines
  const lineSensitive = /^([^:\n]*(?:شماره\s*(?:تماس|تلفن|همراه|موبایل)|کد\s*پرسنلی|کد\s*ملی|تلفن|موبایل|همراه)\s*[:：])\s*(.+)$/i;
  sanitized = sanitized.split('\n').map((line) => {
    const m = line.match(lineSensitive);
    if (m) return `${m[1]} {{${m[1].includes('پرسنلی') ? 'کد پرسنلی' : m[1].includes('ملی') ? 'کد ملی' : 'شماره تماس'}}}`;
    return line;
  }).join('\n');

  return sanitized;
}

function rowToTemplate(row: TemplateRow, currentUserId?: string): SavedTemplate {
  const localMap = readLocalUsageMap();
  const serverUsage = Number(row.usage_count ?? 0) || 0;
  const localUsage = localMap[row.id] ?? 0;
  return {
    id: row.id,
    letterType: row.letter_type as unknown as SavedTemplate['letterType'],
    title: row.title,
    rawRequest: row.raw_request,
    rating: Number(row.rating) || 0,
    ratingCount: Number(row.rating_count) || 0,
    usageCount: Math.max(serverUsage, localUsage),
    myRating: Number(row.my_rating) || 0,
    creatorName: row.creator_name ?? '',
    isOwner: currentUserId ? row.user_id === currentUserId : false,
    isApproved: row.is_approved ?? false,
    sampleContent: sanitizeExistingContent(row.sample_content ?? ''),
    createdAt: new Date(row.created_at).getTime(),
  };
}

export async function fetchTemplates(search?: string, currentUserId?: string): Promise<{ templates: SavedTemplate[]; total: number }> {
  try {
    const result = await api.fetchTemplatesApi(search);
    const rows = Array.isArray(result.data) ? result.data : [];
    return {
      templates: rows.map((row) => rowToTemplate(row, currentUserId)),
      total: Number.isFinite(result.total) ? result.total : rows.length,
    };
  } catch {
    return { templates: [], total: 0 };
  }
}

export async function createTemplate(t: Omit<SavedTemplate, 'id' | 'createdAt' | 'isApproved'>): Promise<SavedTemplate | null> {
  try {
    const row = {
      letter_type: t.letterType as unknown as Record<string, unknown>,
      title: t.title,
      raw_request: t.rawRequest,
      sample_content: t.sampleContent ?? '',
      source_template_id: (t as any).sourceTemplateId ?? null,
    };
    const res = await api.createTemplateApi(row);
    return { ...t, id: res.id, createdAt: Date.now(), isApproved: false };
  } catch {
    return null;
  }
}

export async function rateTemplate(templateId: string, rating: number): Promise<{ avg: number; count: number; myRating: number } | null> {
  try {
    const res = await api.rateTemplateApi(templateId, rating);
    if (!res) return null;
    return {
      avg: Number(res.avg ?? rating) || 0,
      count: Number(res.count ?? 1) || 0,
      myRating: Number(res.my_rating ?? res.myRating ?? rating) || rating,
    };
  } catch {
    return null;
  }
}

export async function recordTemplateUse(templateId: string): Promise<number> {
  const res = await api.recordTemplateUseApi(templateId);
  const serverCount = typeof res?.usage_count === 'number' ? res.usage_count : undefined;
  return bumpLocalUsage(templateId, serverCount);
}

export async function deleteTemplate(id: string): Promise<boolean> {
  try {
    await api.deleteTemplateApi(id);
    return true;
  } catch {
    return false;
  }
}

export async function updateRating(templateId: string, rating: number): Promise<{ avg: number; count: number; myRating: number } | null> {
  try {
    const res = await api.updateTemplateRatingApi(templateId, rating);
    return { avg: res.avg, count: res.count, myRating: res.my_rating };
  } catch {
    return null;
  }
}
