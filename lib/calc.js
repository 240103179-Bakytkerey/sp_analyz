// Есептеу ережелері: ЛС / СТ / БТ көрсеткіштері, салмақталған біріктіру және динамика.
// Бұл файл серверде де, браузерде де қолданылады (scripts/build.mjs оны бетке енгізеді),
// сондықтан ішінде import жоқ және тек таза функциялар бар.
//
// Негізгі қағидалар:
//  - null / undefined / '' — «дерек жоқ», 0 — жарамды сан. Екеуі ешқашан араласпайды.
//  - Пайыздар алым/бөлім арқылы біріктіріледі; сабақ не комбинация пайыздары жай орташаланбайды.
//  - Дөңгелектеу тек көрсетерде жасалады (fmt*), есептеу толық дәлдікпен жүреді.
//  - Динамика әрдайым жаңадан есептеледі: алдыңғы есеп түзетілсе, айырма да өзгереді.

export const UNDERSTANDING = [
  { key: 'u90', label: '90–100%' },
  { key: 'u80', label: '80–90%' },
  { key: 'u70', label: '70–80%' },
  { key: 'u60', label: '60–70%' },
  { key: 'u50', label: '50–60%' },
  { key: 'u0', label: '0–50%' },
];

export function isNum(v) {
  return typeof v === 'number' && isFinite(v);
}

/** Мәтін/сан → сан; бос, сызықша, мәтін → null. «16,2» де қабылданады. */
export function toNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).trim().replace(/\s| /g, '').replace(',', '.').replace(/%$/, '');
  if (s === '' || /^[—–-]$/.test(s)) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  var n = Number(s);
  return isFinite(n) ? n : null;
}

export function ratio(num, den) {
  return isNum(num) && isNum(den) && den > 0 ? (100 * num) / den : null;
}

function addTo(acc, key, v) {
  if (isNum(v)) acc[key] = (acc[key] || 0) + v;
}

/* ============================== ЛС ============================== */

/** Бір сабақтың (немесе оның комбинациялық бөлінісінің) сандары. */
function lessonValues(src) {
  src = src || {};
  var u = {};
  var und = src.understanding || {};
  UNDERSTANDING.forEach(function (c) { u[c.key] = toNum(und[c.key]); });
  return {
    present: toNum(src.present),
    total: toNum(src.total),
    attendancePct: toNum(src.attendancePct),
    liked: toNum(src.liked),
    avg: toNum(src.avg),
    disliked: toNum(src.disliked),
    understanding: u,
  };
}

function sumSplits(split) {
  var keys = Object.keys(split || {});
  if (!keys.length) return null;
  var out = { present: null, total: null, liked: null, avg: null, disliked: null, understanding: {} };
  ['present', 'total', 'liked', 'avg', 'disliked'].forEach(function (k) {
    var all = keys.every(function (c) { return isNum(toNum(split[c][k])); });
    out[k] = all ? keys.reduce(function (s, c) { return s + toNum(split[c][k]); }, 0) : null;
  });
  UNDERSTANDING.forEach(function (u) {
    var all = keys.every(function (c) { return isNum(toNum((split[c].understanding || {})[u.key])); });
    out.understanding[u.key] = all ? keys.reduce(function (s, c) { return s + toNum(split[c].understanding[u.key]); }, 0) : null;
  });
  return out;
}

/** Сабақтың «Барлығы» деңгейіндегі мәні: сабақтың өз сандары, ал олар жоқ болса — бөліністердің қосындысы. */
function lessonOverall(lesson) {
  var own = lessonValues(lesson);
  var hasOwn = isNum(own.present) || isNum(own.total) || isNum(own.attendancePct) || isNum(own.liked) || isNum(own.avg) || isNum(own.disliked) ||
    UNDERSTANDING.some(function (c) { return isNum(own.understanding[c.key]); });
  if (hasOwn) return own;
  var s = sumSplits(lesson.split);
  return s ? lessonValues(s) : own;
}

/**
 * ЛС есебінің көрсеткіштері.
 * combo = null — «Барлығы»: әр сабақ бір рет саналады (ортақ сабақ та бір рет).
 * combo = id   — тек сол комбинацияға нақты тиесілі сандар: бір комбинациялы сабақтар және
 *                ментор енгізген бөлініс. Бөлінісі жоқ ортақ сабақ санға қосылмайды, бөлек аталады.
 */
export function lsAggregate(lessons, combo) {
  lessons = (lessons || []).filter(function (l) { return l && !l.excluded; });
  var used = [], shared = [], unattributed = 0;
  lessons.forEach(function (l) {
    var combos = l.combos || [];
    if (!combo) { used.push(lessonOverall(l)); return; }
    if (combos.length === 1 && combos[0] === combo) { used.push(lessonOverall(l)); return; }
    if (l.split && l.split[combo]) { used.push(lessonValues(l.split[combo])); return; }
    if (combos.indexOf(combo) >= 0) shared.push({ id: l.sourceId || l.id || null, date: l.date || '', topic: l.topic || '', combos: combos.slice() });
    else if (!combos.length) unattributed++;
  });

  // Қатысым: алымы мен бөлімі белгілі сабақтар қосылады. Тек пайыз бар сабақтар бөлек ескеріледі.
  var present = 0, total = 0, counted = 0, pctOnly = [], overflowLessons = 0;
  used.forEach(function (v) {
    if (isNum(v.present) && isNum(v.total) && v.total > 0) {
      present += v.present; total += v.total; counted++;
      if (v.present > v.total) overflowLessons++;
    } else if (isNum(v.attendancePct)) pctOnly.push(v.attendancePct);
  });
  var att;
  if (counted && !pctOnly.length) att = { mode: 'weighted', present: present, total: total, pct: ratio(present, total) };
  else if (counted && pctOnly.length) att = { mode: 'partial', present: present, total: total, pct: ratio(present, total), pctOnlyLessons: pctOnly.length };
  else if (pctOnly.length) att = { mode: 'average', present: null, total: null, pct: pctOnly.reduce(function (a, b) { return a + b; }, 0) / pctOnly.length, pctOnlyLessons: pctOnly.length };
  else att = { mode: null, present: null, total: null, pct: null };
  att.lessons = counted + pctOnly.length;
  att.overflow = isNum(att.pct) && att.pct > 100;
  att.overflowLessons = overflowLessons;

  // Ұнату: сауалнамасы толық сабақтардың жауап сандары қосылады.
  var L = 0, A = 0, X = 0, surveyed = 0;
  used.forEach(function (v) {
    if (isNum(v.liked) && isNum(v.avg) && isNum(v.disliked)) { L += v.liked; A += v.avg; X += v.disliked; surveyed++; }
  });
  var resp = L + A + X;
  var like = surveyed
    ? { liked: L, avg: A, disliked: X, responses: resp, pct: ratio(L, resp), lessons: surveyed }
    : { liked: null, avg: null, disliked: null, responses: null, pct: null, lessons: 0 };

  // Түсіну деңгейі: тек сауалнама санаттарының жауап саны. Орташа түсіну пайызы есептелмейді.
  var und = {}, undResp = 0, undLessons = 0;
  UNDERSTANDING.forEach(function (c) { und[c.key] = null; });
  used.forEach(function (v) {
    var any = UNDERSTANDING.some(function (c) { return isNum(v.understanding[c.key]); });
    if (!any) return;
    undLessons++;
    UNDERSTANDING.forEach(function (c) {
      var n = v.understanding[c.key];
      if (isNum(n)) { und[c.key] = (und[c.key] || 0) + n; undResp += n; }
      else if (und[c.key] == null) und[c.key] = 0;
    });
  });

  return {
    lessons: used.length,
    shared: shared,
    unattributed: unattributed,
    attendance: att,
    like: like,
    understanding: { counts: und, responses: undLessons ? undResp : null, lessons: undLessons },
  };
}

/* ============================== СТ ============================== */

/**
 * СТ-ның жалпы ортақ баллы.
 * Реті: платформадан келген жалпы мән → ментор бөлек енгізген жалпы мән →
 * комбинациялар бойынша салмақталған мән (тек барлығының тапсырған саны белгілі болса).
 * Салмақ жоқ болса, жай орташа жалпы нәтиже ретінде көрсетілмейді.
 */
export function stOverall(data) {
  data = data || {};
  var imp = data.imported || {};
  var man = data.overall || {};
  var combos = (data.combos || []).filter(function (c) { return c && isNum(toNum(c.score)); });
  if (data.overallSource !== 'manual' && data.overallSource !== 'weighted' && isNum(toNum(imp.score))) {
    return { score: toNum(imp.score), max: toNum(imp.max), submitted: toNum(imp.submitted), total: toNum(imp.total), source: 'platform' };
  }
  if (data.overallSource !== 'weighted' && isNum(toNum(man.score))) {
    return { score: toNum(man.score), max: toNum(man.max) != null ? toNum(man.max) : toNum(imp.max), submitted: toNum(man.submitted), total: toNum(man.total), source: 'manual' };
  }
  if (combos.length) {
    var weightsKnown = combos.every(function (c) { return isNum(toNum(c.submitted)) && toNum(c.submitted) > 0; });
    var maxes = combos.map(function (c) { return toNum(c.max); }).filter(isNum);
    var sameMax = maxes.length === combos.length && maxes.every(function (m) { return m === maxes[0]; });
    if (weightsKnown && (sameMax || !maxes.length)) {
      var sw = 0, s = 0;
      combos.forEach(function (c) { sw += toNum(c.submitted); s += toNum(c.score) * toNum(c.submitted); });
      return { score: s / sw, max: sameMax ? maxes[0] : toNum(man.max) != null ? toNum(man.max) : toNum(imp.max), submitted: sw, total: null, source: 'weighted', combos: combos.length };
    }
    return { score: null, max: null, submitted: null, total: null, source: null, reason: weightsKnown ? 'max_differs' : 'no_weights' };
  }
  return { score: null, max: toNum(imp.max) != null ? toNum(imp.max) : toNum(man.max), submitted: null, total: null, source: null };
}

/** Бір комбинацияның (немесе жалпы деңгейдің) қайта тапсыру үлесі. Бөлгіш белгісіз болса ойдан табылмайды. */
export function retakeOf(src) {
  src = src || {};
  var count = toNum(src.retakeCount), base = toNum(src.retakeBase), reported = toNum(src.retakePct);
  if (isNum(count) && isNum(base) && base > 0) return { count: count, base: base, pct: ratio(count, base), source: 'counts' };
  if (isNum(reported)) return { count: count, base: null, pct: reported, source: 'reported' };
  return { count: count, base: null, pct: null, source: null };
}

/** Қайта тапсырудың әдепкі шегі: осы балл және одан төмен алған оқушы қайта тапсырады. */
export const RETAKE_THRESHOLD = 15.5;
/** Тест көлеміне қарай әдепкі шек: СТ 20 балл → 15,5; АТ (айлық тест) 40 балл → 34,5; 50 балл → 44,5. */
export const RETAKE_BY_MAX = { 20: 15.5, 40: 34.5, 50: 44.5 };
export function defaultRetakeThreshold(max) {
  var m = toNum(max);
  return isNum(m) && RETAKE_BY_MAX[m] != null ? RETAKE_BY_MAX[m] : RETAKE_THRESHOLD;
}

/**
 * Платформадағы оқушылар тізімінен қайта тапсыру: балы ≤ шек (ментор есепте өзгерте алады, әдепкі 15,5).
 * Бөлгіш — тапсырған оқушылар. Ментор алып тастаған оқушылар (excluded) саналмайды.
 * Тізім жоқ болса (қолмен енгізілген есеп) null.
 */
export function stRetakeList(data) {
  data = data || {};
  var studs = (data.imported && data.imported.students) || [];
  var rt = data.retake || {};
  var thr = toNum(rt.threshold);
  if (!studs.length || !isNum(thr)) return null;
  var excluded = rt.excluded || [];
  var scored = studs.filter(function (s) { return s && isNum(toNum(s.score)); });
  var list = scored.filter(function (s) { return toNum(s.score) <= thr && excluded.indexOf(s.name) < 0; })
    .sort(function (a, b) { return toNum(a.score) - toNum(b.score) || String(a.name).localeCompare(String(b.name)); });
  var byCombo = {};
  scored.forEach(function (s) {
    var k = s.comboId || '';
    byCombo[k] = byCombo[k] || { comboId: s.comboId || null, base: 0, count: 0, students: [] };
    byCombo[k].base++;
  });
  list.forEach(function (s) { var c = byCombo[s.comboId || '']; c.count++; c.students.push({ name: s.name, score: toNum(s.score), group: s.group || '' }); });
  Object.keys(byCombo).forEach(function (k) { byCombo[k].pct = ratio(byCombo[k].count, byCombo[k].base); });
  return {
    threshold: thr,
    count: list.length, base: scored.length, pct: ratio(list.length, scored.length),
    students: list.map(function (s) { return { name: s.name, score: toNum(s.score), group: s.group || '', comboId: s.comboId || null }; }),
    byCombo: byCombo,
    excluded: excluded.slice(),
  };
}

/** Толық балл (максимал балл) алған оқушылар — платформа тізімінен. Тізім не максимал балл жоқ болса null. */
export function stFullList(data) {
  data = data || {};
  var imp = data.imported || {}, studs = imp.students || [], max = toNum(imp.max);
  if (!studs.length || !isNum(max) || max <= 0) return null;
  var scored = studs.filter(function (s) { return s && isNum(toNum(s.score)); });
  var list = scored.filter(function (s) { return toNum(s.score) >= max; })
    .map(function (s) { return { name: s.name, group: s.group || '', comboId: s.comboId || null }; })
    .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  return { max: max, count: list.length, base: scored.length, pct: ratio(list.length, scored.length), students: list };
}

/** СТ жалпы қайта тапсыру: платформа тізімі мен шек → ментордың жалпы мәні → Σ саны / Σ бөлгіш (барлық комбинацияда бар болса). */
export function stRetakeOverall(data) {
  data = data || {};
  var L = stRetakeList(data);
  if (L) return { count: L.count, base: L.base, pct: L.pct, source: 'list', threshold: L.threshold };
  var own = retakeOf(data.retake);
  if (own.source) return own;
  var combos = (data.combos || []).filter(function (c) { return c && (isNum(toNum(c.retakeCount)) || isNum(toNum(c.retakePct))); });
  if (!combos.length) return own;
  var full = combos.every(function (c) { return isNum(toNum(c.retakeCount)) && isNum(toNum(c.retakeBase)) && toNum(c.retakeBase) > 0; });
  if (!full) return { count: null, base: null, pct: null, source: null, reason: 'no_base' };
  var n = 0, d = 0;
  combos.forEach(function (c) { n += toNum(c.retakeCount); d += toNum(c.retakeBase); });
  return { count: n, base: d, pct: ratio(n, d), source: 'weighted' };
}

export function stCombo(data, comboId) {
  var c = (data && data.combos || []).filter(function (x) { return x && x.comboId === comboId; })[0];
  if (!c) return null;
  var L = stRetakeList(data), lc = L && L.byCombo[comboId];
  var retake = L ? (lc ? { count: lc.count, base: lc.base, pct: lc.pct, source: 'list', threshold: L.threshold } : { count: null, base: null, pct: null, source: null }) : retakeOf(c);
  return { score: toNum(c.score), max: toNum(c.max) != null ? toNum(c.max) : stOverall(data).max, submitted: toNum(c.submitted), retake: retake, note: c.note || '' };
}

/* ============================== БТ ============================== */

/** Тең баллдарды ескеретін орын: 1, 1, 3 … Балл жоқ болса ментордың реті сақталады. */
export function rankTop(list) {
  list = (list || []).filter(function (x) { return x && String(x.name || '').trim(); });
  var allScored = list.length && list.every(function (x) { return isNum(toNum(x.score)); });
  if (!allScored) return list.map(function (x, i) { return { name: x.name, score: toNum(x.score), rank: i + 1, tie: false, note: x.note || '' }; });
  var sorted = list.map(function (x, i) { return { name: x.name, score: toNum(x.score), i: i, note: x.note || '' }; })
    .sort(function (a, b) { return b.score - a.score || a.i - b.i; });
  return sorted.map(function (x, i) {
    var rank = i + 1;
    for (var j = i - 1; j >= 0 && sorted[j].score === x.score; j--) rank = j + 1;
    var tie = sorted.some(function (y, k) { return k !== i && y.score === x.score; });
    return { name: x.name, score: x.score, rank: rank, tie: tie, note: x.note };
  });
}

/* ============================== динамика ============================== */

/**
 * Екі мәннің айырмасы.
 * unit: 'pp' — пайыздық тармақ, 'pt' — балл. better: 'up' | 'down' (мысалы қайта тапсыру үшін 'down').
 * Қайтарады: { state: 'up'|'down'|'same'|'na', diff, good, reason }.
 */
export function delta(cur, prev, unit, better) {
  if (!isNum(cur)) return { state: 'na', diff: null, good: null, unit: unit, reason: 'no_current' };
  if (!isNum(prev)) return { state: 'na', diff: null, good: null, unit: unit, reason: 'no_previous' };
  var diff = cur - prev;
  var rounded = Math.round(diff * 1e6) / 1e6;
  if (rounded === 0) return { state: 'same', diff: 0, good: null, unit: unit, cur: cur, prev: prev };
  var up = rounded > 0;
  return { state: up ? 'up' : 'down', diff: diff, good: (better || 'up') === 'up' ? up : !up, unit: unit, cur: cur, prev: prev };
}

/** Балл айырмасы: максимал балл өзгерсе, абсолют балл емес, максимумнан үлесі (п.т.) салыстырылады. */
export function scoreDelta(cur, curMax, prev, prevMax) {
  if (!isNum(cur)) return { state: 'na', diff: null, good: null, unit: 'pt', reason: 'no_current' };
  if (!isNum(prev)) return { state: 'na', diff: null, good: null, unit: 'pt', reason: 'no_previous' };
  if (isNum(curMax) && isNum(prevMax) && curMax !== prevMax) {
    if (curMax <= 0 || prevMax <= 0) return { state: 'na', diff: null, good: null, unit: 'pt', reason: 'max_unknown' };
    var d = delta((100 * cur) / curMax, (100 * prev) / prevMax, 'pp', 'up');
    d.normalized = true; d.curMax = curMax; d.prevMax = prevMax;
    return d;
  }
  if ((isNum(curMax) || isNum(prevMax)) && !(isNum(curMax) && isNum(prevMax))) {
    var d2 = delta(cur, prev, 'pt', 'up');
    d2.maxUnknown = true;
    return d2;
  }
  return delta(cur, prev, 'pt', 'up');
}

/* ============================== кезеңдер ============================== */

/**
 * Алдыңғы оқу аптасы: сол ағымның күнтізбесінде seq бойынша тікелей алдыңғы апта.
 * Ай ауысса да дұрыс табылады; айдағы апта саны жорамалданбайды. Алдыңғы апта жоқ болса — null.
 */
export function previousWeek(periods, current) {
  if (!current) return null;
  var best = null;
  (periods || []).forEach(function (p) {
    if (p.kind !== 'week' || p.stream_id !== current.stream_id || p.id === current.id) return;
    if (p.seq < current.seq && (!best || p.seq > best.seq)) best = p;
  });
  return best;
}

export function periodSeq(month, week) {
  return Number(month) * 100 + Number(week);
}

/* ============================== БТ · негізгі пәндер ============================== */

/** БТ-дағы негізгі (міндетті) пәндер: олардың анализі комбинация есебінен бөлек жазылады (scope = «core:<пән>»). */
export const BT_CORE = {
  math_lit: { code: 'МС', max: 10, counts: [['top', '10/10 алғандар', '10/10'], ['second', '9/10 алғандар', '9/10'], ['low', 'Шекті баллға жетпегендер', 'Шекке жетпеді']] },
  kz_history: { code: 'ТАРИХ', max: 20, counts: [['top', '20/20 алғандар', '20/20'], ['second', '19/20 алғандар', '19/20'], ['low', '10-нан төмен алғандар', '10-нан төмен']] },
};

/** Негізгі пәннің жалпы ортақ балы: комбинациялардың ортақ балдарының орташасы (ментор енгізбейді, өзі есептеледі). */
export function btCoreAvg(data) {
  var xs = ((data && data.combos) || []).map(function (c) { return toNum(c && c.avg); }).filter(isNum);
  return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : null;
}

/** Негізгі пәннің санақтары: әр комбинацияда енгізіледі, жалпысы — қосындысы (бір комбинацияда жоқ болса, жалпысы белгісіз). */
export function btCoreCounts(data) {
  var out = {}, combos = (data && data.combos) || [];
  ['top', 'second', 'low'].forEach(function (k) {
    if (!combos.length) { out[k] = toNum(((data && data.counts) || {})[k]); return; }
    var vals = combos.map(function (c) { return toNum(((c && c.counts) || {})[k]); });
    out[k] = vals.every(isNum) ? vals.reduce(function (a, b) { return a + b; }, 0) : null;
  });
  return out;
}

/* ============================== міндетті өрістер ============================== */

/**
 * Жариялау алдында бос қалған өрістер: [{ path, label }]. path — әкімші формасындағы өріс (data.…);
 * «міндетті емес» деп белгіленгендер (тапсырманың қысқа атауы, сурет, комбинацияға бөлу, оқушы аты) тексерілмейді.
 * 0 — толтырылған мән (бос емес).
 */
export function requiredMissing(type, data) {
  data = data || {};
  var out = [];
  var has = function (v) { return isNum(toNum(v)); };
  var txt = function (v) { return typeof v === 'string' ? v.trim() !== '' : Array.isArray(v) ? v.some(function (x) { return String(x || '').trim(); }) : false; };
  var need = function (ok, path, label) { if (!ok) out.push({ path: path, label: label }); };
  if (type === 'ls') {
    var lessons = (data.lessons || []).filter(function (l) { return l && !l.excluded; });
    need(lessons.length > 0, 'data.lessons', 'Кемі бір сабақ');
    (data.lessons || []).forEach(function (l, i) {
      if (!l || l.excluded) return;
      var p = 'data.lessons.' + i, n = (i + 1) + '-сабақ: ';
      need(txt(l.date), p + '.date', n + 'күні');
      // Тақырып пен комбинацияны SapaLine әрдайым бермейді — міндетті емес (импорттан кейін бірден жариялауға болады).
      need((has(l.present) && has(l.total)) || has(l.attendancePct), p + '.present', n + 'қатысым (қатысқан мен жалпы, не %)');
      need(has(l.liked), p + '.liked', n + 'ұнады');
      need(has(l.avg), p + '.avg', n + 'орташа');
      need(has(l.disliked), p + '.disliked', n + 'ұнамады');
      UNDERSTANDING.forEach(function (c) { need(has((l.understanding || {})[c.key]), p + '.understanding.' + c.key, n + 'түсіну ' + c.label); });
    });
    (data.difficulties || []).forEach(function (x, i) {
      need(txt(x && x.text), 'data.difficulties.' + i + '.text', (i + 1) + '-қиындық: мәтін');
      need(has(x && x.count), 'data.difficulties.' + i + '.count', (i + 1) + '-қиындық: оқушы саны');
    });
    need(txt((data.mentor || {}).summary), 'data.mentor.summary', 'Қысқаша қорытынды');
    need(txt((data.mentor || {}).nextSteps), 'data.mentor.nextSteps', 'Ұсыныс');
  } else if (type === 'st') {
    var o = stOverall(data), man = data.overall || {};
    need(isNum(o.score), 'data.overall.score', 'Жалпы ортақ балл');
    need(isNum(o.max), 'data.overall.max', 'Максимал балл');
    need(isNum(o.submitted), 'data.overall.submitted', 'Тапсырғандар');
    if (o.source === 'manual') need(has(man.total), 'data.overall.total', 'Барлық оқушы');
    var L = stRetakeList(data);
    if ((data.imported && (data.imported.students || []).length)) need(has((data.retake || {}).threshold), 'data.retake.threshold', 'Қайта тапсыру шегі (балл)');
    else need(isNum(stRetakeOverall(data).pct), 'data.retake.retakeCount', 'Қайта тапсыру (саны мен оқушы саны, не %)');
    (data.combos || []).forEach(function (c, i) {
      var p = 'data.combos.' + i, n = (i + 1) + '-комбинация: ';
      need(txt(c.comboId), p + '.comboId', n + 'комбинация');
      need(has(c.score), p + '.score', n + 'ортақ балл');
      need(has(c.max), p + '.max', n + 'максимал балл');
      need(has(c.submitted), p + '.submitted', n + 'тапсырғандар');
      if (!L) need((has(c.retakeCount) && has(c.retakeBase)) || has(c.retakePct), p + '.retakeCount', n + 'қайта тапсыру');
    });
    need((data.hardTasks || []).length > 0, 'data.hardTasks', 'Кемі бір қиын тапсырма');
    (data.hardTasks || []).forEach(function (t, i) {
      var p = 'data.hardTasks.' + i, n = (i + 1) + '-тапсырма: ';
      need(has(t.variant), p + '.variant', n + 'нұсқа');
      need(has(t.q), p + '.q', n + 'нөмірі');
      need(has(t.wrongPct), p + '.wrongPct', n + 'қате %');
      need(txt(t.text) || txt(t.html), p + '.text', n + 'мәтіні');
    });
    // Ментор тек ұсынысты жазады; платформадан келген есеп осыдан кейін бірден жариялана алады.
    need(txt((data.mentor || {}).recommendation), 'data.mentor.recommendation', 'Келесі аптаға ұсыныс');
  } else if (type === 'bt' && data.core && BT_CORE[data.core]) {
    var def = BT_CORE[data.core];
    need((data.combos || []).length > 0, 'data.combos', 'Кемі бір комбинация');
    (data.combos || []).forEach(function (c, i) {
      need(txt(c && c.comboId), 'data.combos.' + i + '.comboId', (i + 1) + '-жол: комбинация');
      need(has(c && c.avg), 'data.combos.' + i + '.avg', (i + 1) + '-жол: ортақ балл');
      def.counts.forEach(function (k) { need(has(((c && c.counts) || {})[k[0]]), 'data.combos.' + i + '.counts.' + k[0], (i + 1) + '-жол: ' + k[1]); });
    });
    need(txt(data.hardTopics), 'data.hardTopics', 'Жалпылама талдау');
    need(txt(data.recommendation), 'data.recommendation', 'Ұсыныс');
  } else if (type === 'bt') {
    var ov = data.overall || {};
    need(has(data.participants), 'data.participants', 'Тест тапсырғандар');
    need(has(ov.avg), 'data.overall.avg', 'Жалпы ортақ балл');
    need(has(ov.max), 'data.overall.max', 'Жалпы максимал балл');
    need(has(ov.min), 'data.overall.min', 'Жалпы минимал балл');
    var tops = function (list, path, n) {
      need((list || []).length > 0, path, n + 'ТОП-3 (кемі бір оқушы)');
      (list || []).forEach(function (x, k) {
        need(txt(x && x.name), path + '.' + k + '.name', n + 'ТОП ' + (k + 1) + '-оқушы аты');
        need(has(x && x.score), path + '.' + k + '.score', n + 'ТОП ' + (k + 1) + '-оқушы балы');
      });
    };
    tops(data.top3, 'data.top3', 'Жалпы ');
    need((data.subjects || []).length > 0, 'data.subjects', 'Кемі бір пән');
    (data.subjects || []).forEach(function (x, i) {
      var p = 'data.subjects.' + i, n = (i + 1) + '-пән: ';
      need(txt(x.subjectId) || txt(x.label), p + (x.subjectId || !x.label ? '.subjectId' : '.label'), n + 'пән');
      need(has(x.avg), p + '.avg', n + 'ортақ балл');
      need(has(x.max), p + '.max', n + 'максимал балл');
      need(has(x.min), p + '.min', n + 'минимал балл');
      tops(x.top3, p + '.top3', n);
      need(txt(x.hardTopics), p + '.hardTopics', n + 'жалпылама талдау');
      need(txt(x.recommendation), p + '.recommendation', n + 'ұсыныс');
    });
  }
  return out;
}

/* ============================== пішімдеу ============================== */

export function fmtNum(v, digits) {
  if (!isNum(v)) return '—';
  var d = digits == null ? 2 : digits;
  var f = Math.pow(10, d);
  var r = Math.round(v * f) / f;
  var s = r % 1 === 0 ? String(r) : r.toFixed(d).replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('-', '−').replace('.', ',');
}

export function fmtPct(v, digits) {
  return isNum(v) ? fmtNum(v, digits == null ? 2 : digits) + '%' : '—';
}

/** «−2,2 балл», «+2 п.т.» */
export function fmtDelta(d, digits) {
  if (!d || d.state === 'na') return '';
  if (d.state === 'same') return '0 ' + (d.unit === 'pp' ? 'п.т.' : 'балл');
  var s = fmtNum(Math.abs(d.diff), digits == null ? (d.unit === 'pp' ? 2 : 2) : digits);
  return (d.diff > 0 ? '+' : '−') + s + ' ' + (d.unit === 'pp' ? 'п.т.' : 'балл');
}
