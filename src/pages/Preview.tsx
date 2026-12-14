import { useRef, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Save,
  Pencil,
  Check,
  X,
  FileText,
  Star,
  Copy,
  Share2,
  Bookmark,
  Loader2,
  CheckCircle2,
  ThumbsUp,
  FileDown,
  Sparkles,
  PenTool,
  Lock,
} from 'lucide-react';
import { getItem as storageGet, setItem as storageSet } from '@/lib/safeStorage';
import { useAppStore } from '@/store/appStore';
import { useArchiveStore } from '@/store/archiveStore';
import { useTemplateStore } from '@/store/templateStore';
import { useProfileStore } from '@/store/profileStore';
import { usePlanStore } from '@/store/planStore';
import { WATERMARK_TEXT } from '@/data/plans';
import { isNativeApp } from '@/lib/capacitor';
import { LetterEditor } from '@/components/editor/LetterEditor';
import {
  SignatureModal,
  parseSignaturesFromHtml,
  renderSignaturesHtml,
  type LetterSignature,
} from '@/components/SignatureModal';
import { SignatureCanvasOverlay } from '@/components/SignatureCanvasOverlay';
import { htmlToPlainText, looksLikeHtml, normalizeRichHtml } from '@/lib/richtext';
import { anonymizeContent } from '@/services/aiEngine';
import type { GeneratedLetter } from '@/types';

export function Preview() {
  const setPage = useAppStore((s) => s.setPage);
  const generatedContent = useAppStore((s) => s.generatedContent);
  const setGeneratedContent = useAppStore((s) => s.setGeneratedContent);
  const editingLetterId = useAppStore((s) => s.editingLetterId);
  const setEditingLetterId = useAppStore((s) => s.setEditingLetterId);
  const discoveredLetter = useAppStore((s) => s.discoveredLetter);
  const activeLetterType = useAppStore((s) => s.activeLetterType);
  const sourceTemplateId = useAppStore((s) => s.sourceTemplateId);
  const startPreviewInEditMode = useAppStore((s) => s.startPreviewInEditMode);
  const setStartPreviewInEditMode = useAppStore((s) => s.setStartPreviewInEditMode);
  const setPreviewUnsaved = useAppStore((s) => s.setPreviewUnsaved);
  const setPreviewSaveHandler = useAppStore((s) => s.setPreviewSaveHandler);
  const navigationBlocked = useAppStore((s) => s.navigationBlocked);
  const pendingPage = useAppStore((s) => s.pendingPage);
  const confirmNavigation = useAppStore((s) => s.confirmNavigation);
  const cancelNavigation = useAppStore((s) => s.cancelNavigation);

  const getLetter = useArchiveStore((s) => s.getLetter);
  const addLetter = useArchiveStore((s) => s.addLetter);
  const updateLetter = useArchiveStore((s) => s.updateLetter);

  const addTemplate = useTemplateStore((s) => s.addTemplate);
  const rateTemplate = useTemplateStore((s) => s.rateTemplate);
  const templates = useTemplateStore((s) => s.templates);

  const profiles = useProfileStore((s) => s.profiles);
  const defaultProfile = profiles.find((p) => p.isDefault) ?? profiles[0];

  const hasWatermark = usePlanStore((s) => s.hasWatermark());
  const planType = usePlanStore((s) => s.planType);
  const openUpgradeModal = usePlanStore((s) => s.openUpgradeModal);
  const isPro = planType === 'pro';

  const [isEditing, setIsEditing] = useState(startPreviewInEditMode);
  const [editContent, setEditContent] = useState(generatedContent);
  const [title, setTitle] = useState('');
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [templateRating, setTemplateRating] = useState(0);
  const [templateSaved, setTemplateSaved] = useState(false);
  const [existingTemplateId, setExistingTemplateId] = useState<string | null>(null);
  const [letterRating, setLetterRating] = useState(0);
  const [letterRatingSaved, setLetterRatingSaved] = useState(false);
  const [ratingHover, setRatingHover] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showRatingPopup, setShowRatingPopup] = useState(false);
  const [popupRating, setPopupRating] = useState(0);
  const [popupSubmitted, setPopupSubmitted] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [selectedSigId, setSelectedSigId] = useState<string | null>(null);
  const ratingPopupKey = activeLetterType ? `kateb_rated_${activeLetterType.id}` : '';

  // True once the user confirms an edit while the visible text differs from
  // what is persisted in the archive. Covers both flows:
  //  - archived letter (editingLetterId set): confirmed edits are staged via
  //    setGeneratedContent but only reach the archive on Save;
  //  - fresh letter (no id yet): nothing is persisted anywhere until Save.
  // While true, setPage() away from preview is intercepted and the exit
  // dialog asks whether to save first.
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);

  const paperRef = useRef<HTMLDivElement>(null);
  const [letter, setLetter] = useState<GeneratedLetter | null>(null);

  // Content as persisted in the archive when Preview opened. Confirmed edits
  // are staged via setGeneratedContent and only reach the archive on Save,
  // so comparing against this tells whether anything is still unsaved.
  const originalContentRef = useRef<string | null>(null);

  // Snapshot signature block before opening LetterEditor (TipTap doesn't have an Image node,
  // so re-attaching the signature on confirm prevents editing text from erasing the user's signature).
  const preservedSigRef = useRef<string>('');

  const extractSignatureBlock = (html: string): string => {
    const parsed = parseSignaturesFromHtml(html);
    return parsed.length > 0 ? renderSignaturesHtml(parsed) : '';
  };

  // Single confirm path for BOTH inline and fullscreen editors: stage the
  // confirmed text and raise the exit guard only when it actually differs
  // from what is persisted. Confirming without changes must NOT prompt.
  // For manual letters, persist immediately to the archive so edits are
  // never lost even if the user navigates away without tapping Save.
  const confirmEdit = async (content: string) => {
    const finalContent =
      preservedSigRef.current && !/class="kateb-signature-block"/i.test(content)
        ? `${content}${preservedSigRef.current}`
        : content;
    preservedSigRef.current = '';
    setIsEditing(false);
    setGeneratedContent(finalContent);
    setEditContent(finalContent);

    const isManual = letter?.templateId === 'manual' || !activeLetterType;
    if (isManual && editingLetterId) {
      await updateLetter(editingLetterId, {
        content: finalContent,
        title: title || letter?.title || 'مکتوب دستی',
        status: 'final',
      });
      originalContentRef.current = finalContent;
      setLetter((l) => (l ? { ...l, content: finalContent, title: title || l.title, status: 'final' } : null));
      setHasUnsavedEdits(false);
      setPreviewUnsaved(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      return;
    }

    const persisted = originalContentRef.current;
    if (persisted !== null ? finalContent !== persisted : finalContent !== generatedContent) {
      setHasUnsavedEdits(true);
    }
  };

  useEffect(() => {
    if (startPreviewInEditMode) {
      preservedSigRef.current = extractSignatureBlock(generatedContent);
      setIsEditing(true);
      setStartPreviewInEditMode(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (editingLetterId) {
      const l = getLetter(editingLetterId);
      if (l) {
        setLetter(l);
        setGeneratedContent(l.content);
        setTitle(l.title);
        setEditContent(l.content);
        setLetterRating(l.userRating ?? 0);
        // Snapshot what the archive holds so later confirms can diff.
        // Reset the guard: a freshly opened letter has nothing unsaved yet.
        originalContentRef.current = l.content;
        setHasUnsavedEdits(false);
        setPreviewUnsaved(false);
      }
    }
  }, [editingLetterId, getLetter, setGeneratedContent, setPreviewUnsaved]);

  // Check if this letter type was already saved as a template (or reused from one)
  useEffect(() => {
    if (sourceTemplateId) {
      const src = templates.find((t) => t.id === sourceTemplateId);
      setExistingTemplateId(sourceTemplateId);
      if (src) setTemplateRating(Math.round(src.myRating || src.rating));
      return;
    }
    if (activeLetterType) {
      const existing = templates.find((t) => t.letterType.id === activeLetterType.id);
      if (existing) {
        setExistingTemplateId(existing.id);
        setTemplateRating(Math.round(existing.myRating || existing.rating));
      }
    }
  }, [activeLetterType, sourceTemplateId, templates]);

  const getFullContentToSave = () => {
    if (!isEditing) return generatedContent;
    return preservedSigRef.current && !/class="kateb-signature-block"/i.test(editContent)
      ? `${editContent}${preservedSigRef.current}`
      : editContent;
  };

  const handleSave = async () => {
    const contentToSave = getFullContentToSave();
    const finalTitle = title.trim() || letter?.title || `مکتوب دستی - ${new Date().toLocaleDateString('fa-IR')}`;

    if (editingLetterId) {
      await updateLetter(editingLetterId, {
        content: contentToSave,
        title: finalTitle,
        status: 'final',
      });
      setLetter((l) => (l ? { ...l, content: contentToSave, title: finalTitle, status: 'final' } : null));
    } else {
      const created = await addLetter({
        id: crypto.randomUUID(),
        letterTypeId: activeLetterType?.id ?? 'manual',
        templateId: activeLetterType ? (sourceTemplateId ?? activeLetterType.id) : 'manual',
        templateTitle: activeLetterType?.title ?? 'نگارش دستی',
        profileId: defaultProfile?.id ?? null,
        title: finalTitle,
        content: contentToSave,
        fieldValues: {},
        status: 'final',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setEditingLetterId(created.id);
      setLetter(created);
    }

    setTitle(finalTitle);
    setGeneratedContent(contentToSave);
    setEditContent(contentToSave);
    originalContentRef.current = contentToSave;
    setSaved(true);
    // The staged edits are now persisted — clear the exit guard (local flag
    // and the store flag that gates setPage interception).
    setHasUnsavedEdits(false);
    setPreviewUnsaved(false);
    setTimeout(() => setSaved(false), 2000);
  };

  // Persist helper used by the exit dialog ("save & leave"): writes whatever
  // is currently edited/confirmed INCLUDING all signatures and title, even if
  // no archive id existed yet.
  const persistConfirmedEdits = async (id: string | null, content: string, letterTitle: string) => {
    const finalTitle = letterTitle.trim() || letter?.title || `مکتوب دستی - ${new Date().toLocaleDateString('fa-IR')}`;
    if (id) {
      await updateLetter(id, { content, title: finalTitle, status: 'final' });
      setLetter((l) => (l ? { ...l, content, title: finalTitle, status: 'final' } : null));
    } else {
      const created = await addLetter({
        id: crypto.randomUUID(),
        letterTypeId: activeLetterType?.id ?? 'manual',
        templateId: activeLetterType ? (sourceTemplateId ?? activeLetterType.id) : 'manual',
        templateTitle: activeLetterType?.title ?? 'نگارش دستی',
        profileId: defaultProfile?.id ?? null,
        title: finalTitle,
        content,
        fieldValues: {},
        status: 'final',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setEditingLetterId(created.id);
      setLetter(created);
    }
    setGeneratedContent(content);
    setEditContent(content);
    originalContentRef.current = content;
    setIsEditing(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // Register the save handler + mirror the local unsaved flag into the store
  // so setPage() can intercept ANY exit path (bottom nav, sidebar, back).
  useEffect(() => {
    const id = editingLetterId;
    const content = getFullContentToSave();
    const letterTitle = title;
    setPreviewSaveHandler(() => persistConfirmedEdits(id, content, letterTitle));
    return () => setPreviewSaveHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingLetterId, generatedContent, editContent, isEditing, title]);

  useEffect(() => {
    setPreviewUnsaved(hasUnsavedEdits);
  }, [hasUnsavedEdits, setPreviewUnsaved]);

  // Clear the guard when leaving Preview entirely (after a confirmed
  // navigation the store already cleared it; this covers unmount edge cases).
  // Also clears editingLetterId here (not in handleBack) so the exit dialog's
  // "save & leave" still has the id while the guard is deciding.
  useEffect(() => {
    return () => {
      setPreviewUnsaved(false);
      setPreviewSaveHandler(null);
      setEditingLetterId(null);
    };
  }, [setPreviewUnsaved, setPreviewSaveHandler, setEditingLetterId]);

  const getOutputText = () => {
    const base = isEditing ? editContent : generatedContent;
    const text = htmlToPlainText(base);
    return hasWatermark ? text + WATERMARK_TEXT : text;
  };

  const handleCopy = async () => {
    const text = getOutputText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const maybeShowRatingPopup = () => {
    if (!activeLetterType || !ratingPopupKey) return;
    if (storageGet(ratingPopupKey) === '1') return;
    setTimeout(() => setShowRatingPopup(true), 800);
  };

  const handleShare = async () => {
    const text = getOutputText();
    const shareTitle = title || 'مکتوب';
    try {
      if (isNativeApp()) {
        const { Share } = await import(/* @vite-ignore */ '@capacitor/share');
        await Share.share({
          title: shareTitle,
          text,
          dialogTitle: 'اشتراک‌گذاری مکتوب',
        });
      } else if (navigator.share) {
        await navigator.share({ title: shareTitle, text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
      maybeShowRatingPopup();
    } catch {
      // user cancelled or share failed — silently ignore
    }
  };

  const handleSaveTemplate = async () => {
    if (!activeLetterType || !discoveredLetter) return;
    const targetId = existingTemplateId || sourceTemplateId;
    if (targetId) {
      if (templateRating > 0) await rateTemplate(targetId, templateRating);
      setTemplateSaved(true);
      setTimeout(() => setTemplateSaved(false), 2000);
      return;
    }
    const id = await addTemplate({
      letterType: activeLetterType,
      title: activeLetterType.title,
      rawRequest: discoveredLetter.rawRequest,
      rating: templateRating,
      ratingCount: templateRating > 0 ? 1 : 0,
      usageCount: 1,
      sampleContent: anonymizeContent(
        displayContent,
        activeLetterType,
        defaultProfile ?? null,
        letter?.fieldValues ?? {},
      ),
    });
    if (id) setExistingTemplateId(id);
    setTemplateSaved(true);
    setTimeout(() => setTemplateSaved(false), 2000);
  };

  const handleRateLetter = async (rating: number) => {
    setLetterRating(rating);
    if (editingLetterId) {
      await updateLetter(editingLetterId, { userRating: rating });
      setLetter((l) => (l ? { ...l, userRating: rating } : null));
    }
    setLetterRatingSaved(true);
    setTimeout(() => setLetterRatingSaved(false), 2500);
  };

  const handleBack = () => {
    // Do NOT clear editingLetterId here: if the guard intercepts this
    // navigation, the dialog's "save & leave" still needs the id to persist
    // the staged edits. The id is cleared on Preview unmount instead, which
    // runs after every confirmed navigation.
    setPage('dashboard');
  };

  const displayContent = isEditing ? editContent : generatedContent;
  const displayHtml = normalizeRichHtml(displayContent);
  const watermarkText = hasWatermark ? WATERMARK_TEXT : '';
  const currentSignatures = parseSignaturesFromHtml(displayHtml);
  const hasSignature = currentSignatures.length > 0;
  const needsSignature =
    ['formal', 'semi-formal'].includes(activeLetterType?.tone ?? '') ||
    ['administrative', 'legal', 'official', 'hr', 'contract', 'pledge', 'agreement', 'financial'].includes(
      activeLetterType?.category ?? '',
    ) ||
    /(امضا|امضاء|با\s*تجدید\s*احترام|با\s*احترام|متعهد|تاییدیه)/i.test(displayContent);

  const stripSignatureBlock = (html: string): string => {
    if (!html || !/kateb-signature-block/i.test(html)) return html;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return html;
      root.querySelectorAll('.kateb-signature-block').forEach((el) => el.remove());
      return root.innerHTML.trim();
    } catch {
      return html.replace(/<div[^>]*class="kateb-signature-block"[^>]*>[\s\S]*<\/div>/gi, '').trim();
    }
  };

  const handleSaveSignatures = (nextSigs: LetterSignature[]) => {
    const baseHtml = stripSignatureBlock(normalizeRichHtml(displayContent));
    const sigBlock = renderSignaturesHtml(nextSigs);
    const nextContent = sigBlock ? `${baseHtml}${sigBlock}` : baseHtml;
    setGeneratedContent(nextContent);
    setEditContent(nextContent);
    setHasUnsavedEdits(true);
  };

  const handleAddSignature = (sig: LetterSignature) => {
    const next = [...currentSignatures, sig];
    handleSaveSignatures(next);
    setSelectedSigId(sig.id);
    setShowSignatureModal(false);
  };

  const bodyWithoutSignaturesHtml = stripSignatureBlock(displayHtml);

  if (!generatedContent) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <FileText className="h-12 w-12 text-slate-300 mb-4" />
        <p className="text-sm text-slate-500 mb-4">مکتوبی برای نمایش وجود ندارد</p>
        <button
          onClick={() => setPage('discovery')}
          className="rounded-xl bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold"
        >
          ساخت مکتوب جدید
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glass text-slate-600 hover:text-slate-900 shadow-glass"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="flex-1 min-w-0">
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setHasUnsavedEdits(true);
              }}
              placeholder="عنوان مکتوب"
              className="w-full bg-transparent text-base font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:shrink-0">
          {isEditing ? (
            <>
              <button
                onClick={() => {
                  confirmEdit(editContent);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/30"
              >
                <Check className="h-4 w-4" />
                <span className="hidden sm:inline">تأیید</span>
              </button>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setEditContent(generatedContent);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl glass text-slate-600 shadow-glass"
              >
                <X className="h-5 w-5" />
              </button>
            </>
          ) : (
            <button
              onClick={() => {
                preservedSigRef.current = extractSignatureBlock(generatedContent);
                setEditContent(stripSignatureBlock(generatedContent));
                setIsEditing(true);
              }}
              className="flex items-center gap-1.5 rounded-xl glass text-slate-600 px-4 py-2.5 text-sm font-semibold hover:text-slate-900 shadow-glass"
            >
              <Pencil className="h-4 w-4" />
              <span className="hidden sm:inline">ویرایش</span>
            </button>
          )}
          {!isEditing && (
            <button
              type="button"
              onClick={() => {
                if (!isPro) {
                  openUpgradeModal('pro-signature');
                  return;
                }
                setShowSignatureModal(true);
              }}
              title={!isPro ? 'افزودن امضا (ویژه طرح حرفه‌ای)' : hasSignature ? 'تغییر یا حذف امضا' : 'افزودن امضا'}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors shadow-glass ${
                !isPro
                  ? 'glass text-slate-400 border border-slate-200/80 hover:border-amber-300 hover:text-amber-700'
                  : hasSignature
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                    : 'glass text-indigo-600 hover:text-indigo-800'
              }`}
            >
              {isPro ? <PenTool className="h-4 w-4" /> : <Lock className="h-4 w-4 text-amber-500" />}
              <span className="hidden sm:inline">
                {!isPro ? 'افزودن امضا' : hasSignature ? 'تغییر امضا' : 'افزودن امضا'}
              </span>
            </button>
          )}

          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-xl glass text-slate-600 px-4 py-2.5 text-sm font-semibold hover:text-slate-900 shadow-glass"
          >
            {saved ? <Check className="h-4 w-4 text-green-500" /> : <Save className="h-4 w-4" />}
            <span className="hidden sm:inline">{saved ? 'ذخیره شد' : 'ذخیره'}</span>
          </button>

          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-xl glass text-slate-600 px-4 py-2.5 text-sm font-semibold hover:text-slate-900 shadow-glass"
          >
            {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline">{copied ? 'کپی شد' : 'کپی'}</span>
          </button>

          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-800 transition-colors shadow-lg"
          >
            <Share2 className="h-4 w-4" />
            <span className="hidden sm:inline">اشتراک‌گذاری</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDownloadMenu(true)}
            disabled={isExporting || isExportingWord}
            aria-label="دانلود فایل (PDF یا Word)"
            title="دانلود فایل (PDF یا Word)"
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 text-white px-3.5 py-2.5 text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/25 disabled:opacity-50"
          >
            {isExporting || isExportingWord ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            <span>دانلود</span>
          </button>
        </div>
      </div>

      {/* Unified Download Format Modal (PDF / Word .docx) */}
      <AnimatePresence>
        {showDownloadMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowDownloadMenu(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl space-y-3"
              dir="rtl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <FileDown className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">انتخاب فرمت دانلود</h3>
                    <p className="text-[11px] text-slate-400">فرمت مورد نظر خود را انتخاب کنید</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDownloadMenu(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5 pt-1">
                {/* PDF Option */}
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={async () => {
                    setShowDownloadMenu(false);
                    setIsExporting(true);
                    setPdfMessage(null);
                    try {
                      const rawContent = isEditing ? editContent : generatedContent;
                      const pdfContent = looksLikeHtml(rawContent) ? rawContent : getOutputText();
                      const { exportToPDF } = await import('@/services/pdfExport');
                      const result = await exportToPDF(null, title || 'مکتوب', {
                        content: pdfContent,
                        watermark: hasWatermark ? WATERMARK_TEXT : '',
                      });
                      if (result.downloaded) {
                        setPdfMessage({
                          ok: true,
                          text: isNativeApp()
                            ? result.opened
                              ? 'فایل PDF در پوشهٔ Download ذخیره و باز شد'
                              : result.shared
                                ? 'فایل PDF آماده است — از پنجره اشتراک‌گذاری، ذخیره یا ارسال کنید'
                                : 'فایل PDF در پوشهٔ Download ذخیره شد'
                            : 'فایل PDF دانلود شد',
                        });
                      } else {
                        setPdfMessage({ ok: false, text: 'دانلود PDF ناموفق بود. دوباره تلاش کنید.' });
                      }
                      maybeShowRatingPopup();
                    } catch (err) {
                      console.error('[pdf] export failed', err);
                      setPdfMessage({ ok: false, text: 'دانلود PDF ناموفق بود. دوباره تلاش کنید.' });
                    } finally {
                      setIsExporting(false);
                      setTimeout(() => setPdfMessage(null), 4000);
                    }
                  }}
                  className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 p-3.5 text-right transition-all"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-500/20">
                    <FileDown className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900">دانلود PDF</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      مناسب چاپ و ارسال رسمی با حفظ دقیق ظاهر صفحه
                    </p>
                  </div>
                </button>

                {/* Word (.docx) Option */}
                <button
                  type="button"
                  disabled={isExportingWord}
                  onClick={async () => {
                    setShowDownloadMenu(false);
                    if (!isPro) {
                      openUpgradeModal('pro-word');
                      return;
                    }
                    setIsExportingWord(true);
                    setPdfMessage(null);
                    try {
                      const rawContent = isEditing ? editContent : generatedContent;
                      const { exportToWord } = await import('@/services/wordExport');
                      const result = await exportToWord(rawContent, title || 'مکتوب');
                      if (result.downloaded) {
                        setPdfMessage({
                          ok: true,
                          text: isNativeApp()
                            ? result.opened
                              ? 'فایل Word (.docx) در پوشهٔ Download ذخیره و باز شد'
                              : result.shared
                                ? 'فایل Word (.docx) آماده است — ذخیره یا ارسال کنید'
                                : 'فایل Word (.docx) در پوشهٔ Download ذخیره شد'
                            : 'فایل Word قابل ویرایش (.docx) دانلود شد',
                        });
                      } else {
                        setPdfMessage({ ok: false, text: 'دانلود فایل Word ناموفق بود. دوباره تلاش کنید.' });
                      }
                      maybeShowRatingPopup();
                    } catch (err) {
                      console.error('[word] export failed', err);
                      setPdfMessage({ ok: false, text: 'دانلود فایل Word ناموفق بود. دوباره تلاش کنید.' });
                    } finally {
                      setIsExportingWord(false);
                      setTimeout(() => setPdfMessage(null), 4000);
                    }
                  }}
                  className={`w-full flex items-center gap-3 rounded-2xl border p-3.5 text-right transition-all ${
                    isPro
                      ? 'border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'
                      : 'border-amber-200/80 bg-amber-50/30 hover:bg-amber-50/60'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-md ${
                      isPro
                        ? 'bg-sky-600 shadow-sky-500/20'
                        : 'bg-gradient-to-br from-amber-500 to-orange-500 shadow-amber-500/20'
                    }`}
                  >
                    {isPro ? <FileText className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">دانلود Word (.docx)</p>
                      {!isPro && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                          ویژه حرفه‌ای
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      فایل استاندارد قابل ویرایش در Microsoft Word و موبایل
                    </p>
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PDF notices — outside the button row so they get the full width */}
      {(hasWatermark || pdfMessage) && (
        <div className="space-y-1 text-center">
          {hasWatermark && (
            <p className="text-[11px] leading-relaxed text-amber-600">
              خروجی PDF در طرح آزمایشی با واترمارک همراه است
            </p>
          )}
          {pdfMessage && (
            <p
              role="status"
              aria-live="polite"
              className={`text-xs leading-relaxed ${pdfMessage.ok ? 'text-green-600' : 'text-red-500'}`}
            >
              {pdfMessage.text}
            </p>
          )}
        </div>
      )}

      {/* Quality badge */}
      {letter?.qualityScore != null && (
        <div className="flex items-center gap-3 glass rounded-2xl px-4 py-3 shadow-glass">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-500">
            <Star className="h-5 w-5 fill-amber-400" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-slate-900">
              امتیاز کیفیت: {letter.qualityScore} از ۱۰۰
            </p>
            {letter.qualityFeedback && (
              <p className="text-xs text-slate-500">{letter.qualityFeedback}</p>
            )}
          </div>
          <span className={`text-[10px] font-medium px-2.5 py-1 rounded-md ${
            letter.qualityScore >= 80 ? 'bg-green-50 text-green-600'
              : letter.qualityScore >= 60 ? 'bg-amber-50 text-amber-600'
              : 'bg-red-50 text-red-600'
          }`}>
            {letter.qualityScore >= 80 ? 'عالی' : letter.qualityScore >= 60 ? 'متوسط' : 'ضعیف'}
          </span>
        </div>
      )}

      {/* Template rating + save card */}
      {activeLetterType && (
        <div className="glass rounded-2xl p-4 shadow-glass">
          <div className="flex items-center gap-2 mb-3">
            <Bookmark className="h-4 w-4 text-indigo-500" />
            <p className="text-sm font-bold text-slate-900">امتیازدهی و ذخیره قالب</p>
            {existingTemplateId && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-green-50 text-green-600">
                ذخیره‌شده
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => setTemplateRating(star)}
                  className="transition-transform hover:scale-110"
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= templateRating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <button
              onClick={handleSaveTemplate}
              className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
                templateSaved
                  ? 'bg-green-50 text-green-600'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-500/30'
              }`}
            >
              {templateSaved ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  ذخیره شد
                </>
              ) : (
                <>
                  <Bookmark className="h-4 w-4" />
                  {existingTemplateId ? 'به‌روزرسانی امتیاز' : 'ذخیره قالب'}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Signature suggestion banner when document needs a signature */}
      {!isEditing && needsSignature && !hasSignature && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            isPro
              ? 'border-indigo-200/70 bg-indigo-50/70'
              : 'border-amber-200/70 bg-amber-50/60'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
                isPro ? 'bg-indigo-600' : 'bg-amber-500'
              }`}
            >
              {isPro ? <PenTool className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className={`text-xs font-bold ${isPro ? 'text-indigo-900' : 'text-amber-900'}`}>
                  این مکتوب نیاز به امضا دارد
                </p>
                {!isPro && (
                  <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    ویژه طرح حرفه‌ای
                  </span>
                )}
              </div>
              <p className={`text-[11px] truncate ${isPro ? 'text-indigo-700' : 'text-amber-700'}`}>
                {isPro
                  ? 'می‌توانید امضای خود را روی صفحه بکشید یا تصویر آن را بارگذاری کنید'
                  : 'برای درج امضای دیجیتال (کشیدن روی صفحه یا تصویر) طرح خود را به حرفه‌ای ارتقا دهید'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isPro) {
                openUpgradeModal('pro-signature');
                return;
              }
              setShowSignatureModal(true);
            }}
            className={`shrink-0 flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-colors ${
              isPro ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {!isPro && <Lock className="h-3.5 w-3.5" />}
            {isPro ? 'افزودن امضا' : 'ارتقا برای امضا'}
          </button>
        </div>
      )}

      {/* Subtle on-paper signature manipulation hint */}
      {!isEditing && hasSignature && (
        <div className="flex items-center justify-between gap-2 flex-wrap rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-2.5 text-xs">
          <p className="text-indigo-800">
            برای جابه‌جایی، <strong>تصویر امضا</strong> را روی صفحه بکشید و برای تغییر اندازه، دستگیره گوشه آن را بکشید.
          </p>
          <button
            type="button"
            onClick={() => {
              if (!isPro) {
                openUpgradeModal('pro-signature');
                return;
              }
              setShowSignatureModal(true);
            }}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3 py-1.5 text-[11px] font-semibold hover:bg-indigo-700 transition-colors"
          >
            <PenTool className="h-3.5 w-3.5" />
            افزودن امضای دیگر ({currentSignatures.length.toLocaleString('fa-IR')})
          </button>
        </div>
      )}

      {/* Paper (A4 proportions so signature placement matches PDF & Word 1:1) */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="flex justify-center"
      >
        <div
          ref={paperRef}
          onClick={() => setSelectedSigId(null)}
          style={!isEditing ? { aspectRatio: '210 / 297' } : undefined}
          className="paper relative rounded-2xl w-full max-w-[794px] p-5 sm:p-10 md:p-14"
        >
          {isEditing ? (
            <LetterEditor
              value={editContent}
              onChange={setEditContent}
              // Tapping «ویرایش» jumps straight to a full-page editor: on a phone
              // an editor squeezed into a scrolling page leaves no room to type,
              // and the wrapped toolbar only fits full width.
              startFullscreen
              fullscreenTitle={title || 'ویرایش مکتوب'}
              onConfirm={() => {
                confirmEdit(editContent);
              }}
              onCancel={() => {
                setIsEditing(false);
                setEditContent(generatedContent);
              }}
            />
          ) : (
            <>
              <div
                className="kateb-letter-body text-sm text-slate-800 leading-loose font-sans min-h-[260px]"
                dir="rtl"
                dangerouslySetInnerHTML={{ __html: bodyWithoutSignaturesHtml }}
              />
              {watermarkText && (
                <span className="text-slate-400 text-xs mt-4 block border-t border-slate-200 pt-3">
                  {watermarkText.replace(/^\n+/, '')}
                </span>
              )}
              <SignatureCanvasOverlay
                paperRef={paperRef}
                signatures={currentSignatures}
                selectedId={selectedSigId}
                onSelect={setSelectedSigId}
                onChange={handleSaveSignatures}
                onRequestAdd={() => {
                  if (!isPro) {
                    openUpgradeModal('pro-signature');
                    return;
                  }
                  setShowSignatureModal(true);
                }}
              />
            </>
          )}
        </div>
      </motion.div>

      {/* Letter rating card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="glass rounded-2xl p-5 shadow-glass"
      >
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white">
            <ThumbsUp className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-slate-900">امتیازدهی به مکتوب</p>
            <p className="text-xs text-slate-500 mt-0.5">از کیفیت متن تولیدشده چه فکر می‌کنید؟</p>
          </div>
          {letterRatingSaved && (
            <span className="flex items-center gap-1 text-xs font-medium text-green-600">
              <CheckCircle2 className="h-4 w-4" />
              ثبت شد
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 justify-center">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              onClick={() => handleRateLetter(star)}
              onMouseEnter={() => setRatingHover(star)}
              onMouseLeave={() => setRatingHover(0)}
              className="transition-transform hover:scale-125 active:scale-95 p-1"
            >
              <Star
                className={`h-8 w-8 transition-colors ${
                  star <= (ratingHover || letterRating)
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-300'
                }`}
              />
            </button>
          ))}
        </div>
        {letterRating > 0 && (
          <p className="text-center text-xs text-slate-500 mt-2">
            {letterRating === 5 ? 'عالی' : letterRating === 4 ? 'خوب' : letterRating === 3 ? 'متوسط' : letterRating === 2 ? 'ضعیف' : 'بسیار ضعیف'}
          </p>
        )}
      </motion.div>

      {/* One-time template rating popup — shown after PDF export or share */}
      <AnimatePresence>
        {showRatingPopup && activeLetterType && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={() => setShowRatingPopup(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="glass rounded-3xl p-6 shadow-glass-lg w-full max-w-sm text-center"
              onClick={(e) => e.stopPropagation()}
            >
              {!popupSubmitted ? (
                <>
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white mx-auto mb-4">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mb-1">به این قالب امتیاز دهید</h3>
                  <p className="text-xs text-slate-500 mb-5">
                    از قالب «{activeLetterType.title}» استفاده کردید. امتیاز شما کمک می‌کند قالب‌های بهتر پیدا شوند.
                  </p>
                  <div className="flex items-center justify-center gap-2 mb-5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        onClick={() => setPopupRating(star)}
                        className="transition-transform hover:scale-125 active:scale-95"
                      >
                        <Star
                          className={`h-9 w-9 ${
                            star <= popupRating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-200'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        if (popupRating < 1) return;
                        if (existingTemplateId) {
                          await rateTemplate(existingTemplateId, popupRating);
                        } else {
                          await handleSaveTemplate();
                        }
                        storageSet(ratingPopupKey, '1');
                        setPopupSubmitted(true);
                        setTimeout(() => setShowRatingPopup(false), 2000);
                      }}
                      disabled={popupRating < 1}
                      className="flex-1 rounded-xl bg-amber-500 text-white py-2.5 text-sm font-semibold hover:bg-amber-600 transition-colors disabled:opacity-40"
                    >
                      ثبت امتیاز
                    </button>
                    <button
                      onClick={() => {
                        storageSet(ratingPopupKey, '1');
                        setShowRatingPopup(false);
                      }}
                      className="rounded-xl glass text-slate-500 px-4 py-2.5 text-sm font-medium hover:text-slate-900"
                    >
                      بعدا
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-green-50 text-green-500 mx-auto mb-4">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mb-1">با تشکر از شما!</h3>
                  <p className="text-xs text-slate-500">امتیاز شما ثبت شد.</p>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Exit guard — shown when the user tries to leave Preview with
          confirmed-but-unsaved edits. Three choices: save & leave, leave
          without saving, or stay and keep editing. */}
      <AnimatePresence>
        {navigationBlocked && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
            onClick={cancelNavigation}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="glass rounded-3xl p-6 shadow-glass-lg w-full max-w-sm text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-500 mx-auto mb-4">
                <Save className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900 mb-1">تغییرات ذخیره نشده است</h3>
              <p className="text-xs text-slate-500 mb-5">
                ویرایش‌های تأییدشده هنوز ذخیره نشده‌اند. می‌خواهید قبل از خروج ذخیره شوند؟
              </p>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => confirmNavigation(true)}
                  className="w-full rounded-xl bg-indigo-600 text-white py-2.5 text-sm font-semibold hover:bg-indigo-700 transition-colors"
                >
                  ذخیره و خروج
                </button>
                <button
                  onClick={() => confirmNavigation(false)}
                  className="w-full rounded-xl glass text-slate-600 py-2.5 text-sm font-semibold hover:text-slate-900"
                >
                  خروج بدون ذخیره
                </button>
                <button
                  onClick={cancelNavigation}
                  className="w-full rounded-xl text-slate-400 py-2.5 text-sm font-medium hover:text-slate-700"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <SignatureModal
        open={showSignatureModal}
        existingCount={currentSignatures.length}
        onClose={() => setShowSignatureModal(false)}
        onAddSignature={handleAddSignature}
      />
    </div>
  );
}
