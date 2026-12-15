package com.kateb.app.plugins;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.kateb.app.MainActivity;
import com.kateb.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Periodic Android WorkManager worker that polls Kateb's PHP notifications endpoint
 * even when the app is completely closed, and posts new alerts straight into the
 * Android notification bar.
 */
public class KatebNotificationWorker extends Worker {
    public static final String PREFS_NAME = "kateb_notif_bg";
    public static final String KEY_API_URL = "api_url";
    public static final String KEY_TOKEN = "auth_token";
    public static final String KEY_LAST_ID = "last_notif_id";
    public static final String CHANNEL_ID = "kateb_announcements";
    public static final String CHANNEL_NAME = "اعلان‌های کاتب";

    public KatebNotificationWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String apiUrl = prefs.getString(KEY_API_URL, "");
        String token = prefs.getString(KEY_TOKEN, "");
        int lastId = prefs.getInt(KEY_LAST_ID, 0);

        if (apiUrl == null || apiUrl.isEmpty() || token == null || token.isEmpty()) {
            return Result.success();
        }

        if (Build.VERSION.SDK_INT >= 33) {
            boolean granted = ContextCompat.checkSelfPermission(
                    ctx,
                    Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                return Result.success();
            }
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL(apiUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Authorization", "Bearer " + token);

            JSONObject payload = new JSONObject();
            payload.put("action", "notifications_poll");
            payload.put("last_id", lastId);

            byte[] outBytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(outBytes);
            }

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return Result.retry();
            }

            InputStream is = conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }

            JSONObject resp = new JSONObject(sb.toString());
            JSONArray data = resp.optJSONArray("data");
            if (data == null || data.length() == 0) {
                return Result.success();
            }

            ensureChannel(ctx);
            int maxId = lastId;
            for (int i = 0; i < data.length(); i++) {
                JSONObject item = data.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", 0);
                String title = item.optString("title", "کاتب");
                String body = item.optString("body", "");
                if (id > maxId) maxId = id;
                if (!body.trim().isEmpty()) {
                    postNativeNotification(ctx, id > 0 ? id : (int) (System.currentTimeMillis() & 0x7fffffff), title, body);
                }
            }

            if (maxId > lastId) {
                prefs.edit().putInt(KEY_LAST_ID, maxId).apply();
            }

            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        CHANNEL_NAME,
                        NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("اعلان‌های اشتراک، یادآوری انقضا و پیام‌های مدیریت کاتب");
                ch.enableVibration(true);
                nm.createNotificationChannel(ch);
            }
        }
    }

    public static boolean postNativeNotification(Context ctx, int notifId, String title, String body) {
        ensureChannel(ctx);
        Intent intent = new Intent(ctx, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(ctx, notifId, intent, flags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(notifId, builder.build());
            return true;
        }
        return false;
    }
}
