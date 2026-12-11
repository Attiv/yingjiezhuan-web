const { createHash, randomUUID } = require('node:crypto');
const { mkdir, readFile, rename, rm, stat, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const missing = '找不到这个 WebDAV 目录和账号的已保存密码，请重新输入。';
function webDavCredentialScope(address, username) {
  if (typeof address !== 'string' || address.length > 2048 || typeof username !== 'string' ||
      !username || username.length > 512 || /[:\r\n]/.test(username)) throw new Error('WebDAV 账号信息无效。');
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !/\/yingjiezhuan-[a-z0-9_-]+-saves\.yjzsave$/i.test(url.pathname)) throw new Error('WebDAV 存档地址无效。');
  return JSON.stringify([url.href.slice(0, url.href.lastIndexOf('/') + 1), username]);
}
function verifyWebDavAuthorization(authorization, username) {
  if (authorization.length > 4096 || !/^Basic [A-Za-z0-9+/]+={0,2}$/.test(authorization)) {
    throw new Error('WebDAV 账号信息无效。');
  }
  const decoded = Buffer.from(authorization.slice(6), 'base64').toString('utf8');
  const end = decoded.indexOf(':');
  if (end < 1 || end === decoded.length - 1 || decoded.slice(0, end) !== username) throw new Error('WebDAV 账号信息无效。');
}

function makeWebDavCredentialVault(dir, safeStorage, platform) {
  // Only implementations with guaranteed OS-backed keys. Don't opt into Linux's basic_text fallback.
  const supported = ['darwin', 'win32'].includes(platform) && typeof safeStorage.isAsyncEncryptionAvailable === 'function' &&
    typeof safeStorage.encryptStringAsync === 'function' && typeof safeStorage.decryptStringAsync === 'function';
  const path = scope => join(dir, createHash('sha256').update(scope).digest('hex') + '.dat');
  const storedFile = async file => {
    try { const info = await stat(file); return info.isFile() && info.size > 0 && info.size <= 16_384; }
    catch { return false; }
  };
  return {
    async state(url, username) {
      if (!supported) return { storage: 'none', saved: false };
      let saved = false;
      if (url && username) saved = await storedFile(path(webDavCredentialScope(url, username)));
      // Merely opening settings must not unlock the Keychain or trigger a system prompt.
      return { storage: 'native', saved };
    },
    async get(scope, username) {
      if (!supported || !await storedFile(path(scope))) throw new Error(missing);
      try {
        if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error();
        const plain = await safeStorage.decryptStringAsync(await readFile(path(scope)));
        const record = JSON.parse(plain.result);
        if (record.scope !== scope) throw new Error();
        verifyWebDavAuthorization(record.authorization, username);
        return record.authorization;
      } catch {
        throw new Error('无法读取已保存密码。请解锁系统密码存储，或重新输入密码。');
      }
    },
    async save(scope, authorization) {
      if (!supported || !await safeStorage.isAsyncEncryptionAvailable()) throw new Error('系统密码存储不可用。');
      const bytes = await safeStorage.encryptStringAsync(JSON.stringify({ scope, authorization }));
      if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 16_384) throw new Error('系统密码存储不可用。');
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const dest = path(scope);
      const temp = dest + '.' + randomUUID() + '.tmp';
      try { await writeFile(temp, bytes, { mode: 0o600, flag: 'wx' }); await rename(temp, dest); }
      finally { await rm(temp, { force: true }); }
    },
    async forget(url, username) {
      if (!supported) return false;
      await rm(path(webDavCredentialScope(url, username)), { force: true });
      return true;
    },
  };
}

module.exports = { makeWebDavCredentialVault, webDavCredentialScope, verifyWebDavAuthorization };
