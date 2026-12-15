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
  Bookmark,
  Loader2,
  CheckCircle2,
  ThumbsUp,
  FileDown,
  Sparkles,
  PenTool,
  Lock,
  ZoomIn,
  ZoomOut,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  LayoutTemplate,
  Hash,
  Wand2,
} from 'lucide-react';
import {
  paginateLetterHtml,
  stripSignatureBlockHtml,
  stripPageOptionsHtml,
  parseShowPageNumbers,
  renderPageOptionsMarkerHtml,
  hasLetterheadOnPage,
  getPageBodyPaddingTop,
  getPageBodyPaddingBottom,
  A4_PAGE_WIDTH,
  A4_PAGE_HEIGHT,
  A4_PADDING_X,
  A4_FONT_SIZE,
  A4_LINE_HEIGHT,
} from '@/lib/a4Pagination';
import { aiReviseLetter } from '@/services/deepseek';
import { useAuthStore } from '@/store/authStore';
import { useVoiceInput } from '@/hooks/useVoiceInput';
import { VoiceMicButton, VoiceRecordingBanner } from '@/components/VoiceRecorderBar';
import {
  parseLetterheadFromHtml,
  stripLetterheadBlockHtml,
  renderLetterheadMarkerHtml,
  renderLetterheadHeaderHtml,
  renderLetterheadFooterHtml,
  getLetterheadFontFamily,
  type LetterheadConfig,
} from '@/lib/letterhead';
import { ensureFontStylesheet } from '@/lib/fontLoader';
import { LetterheadModal } from '@/components/LetterheadModal';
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
  const canUseAiAssistant = usePlanStore((s) => s.canUseAiAssistant);
  const incrementAiAssistant = usePlanStore((s) => s.incrementAiAssistant);
  const authUser = useAuthStore((s) => s.user);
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
  const [showLetterheadModal, setShowLetterheadModal] = useState(false);
  const [showAiReviseModal, setShowAiReviseModal] = useState(false);
  const [aiRevisePrompt, setAiRevisePrompt] = useState('');
  const [aiRevising, setAiRevising] = useState(false);
  const [aiReviseError, setAiReviseError] = useState('');
  const [selectedSigId, setSelectedSigId] = useState<string | null>(null);

  const aiReviseVoice = useVoiceInput({
    lang: 'fa-IR',
    onFinish: (spoken) => {
      const cleaned = spoken.trim();
      if (!cleaned) return;
      setAiRevisePrompt((prev) => (prev.trim() ? `${prev.trim()} ${cleaned}` : cleaned));
    },
  });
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
  const a4ViewportRef = useRef<HTMLDivElement>(null);
  const [letter, setLetter] = useState<GeneratedLetter | null>(null);

  const [a4FitScale, setA4FitScale] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [customZoom, setCustomZoom] = useState(1);
  const [pages, setPages] = useState<string[]>(['']);
  const [activePageIdx, setActivePageIdx] = useState(0);

  // Measure the available viewport width so the 794px A4 sheet auto-fits mobile screens
  useEffect(() => {
    const el = a4ViewportRef.current;
    if (!el || isEditing) return;
    const updateFit = () => {
      const innerW = Math.max(240, el.clientWidth - 16);
      setA4FitScale(Math.min(1, Math.max(0.32, innerW / A4_PAGE_WIDTH)));
    };
    updateFit();
    const ro = new ResizeObserver(updateFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isEditing, generatedContent]);

  const effectiveScale = zoomMode === 'fit' ? a4FitScale : customZoom;
  const pageCount = Math.max(1, pages.length);
  const safePageIdx = Math.min(activePageIdx, pageCount - 1);

  const handleZoomIn = () => {
    const base = zoomMode === 'fit' ? a4FitScale : customZoom;
    setZoomMode('custom');
    setCustomZoom(Math.min(1.5, Math.round((base + 0.15) * 100) / 100));
  };

  const handleZoomOut = () => {
    const base = zoomMode === 'fit' ? a4FitScale : customZoom;
    setZoomMode('custom');
    setCustomZoom(Math.max(0.32, Math.round((base - 0.15) * 100) / 100));
  };

  const handleToggleFitZoom = () => {
    if (zoomMode === 'fit' && a4FitScale < 0.95) {
      setZoomMode('custom');
      setCustomZoom(1);
    } else {
      setZoomMode('fit');
    }
  };

  // Content as persisted in the archive when Preview opened. Confirmed edits
  // are staged via setGeneratedContent and only reach the archive on Save,
  // so comparing against this tells whether anything is still unsaved.
  const originalContentRef = useRef<string | null>(null);

  // Snapshot signature & letterhead blocks before opening LetterEditor (TipTap doesn't
  // keep custom hidden metadata or signature images, so re-attaching them on confirm
  // prevents editing text from erasing the user's signature or letterhead).
  const preservedSigRef = useRef<string>('');
  const preservedLetterheadRef = useRef<string>('');
  const preservedPageOptsRef = useRef<string>('');

  const extractSignatureBlock = (html: string): string => {
    const parsed = parseSignaturesFromHtml(html);
    return parsed.length > 0 ? renderSignaturesHtml(parsed) : '';
  };

  const extractLetterheadMarker = (html: string): string => {
    const parsed = parseLetterheadFromHtml(html);
    return parsed ? renderLetterheadMarkerHtml(parsed) : '';
  };

  const extractPageOptsMarker = (html: string): string => {
    return renderPageOptionsMarkerHtml(parseShowPageNumbers(html));
  };

  // Single confirm path for BOTH inline and fullscreen editors: stage the
  // confirmed text and raise the exit guard only when it actually differs
  // from what is persisted. Confirming without changes must NOT prompt.
  // For manual letters, persist immediately to the archive so edits are
  // never lost even if the user navigates away without tapping Save.
  const confirmEdit = async (content: string) => {
    let finalContent = content;
    if (preservedPageOptsRef.current && !/class="kateb-page-options"/i.test(finalContent)) {
      finalContent = `${preservedPageOptsRef.current}${finalContent}`;
    }
    if (preservedLetterheadRef.current && !/class="kateb-letterhead-data"/i.test(finalContent)) {
      finalContent = `${preservedLetterheadRef.current}${finalContent}`;
    }
    if (preservedSigRef.current && !/class="kateb-signature-block"/i.test(finalContent)) {
      finalContent = `${finalContent}${preservedSigRef.current}`;
    }
    preservedSigRef.current = '';
    preservedLetterheadRef.current = '';
    preservedPageOptsRef.current = '';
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
    let out = editContent;
    if (preservedPageOptsRef.current && !/class="kateb-page-options"/i.test(out)) {
      out = `${preservedPageOptsRef.current}${out}`;
    }
    if (preservedLetterheadRef.current && !/class="kateb-letterhead-data"/i.test(out)) {
      out = `${preservedLetterheadRef.current}${out}`;
    }
    if (preservedSigRef.current && !/class="kateb-signature-block"/i.test(out)) {
      out = `${out}${preservedSigRef.current}`;
    }
    return out;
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

  const stripSignatureBlock = stripSignatureBlockHtml;

  const currentLetterhead = parseLetterheadFromHtml(displayHtml);
  const showPageNumbers = parseShowPageNumbers(displayHtml);
  const letterheadKey = currentLetterhead ? JSON.stringify(currentLetterhead) : '';

  const rebuildFullHtml = (
    rawBody: string,
    nextSigs: LetterSignature[],
    nextLh: LetterheadConfig | null,
    nextShowPageNums = showPageNumbers,
  ): string => {
    const cleanBody = stripPageOptionsHtml(stripLetterheadBlockHtml(stripSignatureBlock(normalizeRichHtml(rawBody))));
    const pageOptsMarker = renderPageOptionsMarkerHtml(nextShowPageNums);
    const lhMarker = renderLetterheadMarkerHtml(nextLh);
    const sigBlock = renderSignaturesHtml(nextSigs);
    return `${pageOptsMarker}${lhMarker}${cleanBody}${sigBlock}`;
  };

  const handleSaveSignatures = (nextSigs: LetterSignature[]) => {
    const nextContent = rebuildFullHtml(displayContent, nextSigs, currentLetterhead, showPageNumbers);
    setGeneratedContent(nextContent);
    setEditContent(nextContent);
    setHasUnsavedEdits(true);
  };

  const handleSaveLetterhead = (nextLh: LetterheadConfig | null) => {
    const nextContent = rebuildFullHtml(displayContent, currentSignatures, nextLh, showPageNumbers);
    setGeneratedContent(nextContent);
    setEditContent(nextContent);
    setHasUnsavedEdits(true);
    setShowLetterheadModal(false);
  };

  const handleTogglePageNumbers = () => {
    const nextContent = rebuildFullHtml(displayContent, currentSignatures, currentLetterhead, !showPageNumbers);
    setGeneratedContent(nextContent);
    setEditContent(nextContent);
    setHasUnsavedEdits(true);
  };

  const handleRunAiRevise = async () => {
    const instruction = aiRevisePrompt.trim();
    if (!instruction) return;
    if (!isPro) {
      setShowAiReviseModal(false);
      openUpgradeModal('pro-ai-edit');
      return;
    }
    if (!canUseAiAssistant()) {
      setShowAiReviseModal(false);
      openUpgradeModal('no-ai-credits');
      return;
    }

    setAiRevising(true);
    setAiReviseError('');
    try {
      const revisedBody = await aiReviseLetter(bodyWithoutSignaturesHtml, instruction);
      if (authUser?.id) {
        await incrementAiAssistant(authUser.id);
      }
      const nextContent = rebuildFullHtml(revisedBody, currentSignatures, currentLetterhead, showPageNumbers);
      setGeneratedContent(nextContent);
      setEditContent(nextContent);
      setHasUnsavedEdits(true);
      setAiRevisePrompt('');
      setShowAiReviseModal(false);
    } catch (err) {
      setAiReviseError(err instanceof Error ? err.message : 'ویرایش هوشمند با خطا مواجه شد.');
    } finally {
      setAiRevising(false);
    }
  };

  const handleAddSignature = (sig: LetterSignature) => {
    const next = [...currentSignatures, { ...sig, pageIndex: safePageIdx }];
    handleSaveSignatures(next);
    setSelectedSigId(sig.id);
    setShowSignatureModal(false);
  };

  const bodyWithoutSignaturesHtml = stripPageOptionsHtml(
    stripLetterheadBlockHtml(stripSignatureBlock(displayHtml)),
  );

  // Paginate letter HTML into discrete A4 pages matching pdfExport.ts 1:1
  useEffect(() => {
    if (!bodyWithoutSignaturesHtml || isEditing) return;
    if (currentLetterhead) {
      ensureFontStylesheet(getLetterheadFontFamily(currentLetterhead));
    }
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const computed = paginateLetterHtml(bodyWithoutSignaturesHtml, 'Vazirmatn', currentLetterhead);
      setPages(computed);
      setActivePageIdx((prev) => Math.min(prev, Math.max(0, computed.length - 1)));
    };
    run();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(run).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyWithoutSignaturesHtml, isEditing, letterheadKey]);

  const getSignaturePage = (sig: LetterSignature): number => {
    if (typeof sig.pageIndex === 'number' && sig.pageIndex >= 0) {
      return Math.min(pageCount - 1, sig.pageIndex);
    }
    // Legacy signatures without pageIndex belong to the last page
    return Math.max(0, pageCount - 1);
  };

  const activePageSignatures = currentSignatures.filter((s) => getSignaturePage(s) === safePageIdx);

  const handleChangeActivePageSignatures = (updatedPageSigs: LetterSignature[]) => {
    const otherPageSigs = currentSignatures.filter((s) => getSignaturePage(s) !== safePageIdx);
    const tagged = updatedPageSigs.map((s) => ({ ...s, pageIndex: safePageIdx }));
    handleSaveSignatures([...otherPageSigs, ...tagged]);
  };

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
      {/* Toolbar — mobile-first, zero horizontal overflow */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={handleBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl glass text-slate-600 hover:text-slate-900 shadow-glass"
            aria-label="بازگشت"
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
              className="w-full min-w-0 bg-transparent text-base font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none truncate"
            />
          </div>
        </div>

        {isEditing ? (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                confirmEdit(editContent);
              }}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-sm font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/30"
            >
              <Check className="h-4 w-4" />
              <span>تأیید تغییرات</span>
            </button>
            <button
              onClick={() => {
                setIsEditing(false);
                setEditContent(generatedContent);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl glass text-slate-600 px-3.5 py-2.5 text-sm font-semibold shadow-glass"
            >
              <X className="h-4 w-4" />
              <span>انصراف</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {/* Compact 6-action grid on mobile (2×3), inline flex on desktop */}
            <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  preservedSigRef.current = extractSignatureBlock(generatedContent);
                  preservedLetterheadRef.current = extractLetterheadMarker(generatedContent);
                  preservedPageOptsRef.current = extractPageOptsMarker(generatedContent);
                  setEditContent(stripPageOptionsHtml(stripLetterheadBlockHtml(stripSignatureBlock(generatedContent))));
                  setIsEditing(true);
                }}
                className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl glass text-slate-700 px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold hover:text-slate-900 shadow-glass transition-colors"
              >
                <Pencil className="h-4 w-4 shrink-0" />
                <span>ویرایش</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isPro) {
                    openUpgradeModal('pro-ai-edit');
                    return;
                  }
                  if (!canUseAiAssistant()) {
                    openUpgradeModal('no-ai-credits');
                    return;
                  }
                  setAiReviseError('');
                  setShowAiReviseModal(true);
                }}
                title={!isPro ? 'ویرایش هوشمند با هوش مصنوعی (ویژه طرح حرفه‌ای)' : 'ویرایش متن با هوش مصنوعی (۱ اعتبار هوش)'}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold transition-colors shadow-glass ${
                  !isPro
                    ? 'glass text-slate-500 border border-slate-200/80 hover:border-amber-300 hover:text-amber-700'
                    : 'bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100'
                }`}
              >
                {isPro ? <Wand2 className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0 text-amber-500" />}
                <span>ویرایش هوشمند</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isPro) {
                    openUpgradeModal('pro-letterhead');
                    return;
                  }
                  setShowLetterheadModal(true);
                }}
                title={!isPro ? 'سربرگ سفارشی (ویژه طرح حرفه‌ای)' : currentLetterhead ? 'ویرایش یا حذف سربرگ' : 'افزودن سربرگ'}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold transition-colors shadow-glass ${
                  !isPro
                    ? 'glass text-slate-500 border border-slate-200/80 hover:border-amber-300 hover:text-amber-700'
                    : currentLetterhead
                      ? 'bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100'
                      : 'glass text-sky-600 hover:text-sky-800'
                }`}
              >
                {isPro ? <LayoutTemplate className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0 text-amber-500" />}
                <span>{currentLetterhead ? 'سربرگ ✓' : 'سربرگ'}</span>
              </button>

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
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold transition-colors shadow-glass ${
                  !isPro
                    ? 'glass text-slate-500 border border-slate-200/80 hover:border-amber-300 hover:text-amber-700'
                    : hasSignature
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                      : 'glass text-indigo-600 hover:text-indigo-800'
                }`}
              >
                {isPro ? <PenTool className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0 text-amber-500" />}
                <span>{hasSignature ? 'امضاها' : 'امضا'}</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl glass text-slate-700 px-2 sm:px-3.5 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold hover:text-slate-900 shadow-glass transition-colors"
              >
                {saved ? <Check className="h-4 w-4 shrink-0 text-green-500" /> : <Save className="h-4 w-4 shrink-0" />}
                <span>{saved ? 'ذخیره شد' : 'ذخیره'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopy}
                className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl glass text-slate-700 px-2 sm:px-3.5 py-2 sm:py-2.5 text-[10px] sm:text-xs font-semibold hover:text-slate-900 shadow-glass transition-colors"
              >
                {copied ? <Check className="h-4 w-4 shrink-0 text-green-500" /> : <Copy className="h-4 w-4 shrink-0" />}
                <span>{copied ? 'کپی شد' : 'کپی'}</span>
              </button>
            </div>

            {/* Primary Download CTA — full width on mobile, right-aligned on desktop */}
            <button
              type="button"
              onClick={() => setShowDownloadMenu(true)}
              disabled={isExporting || isExportingWord}
              aria-label="دانلود فایل (PDF یا Word)"
              title="دانلود فایل (PDF یا Word)"
              className="w-full sm:w-auto sm:mr-auto flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 text-white px-4 py-2.5 text-sm font-bold hover:opacity-95 active:scale-[0.99] transition-all shadow-lg shadow-indigo-500/25 disabled:opacity-50"
            >
              {isExporting || isExportingWord ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              <span>دانلود PDF / Word</span>
            </button>
          </div>
        )}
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

      {/* Paper — True A4 WYSIWYG (794×1123px) matching PDF output 1:1, with page count & zoom controls */}
      {isEditing ? (
        <div className="paper relative rounded-2xl w-full p-4 sm:p-8">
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
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-2.5 min-w-0"
        >
          {/* Word-like A4 Page Navigation & Zoom Bar */}
          <div className="glass rounded-2xl px-3 py-2.5 shadow-glass border border-white/80 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {/* Prev / Page Indicator / Next */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePageIdx <= 0}
                  onClick={() => {
                    setSelectedSigId(null);
                    setActivePageIdx((p) => Math.max(0, p - 1));
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  aria-label="صفحه قبلی"
                  title="صفحه قبلی"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>

                <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 text-indigo-700 px-2.5 py-1 text-xs font-bold whitespace-nowrap">
                  صفحه {(safePageIdx + 1).toLocaleString('fa-IR')} از {pageCount.toLocaleString('fa-IR')}
                </span>

                <button
                  type="button"
                  disabled={safePageIdx >= pageCount - 1}
                  onClick={() => {
                    setSelectedSigId(null);
                    setActivePageIdx((p) => Math.min(pageCount - 1, p + 1));
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  aria-label="صفحه بعدی"
                  title="صفحه بعدی"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>

              {/* Page number toggle + Zoom toolbar */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleTogglePageNumbers}
                  title={showPageNumbers ? 'حذف شماره صفحه از پیش‌نمایش و PDF' : 'نمایش شماره صفحه در پیش‌نمایش و PDF'}
                  className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors border ${
                    showPageNumbers
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200 line-through'
                  }`}
                >
                  <Hash className="h-3.5 w-3.5" />
                  <span>شماره صفحه</span>
                </button>

                <div className="flex items-center gap-1" dir="ltr">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                  aria-label="کوچک‌نمایی"
                  title="کوچک‌نمایی"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleFitZoom}
                  className="flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors"
                  title={zoomMode === 'fit' ? 'بزرگ‌نمایی به ۱۰۰٪' : 'تناسب با عرض صفحه'}
                >
                  <Maximize2 className="h-3 w-3 text-slate-500" />
                  <span>{Math.round(effectiveScale * 100)}%</span>
                </button>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                  aria-label="بزرگ‌نمایی"
                  title="بزرگ‌نمایی"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
              </div>
            </div>

            {/* Direct page switcher pills when document has multiple pages */}
            {pageCount > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-slate-100 no-scrollbar">
                {pages.map((_, idx) => {
                  const isActive = idx === safePageIdx;
                  const pageHasSig = currentSignatures.some((s) => getSignaturePage(s) === idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedSigId(null);
                        setActivePageIdx(idx);
                      }}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span>صفحه {(idx + 1).toLocaleString('fa-IR')}</span>
                      {pageHasSig && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-300' : 'bg-emerald-500'}`}
                          title="دارای امضا"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Contained Discrete Single-Page A4 Viewport (exact 794×1123px matching PDF 1:1) */}
          <div
            ref={a4ViewportRef}
            className="w-full overflow-x-auto overflow-y-hidden rounded-2xl bg-slate-200/80 border border-slate-300/60 p-2 sm:p-4"
          >
            <div
              dir="ltr"
              className="relative mx-auto"
              style={{
                width: `${Math.round(A4_PAGE_WIDTH * effectiveScale)}px`,
                height: `${Math.round(A4_PAGE_HEIGHT * effectiveScale)}px`,
              }}
            >
              <div
                ref={paperRef}
                dir="rtl"
                onClick={() => setSelectedSigId(null)}
                style={{
                  width: `${A4_PAGE_WIDTH}px`,
                  height: `${A4_PAGE_HEIGHT}px`,
                  padding: `${getPageBodyPaddingTop(currentLetterhead, safePageIdx)}px ${A4_PADDING_X}px ${getPageBodyPaddingBottom(currentLetterhead, safePageIdx)}px ${A4_PADDING_X}px`,
                  fontSize: `${A4_FONT_SIZE}px`,
                  lineHeight: A4_LINE_HEIGHT,
                  boxSizing: 'border-box',
                  transform: `scale(${effectiveScale})`,
                  transformOrigin: 'top left',
                }}
                className="relative rounded-md bg-white shadow-xl border border-slate-200/90 overflow-hidden"
              >
                {/* Custom Pro Letterhead Header */}
                {currentLetterhead && hasLetterheadOnPage(currentLetterhead, safePageIdx) && (
                  <div
                    className="pointer-events-none"
                    dangerouslySetInnerHTML={{ __html: renderLetterheadHeaderHtml(currentLetterhead) }}
                  />
                )}

                <div
                  className="kateb-letter-body text-slate-800 font-sans"
                  style={{ fontSize: `${A4_FONT_SIZE}px`, lineHeight: A4_LINE_HEIGHT }}
                  dir="rtl"
                  dangerouslySetInnerHTML={{ __html: pages[safePageIdx] ?? '' }}
                />

                {watermarkText && (
                  <div
                    style={{
                      position: 'absolute',
                      right: `${A4_PADDING_X}px`,
                      left: `${A4_PADDING_X}px`,
                      bottom:
                        currentLetterhead &&
                        hasLetterheadOnPage(currentLetterhead, safePageIdx) &&
                        currentLetterhead.footerText.trim()
                          ? '76px'
                          : '44px',
                    }}
                    className="pointer-events-none border-t border-slate-200 pt-2 text-right text-xs text-slate-400"
                  >
                    {watermarkText.replace(/^\n+/, '')}
                  </div>
                )}

                {/* Custom Pro Letterhead Footer */}
                {currentLetterhead && hasLetterheadOnPage(currentLetterhead, safePageIdx) && (
                  <div
                    className="pointer-events-none"
                    dangerouslySetInnerHTML={{ __html: renderLetterheadFooterHtml(currentLetterhead) }}
                  />
                )}

                {/* Crisp A4 Page Number Footer (optional, matches PDF 1:1) */}
                {showPageNumbers && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: '20px',
                    }}
                    className="pointer-events-none text-center text-xs font-medium text-slate-400"
                  >
                    صفحه {(safePageIdx + 1).toLocaleString('fa-IR')} از {pageCount.toLocaleString('fa-IR')}
                  </div>
                )}

                <SignatureCanvasOverlay
                  paperRef={paperRef}
                  signatures={activePageSignatures}
                  selectedId={selectedSigId}
                  onSelect={setSelectedSigId}
                  onChange={handleChangeActivePageSignatures}
                  onRequestAdd={() => {
                    if (!isPro) {
                      openUpgradeModal('pro-signature');
                      return;
                    }
                    setShowSignatureModal(true);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Bottom Page Turn Controls for multi-page letters */}
          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-2 glass rounded-2xl px-3 py-2 shadow-glass border border-white/80">
              <button
                type="button"
                disabled={safePageIdx <= 0}
                onClick={() => {
                  setSelectedSigId(null);
                  setActivePageIdx((p) => Math.max(0, p - 1));
                }}
                className="flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
                صفحه قبلی
              </button>
              <span className="text-xs font-bold text-slate-500">
                صفحه {(safePageIdx + 1).toLocaleString('fa-IR')} از {pageCount.toLocaleString('fa-IR')}
              </span>
              <button
                type="button"
                disabled={safePageIdx >= pageCount - 1}
                onClick={() => {
                  setSelectedSigId(null);
                  setActivePageIdx((p) => Math.min(pageCount - 1, p + 1));
                }}
                className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                صفحه بعدی
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          )}
        </motion.div>
      )}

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
      <LetterheadModal
        open={showLetterheadModal}
        current={currentLetterhead}
        defaultOrgName={defaultProfile?.organization || defaultProfile?.fullName || ''}
        defaultSubtitle={defaultProfile?.jobTitle || ''}
        defaultFooter={[
          defaultProfile?.extraFields?.['آدرس'] || defaultProfile?.extraFields?.address,
          (defaultProfile?.extraFields?.['شماره تماس'] || defaultProfile?.extraFields?.phone)
            ? `تلفن: ${defaultProfile?.extraFields?.['شماره تماس'] || defaultProfile?.extraFields?.phone}`
            : '',
        ].filter(Boolean).join(' · ')}
        onClose={() => setShowLetterheadModal(false)}
        onApply={(cfg) => handleSaveLetterhead(cfg)}
        onRemove={() => handleSaveLetterhead(null)}
      />

      {/* Pro AI Revise Modal (text + Persian voice input, deducts 1 AI credit per revision) */}
      <AnimatePresence>
        {showAiReviseModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (aiRevising) return;
              if (aiReviseVoice.isListening) aiReviseVoice.cancel();
              setShowAiReviseModal(false);
            }}
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
          >
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              dir="rtl"
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden"
            >
              {/* Polished Gradient Header */}
              <div className="bg-gradient-to-l from-violet-600 via-indigo-600 to-sky-600 px-5 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
                    <Wand2 className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold leading-tight">ویرایش هوشمند مکتوب</h3>
                    <p className="text-[11px] text-white/80 mt-0.5 truncate">
                      تغییر دلخواه را بنویسید یا با صدا بگویید
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={aiRevising}
                  onClick={() => {
                    if (aiReviseVoice.isListening) aiReviseVoice.cancel();
                    setShowAiReviseModal(false);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors"
                  aria-label="بستن"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {/* Active Voice Recording / Error Banner */}
                <VoiceRecordingBanner
                  isListening={aiReviseVoice.isListening}
                  duration={aiReviseVoice.duration}
                  transcript={aiReviseVoice.transcript}
                  error={aiReviseVoice.error}
                  onStop={() => aiReviseVoice.stop()}
                  onCancel={() => aiReviseVoice.cancel()}
                  onDismissError={() => aiReviseVoice.clearError()}
                />

                {/* Unified Input Card with Voice Mic & Clear */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10 transition-all overflow-hidden">
                  <textarea
                    rows={4}
                    value={aiRevisePrompt}
                    onChange={(e) => setAiRevisePrompt(e.target.value)}
                    disabled={aiRevising}
                    placeholder="مثلاً: لحن متن را رسمی‌تر کن، یا بند دوم را تغییر بده و مبلغ را به ۲۰ میلیون تومان اصلاح کن..."
                    className="w-full bg-transparent px-4 pt-3.5 pb-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-200/70 bg-white/60">
                    <div className="flex items-center gap-2">
                      {aiReviseVoice.isSupported && (
                        <VoiceMicButton
                          isListening={aiReviseVoice.isListening}
                          disabled={aiRevising}
                          size="sm"
                          onClick={() => {
                            if (aiReviseVoice.isListening) aiReviseVoice.stop();
                            else aiReviseVoice.start();
                          }}
                        />
                      )}
                      <span className="text-[11px] text-slate-500">
                        {aiReviseVoice.isListening ? 'در حال شنیدن صدای شما...' : 'دستیار صوتی فارسی'}
                      </span>
                    </div>
                    {aiRevisePrompt.trim() && !aiRevising && (
                      <button
                        type="button"
                        onClick={() => setAiRevisePrompt('')}
                        className="text-[11px] font-semibold text-slate-400 hover:text-red-500 transition-colors px-2 py-1"
                      >
                        پاک کردن
                      </button>
                    )}
                  </div>
                </div>

                {/* Compact Credit & Preservation Notice */}
                <div className="flex items-center gap-2 rounded-xl bg-amber-50/90 border border-amber-200/70 px-3.5 py-2.5 text-[11px] text-amber-900">
                  <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    هر ویرایش هوشمند <strong>۱ اعتبار هوش مصنوعی</strong> کسر می‌کند؛ سربرگ، امضاها و تنظیمات صفحه حفظ می‌شوند.
                  </span>
                </div>

                {aiReviseError && (
                  <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">
                    {aiReviseError}
                  </p>
                )}

                {/* Footer Actions */}
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={aiRevising}
                    onClick={() => {
                      if (aiReviseVoice.isListening) aiReviseVoice.cancel();
                      setShowAiReviseModal(false);
                    }}
                    className="rounded-xl bg-slate-100 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors"
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    disabled={aiRevising || !aiRevisePrompt.trim()}
                    onClick={() => {
                      if (aiReviseVoice.isListening) aiReviseVoice.stop();
                      void handleRunAiRevise();
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white px-5 py-3 text-xs sm:text-sm font-bold shadow-lg shadow-indigo-500/25 hover:opacity-95 disabled:opacity-50 transition-all"
                  >
                    {aiRevising ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        در حال بازنویسی هوشمند...
                      </>
                    ) : (
                      <>
                        <Wand2 className="h-4 w-4" />
                        اعمال ویرایش هوشمند (۱ هوش)
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
