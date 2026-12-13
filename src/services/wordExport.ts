import { normalizeRichHtml } from '@/lib/richtext';

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'مکتوب';
}

/**
 * Builds a clean Microsoft Word-compatible RTL editable document (.doc)
 * preserving Persian typography, tables, headings, alignment, colors, and
 * embedded signature images. Opens natively in Microsoft Word, LibreOffice
 * Writer, WPS Office, and Google Docs.
 */
export function buildWordBlob(content: string, title?: string): Blob {
  const bodyHtml = normalizeRichHtml(content);
  const safeTitle = (title || 'مکتوب').replace(/[<>&"]/g, '');

  const docHtml = `\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="fa">
<head>
<meta charset="utf-8" />
<meta name="ProgId" content="Word.Document" />
<meta name="Generator" content="Kateb" />
<title>${safeTitle}</title>
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:DoNotOptimizeForBrowser/>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
  @page WordSection1 {
    size: 21cm 29.7cm;
    margin: 2.2cm 2.2cm 2.2cm 2.2cm;
    mso-header-margin: 1.2cm;
    mso-footer-margin: 1.2cm;
    mso-paper-source: 0;
  }
  div.WordSection1 {
    page: WordSection1;
    direction: rtl;
  }
  body {
    direction: rtl;
    text-align: right;
    font-family: "B Nazanin", "Vazirmatn", Tahoma, Arial, sans-serif;
    font-size: 13pt;
    line-height: 1.9;
    color: #1e293b;
  }
  p {
    margin: 0 0 8pt 0;
    direction: rtl;
  }
  h1, h2, h3 {
    color: #0f172a;
    font-weight: bold;
    margin: 10pt 0 6pt 0;
  }
  h1 { font-size: 16pt; }
  h2 { font-size: 14.5pt; }
  h3 { font-size: 13.5pt; }
  ul, ol {
    margin: 6pt 18pt 8pt 0;
    padding: 0;
  }
  li {
    margin-bottom: 4pt;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10pt 0;
    direction: rtl;
    font-size: 11.5pt;
  }
  th, td {
    border: 1px solid #94a3b8;
    padding: 6pt 8pt;
    text-align: right;
    vertical-align: top;
  }
  th {
    background-color: #f1f5f9;
    font-weight: bold;
    color: #0f172a;
  }
  blockquote {
    border-right: 3pt solid #6366f1;
    margin: 8pt 0;
    padding: 4pt 10pt;
    background-color: #f8fafc;
  }
  .kateb-signature-block {
    margin-top: 18pt;
    text-align: left;
  }
  .kateb-signature-block img {
    max-height: 76px;
    max-width: 220px;
  }
</style>
</head>
<body>
<div class="WordSection1" dir="rtl">
${bodyHtml}
</div>
</body>
</html>`;

  return new Blob([docHtml], { type: 'application/msword;charset=utf-8' });
}

export async function exportToWord(
  content: string,
  fileName: string,
): Promise<{ shared: boolean; downloaded: boolean; opened?: boolean }> {
  if (!content) throw new Error('Word export failed: no content');

  const blob = buildWordBlob(content, fileName);
  const safeName = `${sanitizeFileName(fileName)}.doc`;
  const { saveBlobToDownloads, saveAndShareBlob, saveBlob } = await import('@/lib/capacitor');

  try {
    const result = await saveBlobToDownloads(blob, safeName);
    if (result.downloaded) {
      return { shared: false, downloaded: true, opened: result.opened };
    }
  } catch (err) {
    console.warn('[word] direct download failed, using share sheet', err);
  }

  try {
    return await saveAndShareBlob(blob, safeName);
  } catch (shareErr) {
    console.warn('[word] share failed, falling back to private save', shareErr);
  }

  const { downloaded } = await saveBlob(blob, safeName);
  return { shared: false, downloaded };
}
