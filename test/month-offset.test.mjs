import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { up } from '../lib/migrations/007_subject_month_offset.mjs';

test('007: кеш жүретін пәннің СТ есебі сайттағы айға көшеді, бос кезең алынады', async () => {
  const pg = new PGlite();
  const q = { query: (t, p) => pg.query(t, p) };
  await pg.exec(`
    create table subjects (id text primary key);
    create table periods (id text primary key, stream_id text, kind text, month int, week int, label text, seq int);
    create table reports (id text primary key, type text, stream_id text, subject_id text, period_id text references periods(id), scope text default 'all');
    create table audit (actor text, entity text, action text, after jsonb);
    insert into subjects values ('math_lit'), ('kz_history'), ('chemistry');
    insert into periods values ('p41','sp1','week',4,1,'4-ай 1-апта',401), ('p51','sp1','week',5,1,'5-ай 1-апта',501), ('p42','sp2','week',4,2,'4-ай 2-апта',402);
    insert into reports values ('r1','st','sp1','math_lit','p41','all'), ('r2','st','sp1','chemistry','p51','all'), ('r3','st','sp2','kz_history','p42','all'), ('r4','ls','sp1','math_lit','p41','all');
  `);
  await up(q);
  const rep = Object.fromEntries((await pg.query("select r.id, p.stream_id||':'||p.month||'-'||p.week as k from reports r join periods p on p.id = r.period_id")).rows.map((r) => [r.id, r.k]));
  assert.equal(rep.r1, 'sp1:5-1');   // бар 5-1 кезеңіне
  assert.equal(rep.r2, 'sp1:5-1');   // басқа пән өзгермейді
  assert.equal(rep.r3, 'sp2:5-2');   // жаңа кезең жасалды
  assert.equal(rep.r4, 'sp1:4-1');   // ЛС өзгермейді
  const ids = (await pg.query('select id from periods order by id')).rows.map((r) => r.id);
  assert.ok(ids.includes('p41'));    // ЛС-те әлі қолданылады
  assert.ok(!ids.includes('p42'));   // бос қалды — алынды
  const off = (await pg.query("select id, month_offset from subjects order by id")).rows;
  assert.deepEqual(off.map((r) => r.month_offset), [0, 1, 1]);
});
