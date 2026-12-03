import { Module } from '@nestjs/common';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';
import { StaffRegistrationController } from './staff-registration.controller';
import { StaffRegistrationService } from './staff-registration.service';
import { PrismaService } from '../../database/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { CommunicationModule } from '../communication/communication.module';

@Module({
  imports: [CommunicationModule],
  controllers: [StaffController, StaffRegistrationController],
  providers: [StaffService, StaffRegistrationService, PrismaService, CryptoService],
  exports: [StaffService, StaffRegistrationService],
})
export class StaffModule {}
