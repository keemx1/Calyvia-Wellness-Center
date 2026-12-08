import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BillingService, CreateInvoiceDto, RecordPaymentDto, UpdateInvoiceDto } from './billing.service';
import { TriggerMpesaStkDto } from './dto/trigger-mpesa-stk.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { UserRole } from '@calyvia/shared';

const BILLING_ROLES = [UserRole.SUPER_ADMIN, UserRole.FINANCE_BILLING, UserRole.FACILITY_ADMIN];

/** Read-only invoice access for the patient dashboard's clinical viewers. */
const INVOICE_READ_ROLES = [
  ...BILLING_ROLES,
  UserRole.MEDICAL_DIRECTOR,
  UserRole.DOCTOR_PSYCHIATRIST,
  UserRole.NURSE,
  UserRole.COUNSELLOR,
  UserRole.PHARMACIST,
  UserRole.ADMISSIONS_FRONT_DESK,
  UserRole.MANAGEMENT_EXECUTIVE,
];

@ApiTags('07. Billing, Invoicing & Payments')
@Controller('billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('invoices')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'CREATE_INVOICE', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Create a manual invoice with line items' })
  async createInvoice(@Body() dto: CreateInvoiceDto) {
    return this.billingService.createInvoice(dto);
  }

  @Post('invoices/:id/remind')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'SEND_PAYMENT_REMINDER', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Send an outstanding-balance reminder to the payer by SMS' })
  async remindInvoice(@Param('id') id: string) {
    return this.billingService.sendPaymentReminder(id);
  }

  @Patch('invoices/:id')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'UPDATE_INVOICE', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Edit an invoice: add, remove or reprice charges and apply a discount' })
  async updateInvoice(@Param('id') id: string, @Body() dto: UpdateInvoiceDto) {
    return this.billingService.updateInvoice(id, dto);
  }

  @Post('invoices/auto')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'AUTO_GENERATE_INVOICES', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Generate invoices for all active admissions (idempotent per day)' })
  async generateAutomaticInvoices() {
    return this.billingService.generateAutomaticInvoices();
  }

  @Post('invoices/remind-due')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'SEND_PAYMENT_REMINDER', resource: 'INVOICE' })
  @ApiOperation({
    summary: 'Remind payers whose invoices fall due shortly',
    description:
      'Meant to be called on a daily schedule. Reminds each invoice once per due date; a repeat run contacts nobody twice.',
  })
  async remindDueSoon(@Query('days') days?: string) {
    const parsed = Number(days);
    return this.billingService.remindDueSoon(
      Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 5,
    );
  }

  @Get('invoices/:id/pdf')
  @Roles(...BILLING_ROLES, UserRole.DIRECTOR)
  @AuditLog({ action: 'DOWNLOAD_INVOICE_PDF', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Download an invoice PDF on the Calyvia letterhead' })
  async downloadInvoicePdf(@Param('id') id: string, @Res() res: Response) {
    const { bytes, fileName } = await this.billingService.generateInvoicePdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Content-Length': String(bytes.byteLength),
    });
    res.send(Buffer.from(bytes));
  }

  @Post('invoices/:id/send-whatsapp')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'SEND_INVOICE_WHATSAPP', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Send the invoice PDF as a real WhatsApp attachment' })
  async sendInvoiceOnWhatsApp(
    @Param('id') id: string,
    @Body() body?: { recipient?: string },
  ) {
    return this.billingService.sendInvoiceViaWhatsApp(id, body?.recipient);
  }

  @Delete('invoices/:id')
  @Roles(...BILLING_ROLES)
  @AuditLog({ action: 'DELETE_INVOICE', resource: 'INVOICE' })
  @ApiOperation({ summary: 'Delete an invoice and its line items/payments' })
  async deleteInvoice(@Param('id') id: string) {
    return this.billingService.deleteInvoice(id);
  }

  @Post('payments')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE_BILLING, UserRole.ADMISSIONS_FRONT_DESK)
  @AuditLog({ action: 'RECORD_PAYMENT', resource: 'PAYMENT' })
  @ApiOperation({ summary: 'Record manual or bank payment against invoice' })
  async recordPayment(@Body() dto: RecordPaymentDto) {
    return this.billingService.recordPayment(dto);
  }

  @Post('mpesa/stk-push')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE_BILLING, UserRole.ADMISSIONS_FRONT_DESK)
  @AuditLog({ action: 'TRIGGER_MPESA_STK_PUSH', resource: 'PAYMENT' })
  @ApiOperation({ summary: 'Trigger Safaricom Lipa Na M-Pesa Online STK Push directly to phone' })
  async triggerMpesaStk(@Body() dto: TriggerMpesaStkDto) {
    return this.billingService.triggerDarajaStk(dto);
  }

  @Get('invoices')
  @Roles(...INVOICE_READ_ROLES, UserRole.DIRECTOR)
  @ApiOperation({ summary: 'List invoices with manual bill-to details, optionally for one patient' })
  async getInvoices(@Query('patientId') patientId?: string) {
    return this.billingService.getInvoices(patientId);
  }

  @Get('invoices/:id')
  @Roles(...BILLING_ROLES, UserRole.DIRECTOR)
  @ApiOperation({ summary: 'One invoice with its charge lines (for editing)' })
  async getInvoice(@Param('id') id: string) {
    return this.billingService.getInvoice(id);
  }

  @Get('payments')
  @Roles(...BILLING_ROLES, UserRole.DIRECTOR)
  @ApiOperation({ summary: 'List payments recorded' })
  async getPayments() {
    return this.billingService.getPayments();
  }
}
