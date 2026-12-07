import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InvoiceVoidRecoveryConstant } from '../../application/invoice-void-recovery/invoice-void-recovery.constant';
import { InvoiceVoidRecoveryHandler } from '../../application/invoice-void-recovery/invoice-void-recovery.handler';

@Injectable()
export class InvoiceVoidRecoveryScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(InvoiceVoidRecoveryScheduler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;

  constructor(private readonly handler: InvoiceVoidRecoveryHandler) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => this.tick(),
      InvoiceVoidRecoveryConstant.INTERVAL_MS,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.handler
      .execute()
      .catch((error: unknown) =>
        this.logger.error(
          error instanceof Error ? error.message : String(error),
        ),
      )
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
