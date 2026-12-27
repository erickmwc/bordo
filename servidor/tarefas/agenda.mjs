const BACKUP_HOUR = 3;

const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** Uma cópia por dia, a partir das 3h (horário local). A primeira de todas sai na hora. */
export function backupIsDue(lastSuccessAt, now) {
  if (!lastSuccessAt) return true;
  return !sameDay(new Date(lastSuccessAt), now) && now.getHours() >= BACKUP_HOUR;
}

/** Um teste de restauração por mês. */
export function testIsDue(lastTestAt, now) {
  if (!lastTestAt) return true;
  const last = new Date(lastTestAt);
  return last.getMonth() !== now.getMonth() || last.getFullYear() !== now.getFullYear();
}

export function sample(items, count) {
  const pool = [...items];
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    picked.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
  }
  return picked;
}
