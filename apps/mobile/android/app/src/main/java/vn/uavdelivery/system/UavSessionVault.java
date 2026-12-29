package vn.uavdelivery.system;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "UavSessionVault")
public final class UavSessionVault extends Plugin {
    private static final String ALIAS = "vn.uavdelivery.system.remember.v1";
    private static final String RECORD = "session";
    private static final String TRANSFORM = "AES/GCM/NoPadding";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(ALIAS, Context.MODE_PRIVATE);
    }

    private SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException("Missing vault key");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        try {
            String record = preferences().getString(RECORD, null);
            JSObject result = new JSObject();
            if (record != null) {
                String[] parts = record.split("\\.", -1);
                if (parts.length != 2) throw new IllegalArgumentException("Invalid vault record");
                Cipher cipher = Cipher.getInstance(TRANSFORM);
                cipher.init(Cipher.DECRYPT_MODE, key(false),
                        new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                byte[] decoded = cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP));
                result.put("value", new String(decoded, StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception failure) {
            call.reject("Không đọc được kho phiên bảo mật");
        }
    }

    @PluginMethod
    public synchronized void write(PluginCall call) {
        String value = call.getString("value");
        if (value == null || value.getBytes(StandardCharsets.UTF_8).length > 1024) {
            call.reject("Dữ liệu phiên không hợp lệ");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
            String ciphertext = Base64.encodeToString(
                    cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!preferences().edit().putString(RECORD, iv + "." + ciphertext).commit()) {
                throw new IllegalStateException("Vault write failed");
            }
            call.resolve();
        } catch (Exception failure) {
            call.reject("Không lưu được phiên bảo mật");
        }
    }

    @PluginMethod
    public synchronized void clear(PluginCall call) {
        if (preferences().edit().remove(RECORD).commit()) call.resolve();
        else call.reject("Không xóa được phiên bảo mật");
    }
}
