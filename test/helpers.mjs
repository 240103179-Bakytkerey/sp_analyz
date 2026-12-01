// Тест көмекшілері: API функцияларын нақты HTTP серверсіз шақыру және уақытша дерекқор.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

export function tempDbDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
}

export async function call(handler, { method = 'GET', url = '/', body, cookie } = {}) {
  const raw = body === undefined ? '' : JSON.stringify(body);
  const req = Readable.from(raw ? [Buffer.from(raw)] : []);
  req.method = method;
  req.url = url;
  req.headers = { host: 'test.local', ...(cookie ? { cookie } : {}), ...(method !== 'GET' ? { origin: 'http://test.local' } : {}) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const headers = {};
  let resolve;
  const done = new Promise((r) => (resolve = r));
  const res = {
    statusCode: 200,
    writableEnded: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    end(data) { this.writableEnded = true; resolve(data); },
  };
  await handler(req, res);
  const data = await done;
  let json = null;
  try { json = JSON.parse(String(data)); } catch {}
  const setCookie = headers['set-cookie'];
  return { status: res.statusCode, body: json, raw: data, headers, cookie: setCookie ? String(setCookie).split(';')[0] : null };
}

export async function api() {
  const names = ['session', 'view', 'catalog', 'reports', 'users', 'import', 'audit', 'photo'];
  const out = {};
  for (const n of names) out[n] = (await import(`../api/${n}.js`)).default;
  return out;
}

// Жариялау үшін барлық міндетті өрісі толтырылған есеп (тест деректері): берілген мәндер сақталады, бостары толтырылады.
const fill = (v, d) => (v === undefined || v === null || v === '' ? d : v);
export function fullLS(d) {
  return {
    ...d,
    lessons: (d.lessons || []).map((l, i) => ({
      ...l, date: fill(l.date, `2026-11-1${i}`), topic: fill(l.topic, 'Сабақ тақырыбы'), combos: l.combos && l.combos.length ? l.combos : ['c_bh'],
      liked: fill(l.liked, 0), avg: fill(l.avg, 0), disliked: fill(l.disliked, 0),
      understanding: { u90: 0, u80: 0, u70: 0, u60: 0, u50: 0, u0: 0, ...(l.understanding || {}) },
    })),
    mentor: { summary: fill(d.mentor && d.mentor.summary, 'Қорытынды'), nextSteps: fill(d.mentor && d.mentor.nextSteps, 'Ұсыныс') },
  };
}
export function fullST(d) {
  const combos = (d.combos || []).map((c) => ({ ...c, note: fill(c.note, 'Комбинация талдауы') }));
  return {
    ...d,
    combos,
    ...(combos.length ? {} : { overall: { score: 10, max: 20, submitted: 5, total: 6, ...(d.overall || {}) }, retake: { retakeCount: 1, retakeBase: 5, ...(d.retake || {}) } }),
    hardTasks: (d.hardTasks && d.hardTasks.length ? d.hardTasks : [{}]).map((t) => ({ ...t, variant: fill(t.variant, 1), q: fill(t.q, 1), wrongPct: fill(t.wrongPct, 50), topic: fill(t.topic, 'Тақырып'), text: fill(t.text, 'Есеп мәтіні'), explanation: fill(t.explanation, 'Түсіндірме') })),
    topics: d.topics && d.topics.length ? d.topics : ['Тақырып'],
    mentor: { combosAnalysis: 'Комбинациялар талдауы', summary: 'Қорытынды', recommendation: 'Ұсыныс', ...(d.mentor || {}) },
  };
}
export function fullBT(d) {
  const top = (l) => (l && l.length ? l : [{ name: 'Оқушы', score: 1 }]);
  return {
    ...d,
    participants: fill(d.participants, 10),
    overall: { min: 0, ...(d.overall || {}) },
    top3: top(d.top3),
    subjects: (d.subjects || []).map((s) => ({ ...s, min: fill(s.min, 0), participants: fill(s.participants, 10), top3: top(s.top3), hardTopics: s.hardTopics && s.hardTopics.length ? s.hardTopics : ['Қиындық'], recommendation: fill(s.recommendation, 'Ұсыныс') })),
  };
}
