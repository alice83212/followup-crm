// 台北時間的今天，例如 12/18（五）
export function todayTaipei(d = new Date()) {
  const t = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
  const w = '日一二三四五六'[t.getDay()];
  return { iso: `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, label: `${t.getFullYear()}/${t.getMonth() + 1}/${t.getDate()}（${w}）`, short: `${t.getMonth() + 1}/${t.getDate()}（${w}）` };
}
