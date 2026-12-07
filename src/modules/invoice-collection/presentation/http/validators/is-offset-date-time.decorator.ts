import { applyDecorators } from '@nestjs/common';
import { IsISO8601, IsRFC3339, IsString } from 'class-validator';

/**
 * OpenAPI `date-time`: a string with date, time and a mandatory UTC offset, on a real
 * calendar day. Neither built-in check is enough alone: RFC 3339 accepts `02-30`
 * (JS silently rolls it into March), strict ISO 8601 accepts a missing offset
 * (parsed in server-local time) or a date without time.
 */
export function IsOffsetDateTime(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    IsRFC3339(),
    IsISO8601({ strict: true, strictSeparator: true }),
  );
}
