import test from 'node:test';
import assert from 'node:assert/strict';
import { richQuestion } from '../lib/mathml.js';
import { requiredMissing } from '../lib/calc.js';

test('mfenced: жақшалар сақталады (браузер mfenced салмайды)', () => {
  const a = richQuestion('<math><mfenced><mrow><mfrac><mi>π</mi><mn>4</mn></mfrac><mo>+</mo><mi>π</mi><mi>k</mi></mrow></mfenced></math>');
  assert.match(a.safeHtml, /^<math><mrow><mo>\(<\/mo>.*<mo>\)<\/mo><\/mrow><\/math>$/);
  assert.ok(!a.safeHtml.includes('mfenced'));
  assert.equal(a.text, '(π/4 + πk)');
  const b = richQuestion('<math><mfenced open="[" close=")"><mn>1</mn><mn>5</mn></mfenced></math>');
  assert.equal(b.text, '[1, 5)');
  assert.ok(b.safeHtml.includes('<mo>[</mo><mn>1</mn><mo>,</mo><mn>5</mn><mo>)</mo>'));
});

test('СТ: платформадан келген есепке ментор тек ұсынысты жазады', () => {
  const data = { imported: { score: 16, max: 20, submitted: 10, total: 11, students: [{ name: 'А', score: 12 }] }, retake: { threshold: 15.5 },
    combos: [{ comboId: 'c_fizmat', score: 16, max: 20, submitted: 10 }], hardTasks: [{ variant: 1, q: 2, wrongPct: 50, html: '<math><mi>x</mi></math>', topic: '', explanation: '' }], mentor: {} };
  assert.deepEqual(requiredMissing('st', data).map((m) => m.path), ['data.mentor.recommendation']);
  data.mentor.recommendation = 'Келесі аптада қайталау';
  assert.deepEqual(requiredMissing('st', data), []);
});

test('СТ: толық балл алғандар — саны, үлесі, аттары', async () => {
  const { stFullList } = await import('../lib/calc.js');
  const F = stFullList({ imported: { max: 20, students: [{ name: 'Бек', score: 20, comboId: 'c_fh' }, { name: 'Әли', score: 20 }, { name: 'Дана', score: 19.5 }, { name: 'Ерлан', score: 12 }] } });
  assert.equal(F.count, 2);
  assert.equal(F.base, 4);
  assert.equal(F.pct, 50);
  assert.deepEqual(F.students.map((s) => s.name), ['Әли', 'Бек'].sort((a, b) => a.localeCompare(b)));
  assert.equal(stFullList({ imported: { max: 20 } }), null);
});
