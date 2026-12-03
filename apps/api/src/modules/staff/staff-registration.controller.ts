import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@calyvia/shared';

import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  CreateStaffRegistrationDto,
  LinkStaffAccountDto,
  StaffRegistrationQueryDto,
} from './dto/staff-registration.dto';
import { StaffRegistrationService } from './staff-registration.service';

const WRITE_ROLES = [UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN];
const READ_ROLES = [
  ...WRITE_ROLES,
  UserRole.MEDICAL_DIRECTOR,
  UserRole.MANAGEMENT_EXECUTIVE,
];

@ApiTags('08b. Staff Registration (personnel files)')
@Controller('staff-registrations')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class StaffRegistrationController {
  constructor(private readonly service: StaffRegistrationService) {}

  @Get()
  @Roles(...READ_ROLES)
  @ApiOperation({ summary: 'Employee directory (search, department and status filters)' })
  list(@Query() query: StaffRegistrationQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @Roles(...READ_ROLES)
  @ApiOperation({ summary: 'One staff profile: the full digital personnel file' })
  getOne(@Param('id') id: string) {
    return this.service.getOne(id);
  }

  @Post()
  @Roles(...WRITE_ROLES)
  @AuditLog({ action: 'REGISTER_STAFF', resource: 'STAFF_REGISTRATION' })
  @ApiOperation({
    summary: 'Register a staff member (personnel file only — no system account is created)',
  })
  create(@Body() dto: CreateStaffRegistrationDto, @CurrentUser('id') userId: string) {
    return this.service.create(dto, { userId });
  }

  @Patch(':id/account')
  @Roles(...WRITE_ROLES)
  @AuditLog({ action: 'LINK_STAFF_ACCOUNT', resource: 'STAFF_REGISTRATION' })
  @ApiOperation({
    summary: 'Link or unlink a system account — the separate access-activation step',
  })
  linkAccount(@Param('id') id: string, @Body() dto: LinkStaffAccountDto) {
    return this.service.linkAccount(id, dto);
  }
}
