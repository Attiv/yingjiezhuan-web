package dev.vitta.yingjiezhuan;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class WebDavCredentialVault {
    private static final String ALIAS = "yingjiezhuan.webdav.v1";
    private static final int MAX_BYTES = 16_384, NONCE_BYTES = 12;
    private final File directory;

    WebDavCredentialVault(Context context) {
        directory = new File(context.getNoBackupFilesDir(), "webdav-credentials");
    }

    static String scope(String url, String username) throws Exception {
        if (url == null || url.length() > 2048 || username == null || username.isEmpty() ||
                username.length() > 512 || username.matches("(?s).*[:\\r\\n].*")) {
            throw new IllegalArgumentException("WebDAV 账号信息无效。");
        }
        URI uri = new URI(url);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null ||
                uri.getRawQuery() != null || uri.getRawFragment() != null || uri.getRawPath() == null ||
                !uri.getRawPath().matches("(?i).*/yingjiezhuan-[a-z0-9_-]+-saves\\.yjzsave")) {
            throw new IllegalArgumentException("WebDAV 存档地址无效。");
        }
        // This absolute HTTPS URL comes from the shared WebView parser. Use its exact
        // directory bytes rather than equating possible server-specific encoded paths.
        return url.substring(0, url.lastIndexOf('/') + 1) + "\n" + username;
    }

    static void verifyAuthorization(String authorization, String username) {
        if (authorization.length() > 4096 || !authorization.matches("Basic [A-Za-z0-9+/]+={0,2}")) {
            throw new IllegalArgumentException("WebDAV 账号信息无效。");
        }
        String decoded = new String(Base64.decode(authorization.substring(6), Base64.DEFAULT), StandardCharsets.UTF_8);
        int divider = decoded.indexOf(':');
        if (divider <= 0 || divider == decoded.length() - 1 || !decoded.substring(0, divider).equals(username)) {
            throw new IllegalArgumentException("WebDAV 账号信息无效。");
        }
    }

    private File file(String scope) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(scope.getBytes(StandardCharsets.UTF_8));
        return new File(directory, Base64.encodeToString(digest, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE) + ".dat");
    }

    synchronized boolean has(String scope) throws Exception {
        File file = file(scope);
        return file.isFile() && file.length() > NONCE_BYTES && file.length() <= MAX_BYTES;
    }

    synchronized boolean forget(String scope) throws Exception {
        AtomicFile file = new AtomicFile(file(scope));
        file.delete();
        return !file.getBaseFile().exists();
    }

    private static synchronized SecretKey key(boolean create) throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        if (keys.containsAlias(ALIAS)) return (SecretKey) keys.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }

    synchronized String get(String scope, String username) throws Exception {
        if (!has(scope)) throw new IllegalArgumentException("找不到这个 WebDAV 目录和账号的已保存密码，请重新输入。");
        try (FileInputStream stream = new AtomicFile(file(scope)).openRead()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int count;
            while ((count = stream.read(buf)) != -1) {
                if (out.size() + count > MAX_BYTES) throw new IllegalStateException();
                out.write(buf, 0, count);
            }
            byte[] entry = out.toByteArray();
            if (entry.length <= NONCE_BYTES + 16) throw new IllegalStateException();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, entry, 0, NONCE_BYTES));
            cipher.updateAAD(scope.getBytes(StandardCharsets.UTF_8));
            String authorization = new String(cipher.doFinal(entry, NONCE_BYTES, entry.length - NONCE_BYTES), StandardCharsets.UTF_8);
            verifyAuthorization(authorization, username);
            return authorization;
        } catch (Exception failure) {
            throw new IllegalArgumentException("无法读取已保存密码。请重新输入密码，再成功同步一次。");
        }
    }

    synchronized void save(String scope, String authorization) throws Exception {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        cipher.updateAAD(scope.getBytes(StandardCharsets.UTF_8));
        byte[] nonce = cipher.getIV();
        byte[] encrypted = cipher.doFinal(authorization.getBytes(StandardCharsets.UTF_8));
        if (nonce.length != NONCE_BYTES || nonce.length + encrypted.length > MAX_BYTES) throw new IllegalStateException();
        AtomicFile file = new AtomicFile(file(scope));
        FileOutputStream stream = file.startWrite();
        try {
            stream.write(nonce);
            stream.write(encrypted);
            file.finishWrite(stream);
        } catch (Exception failure) {
            file.failWrite(stream);
            throw failure;
        }
    }
}
