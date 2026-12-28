package com.bunker.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class MainActivity extends Activity {
    private static final String BUNKER_URL = "https://bunker.cloud.run";
    private static final int REQ_MEDIA_PERMISSIONS = 1001;
    private static final int REQ_FILE_CHOOSER = 1002;
    private static final int REQ_SCREEN_CAPTURE = 1003;

    private static final Set<String> IN_APP_HOSTS = new HashSet<>(Arrays.asList(
            "bunker.cloud.run",
            "kadro-451484541681.us-east1.run.app",
            "tkwqpgoiiypbayfeyite.supabase.co",
            "accounts.google.com",
            "myaccount.google.com"
    ));

    private WebView webView;
    private PermissionRequest pendingWebPermissionRequest;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;

    // Native Android MediaProjection screen sharing state
    private MediaProjectionManager projectionManager;
    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private int captureWidth = 720;
    private int captureHeight = 1280;
    private volatile boolean screenSharingActive = false;
    private volatile long lastFrameSentMs = 0L;

    private class BunkerAndroidBridge {
        @JavascriptInterface
        public void startScreenShare() {
            runOnUiThread(() -> {
                if (screenSharingActive) return;
                if (projectionManager == null) {
                    projectionManager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
                }
                if (projectionManager == null) {
                    notifyJsScreenError("unavailable");
                    return;
                }
                try {
                    Intent intent = projectionManager.createScreenCaptureIntent();
                    startActivityForResult(intent, REQ_SCREEN_CAPTURE);
                } catch (Exception e) {
                    notifyJsScreenError("failed");
                }
            });
        }

        @JavascriptInterface
        public void stopScreenShare() {
            runOnUiThread(() -> stopNativeScreenShare(false));
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.parseColor("#0d0f12"));
        window.setNavigationBarColor(Color.parseColor("#0d0f12"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0d0f12"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);

        String baseUa = settings.getUserAgentString();
        String cleanUa = baseUa.replace("; wv", "");
        settings.setUserAgentString(cleanUa + " BunkerAndroid/1.1.2");

        webView.addJavascriptInterface(new BunkerAndroidBridge(), "BunkerAndroid");

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {}
                    return true;
                }
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (IN_APP_HOSTS.contains(host) || (host.endsWith(".google.com") && uri.getPath() != null && uri.getPath().contains("oauth"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        requestMissingStartupPermissions();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(BUNKER_URL);
        }
    }

    private void notifyJsScreenError(String reason) {
        if (webView == null) return;
        String safe = reason.replace("'", "");
        webView.post(() -> webView.evaluateJavascript(
                "window.__bunkerOnNativeScreenError && window.__bunkerOnNativeScreenError('" + safe + "');",
                null
        ));
    }

    private void beginNativeScreenCapture(int resultCode, Intent data) {
        try {
            Intent svc = new Intent(this, ScreenCaptureService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception e) {
            notifyJsScreenError("service_failed");
            return;
        }

        // Wait briefly for ForegroundService promotion (required on Android 14/15 before getMediaProjection)
        new Handler(getMainLooper()).postDelayed(() -> {
            try {
                if (projectionManager == null) {
                    projectionManager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
                }
                mediaProjection = projectionManager.getMediaProjection(resultCode, data);
                if (mediaProjection == null) {
                    stopNativeScreenShare(false);
                    notifyJsScreenError("denied");
                    return;
                }

                DisplayMetrics metrics = getResources().getDisplayMetrics();
                int rawW = Math.max(360, metrics.widthPixels);
                int rawH = Math.max(360, metrics.heightPixels);
                int maxSide = 960;
                float scale = Math.min(1.0f, (float) maxSide / Math.max(rawW, rawH));
                captureWidth = Math.max(320, ((int) (rawW * scale)) & ~1);
                captureHeight = Math.max(320, ((int) (rawH * scale)) & ~1);
                int density = metrics.densityDpi;

                captureThread = new HandlerThread("BunkerScreenCapture");
                captureThread.start();
                captureHandler = new Handler(captureThread.getLooper());

                mediaProjection.registerCallback(new MediaProjection.Callback() {
                    @Override
                    public void onStop() {
                        runOnUiThread(() -> stopNativeScreenShare(true));
                    }
                }, captureHandler);

                imageReader = ImageReader.newInstance(captureWidth, captureHeight, PixelFormat.RGBA_8888, 2);
                screenSharingActive = true;
                lastFrameSentMs = 0L;

                imageReader.setOnImageAvailableListener(reader -> {
                    Image image = null;
                    try {
                        image = reader.acquireLatestImage();
                        if (image == null || !screenSharingActive) return;
                        long now = System.currentTimeMillis();
                        // Cap to ~18 FPS so WebView stays buttery smooth
                        if (now - lastFrameSentMs < 55) return;
                        lastFrameSentMs = now;

                        Image.Plane[] planes = image.getPlanes();
                        if (planes == null || planes.length == 0) return;
                        ByteBuffer buffer = planes[0].getBuffer();
                        int pixelStride = planes[0].getPixelStride();
                        int rowStride = planes[0].getRowStride();
                        int rowPadding = rowStride - pixelStride * captureWidth;

                        Bitmap rawBmp = Bitmap.createBitmap(
                                captureWidth + rowPadding / pixelStride,
                                captureHeight,
                                Bitmap.Config.ARGB_8888
                        );
                        rawBmp.copyPixelsFromBuffer(buffer);
                        Bitmap cropped = rowPadding > 0
                                ? Bitmap.createBitmap(rawBmp, 0, 0, captureWidth, captureHeight)
                                : rawBmp;

                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        cropped.compress(Bitmap.CompressFormat.JPEG, 62, baos);
                        if (cropped != rawBmp) cropped.recycle();
                        rawBmp.recycle();

                        final String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                        final int fw = captureWidth;
                        final int fh = captureHeight;
                        if (webView != null && screenSharingActive) {
                            webView.post(() -> {
                                if (webView != null && screenSharingActive) {
                                    webView.evaluateJavascript(
                                            "window.__bunkerOnNativeScreenFrame && window.__bunkerOnNativeScreenFrame('" + b64 + "'," + fw + "," + fh + ");",
                                            null
                                    );
                                }
                            });
                        }
                    } catch (Exception ignored) {
                    } finally {
                        if (image != null) {
                            try {
                                image.close();
                            } catch (Exception ignored) {}
                        }
                    }
                }, captureHandler);

                virtualDisplay = mediaProjection.createVirtualDisplay(
                        "BunkerScreen",
                        captureWidth,
                        captureHeight,
                        density,
                        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                        imageReader.getSurface(),
                        null,
                        captureHandler
                );

                final int sw = captureWidth;
                final int sh = captureHeight;
                if (webView != null) {
                    webView.post(() -> webView.evaluateJavascript(
                            "window.__bunkerOnNativeScreenStarted && window.__bunkerOnNativeScreenStarted(" + sw + "," + sh + ");",
                            null
                    ));
                }
            } catch (Exception e) {
                stopNativeScreenShare(false);
                notifyJsScreenError("projection_error");
            }
        }, 220);
    }

    private void stopNativeScreenShare(boolean notifyJs) {
        screenSharingActive = false;
        try {
            if (virtualDisplay != null) {
                virtualDisplay.release();
                virtualDisplay = null;
            }
        } catch (Exception ignored) {}
        try {
            if (imageReader != null) {
                imageReader.setOnImageAvailableListener(null, null);
                imageReader.close();
                imageReader = null;
            }
        } catch (Exception ignored) {}
        try {
            if (mediaProjection != null) {
                mediaProjection.stop();
                mediaProjection = null;
            }
        } catch (Exception ignored) {}
        try {
            if (captureThread != null) {
                captureThread.quitSafely();
                captureThread = null;
                captureHandler = null;
            }
        } catch (Exception ignored) {}
        try {
            stopService(new Intent(this, ScreenCaptureService.class));
        } catch (Exception ignored) {}

        if (notifyJs && webView != null) {
            webView.post(() -> webView.evaluateJavascript(
                    "window.__bunkerOnNativeScreenStopped && window.__bunkerOnNativeScreenStopped();",
                    null
            ));
        }
    }

    private void requestMissingStartupPermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        List<String> needed = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= 31 &&
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            requestPermissions(needed.toArray(new String[0]), REQ_MEDIA_PERMISSIONS);
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        String[] resources = request.getResources();
        List<String> neededAndroidPerms = new ArrayList<>();
        for (String res : resources) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                }
            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                        checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    neededAndroidPerms.add(Manifest.permission.CAMERA);
                }
            }
        }
        if (neededAndroidPerms.isEmpty()) {
            request.grant(resources);
        } else {
            if (pendingWebPermissionRequest != null) {
                try {
                    pendingWebPermissionRequest.deny();
                } catch (Exception ignored) {}
            }
            pendingWebPermissionRequest = request;
            requestPermissions(neededAndroidPerms.toArray(new String[0]), REQ_MEDIA_PERMISSIONS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MEDIA_PERMISSIONS && pendingWebPermissionRequest != null) {
            PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            List<String> grantedResources = new ArrayList<>();
            for (String res : req.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) &&
                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(res);
                } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) &&
                        checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    grantedResources.add(res);
                } else if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) &&
                        !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                    grantedResources.add(res);
                }
            }
            if (!grantedResources.isEmpty()) {
                req.grant(grantedResources.toArray(new String[0]));
            } else {
                req.deny();
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        if (requestCode == REQ_SCREEN_CAPTURE) {
            if (resultCode == RESULT_OK && data != null) {
                beginNativeScreenCapture(resultCode, data);
            } else {
                notifyJsScreenError("denied");
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Çıkmak için tekrar geri tuşuna bas", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        stopNativeScreenShare(false);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
