// Қазақстан тарихы мен математикалық сауаттылық платформада басқа пәндерден 1 ай кеш жүреді:
// платформадағы «4-ай 1-апта» СТ-сы басқа пәндердің «5-ай 1-аптасымен» бір уақытта өтеді.
// Пәнге «ай ығысуы» (month_offset) қосылады; СТ импорты сайттағы айдан осы санды алып,
// платформадағы айды оқиды. Бұрын платформа айымен сақталған СТ есептері сайттағы айға көшіріледі.
const LAGGING = ['kz_history', 'math_lit'];

export async function up(q) {
  await q.query('alter table subjects add column if not exists month_offset integer not null default 0');
  await q.query('update subjects set month_offset = 1 where id = any($1) and month_offset = 0', [LAGGING]);
  const { rows } = await q.query(`
    select r.id, r.stream_id, r.subject_id, r.scope, p.id as period_id, p.month, p.week, s.month_offset
    from reports r join periods p on p.id = r.period_id join subjects s on s.id = r.subject_id
    where r.type = 'st' and p.kind = 'week' and s.month_offset <> 0`);
  const moved = [], skipped = [];
  for (const r of rows) {
    const month = r.month + r.month_offset;
    let target = (await q.query("select * from periods where stream_id = $1 and kind = 'week' and month = $2 and week = $3", [r.stream_id, month, r.week])).rows[0];
    if (target) {
      const clash = await q.query("select 1 from reports where type = 'st' and stream_id = $1 and subject_id = $2 and period_id = $3 and scope = $4", [r.stream_id, r.subject_id, target.id, r.scope]);
      if (clash.rows.length) { skipped.push(r.id); continue; }
    } else {
      const id = 'p_' + Math.random().toString(16).slice(2, 14).padEnd(12, '0');
      target = (await q.query("insert into periods (id, stream_id, kind, month, week, label, seq) values ($1,$2,'week',$3,$4,$5,$6) returning *", [id, r.stream_id, month, r.week, `${month}-ай ${r.week}-апта`, month * 100 + r.week])).rows[0];
    }
    await q.query('update reports set period_id = $2 where id = $1', [r.id, target.id]);
    moved.push({ report: r.id, from: `${r.month}-${r.week}`, to: `${month}-${r.week}` });
    // Көшіргеннен кейін бос қалған кезең (басқа есеп жоқ) күнтізбеден алынады — апталар арасында жалған тесік қалмайды.
    const left = await q.query('select 1 from reports where period_id = $1 limit 1', [r.period_id]);
    if (!left.rows.length) await q.query('delete from periods where id = $1', [r.period_id]);
  }
  await q.query("insert into audit (actor, entity, action, after) values ('system', 'reports', 'migrate_st_month_offset', $1::jsonb)", [JSON.stringify({ moved, skipped })]);
}
