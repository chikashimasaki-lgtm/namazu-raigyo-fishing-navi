const test = require('node:test');
const assert = require('node:assert');
const { loadPage, ok, ng, jstDate } = require('./page');

const offsets = Array.from({ length: 14 }, (_, i) => i - 7);
const days = offsets.map(jstDate);
const times = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
const all = (n, v) => Array(n).fill(v);
const weather = () => ({
  hourly: {
    time: times, temperature_2m: all(times.length, 28), precipitation: all(times.length, 0),
    pressure_msl: all(times.length, 1010), wind_speed_10m: all(times.length, 5),
    cloud_cover: all(times.length, 20), is_day: times.map((t) => (+t.slice(11, 13) >= 6 && +t.slice(11, 13) < 19 ? 1 : 0)),
  },
  daily: {
    time: days, temperature_2m_max: all(14, 33), temperature_2m_min: all(14, 24),
    precipitation_sum: all(14, 0), weather_code: all(14, 0),
  },
});
const flood = (q) => ({ daily: { time: days, river_discharge: offsets.map(q) } });
const api = (q) => (url) => ok(url.includes('flood-api') ? flood(q) : weather());
const SPOT = { spot: '36.1156,139.1936' };
const calm = () => 20;

test('7日分が表示され、平水なら危険表示が出ない', async () => {
  const { els } = await loadPage(api(calm), SPOT);
  const html = els.content.innerHTML;
  assert.strictEqual(html.match(/class="day /g).length, 7);
  assert.match(html, /今週のベスト/);
  assert.doesNotMatch(html, /増水・危険水位|NaN|undefined|Infinity/);
  assert.match(els.sub.textContent, /平水≒20 m³\/s/);
});

test('平水の8倍に増水した日は危険と表示する', async () => {
  const { els } = await loadPage(api((o) => (o === 2 ? 160 : 20)), SPOT);
  const html = els.content.innerHTML;
  assert.strictEqual(html.match(/class="day danger"/g).length, 1);
  assert.ok(html.includes(`増水・危険水位日: <b>${jstDate(2).slice(5)}`));
});

test('流量200m³/s以上は平水比に関係なく危険', async () => {
  const { run } = await loadPage(api(calm), SPOT);
  assert.strictEqual(run('dischargeFactors(200,200,150).danger'), true);
  assert.strictEqual(run('dischargeFactors(199,199,150).danger'), false);
});

test('ナマズは夜と増水、ライギョは高水温・晴天の日中で点が高い', async () => {
  const { run } = await loadPage(api(calm), SPOT);
  const n = (rise, muddy, isDay) => run(`scoreNamazu(24,${rise},${muddy},-3,${isDay},80,5)`);
  assert.ok(n(0, 0, 0) > n(0, 0, 1));
  assert.ok(n(0.8, 0.8, 0) > n(0, 0, 0));
  const r = (wt, isDay, cloud) => run(`scoreRaigyo(${wt},33,0,5,${isDay},${cloud})`);
  assert.ok(r(30, 1, 10) > r(30, 0, 10));
  assert.ok(r(30, 1, 10) > r(22, 1, 10));
  assert.ok(r(30, 1, 10) > r(30, 1, 90));
});

test('取得に失敗したら原因を表示し、HTMLは無効化する', async () => {
  const down = await loadPage(() => ng(503), SPOT);
  assert.match(down.els.content.innerHTML, /取得失敗: (天気|流量)データが応答しません（HTTP 503）/);
  const bad = await loadPage(() => Promise.reject(new Error('<img src=x>')), SPOT);
  assert.ok(!bad.els.content.innerHTML.includes('<img'));
});
