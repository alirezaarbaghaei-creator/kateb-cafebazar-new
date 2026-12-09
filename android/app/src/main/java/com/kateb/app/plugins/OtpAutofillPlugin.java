package com.kateb.app.plugins;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Zero-permission OTP autofill using Google Play Services SMS User Consent API.
 *
 * - Requires NO SMS permissions (no RECEIVE_SMS / READ_SMS).
 * - Requires NO NotificationListenerService or Settings redirect.
 * - Works with ANY Iranian SMS operator/pattern template (no 11-char app hash required).
 * - When an SMS containing a 4-10 digit OTP arrives within 5 minutes of start(),
 *   Google Play Services displays a native one-tap consent sheet; upon user tap,
 *   the SMS body is returned to this plugin, the OTP is extracted, and emitted to JS.
 */
@CapacitorPlugin(name = "SmsAutofill")
public class OtpAutofillPlugin extends Plugin {

    private static final String TAG = "KatebSmsAutofill";
    private static final String EVENT_CODE = "code";
    private static final String PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
    private static final String ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

    private static final Pattern CODE_KEYWORD =
        Pattern.compile("(?i)(?:کد|رمز|پویش|ورود|تایید|تأیید|code|otp|pin|verification)[\\s\\u200c:：]*");
    private static final Pattern CODE_RUN = Pattern.compile("(?<!\\d)\\d{4,6}(?!\\d)");
    private static final Pattern SIX_DIGIT_RUN = Pattern.compile("(?<!\\d)\\d{6}(?!\\d)");

    private boolean listening = false;
    private BroadcastReceiver smsConsentReceiver;
    private ActivityResultLauncher<Intent> consentLauncher;

    @Override
    public void load() {
        super.load();
        if (getActivity() != null) {
            consentLauncher = getActivity().getActivityResultRegistry().register(
                "kateb_sms_user_consent",
                new ActivityResultContracts.StartActivityForResult(),
                this::handleConsentResult
            );
        }
    }

    /**
     * Always enabled — Google SMS User Consent requires no user permission or Settings toggle.
     */
    @PluginMethod
    public void isEnabled(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", true);
        call.resolve(ret);
    }

    /**
     * Starts listening for a single incoming OTP SMS via Google SMS User Consent API.
     */
    @PluginMethod
    public void start(PluginCall call) {
        unregisterReceiverSafe();

        Context context = getContext();
        if (context == null) {
            JSObject ret = new JSObject();
            ret.put("listening", false);
            ret.put("enabled", false);
            call.resolve(ret);
            return;
        }

        try {
            registerReceiverSafe(context);
            SmsRetriever.getClient(context)
                .startSmsUserConsent(null)
                .addOnSuccessListener(unused -> {
                    listening = true;
                    Log.d(TAG, "Google SMS User Consent armed");
                    JSObject ret = new JSObject();
                    ret.put("listening", true);
                    ret.put("enabled", true);
                    call.resolve(ret);
                })
                .addOnFailureListener(e -> {
                    Log.w(TAG, "Google SMS User Consent unavailable (falling back to manual entry)", e);
                    unregisterReceiverSafe();
                    listening = false;
                    JSObject ret = new JSObject();
                    ret.put("listening", false);
                    ret.put("enabled", false);
                    call.resolve(ret);
                });
        } catch (Exception e) {
            Log.w(TAG, "startSmsUserConsent threw exception", e);
            unregisterReceiverSafe();
            listening = false;
            JSObject ret = new JSObject();
            ret.put("listening", false);
            ret.put("enabled", false);
            call.resolve(ret);
        }
    }

    /**
     * Stops listening and unregisters the broadcast receiver.
     */
    @PluginMethod
    public void stop(PluginCall call) {
        listening = false;
        unregisterReceiverSafe();
        JSObject ret = new JSObject();
        ret.put("listening", false);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        listening = false;
        unregisterReceiverSafe();
        if (consentLauncher != null) {
            try {
                consentLauncher.unregister();
            } catch (Exception ignored) {}
            consentLauncher = null;
        }
        super.handleOnDestroy();
    }

    private void registerReceiverSafe(Context context) {
        smsConsentReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                if (intent == null || !SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) {
                    return;
                }
                Bundle extras = intent.getExtras();
                if (extras == null) return;

                Status status = getParcelableCompat(extras, SmsRetriever.EXTRA_STATUS, Status.class);
                if (status == null) return;

                int statusCode = status.getStatusCode();
                if (statusCode == CommonStatusCodes.SUCCESS) {
                    Intent consentIntent = getParcelableCompat(
                        extras, SmsRetriever.EXTRA_CONSENT_INTENT, Intent.class
                    );
                    if (consentIntent != null && consentLauncher != null) {
                        try {
                            consentLauncher.launch(consentIntent);
                        } catch (ActivityNotFoundException e) {
                            Log.w(TAG, "SMS consent dialog could not be launched", e);
                        }
                    }
                } else if (statusCode == CommonStatusCodes.TIMEOUT) {
                    Log.d(TAG, "Google SMS User Consent timed out (5 min window)");
                    listening = false;
                    unregisterReceiverSafe();
                }
            }
        };

        IntentFilter intentFilter = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
        ContextCompat.registerReceiver(
            context,
            smsConsentReceiver,
            intentFilter,
            SmsRetriever.SEND_PERMISSION,
            null,
            ContextCompat.RECEIVER_EXPORTED
        );
    }

    private void unregisterReceiverSafe() {
        if (smsConsentReceiver != null) {
            try {
                if (getContext() != null) {
                    getContext().unregisterReceiver(smsConsentReceiver);
                }
            } catch (IllegalArgumentException ignored) {
                // Already unregistered
            } catch (Exception e) {
                Log.w(TAG, "unregisterReceiver failed", e);
            }
            smsConsentReceiver = null;
        }
    }

    private void handleConsentResult(ActivityResult result) {
        listening = false;
        unregisterReceiverSafe();

        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            Log.d(TAG, "User dismissed SMS consent sheet");
            return;
        }

        String message = result.getData().getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE);
        if (TextUtils.isEmpty(message)) return;

        String normalized = normalizeDigits(message);
        String code = extractCode(normalized);
        if (code == null) {
            Log.d(TAG, "SMS consented but no OTP code matched");
            return;
        }

        emitCode(code);
    }

    private void emitCode(String code) {
        if (code == null || getActivity() == null) return;
        getActivity().runOnUiThread(() -> {
            JSObject payload = new JSObject();
            payload.put("code", code);
            Log.d(TAG, "Emitting OTP code to JS via Google SMS User Consent");
            notifyListeners(EVENT_CODE, payload, true);
        });
    }

    private String extractCode(String text) {
        Matcher kw = CODE_KEYWORD.matcher(text);
        while (kw.find()) {
            int from = kw.end();
            Matcher run = CODE_RUN.matcher(text.substring(from));
            String fallback = null;
            while (run.find()) {
                String candidate = run.group();
                if (candidate.length() == 6) return candidate;
                if (fallback == null) fallback = candidate;
            }
            if (fallback != null) return fallback;
        }

        Matcher any = SIX_DIGIT_RUN.matcher(text);
        if (any.find()) return any.group();

        return null;
    }

    private String normalizeDigits(String input) {
        if (input == null || input.isEmpty()) return input;
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            int p = PERSIAN_DIGITS.indexOf(c);
            if (p >= 0) { sb.append((char) ('0' + p)); continue; }
            int a = ARABIC_DIGITS.indexOf(c);
            if (a >= 0) { sb.append((char) ('0' + a)); continue; }
            sb.append(c);
        }
        return sb.toString();
    }

    @SuppressWarnings("deprecation")
    private static <T> T getParcelableCompat(Bundle extras, String key, Class<T> clazz) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return extras.getParcelable(key, clazz);
        }
        Object raw = extras.getParcelable(key);
        return clazz.isInstance(raw) ? clazz.cast(raw) : null;
    }
}
