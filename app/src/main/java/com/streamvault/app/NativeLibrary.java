package com.streamvault.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.channels.FileChannel;
import java.util.HashMap;
import java.util.Map;

/**
 * Bridge between the web player and the phone's video library (MediaStore).
 *
 * JavaScript side: window.Android.hasPermission(), requestPermission(), scanVideos().
 * Video bytes: served to the page at https://appassets.androidplatform.net/media/{id},
 * with HTTP Range support so seeking works.
 */
public class NativeLibrary {

    public static final String MEDIA_PREFIX = "/media/";
    public static final int REQ_PERMISSION = 2001;
    private static final String TAG = "AustinnNative";

    private final MainActivity activity;

    public NativeLibrary(MainActivity activity) {
        this.activity = activity;
    }

    private static String permissionName() {
        return Build.VERSION.SDK_INT >= 33
                ? Manifest.permission.READ_MEDIA_VIDEO
                : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    @JavascriptInterface
    public boolean hasPermission() {
        return activity.checkSelfPermission(permissionName()) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestPermission() {
        activity.runOnUiThread(() ->
                activity.requestPermissions(new String[]{permissionName()}, REQ_PERMISSION));
    }

    /** Returns a JSON array of the phone's videos. Called from a background thread. */
    @JavascriptInterface
    public String scanVideos() {
        JSONArray out = new JSONArray();
        if (!hasPermission()) return out.toString();

        String[] projection = {
                MediaStore.Video.Media._ID,
                MediaStore.Video.Media.DISPLAY_NAME,
                MediaStore.Video.Media.SIZE,
                MediaStore.Video.Media.MIME_TYPE,
                MediaStore.Video.Media.DURATION,
                MediaStore.Video.Media.WIDTH,
                MediaStore.Video.Media.HEIGHT,
                MediaStore.Video.Media.BUCKET_DISPLAY_NAME,
        };
        try (Cursor c = activity.getContentResolver().query(
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                projection, null, null,
                MediaStore.Video.Media.DATE_ADDED + " DESC")) {
            if (c == null) return out.toString();
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("nativeId", String.valueOf(c.getLong(0)));
                o.put("name", c.getString(1) == null ? "video" : c.getString(1));
                o.put("size", c.getLong(2));
                o.put("mime", c.getString(3) == null ? "video/mp4" : c.getString(3));
                o.put("duration", c.getLong(4) / 1000.0);   // ms -> seconds
                o.put("width", c.getInt(5));
                o.put("height", c.getInt(6));
                o.put("folder", c.getString(7) == null ? "" : c.getString(7));
                out.put(o);
            }
        } catch (Exception e) {
            Log.e(TAG, "scanVideos failed", e);
        }
        return out.toString();
    }

    /** Serves one video. Supports Range requests so the player can seek. */
    public WebResourceResponse serve(WebResourceRequest request) {
        String path = request.getUrl().getPath();
        String id = path == null ? "" : path.substring(MEDIA_PREFIX.length());
        if (!hasPermission()) return simple(403, "Forbidden");

        try {
            long mediaId = Long.parseLong(id);
            Uri uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, mediaId);
            ContentResolver cr = activity.getContentResolver();
            String mime = cr.getType(uri);
            if (mime == null) mime = "video/mp4";

            ParcelFileDescriptor pfd = cr.openFileDescriptor(uri, "r");
            if (pfd == null) return simple(404, "Not Found");
            FileInputStream fis = new FileInputStream(pfd.getFileDescriptor());
            FileChannel channel = fis.getChannel();
            long total = channel.size();

            long start = 0;
            long end = total - 1;
            int status = 200;
            String range = request.getRequestHeaders().get("Range");
            if (range != null && range.startsWith("bytes=")) {
                String[] parts = range.substring(6).split("-", 2);
                try {
                    start = Long.parseLong(parts[0].trim());
                    if (parts.length > 1 && !parts[1].trim().isEmpty()) {
                        end = Math.min(Long.parseLong(parts[1].trim()), total - 1);
                    }
                } catch (NumberFormatException ignored) {
                    start = 0;
                }
                if (start >= total || start > end) {
                    fis.close();
                    pfd.close();
                    Map<String, String> h = new HashMap<>();
                    h.put("Content-Range", "bytes */" + total);
                    return new WebResourceResponse(mime, null, 416, "Range Not Satisfiable", h,
                            new ByteArrayInputStream(new byte[0]));
                }
                status = 206;
            }

            long length = end - start + 1;
            channel.position(start);

            Map<String, String> headers = new HashMap<>();
            headers.put("Accept-Ranges", "bytes");
            headers.put("Content-Length", String.valueOf(length));
            if (status == 206) {
                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
            }
            InputStream body = new Bounded(fis, pfd, length);
            return new WebResourceResponse(mime, null, status,
                    status == 206 ? "Partial Content" : "OK", headers, body);
        } catch (Exception e) {
            Log.e(TAG, "serve failed for " + id, e);
            return simple(404, "Not Found");
        }
    }

    private static WebResourceResponse simple(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason,
                new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    /** Stream that stops after {@code remaining} bytes and closes the file on close(). */
    private static class Bounded extends InputStream {
        private final InputStream in;
        private final ParcelFileDescriptor pfd;
        private long remaining;

        Bounded(InputStream in, ParcelFileDescriptor pfd, long length) {
            this.in = in;
            this.pfd = pfd;
            this.remaining = length;
        }

        @Override
        public int read() throws java.io.IOException {
            if (remaining <= 0) return -1;
            int b = in.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws java.io.IOException {
            if (remaining <= 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, remaining));
            if (n > 0) remaining -= n;
            return n;
        }

        @Override
        public void close() throws java.io.IOException {
            try {
                in.close();
            } finally {
                pfd.close();
            }
        }
    }
}
