import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Ip,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@calyvia/shared';
import { GalleryService, UploadedImage } from './gallery.service';
import { NetlifyPublishService } from '../cms/netlify-publish.service';
import {
  CreateGalleryImageDto,
  ReorderGalleryImagesDto,
  UpdateGalleryImageDto,
} from './dto/gallery.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

@ApiTags('28b. Website Gallery (SUPER_ADMIN)')
@Controller('cms/gallery')
export class GalleryController {
  constructor(
    private readonly galleryService: GalleryService,
    private readonly publisher: NetlifyPublishService,
  ) {}

  private context(req: any, ip?: string, userAgent?: string) {
    return {
      actor: { id: req?.user?.id, role: req?.user?.role },
      ipAddress: ip,
      userAgent,
    };
  }

  /** Public build-time read path: only visible rows from the narrow view. */
  @Get('published')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'List visible gallery images for the website build (public)' })
  async getPublished() {
    const images = await this.galleryService.getPublishedImages();
    return { images, count: images.length };
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all gallery images including hidden ones (owner only)' })
  async listImages() {
    return this.galleryService.listImages();
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1 },
      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_MIME_TYPES.has(String(file.mimetype || '').toLowerCase())) {
          callback(new BadRequestException('Only JPEG, PNG and WebP images are accepted.'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload a gallery image and rebuild the website' })
  async uploadImage(
    @UploadedFile() file: UploadedImage,
    @Body() dto: CreateGalleryImageDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const image = await this.galleryService.createImage(
      file,
      dto,
      this.context(req, ip, userAgent),
    );
    const rebuild = await this.publisher.trigger(`gallery-image-uploaded:${image.id}`);
    return { ...image, rebuild };
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Edit gallery image details or visibility and rebuild' })
  async updateImage(
    @Param('id') id: string,
    @Body() dto: UpdateGalleryImageDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const image = await this.galleryService.updateImage(
      id,
      dto,
      this.context(req, ip, userAgent),
    );
    const rebuild = await this.publisher.trigger(`gallery-image-updated:${id}`);
    return { ...image, rebuild };
  }

  @Post('reorder')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder gallery images and rebuild' })
  async reorderImages(
    @Body() dto: ReorderGalleryImagesDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const result = await this.galleryService.reorderImages(
      dto,
      this.context(req, ip, userAgent),
    );
    const rebuild = await this.publisher.trigger('gallery-images-reordered');
    return { ...result, rebuild };
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a gallery image and rebuild the website' })
  async deleteImage(
    @Param('id') id: string,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const result = await this.galleryService.deleteImage(id, this.context(req, ip, userAgent));
    const rebuild = await this.publisher.trigger(`gallery-image-deleted:${id}`);
    return { ...result, rebuild };
  }
}
