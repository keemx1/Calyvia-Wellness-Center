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
  ProvisionStaffAccountDto,
  StaffRegistrationQueryDto,
  UpdateStaffRegistrationDto,
} from './dto/staff-registration.dto';
import { StaffService } from './staff.service';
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
  constructor(
    private readonly service: StaffRegistrationService,
    private readonly staffService: StaffService,
  ) {}

  @Get()
  @Roles(...READ_ROLES, UserRole.DIRECTOR)
  @ApiOperation({ summary: 'Employee directory (search, department and status filters)' })
  list(@Query() query: StaffRegistrationQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @Roles(...READ_ROLES, UserRole.DIRECTOR)
  @ApiOperation({ summary: 'One staff profile: the full digital personnel file' })
  getOne(@Param('id') id: string) {
    return this.service.getOne(id);
  }

  @Post()
  @Roles(...WRITE_ROLES, UserRole.DIRECTOR)
  @AuditLog({ action: 'REGISTER_STAFF', resource: 'STAFF_REGISTRATION' })
  @ApiOperation({
    summary: 'Register a staff member (personnel file only — no system account is created)',
  })
  create(@Body() dto: CreateStaffRegistrationDto, @CurrentUser('id') userId: string) {
    return this.service.create(dto, { userId });
  }

  @Patch(':id')
  @Roles(...WRITE_ROLES, UserRole.DIRECTOR)
  @AuditLog({ action: 'UPDATE_STAFF_REGISTRATION', resource: 'STAFF_REGISTRATION' })
  @ApiOperation({
    summary: 'Complete or correct a personnel file — fill in whatever is missing',
  })
  update(@Param('id') id: string, @Body() dto: UpdateStaffRegistrationDto) {
    return this.service.update(id, dto);
  }

  @Post(':id/account')
  @Roles(...WRITE_ROLES)
  @AuditLog({ action: 'PROVISION_STAFF_ACCOUNT', resource: 'STAFF_REGISTRATION' })
  @ApiOperation({
    summary: 'Give a registered staff member system access and link it to their record',
  })
  async provisionAccount(
    @Param('id') id: string,
    @Body() dto: ProvisionStaffAccountDto,
    @CurrentUser() user: any,
  ) {
    const record = await this.service.getOne(id);
    const account = await this.staffService.createStaffAccount(user, {
      fullName: record.name || [record.personal?.firstName, record.personal?.surname].filter(Boolean).join(' '),
      email: record.personal?.email,
      phone: record.personal?.phone,
      department: record.employment?.department,
      jobTitle: record.employment?.jobTitle,
      role: dto.role,
      initialPassword: dto.initialPassword,
    } as any);
    const userId = (account as any)?.id ?? (account as any)?.user?.id;
    if (!userId) return { account, registration: record };
    const registration = await this.service.linkAccount(id, { userId } as LinkStaffAccountDto);
    return { account, registration };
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
