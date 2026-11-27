import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FastifyPluginAsync } from 'fastify';
import { env } from '../env.js';
import { requireAuthenticated } from '../plugins/auth-guard.js';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

interface DetectedImageType {
  ext: 'png' | 'jpg' | 'webp';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

export function detectImageSignature(buf: Buffer): DetectedImageType | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  return null;
}

export const uploadsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/uploads', async (request, reply) => {
    if (!requireAuthenticated(request, reply)) return;

    const file = await request.file({
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1
      }
    });

    if (!file) {
      return reply.code(400).send({ error: 'Файл не передан' });
    }

    const buffer = await file.toBuffer();
    if (buffer.length === 0) {
      return reply.code(400).send({ error: 'Передан пустой файл' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return reply.code(413).send({ error: 'Файл превышает лимит 15 МБ' });
    }

    const detected = detectImageSignature(buffer);
    if (!detected) {
      return reply.code(400).send({ error: 'Разрешены только изображения PNG, JPEG и WebP' });
    }

    const uploadDir = resolve(env.UPLOAD_DIR);
    await mkdir(uploadDir, { recursive: true });

    const filename = `up_${Date.now()}_${randomBytes(6).toString('hex')}.${detected.ext}`;
    const targetPath = resolve(uploadDir, filename);
    await writeFile(targetPath, buffer);

    return reply.code(201).send({
      ok: true,
      filename,
      url: `/uploads/${filename}`,
      mimeType: detected.mimeType,
      size: buffer.length
    });
  });
};
