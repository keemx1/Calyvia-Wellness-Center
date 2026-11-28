import { Module } from '@nestjs/common';
import { GalleryController } from './gallery.controller';
import { GalleryService } from './gallery.service';
import { NetlifyPublishService } from '../cms/netlify-publish.service';
import { PrismaService } from '../../database/prisma.service';
import { SupabaseService } from '../../database/supabase.service';

@Module({
  controllers: [GalleryController],
  providers: [GalleryService, NetlifyPublishService, PrismaService, SupabaseService],
  exports: [GalleryService],
})
export class GalleryModule {}
