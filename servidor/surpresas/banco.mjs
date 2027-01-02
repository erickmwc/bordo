/**
 * Guarda os espaços dos casais num arquivo SQLite (o que já vem no Node). Cada espaço é um
 * documento só: cada pedido lê, muda e grava dentro da mesma volta do programa, então dois
 * pedidos nunca se atropelam.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
create table if not exists spaces (
  id text primary key,
  state text not null,
  created_at integer not null,
  updated_at integer not null
);
create table if not exists tokens (
  hash text primary key,
  kind text not null,          -- 'login', 'dossier' ou 'invite'
  space_id text not null,
  member_id text not null,
  expires_at integer not null
);
create index if not exists tokens_member on tokens (space_id, member_id, kind);
create table if not exists files (
  id text primary key,
  space_id text not null,
  data blob not null
);
create index if not exists files_space on files (space_id);
`;

const hashOf = (token) => createHash('sha256').update(token).digest('hex');
export const newId = () => randomBytes(9).toString('base64url');

function openFile(file) {
  const db = new DatabaseSync(file);
  try {
    if (db.prepare('pragma quick_check').get().quick_check !== 'ok') throw new Error('estragado');
    db.exec('pragma journal_mode = truncate; pragma synchronous = full;');
    db.exec(SCHEMA);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

/** `copia.db` é a versão inteira que vai para o OneDrive; serve também se o arquivo principal estragar. */
function openWithFallback(dir) {
  const main = path.join(dir, 'surpresas.db');
  const copy = path.join(dir, 'copia.db');
  if (!existsSync(main) && existsSync(copy)) renameSync(copy, main);
  try {
    return openFile(main);
  } catch (err) {
    if (!existsSync(copy)) throw err;
    console.error('✗ Banco principal estragado: voltando para a última cópia');
    renameSync(main, `${main}.estragado-${Date.now()}`);
    renameSync(copy, main);
    return openFile(main);
  }
}

export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = openWithFallback(dir);
  const q = Object.fromEntries(
    Object.entries({
      space: 'select state from spaces where id = ?',
      insertSpace: 'insert into spaces (id, state, created_at, updated_at) values (?, ?, ?, ?)',
      saveSpace: 'update spaces set state = ?, updated_at = ? where id = ?',
      deleteSpace: 'delete from spaces where id = ?',
      countSpaces: 'select count(*) as n from spaces',
      insertToken:
        'insert into tokens (hash, kind, space_id, member_id, expires_at) values (?, ?, ?, ?, ?)',
      token: 'select * from tokens where hash = ? and kind = ? and expires_at > ?',
      extendToken: 'update tokens set expires_at = ? where hash = ?',
      deleteToken: 'delete from tokens where hash = ?',
      deleteTokensOf: 'delete from tokens where space_id = ? and member_id = ? and kind = ?',
      deleteTokensOfSpace: 'delete from tokens where space_id = ?',
      expireTokens: 'delete from tokens where expires_at <= ?',
      insertFile: 'insert into files (id, space_id, data) values (?, ?, ?)',
      file: 'select data from files where id = ? and space_id = ?',
      deleteFile: 'delete from files where id = ? and space_id = ?',
      deleteFilesOfSpace: 'delete from files where space_id = ?',
      filesSize: 'select coalesce(sum(length(data)), 0) as n from files where space_id = ?',
    }).map(([name, sql]) => [name, db.prepare(sql)]),
  );

  return {
    close: () => db.close(),
    transaction(work) {
      db.exec('begin immediate');
      try {
        const result = work();
        db.exec('commit');
        return result;
      } catch (err) {
        db.exec('rollback');
        throw err;
      }
    },
    backUp() {
      const partial = path.join(dir, 'copia.db.parcial');
      rmSync(partial, { force: true });
      db.exec(`vacuum into '${partial.replaceAll("'", "''")}'`);
      renameSync(partial, path.join(dir, 'copia.db'));
    },

    countSpaces: () => q.countSpaces.get().n,
    readSpace(id) {
      const row = q.space.get(id);
      return row ? JSON.parse(row.state) : null;
    },
    createSpace(id, state, now) {
      q.insertSpace.run(id, JSON.stringify(state), now, now);
    },
    saveSpace(id, state, now) {
      q.saveSpace.run(JSON.stringify(state), now, id);
    },
    deleteSpace(id) {
      q.deleteSpace.run(id);
      q.deleteTokensOfSpace.run(id);
      q.deleteFilesOfSpace.run(id);
    },

    /** Só o embaralhado da chave fica gravado: quem ler o banco não consegue entrar com ele. */
    createToken(kind, spaceId, memberId, expiresAt, now) {
      q.expireTokens.run(now);
      const token = randomBytes(32).toString('base64url');
      q.insertToken.run(hashOf(token), kind, spaceId, memberId, expiresAt);
      return token;
    },
    readToken(kind, token, now) {
      if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
      const row = q.token.get(hashOf(token), kind, now);
      return row && { hash: row.hash, spaceId: row.space_id, memberId: row.member_id, expiresAt: row.expires_at };
    },
    extendToken: (hash, expiresAt) => q.extendToken.run(expiresAt, hash),
    deleteToken: (hash) => q.deleteToken.run(hash),
    deleteTokensOf: (spaceId, memberId, kind) => q.deleteTokensOf.run(spaceId, memberId, kind),

    saveFile(spaceId, data) {
      const id = newId();
      q.insertFile.run(id, spaceId, data);
      return id;
    },
    readFile: (spaceId, id) => q.file.get(id, spaceId)?.data ?? null,
    deleteFile: (spaceId, id) => q.deleteFile.run(id, spaceId),
    filesSize: (spaceId) => q.filesSize.get(spaceId).n,
  };
}
