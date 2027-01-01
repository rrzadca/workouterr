import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

// The headers production sends, on the page the tests open: `ng serve` sends none of them (task 126). Read from the
// Caddyfile, so a test sees the policy that ships.

/** The headers Caddy sets on every response, by name in lower case. */
export function productionHeaders(): Record<string, string> {
  const caddyfile = readFileSync('../deploy/Caddyfile', 'utf8');
  const block = /^\theader \{\n([\s\S]*?)^\t\}/m.exec(caddyfile)?.[1] ?? '';
  const headers = [...block.matchAll(/^\t\t([A-Z][\w-]+) "(.*)"$/gm)].map(([, name, value]) => [
    name.toLowerCase(),
    value,
  ]);
  if (headers.length === 0) {
    throw new Error('No headers found in deploy/Caddyfile.');
  }
  return Object.fromEntries(headers) as Record<string, string>;
}

/** The Content-Security-Policy's directives, by name. */
export function productionPolicy(): Record<string, string> {
  return Object.fromEntries(
    productionHeaders()
      ['content-security-policy'].split(';')
      .map((directive) => directive.trim())
      .map((directive) => [directive.split(' ')[0], directive.slice(directive.indexOf(' ') + 1)]),
  );
}

/**
 * Puts production's headers on every page opened from now on, and returns what breaks the policy, filled as it happens.
 * Zod's probe is left out: it tries once whether `eval` is allowed, and does without when the policy refuses it.
 */
export async function useProductionHeaders(page: Page) {
  const violations: string[] = [];
  await page.exposeFunction('reportPolicyViolation', (directive: string, blocked: string) => {
    if (blocked !== 'eval') {
      violations.push(`${directive}: ${blocked}`);
    }
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI }) => {
      const { reportPolicyViolation } = window as unknown as Record<string, (...texts: string[]) => void>;
      reportPolicyViolation(effectiveDirective, blockedURI);
    });
  });
  const headers = productionHeaders();
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  return violations;
}
