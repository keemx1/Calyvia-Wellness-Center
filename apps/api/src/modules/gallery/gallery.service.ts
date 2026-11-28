import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../../database/supabase.service';
import { PrismaService } from '../../database/prisma.service';
import {
  BatchGalleryImageDto,
  CreateGalleryImageDto,
  GALLERY_CATEGORIES,
  ReorderGalleryImagesDto,
  UpdateGalleryImageDto,
} from './dto/gallery.dto';

export interface UploadedImage {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer: Buffer;
}

export interface GalleryActor {
  id?: string;
  role?: string;
}

export interface GalleryRequestContext {
  actor?: GalleryActor;
  ipAddress?: string;
  userAgent?: string;
}

const BUCKET = 'website-gallery';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BATCH_FILES = 12;
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strip markup and control characters. The website renders these values as text. */
function plainText(value: unknown, max = 200): string {
  if (typeof value !== 'string') return '';
  return Array.from(value.replace(/<[^>]*>/g, ''))
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function parseVisible(value: boolean | string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1' || value === 'on') return true;
  if (value === 'false' || value === '0' || value === 'off') return false;
  throw new BadRequestException('isVisible must be true or false.');
}

/** Verify the actual bytes, not just the client-declared content type. */
function hasValidImageSignature(buffer: Buffer, mime: string): boolean {
  if (mime === 'image/jpeg') {
    return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buffer.length > 8 &&
      buffer[0] === 0x89 &&
      buffer.toString('ascii', 1, 4) === 'PNG' &&
      buffer.toString('ascii', 4, 8) === '\r\n\x1a\n'
    );
  }
  if (mime === 'image/webp') {
    return (
      buffer.length > 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

function validateImageFile(file: UploadedImage): { mime: string; extension: string } {
  const mime = String(file?.mimetype || '').toLowerCase();
  const extension = MIME_EXTENSIONS[mime];
  if (!extension) {
    throw new BadRequestException('Only JPEG, PNG and WebP images are accepted.');
  }
  if (!file?.buffer?.length) throw new BadRequestException('An image file is required.');
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new BadRequestException('Images must be 5 MB or smaller.');
  }
  if (!hasValidImageSignature(file.buffer, mime)) {
    throw new BadRequestException('The uploaded file is not a valid JPEG, PNG or WebP image.');
  }
  return { mime, extension };
}

function fieldValues(value: string | string[] | undefined, count: number): string[] {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return Array.from({ length: count }, (_, index) => values[index] ?? values[0] ?? '');
}

function titleFromFileName(name?: string): string {
  const base = String(name || '').replace(/\\/g, '/').split('/').pop() || '';
  const withoutExtension = base.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  return plainText(withoutExtension, 120) || 'Gallery image';
}

function mapRow(row: any, includeStoragePath = false): any {
  const image: Record<string, any> = {
    id: row.id,
    src: row.public_url,
    publicUrl: row.public_url,
    title: row.title,
    alt: row.alt_text || '',
    altText: row.alt_text || '',
    category: row.category,
    sortOrder: Number(row.sort_order) || 0,
    isVisible: row.is_visible !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeStoragePath) image.storagePath = row.storage_path;
  return image;
}

@Injectable()
export class GalleryService {
  private readonly logger = new Logger(GalleryService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly prisma: PrismaService,
  ) {}

  private get bucket() {
    const client = this.supabase?.client;
    if (!client?.storage) {
      throw new ServiceUnavailableException('Image storage is not configured.');
    }
    return client.storage.from(BUCKET);
  }

  private async recordAudit(
    action: string,
    imageId: string | null,
    context: GalleryRequestContext,
    detail: Record<string, any>,
  ) {
    try {
      if (this.prisma && (this.prisma as any).auditLog) {
        await (this.prisma as any).auditLog.create({
          data: {
            userId: context.actor?.id || null,
            role: context.actor?.role || 'SUPER_ADMIN',
            action,
            resource: 'WEBSITE_GALLERY',
            resourceId: imageId,
            ipAddress: context.ipAddress || 'unknown',
            userAgent: context.userAgent || 'unknown',
            newValues: detail,
          },
        });
      }
    } catch (err) {
      // Audit failures must never block a successful gallery operation.
      this.logger.warn(`Gallery audit record skipped: ${(err as Error)?.message || err}`);
    }
  }

  async listImages(): Promise<any[]> {
    const result = await this.prisma.query(
      `SELECT id, storage_path, public_url, title, alt_text, category,
              sort_order, is_visible, created_at, updated_at
         FROM public.website_gallery_images
        ORDER BY sort_order ASC, created_at ASC`,
    );
    return result.rows.map((row: any) => mapRow(row, true));
  }

  /** Public, unauthenticated read path used by the website build. */
  async getPublishedImages(): Promise<any[]> {
    const result = await this.prisma.query(
      `SELECT id, public_url, title, alt_text, category, sort_order, created_at, updated_at
         FROM public.published_website_gallery_images
        ORDER BY sort_order ASC, created_at ASC`,
    );
    return result.rows.map((row: any) => mapRow(row, false));
  }

  private async getImage(id: string): Promise<any> {
    if (!UUID_PATTERN.test(String(id || ''))) throw new NotFoundException('Gallery image not found');
    const result = await this.prisma.query(
      `SELECT id, storage_path, public_url, title, alt_text, category,
              sort_order, is_visible, created_at, updated_at
         FROM public.website_gallery_images
        WHERE id = $1`,
      [id],
    );
    if (!result.rows[0]) throw new NotFoundException('Gallery image not found');
    return result.rows[0];
  }

  async getImageById(id: string): Promise<any> {
    return mapRow(await this.getImage(id), true);
  }

  async createImage(
    file: UploadedImage,
    dto: CreateGalleryImageDto,
    context: GalleryRequestContext,
  ): Promise<any> {
    const { mime, extension } = validateImageFile(file);
    const title = plainText(dto.title, 120);
    if (!title) throw new BadRequestException('A title is required.');
    const category = GALLERY_CATEGORIES.includes(dto.category as any)
      ? dto.category!
      : GALLERY_CATEGORIES[0];
    const storagePath = `gallery/${randomUUID()}.${extension}`;

    const bucket = this.bucket;
    const { error: uploadError } = await bucket.upload(storagePath, file.buffer, {
      contentType: mime,
      upsert: false,
    });
    if (uploadError) {
      throw new BadRequestException('The image could not be uploaded. Please try again.');
    }

    const publicUrl = bucket.getPublicUrl(storagePath)?.data?.publicUrl;
    if (!publicUrl) {
      await bucket.remove([storagePath]).catch(() => undefined);
      throw new ServiceUnavailableException('The image URL could not be generated.');
    }

    try {
      const result = await this.prisma.query(
        `INSERT INTO public.website_gallery_images
            (storage_path, public_url, title, alt_text, category, sort_order, is_visible, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          storagePath,
          publicUrl,
          title,
          plainText(dto.alt, 200),
          category,
          Number.isFinite(dto.sortOrder) ? Math.trunc(dto.sortOrder!) : 0,
          parseVisible(dto.isVisible, true),
          context.actor?.id || null,
        ],
      );
      const image = await this.getImage(result.rows[0].id);
      await this.recordAudit('UPLOAD_GALLERY_IMAGE', image.id, context, {
        title,
        category,
        fileName: plainText(file.originalname, 120) || null,
      });
      return mapRow(image, true);
    } catch (err) {
      // Avoid an orphaned object if the database write fails.
      await bucket.remove([storagePath]).catch(() => undefined);
      throw err;
    }
  }

  /** Upload several images in one request. Metadata arrays align with file order. */
  async createImages(
    files: UploadedImage[],
    dto: BatchGalleryImageDto,
    context: GalleryRequestContext,
  ): Promise<any[]> {
    if (!Array.isArray(files) || files.length === 0) {
      throw new BadRequestException('Select at least one image.');
    }
    if (files.length > MAX_BATCH_FILES) {
      throw new BadRequestException(`Upload at most ${MAX_BATCH_FILES} images at once.`);
    }

    const validated = files.map((file) => ({ file, ...validateImageFile(file) }));
    const titles = fieldValues(dto.title, files.length).map(
      (title, index) => plainText(title, 120) || titleFromFileName(files[index]?.originalname),
    );
    const alts = fieldValues(dto.alt, files.length).map((alt) => plainText(alt, 200));
    const category = GALLERY_CATEGORIES.includes(dto.category as any)
      ? dto.category!
      : GALLERY_CATEGORIES[0];
    const baseSortOrder = Number.isFinite(dto.sortOrder) ? Math.trunc(dto.sortOrder!) : 0;
    const isVisible = parseVisible(dto.isVisible, true);

    const bucket = this.bucket;
    const uploaded: Array<{
      path: string;
      publicUrl: string;
      mime: string;
      title: string;
      alt: string;
      sortOrder: number;
      fileName: string | null;
    }> = [];

    try {
      for (let index = 0; index < validated.length; index++) {
        const { file, mime, extension } = validated[index];
        const path = `gallery/${randomUUID()}.${extension}`;
        const { error } = await bucket.upload(path, file.buffer, { contentType: mime, upsert: false });
        if (error) {
          throw new BadRequestException(`Image ${index + 1} could not be uploaded. Please try again.`);
        }
        const entry = {
          path,
          publicUrl: '',
          mime,
          title: titles[index],
          alt: alts[index],
          sortOrder: baseSortOrder + index,
          fileName: plainText(file.originalname, 120) || null,
        };
        uploaded.push(entry);
        entry.publicUrl = bucket.getPublicUrl(path)?.data?.publicUrl || '';
        if (!entry.publicUrl) {
          throw new ServiceUnavailableException('An image URL could not be generated.');
        }
      }
    } catch (err) {
      await bucket.remove(uploaded.map((item) => item.path)).catch(() => undefined);
      throw err;
    }

    const insertedIds: string[] = [];
    try {
      for (const item of uploaded) {
        const result = await this.prisma.query(
          `INSERT INTO public.website_gallery_images
              (storage_path, public_url, title, alt_text, category, sort_order, is_visible, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            item.path,
            item.publicUrl,
            item.title,
            item.alt,
            category,
            item.sortOrder,
            isVisible,
            context.actor?.id || null,
          ],
        );
        insertedIds.push(result.rows[0].id);
      }
    } catch (err) {
      if (insertedIds.length) {
        await this.prisma
          .query('DELETE FROM public.website_gallery_images WHERE id = ANY($1::uuid[])', [insertedIds])
          .catch(() => undefined);
      }
      await bucket.remove(uploaded.map((item) => item.path)).catch(() => undefined);
      throw err;
    }

    const result = await this.prisma.query(
      `SELECT id, storage_path, public_url, title, alt_text, category,
              sort_order, is_visible, created_at, updated_at
         FROM public.website_gallery_images
        WHERE id = ANY($1::uuid[])
        ORDER BY sort_order ASC, created_at ASC`,
      [insertedIds],
    );
    const images = result.rows.map((row: any) => mapRow(row, true));

    await this.recordAudit('UPLOAD_GALLERY_IMAGES', null, context, {
      count: images.length,
      titles: images.map((image: any) => image.title),
      category,
      fileNames: uploaded.map((item) => item.fileName).filter(Boolean),
    });
    return images;
  }

  async updateImage(
    id: string,
    dto: UpdateGalleryImageDto,
    context: GalleryRequestContext,
  ): Promise<any> {
    const existing = await this.getImage(id);
    const updates: Record<string, any> = {};

    if (dto.title !== undefined) {
      const title = plainText(dto.title, 120);
      if (!title) throw new BadRequestException('A title is required.');
      updates.title = title;
    }
    if (dto.alt !== undefined) updates.alt_text = plainText(dto.alt, 200);
    if (dto.category !== undefined) {
      if (!GALLERY_CATEGORIES.includes(dto.category as any)) {
        throw new BadRequestException('Unsupported gallery category.');
      }
      updates.category = dto.category;
    }
    if (dto.sortOrder !== undefined) updates.sort_order = Math.trunc(Number(dto.sortOrder)) || 0;
    if (dto.isVisible !== undefined) {
      updates.is_visible = parseVisible(dto.isVisible, existing.is_visible);
    }

    const keys = Object.keys(updates);
    if (keys.length === 0) return mapRow(existing, true);

    const setClauses = keys.map((key, index) => `"${key}" = $${index + 1}`);
    await this.prisma.query(
      `UPDATE public.website_gallery_images SET ${setClauses.join(', ')} WHERE id = $${keys.length + 1}`,
      [...Object.values(updates), id],
    );

    const image = await this.getImage(id);
    await this.recordAudit('UPDATE_GALLERY_IMAGE', id, context, {
      title: updates.title || existing.title,
      changes: keys,
    });
    return mapRow(image, true);
  }

  async deleteImage(id: string, context: GalleryRequestContext): Promise<{ id: string; deleted: true }> {
    const existing = await this.getImage(id);
    await this.prisma.query('DELETE FROM public.website_gallery_images WHERE id = $1', [id]);

    try {
      const { error } = await this.bucket.remove([existing.storage_path]);
      if (error) this.logger.warn(`Gallery object cleanup failed: ${error.message}`);
    } catch (err) {
      this.logger.warn(`Gallery object cleanup failed: ${(err as Error)?.message || err}`);
    }

    await this.recordAudit('DELETE_GALLERY_IMAGE', id, context, {
      title: existing.title,
      storagePath: existing.storage_path,
    });
    return { id, deleted: true };
  }

  async reorderImages(
    dto: ReorderGalleryImagesDto,
    context: GalleryRequestContext,
  ): Promise<{ images: any[]; changed: boolean }> {
    const ids = Array.isArray(dto?.ids) ? dto.ids.map(String) : [];
    if (ids.length === 0 || ids.length > 100 || ids.some((id) => !UUID_PATTERN.test(id))) {
      throw new BadRequestException('Provide a valid list of gallery image ids.');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Duplicate gallery image ids are not allowed.');
    }

    const result = await this.prisma.query(
      'SELECT id FROM public.website_gallery_images WHERE id = ANY($1::uuid[])',
      [ids],
    );
    if (result.rows.length !== ids.length) {
      throw new BadRequestException('One or more gallery images could not be found.');
    }

    for (let index = 0; index < ids.length; index++) {
      await this.prisma.query(
        'UPDATE public.website_gallery_images SET sort_order = $1 WHERE id = $2',
        [index, ids[index]],
      );
    }

    await this.recordAudit('REORDER_GALLERY_IMAGES', null, context, { count: ids.length });
    return { images: await this.listImages(), changed: true };
  }
}
