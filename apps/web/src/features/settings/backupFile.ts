import { getTodayLocalDate } from '@bordo/core';
import { exportFullBackupZip, markBackupDone } from '@/db/backup';
import { saveFileForUser } from '@/storage/saveFile';

/** Gera e entrega o ZIP. Devolve onde ele foi gravado no Android, ou `null` no navegador. */
export async function createBackupFile(): Promise<string | null> {
  const zip = await exportFullBackupZip();
  const path = await saveFileForUser(`bordo-backup-${getTodayLocalDate()}.zip`, zip);
  await markBackupDone();
  return path;
}
