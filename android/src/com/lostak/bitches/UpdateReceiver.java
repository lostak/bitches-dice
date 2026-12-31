package com.lostak.bitches;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;

/** PackageInstaller's answer: show Android's confirm screen when it needs one, log the rest. */
public class UpdateReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
        Log.i(Updater.TAG, "install status " + status + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            // Android only lets a visible app open its screen; otherwise the banner offers it next time
            c.getSharedPreferences("update", Context.MODE_PRIVATE).edit().putBoolean("needsTap", true).apply();
            if (confirm != null && Updater.foreground) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { c.startActivity(confirm); } catch (Exception e) { Log.w(Updater.TAG, "confirm: " + e); }
            }
        }
    }
}
