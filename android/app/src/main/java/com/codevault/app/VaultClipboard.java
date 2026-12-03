package com.codevault.app;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.UUID;

@CapacitorPlugin(name = "VaultClipboard")
public class VaultClipboard extends Plugin {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String marker;
    private long expires;
    private String state = "changed";

    private ClipboardManager clipboard() {
        return (ClipboardManager)getContext().getSystemService(Context.CLIPBOARD_SERVICE);
    }

    private final Runnable cleanup = () -> {
        if (marker == null || SystemClock.elapsedRealtime() < expires || !getActivity().hasWindowFocus()) return;
        try {
            ClipDescription current = clipboard().getPrimaryClipDescription();
            if (current != null && marker.contentEquals(current.getLabel() == null ? "" : current.getLabel())) {
                if (Build.VERSION.SDK_INT >= 28) clipboard().clearPrimaryClip();
                else clipboard().setPrimaryClip(ClipData.newPlainText("", ""));
                state = "cleared";
            } else state = "changed";
            marker = null;
        } catch (SecurityException ignored) { state = "pending"; }
    };

    @PluginMethod
    public void copy(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                String label = "CodeVault-" + UUID.randomUUID();
                ClipData clip = ClipData.newPlainText(label, call.getString("text"));
                if (Build.VERSION.SDK_INT >= 24) {
                    PersistableBundle extras = new PersistableBundle();
                    extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
                    clip.getDescription().setExtras(extras);
                }
                clipboard().setPrimaryClip(clip);
                marker = label;
                state = "pending";
                expires = SystemClock.elapsedRealtime() + 30000L;
                handler.removeCallbacks(cleanup);
                handler.postDelayed(cleanup, 30000L);
                call.resolve();
            } catch (Exception e) { call.reject("No se pudo copiar."); }
        });
    }

    @PluginMethod
    public void finish(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            cleanup.run();
            call.resolve(new JSObject().put("state", state));
        });
    }
    @Override protected void handleOnResume() { handler.postDelayed(cleanup, 300L); }
}
