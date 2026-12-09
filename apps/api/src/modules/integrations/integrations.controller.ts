import { Controller, Post, Body, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { IntegrationsService } from './integrations.service';
import { MpesaService } from '../billing/mpesa.service';
import { BillingService } from '../billing/billing.service';

@ApiTags('26. Integrations (Daraja M-Pesa & Webhooks)')
@Controller('integrations')
export class IntegrationsController {
  constructor(
    private readonly integrationsService: IntegrationsService,
    private readonly mpesaService: MpesaService,
    private readonly billingService: BillingService,
  ) {}

  @Post('mpesa/callback')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Safaricom Daraja Lipa Na M-Pesa Online async callback handler' })
  @ApiResponse({ status: 200, description: 'Callback received and transaction recorded' })
  async mpesaCallback(@Req() request: any, @Body() payload: any) {
    this.mpesaService.assertCallbackIpAllowed(request);
    return this.integrationsService.handleMpesaCallback(payload);
  }

  @Post('mpesa/c2b/validation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Safaricom C2B validation: accept a paybill payment so the confirmation follows',
  })
  async mpesaValidation(@Body() payload: any) {
    // Always accept. Allocation is decided on confirmation, where an unknown
    // account number can be held for review rather than bounced back to a payer
    // who has already sent their money.
    void payload;
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }

  @Post('mpesa/c2b/confirmation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Safaricom C2B confirmation: allocate a paybill payment to the invoice it names',
    description:
      'The account number printed on an invoice is that invoice number, so a payment quoting it settles it. A reference matching no invoice is held for review rather than allocated.',
  })
  async mpesaConfirmation(@Body() payload: any) {
    return this.billingService.confirmPaybillPayment(payload);
  }

  @Post('webhook/website-lead')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Public webhook receiving enquiries from calyviawellness.co.ke' })
  async websiteLeadWebhook(@Body() leadPayload: any) {
    return this.integrationsService.handleWebsiteEnquiry(leadPayload);
  }
}
