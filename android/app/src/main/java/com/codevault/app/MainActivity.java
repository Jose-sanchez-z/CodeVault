package com.codevault.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedState) {
        registerPlugin(VaultBiometrics.class);
        registerPlugin(VaultClipboard.class);
        registerPlugin(VaultScreen.class);
        super.onCreate(savedState);
    }
}
