import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  getConfigBoolean,
  getConfigNumber,
  getConfigString,
  getConfigValue,
} from './config-value';
import { DatabaseConfig, resolveDatabaseConfig } from './database.config';
import { OutboxConfig } from 'shared/application/messaging/outbox.config';
import { RabbitMqConfig } from './rabbitmq.config';
import { AuthConfig } from './auth.config';
import { PeerServicesConfig } from './peer-services.config';
import { FcmConfig } from './fcm.config';
import { SmtpConfig } from './smtp.config';
import { SepayConfig } from './sepay.config';

@Injectable()
export class ApiConfigService {
  constructor(private readonly configService: ConfigService) {}

  get appName(): string {
    return getConfigString(this.configService, 'APP_NAME', 'MyApp');
  }

  get databaseConfig(): DatabaseConfig {
    return resolveDatabaseConfig((key) => this.configService.get<string>(key));
  }

  get rabbitMqConfig(): RabbitMqConfig {
    return {
      url: getConfigString(
        this.configService,
        'RABBITMQ_URL',
        'amqp://localhost:5672',
      ),
      exchange: getConfigString(
        this.configService,
        'RABBITMQ_EXCHANGE',
        `${this.appName}.events`,
      ),
      exchangeType: getConfigString(
        this.configService,
        'RABBITMQ_EXCHANGE_TYPE',
        'topic',
      ),
      prefetch: getConfigNumber(this.configService, 'RABBITMQ_PREFETCH', 10),
      connectTimeoutMs: getConfigNumber(
        this.configService,
        'RABBITMQ_CONNECT_TIMEOUT_MS',
        10000,
      ),
      publishMandatory: getConfigBoolean(
        this.configService,
        'RABBITMQ_PUBLISH_MANDATORY',
        true,
      ),
      consumerMaxAttempts: getConfigNumber(
        this.configService,
        'RABBITMQ_CONSUMER_MAX_ATTEMPTS',
        5,
      ),
      consumerRetryDelayMs: getConfigNumber(
        this.configService,
        'RABBITMQ_CONSUMER_RETRY_DELAY_MS',
        10000,
      ),
    };
  }

  get outboxConfig(): OutboxConfig {
    return {
      relayEnabled: getConfigBoolean(
        this.configService,
        'OUTBOX_RELAY_ENABLED',
        true,
      ),
      relayIntervalMs: getConfigNumber(
        this.configService,
        'OUTBOX_RELAY_INTERVAL_MS',
        1000,
      ),
      relayBatchSize: getConfigNumber(
        this.configService,
        'OUTBOX_RELAY_BATCH_SIZE',
        100,
      ),
      publishTimeoutMs: getConfigNumber(
        this.configService,
        'OUTBOX_PUBLISH_TIMEOUT_MS',
        5000,
      ),
      claimTimeoutMs: getConfigNumber(
        this.configService,
        'OUTBOX_CLAIM_TIMEOUT_MS',
        60000,
      ),
      maxAttempts: getConfigNumber(
        this.configService,
        'OUTBOX_MAX_ATTEMPTS',
        10,
      ),
      retryBaseDelayMs: getConfigNumber(
        this.configService,
        'OUTBOX_RETRY_BASE_DELAY_MS',
        1000,
      ),
      retryMaxDelayMs: getConfigNumber(
        this.configService,
        'OUTBOX_RETRY_MAX_DELAY_MS',
        60000,
      ),
      retentionMs: getConfigNumber(
        this.configService,
        'OUTBOX_RETENTION_MS',
        604800000,
      ),
    };
  }
  get serverPort(): number {
    return getConfigNumber(this.configService, 'PORT', 3001);
  }
  get enableSwagger(): boolean {
    return getConfigBoolean(this.configService, 'ENABLE_DOCUMENTATION', true);
  }

  get logLevel(): string {
    return getConfigString(this.configService, 'LOG_LEVEL', 'debug');
  }

  get auth(): AuthConfig {
    return {
      jwksUrl: getConfigString(this.configService, 'JWKS_URL', ''),
      publicKey: getConfigString(this.configService, 'JWT_PUBLIC_KEY', ''),
      issuer: getConfigString(
        this.configService,
        'JWT_ISSUER',
        'rentify-identity',
      ),
      audience: getConfigString(
        this.configService,
        'JWT_AUDIENCE',
        'rentify-api',
      ),
      serviceToken: getConfigString(this.configService, 'SERVICE_TOKEN', ''),
    };
  }

  get peerServices(): PeerServicesConfig {
    return {
      identityUrl: getConfigString(
        this.configService,
        'IDENTITY_SERVICE_URL',
        '',
      ),
      tenancyUrl: getConfigString(
        this.configService,
        'TENANCY_SERVICE_URL',
        '',
      ),
      communityUrl: getConfigString(
        this.configService,
        'COMMUNITY_SERVICE_URL',
        '',
      ),
      timeoutMs: getConfigNumber(
        this.configService,
        'INTERNAL_HTTP_TIMEOUT_MS',
        3000,
      ),
    };
  }

  get fcm(): FcmConfig {
    return {
      projectId: getConfigString(this.configService, 'FCM_PROJECT_ID', ''),
      clientEmail: getConfigString(this.configService, 'FCM_CLIENT_EMAIL', ''),
      privateKey: getConfigString(this.configService, 'FCM_PRIVATE_KEY', ''),
    };
  }

  get smtp(): SmtpConfig {
    const port = getConfigNumber(this.configService, 'MAIL_PORT', 1025);
    return {
      host: getConfigString(this.configService, 'MAIL_HOST', 'localhost'),
      port,
      secure: getConfigBoolean(this.configService, 'MAIL_SECURE', port === 465),
      user: getConfigString(this.configService, 'MAIL_USER', ''),
      password: getConfigString(this.configService, 'MAIL_PASS', ''),
      fromAddress: getConfigString(
        this.configService,
        'MAIL_FROM',
        'no-reply@localhost',
      ),
      fromName: getConfigString(
        this.configService,
        'MAIL_FROM_NAME',
        this.appName,
      ),
      deliveryRetentionMs: getConfigNumber(
        this.configService,
        'EMAIL_DELIVERY_RETENTION_MS',
        7776000000,
      ),
    };
  }

  get sepay(): SepayConfig {
    return {
      apiBaseUrl: getConfigString(
        this.configService,
        'SEPAY_API_BASE',
        'https://userapi-sandbox.sepay.vn',
      ),
      // Empty token does not block boot; SePay lookups fail with DEPENDENCY_UNAVAILABLE.
      apiToken: getConfigString(
        this.configService,
        'SEPAY_SANDBOX_API_TOKEN',
        '',
      ),
      timeoutMs: getConfigNumber(this.configService, 'SEPAY_TIMEOUT_MS', 5000),
      maxRetries: getConfigNumber(this.configService, 'SEPAY_MAX_RETRIES', 2),
      retryDelayMs: getConfigNumber(
        this.configService,
        'SEPAY_RETRY_DELAY_MS',
        300,
      ),
      maxRetryAfterMs: getConfigNumber(
        this.configService,
        'SEPAY_MAX_RETRY_AFTER_MS',
        2000,
      ),
    };
  }

  get sepayWebhookSecret(): string {
    const secret = getConfigValue(
      this.configService,
      'SEPAY_WEBHOOK_SECRET',
      '',
    );
    return secret.trim() === 'replace_with_webhook_hmac_secret' ? '' : secret;
  }

  get publicAppUrl(): string {
    return getConfigString(
      this.configService,
      'PUBLIC_APP_URL',
      'http://localhost:5173',
    ).replace(/\/$/, '');
  }
}
