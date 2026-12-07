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
          Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, text: await res.text() };
    }, { method, path, body });
    if (r.status >= 400) throw new Error(`Dataverse ${method} ${path} → ${r.status}: ${r.text.slice(0, 300)}`);
    return r.text ? JSON.parse(r.text) : null;
  }
  get(path: string) { return this.call('GET', path); }
  patch(path: string, body: unknown) { return this.call('PATCH', path, body); }

  /** The signed-in user's CNT_User row and their CNT_UserSettings rows (newest change first). */
  async mySettings() {
    const who = await this.get('WhoAmI');
    const su = await this.get(`systemusers(${who.UserId})?$select=internalemailaddress`);
    const email: string = su.internalemailaddress;
    const du = await this.get(`cnt_dfusers?$select=cnt_dfuserid&$filter=cnt_useremail eq '${email}'`);
    const userRowId: string | undefined = du.value[0]?.cnt_dfuserid;
    if (!userRowId) throw new Error(`No CNT_User row for ${email}`);
    const rows = await this.get(`cnt_usersettings?$select=cnt_theme,cnt_textsize,modifiedon&$filter=_cnt_useremail_value eq ${userRowId}&$orderby=modifiedon desc`);
    return { email, userRowId, rows: rows.value as { cnt_usersettingid: string; cnt_theme: number; cnt_textsize: number; modifiedon: string }[] };
  }

  async appLastPublished(): Promise<string> {
    const r = await this.get(`canvasapps?$select=lastpublishtime&$filter=canvasappid eq ${config.appId}`);
    return r.value[0]?.lastpublishtime ?? '';
  }

  /** CNT_Feedbacks rows whose description starts with `prefix`, with the App lookup's name. */
  async feedbackRows(prefix: string): Promise<FeedbackRow[]> {
    const p = prefix.replace(/'/g, "''");
    const r = await this.call('GET', `cnt_feedbacks?$select=cnt_feedbackid,cnt_newcolumn,cnt_description,cnt_rating,cnt_followup,cnt_appname,cnt_appversion,cnt_cnt_useremail,cnt_htd,_cnt_appid_value&$filter=startswith(cnt_description,'${p}')&$orderby=createdon asc`);
    return r.value.map((x: any) => ({ ...x, appName: x['_cnt_appid_value@OData.Community.Display.V1.FormattedValue'] ?? null }));
  }
  /** Any one feedback row: proves the feedback query works before a "0 rows" check. */
  async anyFeedback(): Promise<number> {
    return (await this.get('cnt_feedbacks?$select=cnt_feedbackid&$top=1')).value.length;
  }
  async deleteFeedback(prefix: string) {
    for (const r of await this.feedbackRows(prefix)) await this.call('DELETE', `cnt_feedbacks(${r.cnt_feedbackid})`);
  }
}

export type FeedbackRow = {
  cnt_feedbackid: string; cnt_newcolumn: string; cnt_description: string; cnt_rating: number; cnt_followup: boolean;
  cnt_appname: string | null; cnt_appversion: string; cnt_cnt_useremail: string; cnt_htd: number; _cnt_appid_value: string; appName: string | null;
};

// Choice values (global choices CNT_Theme and CNT_Text_Size)
export const choice = {
  theme: { Light: 121780000, Dark: 121780001 },
  textSize: { Small: 121780000, Default: 121780001, Large: 121780002 },
  // CNT_Feedbacks (read from Dataverse metadata, 3 Dec 2026)
  rating: { 1: 121780000, 2: 121780001, 3: 121780002, 4: 121780003, 5: 121780004 } as Record<number, number>,
  htd: { Contoso: 121780001 },
};
