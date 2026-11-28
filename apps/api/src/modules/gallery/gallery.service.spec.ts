import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GalleryService } from './gallery.service';

const ID = '33333333-3333-4333-8333-333333333333';
const ID2 = '44444444-4444-4444-8444-444444444444';
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('GalleryService', () => {
  let service: GalleryService;
  let prisma: any;
  let storage: any;
  let supabase: any;

  beforeEach(() => {
    storage = {
      upload: jest.fn().mockResolvedValue({ error: null }),
      getPublicUrl: jest.fn().mockReturnValue({
        data: { publicUrl: 'https://example.supabase.co/storage/v1/object/public/website-gallery/gallery/a.jpg' },
      }),
      remove: jest.fn().mockResolvedValue({ error: null }),
    };
    supabase = { client: { storage: { from: jest.fn().mockReturnValue(storage) } } };
    prisma = {
      query: jest.fn(),
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    service = new GalleryService(supabase, prisma);
  });

  it('returns only safe public fields from the published view', async () => {
    prisma.query.mockResolvedValue({
      rows: [
        {
          id: ID,
          public_url: 'https://example.supabase.co/gallery/a.jpg',
          title: '<b>Residence</b>',
          alt_text: 'Front view',
          category: 'Outdoors',
          sort_order: 2,
          is_visible: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          storage_path: 'gallery/a.jpg',
          uploaded_by: 'actor-1',
        },
      ],
    });

    const images = await service.getPublishedImages();

    expect(images[0]).toMatchObject({ src: 'https://example.supabase.co/gallery/a.jpg', title: '<b>Residence</b>' });
    expect(images[0].storagePath).toBeUndefined();
    expect(images[0].uploadedBy).toBeUndefined();
  });

  it('rejects non-image uploads before contacting storage', async () => {
    await expect(
      service.createImage(
        { buffer: Buffer.from('x'), mimetype: 'text/html', originalname: 'x.html' },
        { title: 'Bad' },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
    expect(supabase.client.storage.from).not.toHaveBeenCalled();
  });

  it('rejects files whose bytes do not match the declared image type', async () => {
    await expect(
      service.createImage(
        { buffer: Buffer.from('<html>not an image</html>'), mimetype: 'image/jpeg', originalname: 'front.jpg' },
        { title: 'Bad' },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
    expect(supabase.client.storage.from).not.toHaveBeenCalled();
  });

  it('uploads an image, inserts sanitized metadata and records the actor', async () => {
    prisma.query
      .mockResolvedValueOnce({ rows: [{ id: ID }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: ID,
            public_url: 'https://example.supabase.co/gallery/a.jpg',
            title: 'Residence',
            alt_text: 'Front view',
            category: 'Outdoors',
            sort_order: 0,
            is_visible: true,
            storage_path: 'gallery/a.jpg',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      });

    const image = await service.createImage(
      { buffer: JPEG_HEADER, mimetype: 'image/jpeg', originalname: 'front.jpg' },
      { title: '<script>Residence</script>', alt: 'Front view', category: 'Outdoors' },
      { actor: { id: 'actor-1', role: 'SUPER_ADMIN' }, ipAddress: '203.0.113.10', userAgent: 'Mozilla/5.0' },
    );

    expect(storage.upload).toHaveBeenCalledWith(expect.stringMatching(/^gallery\/.*\.jpg$/), expect.any(Buffer), {
      contentType: 'image/jpeg',
      upsert: false,
    });
    expect(prisma.query.mock.calls[0][1]).toEqual(
      expect.arrayContaining(['Residence', 'Front view', 'Outdoors', 'actor-1']),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'UPLOAD_GALLERY_IMAGE',
        resource: 'WEBSITE_GALLERY',
        resourceId: ID,
        userId: 'actor-1',
        ipAddress: '203.0.113.10',
      }),
    });
    expect(image.title).toBe('Residence');
  });

  it('uploads several images in one request with sequential sort order', async () => {
    const row = (id: string, title: string, sortOrder: number) => ({
      id,
      public_url: `https://example.supabase.co/gallery/${id}.jpg`,
      title,
      alt_text: title === 'Front desk' ? 'Reception view' : '',
      category: 'Interior',
      sort_order: sortOrder,
      is_visible: true,
      storage_path: `gallery/${id}.jpg`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    prisma.query
      .mockResolvedValueOnce({ rows: [{ id: ID }] })
      .mockResolvedValueOnce({ rows: [{ id: ID2 }] })
      .mockResolvedValueOnce({ rows: [row(ID, 'Front desk', 5), row(ID2, 'Lounge', 6)] });

    const images = await service.createImages(
      [
        { buffer: JPEG_HEADER, mimetype: 'image/jpeg', originalname: 'front.jpg' },
        { buffer: JPEG_HEADER, mimetype: 'image/jpeg', originalname: 'lounge.jpg' },
      ],
      {
        title: ['<b>Front desk</b>', 'Lounge'],
        alt: ['Reception view', ''],
        category: 'Interior',
        sortOrder: 5,
        isVisible: 'true',
      } as any,
      { actor: { id: 'actor-1', role: 'SUPER_ADMIN' } },
    );

    expect(storage.upload).toHaveBeenCalledTimes(2);
    expect(prisma.query.mock.calls[0][1]).toEqual(
      expect.arrayContaining(['Front desk', 'Reception view', 'Interior', 5, true, 'actor-1']),
    );
    expect(prisma.query.mock.calls[1][1]).toEqual(
      expect.arrayContaining(['Lounge', '', 'Interior', 6, true, 'actor-1']),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'UPLOAD_GALLERY_IMAGES',
        resource: 'WEBSITE_GALLERY',
        userId: 'actor-1',
      }),
    });
    expect(images.map((image: any) => image.title)).toEqual(['Front desk', 'Lounge']);
  });

  it('removes the database row and the stored object on delete', async () => {
    prisma.query
      .mockResolvedValueOnce({
        rows: [{ id: ID, storage_path: 'gallery/a.jpg', title: 'Residence' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.deleteImage(ID, { actor: { id: 'actor-1' } })).resolves.toEqual({
      id: ID,
      deleted: true,
    });
    expect(storage.remove).toHaveBeenCalledWith(['gallery/a.jpg']);
  });

  it('rejects malformed ids without querying the database', async () => {
    await expect(service.updateImage('not-a-uuid', { title: 'x' }, {})).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.query).not.toHaveBeenCalled();
  });

  it('validates the reorder list before writing', async () => {
    await expect(
      service.reorderImages({ ids: [ID, ID] } as any, {}),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.query).not.toHaveBeenCalled();
  });
});
