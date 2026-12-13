import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

it('protects and validates the batch collections HTTP endpoint', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--require',
      'ts-node/register/transpile-only',
      '--require',
      'tsconfig-paths/register',
      resolve('test/support/invoice-collection-batch-route-smoke.ts'),
    ],
    { encoding: 'utf8', timeout: 40000 },
  );
  expect(output).toContain('Collection batch HTTP passed:');
}, 45000);
