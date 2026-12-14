import { inflateSync } from 'node:zlib';
import AdmZip from 'adm-zip';
import mammoth from 'mammoth';

const MAX_DOCX_XML_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
const MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_PDF_STREAM_UNCOMPRESSED_BYTES = 5 * 1024 * 1024;

/**
 * Checks whether a buffer is a valid PKZIP archive containing word/document.xml
 * within safe uncompressed size bounds.
 */
export function isValidDocxBuffer(buffer: Buffer): boolean {
  if (buffer.length < 4) {
    return false;
  }
  const hasPkHeader =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;
  if (!hasPkHeader) {
    return false;
  }

  try {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntry('word/document.xml');
    if (!docEntry || docEntry.header.size > MAX_DOCX_XML_UNCOMPRESSED_BYTES) {
      return false;
    }
    const totalSize = zip
      .getEntries()
      .reduce((acc, entry) => acc + Math.max(0, entry.header.size), 0);
    return totalSize <= MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES;
  } catch {
    return false;
  }
}

/**
 * Extracts raw plain text from a DOCX buffer using mammoth.
 */
export async function extractDocxText(buffer: Buffer): Promise<string> {
  if (!isValidDocxBuffer(buffer)) {
    throw new Error('Arquivo DOCX inválido ou corrompido');
  }
  const result = await mammoth.extractRawText({ buffer });
  return result.value.trim();
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1');
}

function extractTextOperators(content: string): string[] {
  const chunks: string[] = [];
  const tjSingle = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = tjSingle.exec(content)) !== null) {
    chunks.push(unescapePdfString(match[1]));
  }

  const tjArray = /\[(.*?)\]\s*TJ/gs;
  while ((match = tjArray.exec(content)) !== null) {
    const inner = match[1];
    const parts = inner.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g) ?? [];
    if (parts.length > 0) {
      chunks.push(
        parts.map((part) => unescapePdfString(part.slice(1, -1))).join(''),
      );
    }
  }
  return chunks;
}

/**
 * Lightweight local PDF text extractor for audit/storage and fallback.
 * Production PDF parsing uses Gemini multimodal inlineData to preserve multi-column layouts.
 */
export function extractBasicPdfText(buffer: Buffer): string {
  const header = buffer.subarray(0, 5).toString('latin1');
  if (header !== '%PDF-') {
    throw new Error('Arquivo PDF inválido');
  }

  const raw = buffer.toString('latin1');
  const collected: string[] = [];

  const streamRegex = /<<(.*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const dict = match[1];
    const bodyLatin1 = match[2];
    let decoded = bodyLatin1;

    if (dict.includes('/FlateDecode')) {
      try {
        decoded = inflateSync(Buffer.from(bodyLatin1, 'latin1'), {
          maxOutputLength: MAX_PDF_STREAM_UNCOMPRESSED_BYTES,
        }).toString('latin1');
      } catch {
        decoded = '';
      }
    }

    if (decoded) {
      collected.push(...extractTextOperators(decoded));
    }
  }

  if (collected.length === 0) {
    collected.push(...extractTextOperators(raw));
  }

  return collected.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Masks CPF and RG patterns before sending raw text to external AI models (LGPD minimization).
 */
export function redactSensitivePii(text: string): string {
  return text
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF_REDACTED]')
    .replace(/\b(?:RG|R\.G\.)\s*[:#-]?\s*[0-9A-Za-z.\-/]{5,14}\b/gi, 'RG: [RG_REDACTED]');
}
