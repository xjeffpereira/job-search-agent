import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import {
  DOCX_MIME_TYPE,
  MAX_RESUME_FILE_SIZE_BYTES,
  PDF_MIME_TYPE,
  validateResumeUpload,
} from './file-validator';

function buildMinimalDocx(): Buffer {
  const zip = new AdmZip();
  zip.addFile('word/document.xml', Buffer.from('<w:document/>', 'utf8'));
  return zip.toBuffer();
}

describe('validateResumeUpload', () => {
  it('accepts a valid PDF buffer and metadata', () => {
    const pdf = Buffer.from('%PDF-1.4\n%%EOF', 'latin1');
    const result = validateResumeUpload({
      buffer: pdf,
      originalFileName: 'curriculo.pdf',
      mimeType: PDF_MIME_TYPE,
    });

    expect(result.extension).toBe('pdf');
    expect(result.mimeType).toBe(PDF_MIME_TYPE);
  });

  it('accepts a valid DOCX buffer containing word/document.xml', () => {
    const docx = buildMinimalDocx();
    const result = validateResumeUpload({
      buffer: docx,
      originalFileName: 'curriculo.docx',
      mimeType: DOCX_MIME_TYPE,
    });

    expect(result.extension).toBe('docx');
    expect(result.mimeType).toBe(DOCX_MIME_TYPE);
  });

  it('rejects unsupported extensions, empty files, oversized files, fake PDFs, and broken DOCX', () => {
    expect(() =>
      validateResumeUpload({
        buffer: Buffer.from('plain text'),
        originalFileName: 'cv.txt',
        mimeType: 'text/plain',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateResumeUpload({
        buffer: Buffer.alloc(0),
        originalFileName: 'empty.pdf',
        mimeType: PDF_MIME_TYPE,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateResumeUpload({
        buffer: Buffer.alloc(MAX_RESUME_FILE_SIZE_BYTES + 1),
        originalFileName: 'big.pdf',
        mimeType: PDF_MIME_TYPE,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateResumeUpload({
        buffer: Buffer.from('NOT_A_PDF'),
        originalFileName: 'fake.pdf',
        mimeType: PDF_MIME_TYPE,
      }),
    ).toThrow(BadRequestException);

    const zipWithoutDoc = new AdmZip();
    zipWithoutDoc.addFile('other.txt', Buffer.from('hello'));
    expect(() =>
      validateResumeUpload({
        buffer: zipWithoutDoc.toBuffer(),
        originalFileName: 'missing-xml.docx',
        mimeType: DOCX_MIME_TYPE,
      }),
    ).toThrow(BadRequestException);
  });
});
