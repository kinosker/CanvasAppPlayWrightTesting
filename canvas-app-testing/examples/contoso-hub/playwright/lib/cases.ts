import fs from 'fs';
import path from 'path';

type Case = { id: string; scenario: string; expected: string };
const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'test-cases.json'), 'utf8'));

/** Test title from test-cases.json, e.g. "TC-U-02 Select Dark theme". Keeps the spec and the Excel in step. */
export const title = (id: string) => {
  const c = (data.cases as Case[]).find(x => x.id === id);
  if (!c) throw new Error(`${id} is not in test-cases.json`);
  return `${c.id} ${c.scenario}`;
};
