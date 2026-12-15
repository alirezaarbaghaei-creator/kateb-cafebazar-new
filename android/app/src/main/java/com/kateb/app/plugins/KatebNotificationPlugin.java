package com.kateb.app.plugins;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.TimeUnit;

/**
 * Native Android notification bar bridge + background WorkManager scheduler for Kateb.
 * Delivers announcements, subscription alerts, and expiry reminders even when the app is closed.
 */
@CapacitorPlugin(name = "KatebNotification")
public class KatebNotificationPlugin extends Plugin {
    private static final int REQ_POST_NOTIFICATIONS = 9412;
    private static final String WORK_UNIQUE_NAME = "kateb_bg_notifications_sync";

    @Override
    public void load() {
        KatebNotificationWorker.ensureChannel(getContext());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= 33) {
            boolean granted = ContextCompat.checkSelfPermission(
                    getContext(),
                    Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
            if (!granted && getActivity() != null) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                );
            }
            ret.put("granted", granted);
        } else {
            ret.put("granted", true);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void configureBackgroundSync(PluginCall call) {
        String apiUrl = call.getString("apiUrl", "");
        String token = call.getString("token", "");
        Integer lastId = call.getInt("lastId");

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(KatebNotificationWorker.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = prefs.edit();
        if (apiUrl != null && !apiUrl.isEmpty()) ed.putString(KatebNotificationWorker.KEY_API_URL, apiUrl);
        if (token != null && !token.isEmpty()) ed.putString(KatebNotificationWorker.KEY_TOKEN, token);
        int currentStored = prefs.getInt(KatebNotificationWorker.KEY_LAST_ID, 0);
        if (lastId != null && lastId > currentStored) {
            ed.putInt(KatebNotificationWorker.KEY_LAST_ID, lastId);
        }
        ed.apply();

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(
                KatebNotificationWorker.class,
                15,
                TimeUnit.MINUTES
        ).setConstraints(constraints).build();

        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
                WORK_UNIQUE_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req
        );

        int syncedLastId = prefs.getInt(KatebNotificationWorker.KEY_LAST_ID, 0);
        call.resolve(new JSObject().put("scheduled", true).put("lastId", syncedLastId));
    }

    @PluginMethod
    public void syncLastId(PluginCall call) {
        int jsLastId = call.getInt("lastId", 0);
        SharedPreferences prefs = getContext().getSharedPreferences(KatebNotificationWorker.PREFS_NAME, Context.MODE_PRIVATE);
        int nativeLastId = prefs.getInt(KatebNotificationWorker.KEY_LAST_ID, 0);
        int maxId = Math.max(jsLastId, nativeLastId);
        if (maxId > nativeLastId) {
            prefs.edit().putInt(KatebNotificationWorker.KEY_LAST_ID, maxId).apply();
        }
        call.resolve(new JSObject().put("lastId", maxId));
    }

    @PluginMethod
    public void clearBackgroundSync(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences(KatebNotificationWorker.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove(KatebNotificationWorker.KEY_TOKEN)
                .apply();
        WorkManager.getInstance(ctx).cancelUniqueWork(WORK_UNIQUE_NAME);
        call.resolve(new JSObject().put("cleared", true));
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        String title = call.getString("title", "کاتب");
        String body = call.getString("body", "");
        int notifId = call.getInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));

        if (body == null || body.trim().isEmpty()) {
            call.resolve(new JSObject().put("shown", false));
            return;
        }

        if (Build.VERSION.SDK_INT >= 33) {
            boolean granted = ContextCompat.checkSelfPermission(
                    getContext(),
                    Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                call.resolve(new JSObject().put("shown", false).put("reason", "permission_denied"));
                return;
            }
        }

        boolean shown = KatebNotificationWorker.postNativeNotification(getContext(), notifId, title, body);
        call.resolve(new JSObject().put("shown", shown));
    }
}
