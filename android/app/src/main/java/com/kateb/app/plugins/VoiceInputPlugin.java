package com.kateb.app.plugins;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;

/**
 * Native Android microphone permission + Persian speech-to-text plugin.
 *
 * Requests Manifest.permission.RECORD_AUDIO at runtime when the user taps the
 * voice button, then runs Android's native SpeechRecognizer (fa-IR) with live
 * partial results. If no system SpeechRecognizer service is installed, resolves
 * with granted=true & fallback="web" so the WebView can still attempt Web Speech.
 */
@CapacitorPlugin(
    name = "VoiceInput",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class VoiceInputPlugin extends Plugin {

    private static final String TAG = "KatebVoiceInput";
    private SpeechRecognizer recognizer;
    private boolean cancelled = false;
    private String pendingLang = "fa-IR";

    @PluginMethod
    public void start(PluginCall call) {
        pendingLang = call.getString("lang", "fa-IR");
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback");
            return;
        }
        startRecognizer(call, pendingLang);
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("listening", false);
            ret.put("granted", false);
            ret.put("error", "not-allowed");
            call.resolve(ret);
            return;
        }
        startRecognizer(call, pendingLang);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        cancelled = false;
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                if (recognizer != null) {
                    try {
                        recognizer.stopListening();
                    } catch (Exception ignored) {}
                }
            });
        }
        JSObject ret = new JSObject();
        ret.put("listening", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        destroyRecognizerOnUi();
        JSObject ret = new JSObject();
        ret.put("listening", false);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        cancelled = true;
        destroyRecognizerOnUi();
        super.handleOnDestroy();
    }

    private void startRecognizer(PluginCall call, String lang) {
        if (getContext() == null || getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("listening", false);
            ret.put("granted", true);
            ret.put("error", "unavailable");
            call.resolve(ret);
            return;
        }

        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            Log.w(TAG, "No system SpeechRecognizer service available; falling back to Web Speech");
            JSObject ret = new JSObject();
            ret.put("listening", false);
            ret.put("granted", true);
            ret.put("fallback", "web");
            call.resolve(ret);
            return;
        }

        cancelled = false;
        getActivity().runOnUiThread(() -> {
            try {
                destroyRecognizerInternal();
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override
                    public void onReadyForSpeech(Bundle params) {
                        JSObject ev = new JSObject();
                        ev.put("ready", true);
                        notifyListeners("start", ev, true);
                    }

                    @Override
                    public void onBeginningOfSpeech() {}

                    @Override
                    public void onRmsChanged(float rmsdB) {}

                    @Override
                    public void onBufferReceived(byte[] buffer) {}

                    @Override
                    public void onEndOfSpeech() {}

                    @Override
                    public void onError(int errorCode) {
                        destroyRecognizerInternal();
                        if (cancelled) return;
                        JSObject ev = new JSObject();
                        ev.put("code", mapErrorCode(errorCode));
                        notifyListeners("error", ev, true);
                        notifyListeners("end", new JSObject(), true);
                    }

                    @Override
                    public void onResults(Bundle results) {
                        destroyRecognizerInternal();
                        if (cancelled) return;
                        String text = extractTopMatch(results);
                        JSObject ev = new JSObject();
                        ev.put("text", text != null ? text : "");
                        notifyListeners("result", ev, true);
                        notifyListeners("end", new JSObject(), true);
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        if (cancelled) return;
                        String text = extractTopMatch(partialResults);
                        if (text != null && !text.isEmpty()) {
                            JSObject ev = new JSObject();
                            ev.put("text", text);
                            notifyListeners("partial", ev, true);
                        }
                    }

                    @Override
                    public void onEvent(int eventType, Bundle params) {}
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

                recognizer.startListening(intent);

                JSObject ret = new JSObject();
                ret.put("listening", true);
                ret.put("granted", true);
                ret.put("mode", "native");
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Failed to start native SpeechRecognizer", e);
                destroyRecognizerInternal();
                JSObject ret = new JSObject();
                ret.put("listening", false);
                ret.put("granted", true);
                ret.put("fallback", "web");
                call.resolve(ret);
            }
        });
    }

    private void destroyRecognizerOnUi() {
        if (getActivity() != null) {
            getActivity().runOnUiThread(this::destroyRecognizerInternal);
        }
    }

    private void destroyRecognizerInternal() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private static String extractTopMatch(Bundle bundle) {
        if (bundle == null) return null;
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null || matches.isEmpty()) return null;
        return matches.get(0);
    }

    private static String mapErrorCode(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "not-allowed";
            case SpeechRecognizer.ERROR_AUDIO:
                return "audio-capture";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "network";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "no-speech";
            default:
                return "unknown";
        }
    }
}
