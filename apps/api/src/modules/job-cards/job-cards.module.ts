import { Module } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { JobCardLinkAdminController, JobCardLinkController } from './job-card-link.controller';
import { JobCardLinkService } from './job-card-link.service';

@Module({
  imports: [CommunicationModule],
  controllers: [JobCardLinkController, JobCardLinkAdminController],
  providers: [JobCardLinkService, PrismaService],
  exports: [JobCardLinkService],
})
export class JobCardsModule {}
