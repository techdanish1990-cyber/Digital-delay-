package com.digitaldelay.studio.neon;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.mustafa.digitaldelay.DDLivePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DDLivePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
