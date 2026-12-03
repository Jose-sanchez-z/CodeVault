package com.codevault.app;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

@CapacitorPlugin(name = "VaultBiometrics")
public class VaultBiometrics extends Plugin {
    private static final String ALIAS = "CodeVault.biometric.v1";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    private AtomicFile binding() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "vault-biometric"));
    }

    private KeyStore store() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }

    private JSONObject saved() throws Exception {
        return new JSONObject(new String(binding().readFully(), StandardCharsets.UTF_8));
    }

    @PluginMethod
    public void status(PluginCall call) {
        boolean available = BiometricManager.from(getContext()).canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
        boolean enrolled = false;
        try {
            JSONObject data = saved();
            if (data.getString("id").equals(call.getString("id"))) {
                Cipher probe = Cipher.getInstance("AES/GCM/NoPadding");
                probe.init(Cipher.DECRYPT_MODE, store().getKey(ALIAS, null),
                    new GCMParameterSpec(128, Base64.decode(data.getString("iv"), Base64.DEFAULT)));
                enrolled = true;
            }
        } catch (Exception ignored) { }
        call.resolve(new JSObject().put("available", available).put("enrolled", enrolled));
    }

    @PluginMethod
    public void forget(PluginCall call) {
        try {
            binding().delete();
            store().deleteEntry(ALIAS);
            call.resolve();
        } catch (Exception e) { call.reject("No se pudo borrar la vinculación biométrica."); }
    }

    @PluginMethod
    public void enroll(PluginCall call) { prompt(call, true); }

    @PluginMethod
    public void unlock(PluginCall call) { prompt(call, false); }

    private SecretKey newKey() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setUserAuthenticationRequired(true);
        if (Build.VERSION.SDK_INT >= 30) spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        if (Build.VERSION.SDK_INT >= 24) spec.setInvalidatedByBiometricEnrollment(true);
        generator.init(spec.build());
        return generator.generateKey();
    }

    private void prompt(PluginCall call, boolean enroll) {
        getActivity().runOnUiThread(() -> {
            try {
                String id = call.getString("id");
                java.util.UUID.fromString(id);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                byte[] input;
                if (enroll) {
                    input = Base64.decode(call.getString("raw"), Base64.DEFAULT);
                    if (input.length != 32) throw new IllegalArgumentException();
                    cipher.init(Cipher.ENCRYPT_MODE, newKey());
                } else {
                    JSONObject data = saved();
                    if (!id.equals(data.getString("id"))) throw new IllegalArgumentException();
                    input = Base64.decode(data.getString("box"), Base64.DEFAULT);
                    cipher.init(Cipher.DECRYPT_MODE, store().getKey(ALIAS, null),
                        new GCMParameterSpec(128, Base64.decode(data.getString("iv"), Base64.DEFAULT)));
                }
                BiometricPrompt prompt = new BiometricPrompt(getActivity(),
                    ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationError(int code, @NonNull CharSequence message) {
                            Arrays.fill(input, (byte)0);
                            call.reject("Usa la contraseña maestra.");
                        }
                        @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult auth) {
                            byte[] output = null;
                            try {
                                Cipher authorized = auth.getCryptoObject().getCipher();
                                authorized.updateAAD(id.getBytes(StandardCharsets.UTF_8));
                                output = authorized.doFinal(input);
                                String encoded = Base64.encodeToString(output, Base64.NO_WRAP);
                                if (enroll) {
                                    JSONObject json = new JSONObject().put("id", id).put("box", encoded)
                                        .put("iv", Base64.encodeToString(authorized.getIV(), Base64.NO_WRAP));
                                    AtomicFile file = binding();
                                    FileOutputStream stream = file.startWrite();
                                    try {
                                        stream.write(json.toString().getBytes(StandardCharsets.UTF_8));
                                        file.finishWrite(stream);
                                    } catch (Exception e) { file.failWrite(stream); throw e; }
                                    call.resolve();
                                } else call.resolve(new JSObject().put("raw", encoded));
                            } catch (Exception e) { call.reject("Usa la contraseña maestra."); }
                            finally {
                                Arrays.fill(input, (byte)0);
                                if (output != null) Arrays.fill(output, (byte)0);
                            }
                        }
                    });
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(enroll ? "Activar biometría" : "Desbloquear la bóveda")
                    .setAllowedAuthenticators(STRONG).setNegativeButtonText("Usar contraseña maestra").build(),
                    new BiometricPrompt.CryptoObject(cipher));
            } catch (Exception e) { call.reject("Biometría no disponible. Usa la contraseña maestra."); }
        });
    }
}
