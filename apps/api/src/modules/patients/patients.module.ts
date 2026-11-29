import { Module } from '@nestjs/common';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';
import { PrismaService } from '../../database/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { CommunicationModule } from '../communication/communication.module';
import { IntakeModule } from '../intake/intake.module';

@Module({
  imports: [CommunicationModule, IntakeModule],
  controllers: [PatientsController],
  providers: [PatientsService, PrismaService, CryptoService],
  exports: [PatientsService],
})
export class PatientsModule {}
