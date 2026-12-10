import type { PaymentOpsAlert } from '../../domain/enums/payment-ops-alert.enum';

export interface PaymentOpsAlertFinding {
  alert: PaymentOpsAlert;
  fields: Record<string, string | number>;
}
