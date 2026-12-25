package fr.chambertin.temperatures;

import android.os.Handler;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.net.UnknownHostException;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;

public final class TabletApiBridge {
    private static final String API = "https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api?action=";
    private static final int MAX_RESPONSE = 1024 * 1024;
    private final ExecutorService workers = Executors.newFixedThreadPool(3);
    private final Handler handler;
    private final WebView web;
    private final MainActivity activity;
    private volatile boolean closed;

    TabletApiBridge(Handler handler, WebView web, MainActivity activity) {
        this.handler = handler;
        this.web = web;
        this.activity = activity;
    }

    @JavascriptInterface public String appVersion(){return "1.8";}
    @JavascriptInterface public boolean maintenance(String kind,long until,int revision,String token){
        if(closed||token==null||!token.matches("[a-f0-9]{64}")||revision<1||!("maintenance30".equals(kind)||"maintenance".equals(kind)||"lock".equals(kind)))return false;
        if(until<System.currentTimeMillis()||until>System.currentTimeMillis()+60000)return false;
        handler.post(()->{if(!closed)activity.remoteMaintenance(kind,revision,token);});return true;
    }
    @JavascriptInterface public void capturePhoto(){if(!closed)handler.post(()->{if(!closed)activity.capturePhoto();});}
    @JavascriptInterface public String deviceMode() {
        if (closed) return "unknown";
        try { return activity.remoteDeviceMode(); } catch(Exception e) { return "unknown"; }
    }

    @JavascriptInterface public String powerStatus() {
        if(closed)return "-1:on";
        try{return ScreenPower.report(activity);}catch(Exception e){return "-1:blocked";}
    }
    @JavascriptInterface public boolean applyPower(String raw) {
        if(closed)return false;
        return ScreenPower.save(activity,raw);
    }
    @JavascriptInterface public void clearPower() {
        if(!closed)handler.post(()->{if(!closed)activity.resetPower();});
    }
    @JavascriptInterface public boolean applyDisplay(int brightness, int volume, String orientation) {
        if (closed || (brightness!=0 && (brightness<20 || brightness>100)) ||
            (volume!=0 && (volume<10 || volume>100)) || !("auto".equals(orientation)||"portrait".equals(orientation)||"landscape".equals(orientation))) return false;
        handler.post(() -> { if (!closed) activity.applyRemoteDisplay(brightness,volume,orientation); });
        return true;
    }

    @JavascriptInterface public void request(String id, String action, String body, String token) {
        if (closed || id == null || !id.matches("[0-9]{1,20}-[0-9]{1,12}")) return;
        try {
            TabletApiPolicy.validate(action, body, token);
        } catch (IllegalArgumentException ex) {
            deliver(id, 400, err("Requête tablette invalide"));
            return;
        }
        try {
            workers.execute(() -> exchange(id, action, body, token));
        } catch (RuntimeException ex) {
            if (!closed) deliver(id, 503, err("Service tablette indisponible"));
        }
    }

    private void exchange(String id, String action, String body, String token) {
        HttpsURLConnection connection = null;
        try {
            boolean pair = "tablet-pair".equals(action);
            boolean post=pair||"login".equals(action)||"task-check".equals(action);
            connection = (HttpsURLConnection) new URL(API + action + (("tablet-history".equals(action) || "tablet-state".equals(action)) && body!=null && !body.isEmpty() ? "&" + body : "")).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout("tablet-govee".equals(action) ? 25000 : 12000);
            connection.setRequestMethod(post ? "POST" : "GET");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            if (post) {
                // The native API accepts only a normalized one-use code.
                JSONObject json = new JSONObject(body);
                if(!pair&&!token.isEmpty())connection.setRequestProperty("x-admin-session",token);
                byte[] payload = json.toString().getBytes(StandardCharsets.UTF_8);
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(payload.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(payload); }
            } else {
                connection.setRequestProperty("x-admin-session", token);
            }
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                deliver(id, 502, err("Redirection du serveur refusée"));
                return;
            }
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) {
                deliver(id, status, err("Réponse serveur indisponible"));
                return;
            }
            try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (out.size() + n > MAX_RESPONSE) throw new IllegalStateException("Response limit");
                    out.write(buffer,0,n);
                }
                deliver(id, status, out.toString("UTF-8"));
            }
        } catch (UnknownHostException e) {
            deliver(id, 503, err("DNS : serveur de températures inaccessible"));
        } catch (SSLException e) {
            deliver(id, 503, err("Connexion HTTPS au serveur impossible"));
        } catch (SocketTimeoutException e) {
            deliver(id, 503, err("Le serveur de températures ne répond pas"));
        } catch (Exception e) {
            deliver(id, 503, err("Connexion au serveur de températures indisponible"));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String err(String message) {
        return "{\"error\":" + JSONObject.quote(message) + "}";
    }

    private static String jsString(String value) {
        return JSONObject.quote(value).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private void deliver(String id, int status, String body) {
        handler.post(() -> {
            if (!closed) web.evaluateJavascript(
                "if(window.ChambertinNativeResult)window.ChambertinNativeResult(" +
                jsString(id) + "," + status + "," + jsString(body) + ");", null);
        });
    }

    void close() {
        closed = true;
        workers.shutdownNow();
    }
}
