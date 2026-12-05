import { ApiProperty } from '@nestjs/swagger';
import type { InvoicePaymentQrResult } from '../../../application/models/invoice-payment-qr.model';

export class InvoicePaymentQrResponseDto {
  @ApiProperty({ example: 'RTFABCDEFGH23' })
  code: string;

  @ApiProperty({ pattern: '^[1-9][0-9]*$', example: '2000000' })
  amount: string;

  @ApiProperty({ example: 'ACB' })
  bankCode: string;

  @ApiProperty({ example: '0123456789' })
  accountNumber: string;

  @ApiProperty({ example: 'NGUYEN VAN A' })
  accountName: string;

  @ApiProperty({ format: 'uri' })
  qrUrl: string;

  static fromResult(qr: InvoicePaymentQrResult): InvoicePaymentQrResponseDto {
    const dto = new InvoicePaymentQrResponseDto();
    dto.code = qr.code.value;
    dto.amount = String(qr.amount.value);
    dto.bankCode = qr.account.bankCode;
    dto.accountNumber = qr.account.accountNumber;
    dto.accountName = qr.account.accountName;
    dto.qrUrl = qr.qrUrl;
    return dto;
  }
}
