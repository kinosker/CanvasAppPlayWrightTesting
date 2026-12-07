import { expect, Page } from '@playwright/test';
import { config } from './config';
import { needsSignIn, SIGN_IN_EXPIRED } from './app';

/** Dataverse Web API through the signed-in browser session (no app registration or API token; the saved profile is the credential). */
export class Dataverse {
  constructor(private page: Page) {}

  /** Opens the org once so the browser gets its Dataverse cookies (silent SSO with the saved profile). */
  async ready() {
    if (this.page.url().startsWith(config.orgUrl)) return;
    await this.page.goto(`${config.orgUrl}/main.aspx`, { waitUntil: 'commit' });
    let onLoginSince = 0;
    const deadline = Date.now() + 120_000;
    while (!this.page.url().startsWith(config.orgUrl)) {
      if (await needsSignIn(this.page)) {
        onLoginSince ||= Date.now();
        if (Date.now() - onLoginSince > 15_000) throw new Error(SIGN_IN_EXPIRED);
      } else onLoginSince = 0;
      if (Date.now() > deadline) throw new Error(`Dataverse sign-in did not finish within 120 s (${this.page.url().slice(0, 80)})`);
      await new Promise(r => setTimeout(r, 1000));   // poll interval
    }
    await expect.poll(async () => (await this.call('GET', 'WhoAmI').catch(() => null)) !== null, { timeout: 60_000 }).toBe(true);
  }

  async call(method: string, path: string, body?: unknown): Promise<any> {
    const r = await this.page.evaluate(async ({ method, path, body }) => {
      const res = await fetch(`/api/data/v9.2/${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'OData-MaxVersion': '4.0', 'OData-Version': '4.0',
          Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' },   // lookup/choice labels in '<col>@OData.Community.Display.V1.FormattedValue'
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, text: await res.text() };
    }, { method, path, body });
    if (r.status >= 400) throw new Error(`Dataverse ${method} ${path} → ${r.status}: ${r.text.slice(0, 300)}`);
    return r.text ? JSON.parse(r.text) : null;
  }
  get(path: string) { return this.call('GET', path); }
  patch(path: string, body: unknown) { return this.call('PATCH', path, body); }
  post(path: string, body: unknown) { return this.call('POST', path, body); }
  delete(path: string) { return this.call('DELETE', path); }

  async appLastPublished(): Promise<string> {
    const r = await this.get(`canvasapps?$select=lastpublishtime&$filter=canvasappid eq ${config.appId}`);
    return r.value[0]?.lastpublishtime ?? '';
  }
}

// APP-SPECIFIC: choice values used by the tests, e.g. export const choice = { theme: { Light: 121780000, Dark: 121780001 } };
