import { BadRequestException } from '@nestjs/common';
import AdmZip from 'adm-zip';

export const MAX_RESUME_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const PDF_MIME_TYPE = 'application/pdf';
export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface ValidatedResumeFile {
  extension: 'pdf' | 'docx';
  mimeType: typeof PDF_MIME_TYPE | typeof DOCX_MIME_TYPE;
  fileSizeBytes: number;
  originalFileName: string;
}

export function validateResumeUpload(input: {
  buffer: Buffer;
  originalFileName: string;
  mimeType: string;
}): ValidatedResumeFile {
  const cleanName = input.originalFileName.trim();
  const lowerName = cleanName.toLowerCase();

  if (!input.buffer || input.buffer.length === 0) {
    throw new BadRequestException('Arquivo vazio não é permitido');
  }

  if (input.buffer.length > MAX_RESUME_FILE_SIZE_BYTES) {
    throw new BadRequestException('Arquivo excede o limite máximo de 10 MB');
  }

  if (lowerName.endsWith('.pdf')) {
    if (input.mimeType && input.mimeType !== PDF_MIME_TYPE && input.mimeType !== 'application/octet-stream') {
      throw new BadRequestException('Tipo MIME inválido para arquivo PDF');
    }

    const header = input.buffer.subarray(0, 5).toString('latin1');
    if (header !== '%PDF-') {
      throw new BadRequestException('Arquivo não possui assinatura PDF válida');
    }

    return {
      extension: 'pdf',
      mimeType: PDF_MIME_TYPE,
      fileSizeBytes: input.buffer.length,
      originalFileName: cleanName,
    };
  }

  if (lowerName.endsWith('.docx')) {
    if (
      input.mimeType &&
      input.mimeType !== DOCX_MIME_TYPE &&
      input.mimeType !== 'application/octet-stream'
    ) {
      throw new BadRequestException('Tipo MIME inválido para arquivo DOCX');
    }

    const hasPkHeader =
      input.buffer.length >= 4 &&
      input.buffer[0] === 0x50 &&
      input.buffer[1] === 0x4b &&
      input.buffer[2] === 0x03 &&
      input.buffer[3] === 0x04;

    if (!hasPkHeader) {
      throw new BadRequestException('Arquivo não possui assinatura DOCX válida');
    }

    try {
      const zip = new AdmZip(input.buffer);
      const docEntry = zip.getEntry('word/document.xml');
      if (!docEntry) {
        throw new BadRequestException('Estrutura DOCX inválida (word/document.xml ausente)');
      }
      if (docEntry.header.size > 15 * 1024 * 1024) {
        throw new BadRequestException('Conteúdo interno do DOCX excede limite seguro de descompressão');
      }
      const totalSize = zip
        .getEntries()
        .reduce((acc, entry) => acc + Math.max(0, entry.header.size), 0);
      if (totalSize > 50 * 1024 * 1024) {
        throw new BadRequestException('Arquivo DOCX excede limite seguro de descompressão');
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException('Arquivo DOCX corrompido ou ilegível');
    }

    return {
      extension: 'docx',
      mimeType: DOCX_MIME_TYPE,
      fileSizeBytes: input.buffer.length,
      originalFileName: cleanName,
    };
  }

  throw new BadRequestException('Formato não suportado. Envie apenas arquivos PDF ou DOCX.');
}
