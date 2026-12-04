import { Module } from '@nestjs/common';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';
import { PrismaService } from '../../database/prisma.service';
import { WorkforceModule } from '../workforce/workforce.module';

@Module({
  // WorkforceModule exports WorkforceNotificationService already built; listing
  // it as a provider here would make Nest construct it a second time in this
  // context, where its CommunicationService dependency is not available.
  imports: [WorkforceModule],
  controllers: [IncidentsController],
  providers: [IncidentsService, PrismaService],
  exports: [IncidentsService],
})
export class IncidentsModule {}
