package fr.chambertin.temperatures;

import android.app.*;
import android.app.admin.*;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.os.*;
import android.text.InputType;
import android.text.InputFilter;
import android.util.Base64;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.*;
import android.widget.*;
import java.security.KeyStore;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

public final class MainActivity extends Activity {
    public static final class AdminReceiver extends DeviceAdminReceiver {}
    private static final String URL = "https://appassets.androidplatform.net/tablet/index.html";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PATH = "/tablet/";
    private static final String[] RESTRICTIONS = {
        UserManager.DISALLOW_SAFE_BOOT, UserManager.DISALLOW_FACTORY_RESET,
        UserManager.DISALLOW_ADD_USER, UserManager.DISALLOW_DEBUGGING_FEATURES
    };
    private DevicePolicyManager policy;
    private ComponentName admin;
    private SharedPreferences prefs;
    private WebView web;
    private TabletApiBridge tabletBridge;
    private TextView status;
    private Button adminButton;
    private boolean transition;
    private PhotoCapture photoCapture;
    private final AtomicBoolean passwordBusy = new AtomicBoolean(false);
    private static final String PASSWORD_KEY_ALIAS = "chambertin_kiosk_admin_hmac_v2";
    private final Handler handler = new Handler(Looper.getMainLooper());

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private boolean owner() { return policy.isDeviceOwnerApp(getPackageName()); }
    private boolean locked() {
        return ((ActivityManager)getSystemService(ACTIVITY_SERVICE)).getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_LOCKED;
    }
    private boolean wantsKiosk() { return prefs.getBoolean("kiosk", false); }
    private boolean passwordSet() { return prefs.contains("salt") && prefs.contains("verifier"); }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("admin", MODE_PRIVATE);
        policy = getSystemService(DevicePolicyManager.class);
        admin = new ComponentName(this, AdminReceiver.class);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(16, 25, 35));
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(12), 0, dp(8), 0);
        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(12);
        bar.addView(status, new LinearLayout.LayoutParams(0, dp(42), 1));
        status.setGravity(Gravity.CENTER_VERTICAL);
        adminButton = new Button(this);
        adminButton.setText("Administration");
        bar.addView(adminButton, new LinearLayout.LayoutParams(-2, dp(42)));
        adminButton.setOnClickListener(v -> requestAdmin());
        root.addView(bar);
        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
            root.requestApplyInsets();
        }
        web.setBackgroundColor(Color.rgb(16,25,35));
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        tabletBridge = new TabletApiBridge(handler,web,this);
        web.addJavascriptInterface(tabletBridge,"ChambertinNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, String address) {
                return !approvedPage(Uri.parse(address));
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, String address) {
                return localResource(Uri.parse(address));
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest request) {
                if (!"GET".equals(request.getMethod())) return deniedResource();
                return localResource(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                return !approvedPage(request.getUrl());
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) {
                    status.setText("Connexion indisponible · actualisation automatique");
                    handler.removeCallbacks(reload);
                    handler.postDelayed(reload, 10000);
                }
            }
            @Override public void onReceivedHttpError(WebView w, WebResourceRequest req, WebResourceResponse error) {
                if (req.isForMainFrame() && error.getStatusCode() >= 400) {
                    status.setText("Serveur indisponible · actualisation automatique");
                    handler.removeCallbacks(reload);
                    handler.postDelayed(reload, 10000);
                }
            }
            @Override public void onPageFinished(WebView w, String address) {
                if (approvedPage(Uri.parse(address))) refreshStatus();
            }
        });
        web.setDownloadListener((u,a,b,c,d)->{});
        web.loadUrl(URL);
        refreshStatus();
        if (!passwordSet()) handler.post(() -> {
            if (!isFinishing()) new AlertDialog.Builder(this)
                .setTitle("Première installation")
                .setMessage("Configurez le mot de passe administrateur avant d’utiliser la tablette. Ne laissez pas la première configuration aux utilisateurs de la cantine.")
                .setPositiveButton("Configurer", (d,w)->setupPassword()).setNegativeButton("Plus tard", null).show();
        });
        applyImmersive();
        if(prefs.getLong("remote_end",0)>0&&prefs.getLong("remote_end",0)<=System.currentTimeMillis())finishRemoteMaintenance(this);
        ScreenPower.restore(this);
        handler.post(powerTick);
    }

    private final Runnable powerTick = new Runnable() {
        @Override public void run(){
            if(!isFinishing()&&!isDestroyed()){
                ScreenPower.tick(MainActivity.this);
                handler.postDelayed(this,5000);
            }
        }
    };
    void resetPower(){ScreenPower.clear(this);}
    private final Runnable reload = () -> { if (!isFinishing() && web != null) web.loadUrl(URL); };
    private static WebResourceResponse deniedResource() {
        return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",
            new HashMap<String,String>(),new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse localResource(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) ||
            (uri.getPort()!=-1 && uri.getPort()!=443) || uri.getUserInfo()!=null) return deniedResource();
        String path = uri.getPath();
        if (path == null || !path.startsWith(PATH)) return deniedResource();
        String file = path.substring(PATH.length());
        if (file.isEmpty()) file = "index.html";
        String mime;
        switch (file) {
            case "index.html": mime="text/html"; break;
            case "style.css": mime="text/css"; break;
            case "core.js": case "app.js": mime="application/javascript"; break;
            case "manifest.webmanifest": mime="application/manifest+json"; break;
            case "icon-192.png": case "icon-512.png": mime="image/png"; break;
            case "alarme.mp3": mime="audio/mpeg"; break;
            default: return deniedResource();
        }
        try {
            InputStream data = getAssets().open("tablet/"+file);
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control","no-store");
            headers.put("X-Content-Type-Options","nosniff");
            headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; manifest-src 'self'; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'");
            return new WebResourceResponse(mime,(mime.startsWith("image/")||mime.startsWith("audio/"))?null:"UTF-8",200,"OK",headers,data);
        } catch(Exception e) { return deniedResource(); }
    }

    private static boolean approvedPage(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) || (uri.getPort()!=-1 && uri.getPort()!=443) || uri.getUserInfo()!=null) return false;
        String path = uri.getPath();
        return PATH.equals(path) || (PATH+"index.html").equals(path);
    }

    @Override public void onResume() {
        super.onResume();
        if(!getSystemService(KeyguardManager.class).isDeviceSecure() && wantsKiosk())
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        if (web != null) web.onResume();
        if (wantsKiosk() && owner() && passwordSet() && !locked() && !transition)
            handler.post(this::enableKiosk);
        else refreshStatus();
    }
    @Override public void onPause() { super.onPause(); if(photoCapture!=null)photoCapture.close(); if (web != null) web.onPause(); }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && status != null) { applyImmersive(); refreshStatus(); }
    }
    private void applyImmersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null && locked()) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
            else if (c != null) c.show(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(locked() ? 5894 : 0);
        }
    }
    @Override public void onBackPressed() {
        if (locked()) requestAdmin();
        else super.onBackPressed();
    }
    private static PendingIntent maintenanceAlarm(Context c){
        return PendingIntent.getBroadcast(c,418,new Intent(c,WakeReceiver.class).setAction("fr.chambertin.temperatures.MAINTENANCE_END"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static void finishRemoteMaintenance(Context c){
        SharedPreferences p=c.getSharedPreferences("admin",MODE_PRIVATE);
        long end=p.getLong("remote_end",0);
        if(end<=0||end>System.currentTimeMillis())return;
        if(!p.edit().remove("remote_end").remove("maintenance_token").putBoolean("kiosk",true).commit())return;
        resumeKiosk(c);
    }
    static void resumeKiosk(Context c){
        if(!c.getSystemService(KeyguardManager.class).isDeviceSecure()){
            try{PowerManager.WakeLock wake=c.getSystemService(PowerManager.class).newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK|PowerManager.ACQUIRE_CAUSES_WAKEUP,"Chambertin:MaintenanceEnd");wake.acquire(15000);}catch(Exception ignored){}
        }
        c.startActivity(new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP));
    }
    void remoteMaintenance(String kind,int revision,String token){
        if(!owner()||!passwordSet()||transition||revision<=prefs.getInt("remote_revision",0))return;
        if("lock".equals(kind)){
            prefs.edit().remove("remote_end").remove("maintenance_token").putInt("remote_revision",revision).commit();
            MaintenanceReceiver.cancel(this);
            getSystemService(AlarmManager.class).cancel(maintenanceAlarm(this));
            enableKiosk();return;
        }
        if(!locked())return;
        long end="maintenance30".equals(kind)?System.currentTimeMillis()+30*60000L:0;
        try{
            if(end>0)getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,maintenanceAlarm(this));
            if(!prefs.edit().putLong("remote_end",end).putString("maintenance_token",token).putInt("remote_revision",revision).commit())return;
            transition=true;boolean ok=rollbackPolicy();transition=false;
            if(!ok){prefs.edit().remove("remote_end").remove("maintenance_token").commit();getSystemService(AlarmManager.class).cancel(maintenanceAlarm(this));enableKiosk();}
            else MaintenanceReceiver.schedule(this);
            applyImmersive();refreshStatus();
        }catch(Exception e){transition=false;toast("Maintenance distante impossible");}
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(wantsKiosk()&&owner()&&passwordSet()&&!locked()&&!transition)handler.post(this::enableKiosk);
    }
    void capturePhoto(){
        if(isFinishing()||isDestroyed()||photoCapture!=null)return;
        if(owner()&&checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
            try{policy.setPermissionGrantState(admin,getPackageName(),android.Manifest.permission.CAMERA,DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED);}catch(Exception ignored){}
        }
        if(checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{android.Manifest.permission.CAMERA},601);return;
        }
        photoCapture=new PhotoCapture(this,(jpeg,error)->{
            photoCapture=null;
            if(web!=null&&!isDestroyed())web.evaluateJavascript("if(window.ChambertinPhotoResult)window.ChambertinPhotoResult("+org.json.JSONObject.quote(jpeg)+","+org.json.JSONObject.quote(error)+");",null);
        });
        photoCapture.show();
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==601){
            if(grants.length>0&&grants[0]==android.content.pm.PackageManager.PERMISSION_GRANTED)handler.post(this::capturePhoto);
            else if(web!=null)web.evaluateJavascript("if(window.ChambertinPhotoResult)window.ChambertinPhotoResult('','Autorisation caméra refusée');",null);
        }
    }
    String remoteDeviceMode() { return locked() ? "locked" : owner() ? "maintenance" : "unmanaged"; }
    void applyRemoteDisplay(int brightness,int volume,String orientation) {
        if (isFinishing() || isDestroyed()) return;
        try {
            WindowManager.LayoutParams params=getWindow().getAttributes();
            params.screenBrightness=brightness==0?WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE:brightness/100f;
            getWindow().setAttributes(params);
            int requested="landscape".equals(orientation)?android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE:
                "portrait".equals(orientation)?android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT:android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
            if(getRequestedOrientation()!=requested)setRequestedOrientation(requested);
            if(volume>0) {
                android.media.AudioManager audio=(android.media.AudioManager)getSystemService(AUDIO_SERVICE);
                if(audio!=null){int max=audio.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
                    audio.setStreamVolume(android.media.AudioManager.STREAM_MUSIC,Math.max(1,Math.round(max*volume/100f)),0);}
            }
        } catch(Exception e) { android.util.Log.w("ChambertinKiosk","Display preference unavailable: "+e.getClass().getSimpleName()); }
    }
    private void refreshStatus() {
        status.setText(locked() ? "Kiosque verrouillé" : owner() ? "Maintenance · kiosque non verrouillé" : "Non verrouillé · configuration Android requise");
        status.setTextColor(locked() ? Color.rgb(120,214,203) : Color.rgb(255,193,113));
    }
    private EditText passwordField(String hint) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setSingleLine(true);
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(128)});
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setImeOptions(EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN);
        if(Build.VERSION.SDK_INT>=26) field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        return field;
    }
    private LinearLayout form(EditText... fields) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24),dp(10),dp(24),0);
        for(EditText f:fields) box.addView(f);
        return box;
    }
    private SecretKey passwordKey(boolean create) throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        java.security.Key key=ks.getKey(PASSWORD_KEY_ALIAS,null);
        if(key instanceof SecretKey) return (SecretKey)key;
        if(!create || ks.containsAlias(PASSWORD_KEY_ALIAS))
            throw new GeneralSecurityException("Clé locale indisponible");
        KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256,"AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(PASSWORD_KEY_ALIAS,
            KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
            .setKeySize(256).setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(false).build());
        return g.generateKey();
    }
    private boolean storePassword(byte[] salt,byte[] verifier) {
        return prefs.edit().putString("salt",Base64.encodeToString(salt,Base64.NO_WRAP))
            .putString("verifier",Base64.encodeToString(verifier,Base64.NO_WRAP))
            .putString("kdf",PasswordKdf.MODE).putInt("iterations",PasswordKdf.ROUNDS)
            .remove("attempts").remove("blockedUntil").commit();
    }
    private void hideKeyboard(EditText field) {
        InputMethodManager imm=(InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);
        if(imm!=null) imm.hideSoftInputFromWindow(field.getWindowToken(),0);
    }
    private void beginPasswordWork(AlertDialog d, EditText field, String message) {
        hideKeyboard(field);
        d.setMessage(message);
        d.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        field.setEnabled(false);
    }
    private void restorePasswordDialog(AlertDialog d, EditText field, String message) {
        if(!d.isShowing() || isFinishing() || isDestroyed()) return;
        d.setMessage(message);
        d.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
        field.setEnabled(true);
    }
    private boolean passwordTaskAvailable() {
        if(!passwordBusy.get()) return true;
        toast("Un calcul est en cours. Patientez quelques instants.");
        return false;
    }
    private void setupPassword() {
        if(passwordSet() || !passwordTaskAvailable()) return;
        EditText first=passwordField("Mot de passe (10 caractères minimum)");
        EditText confirm=passwordField("Confirmer le mot de passe");
        AtomicBoolean dismissed=new AtomicBoolean(false);
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Créer le mot de passe administrateur")
            .setMessage("Choisissez au moins 10 caractères.")
            .setView(form(first,confirm)).setNegativeButton("Annuler",null).setPositiveButton("Enregistrer",null).create();
        d.setOnDismissListener(x->dismissed.set(true));
        d.setOnShowListener(x->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            char[] pass=first.getText().toString().toCharArray();
            char[] confirmation=confirm.getText().toString().toCharArray();
            boolean same=Arrays.equals(pass,confirmation);
            Arrays.fill(confirmation,'\0');
            if(pass.length<10 || pass.length>128 || !same) {
                Arrays.fill(pass,'\0');
                confirm.setError("10 à 128 caractères identiques");return;
            }
            if(!passwordBusy.compareAndSet(false,true)){Arrays.fill(pass,'\0');return;}
            first.setText("");confirm.setText("");
            beginPasswordWork(d,first,"Enregistrement sécurisé en cours… Vous pouvez annuler.");
            confirm.setEnabled(false);
            new Thread(()->{
                byte[] hash=null;
                boolean saved=false;
                try {
                    byte[] salt=new byte[32];new SecureRandom().nextBytes(salt);
                    hash=PasswordKdf.local(pass,salt,passwordKey(true),PasswordKdf.ROUNDS);
                    if(!dismissed.get()) saved=storePassword(salt,hash);
                } catch(Exception e) {
                    android.util.Log.w("ChambertinKiosk","Password setup failed: "+e.getClass().getSimpleName());
                } finally {
                    Arrays.fill(pass,'\0');if(hash!=null) Arrays.fill(hash,(byte)0);
                    final boolean success=saved;
                    runOnUiThread(()->{
                        passwordBusy.set(false);
                        if(!d.isShowing()||isFinishing()||isDestroyed()) return;
                        if(success){d.dismiss();adminMenu();return;}
                        restorePasswordDialog(d,first,"Enregistrement impossible. Réessayez ou contactez l’administrateur.");
                        confirm.setEnabled(true);
                    });
                }
            },"kiosk-password-setup").start();
        }));
        d.show();
    }
    private void requestAdmin() {
        if(transition || !passwordTaskAvailable()) return;
        if(!passwordSet()){setupPassword();return;}
        long wait=prefs.getLong("blockedUntil",0)-System.currentTimeMillis();
        if(wait>0){toast("Nouvel essai dans "+((wait+999)/1000)+" s");return;}
        EditText field=passwordField("Mot de passe administrateur");
        AtomicBoolean dismissed=new AtomicBoolean(false);
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Accès administrateur")
            .setMessage("Saisissez le mot de passe de cette tablette.")
            .setView(form(field)).setNegativeButton("Annuler",null).setPositiveButton("Valider",null).create();
        d.setOnDismissListener(x->dismissed.set(true));
        d.setOnShowListener(x->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            if(prefs.getLong("blockedUntil",0)>System.currentTimeMillis()){d.dismiss();return;}
            if(!passwordBusy.compareAndSet(false,true)) return;
            char[] pass=field.getText().toString().toCharArray();
            field.setText("");
            String mode=prefs.getString("kdf","PBKDF2WithHmacSHA256");
            beginPasswordWork(d,field,PasswordKdf.MODE.equals(mode)?
                "Vérification en cours… Vous pouvez annuler.":
                "Vérification de l’ancien mot de passe. Cette étape peut être longue une seule fois. Vous pouvez annuler.");
            new Thread(()->{
                byte[] actual=null,expected=null,newHash=null;
                boolean ok=false,failed=false,blocked=false;
                try {
                    byte[] salt=Base64.decode(prefs.getString("salt",""),Base64.NO_WRAP);
                    expected=Base64.decode(prefs.getString("verifier",""),Base64.NO_WRAP);
                    int rounds=prefs.getInt("iterations",210000);
                    actual=PasswordKdf.MODE.equals(mode)?
                        PasswordKdf.local(pass,salt,passwordKey(false),rounds):
                        PasswordKdf.legacy(pass,salt,mode,rounds);
                    ok=PasswordKdf.matches(actual,expected);
                    if(ok) {
                        if(!dismissed.get() && !PasswordKdf.MODE.equals(mode)) {
                            try {
                                byte[] newSalt=new byte[32];new SecureRandom().nextBytes(newSalt);
                                newHash=PasswordKdf.local(pass,newSalt,passwordKey(true),PasswordKdf.ROUNDS);
                                if(!dismissed.get()) storePassword(newSalt,newHash);
                            } catch(Exception e) {
                                android.util.Log.w("ChambertinKiosk","Password migration deferred: "+e.getClass().getSimpleName());
                            }
                        }
                        prefs.edit().remove("attempts").remove("blockedUntil").commit();
                    } else {
                        int attempts=prefs.getInt("attempts",0)+1;
                        blocked=attempts>=5;
                        if(blocked) prefs.edit().putInt("attempts",0).putLong("blockedUntil",System.currentTimeMillis()+60000).commit();
                        else prefs.edit().putInt("attempts",attempts).commit();
                    }
                } catch(Exception e) {
                    failed=true;
                    android.util.Log.w("ChambertinKiosk","Password verification failed: "+e.getClass().getSimpleName());
                } finally {
                    Arrays.fill(pass,'\0');
                    if(actual!=null) Arrays.fill(actual,(byte)0);
                    if(expected!=null) Arrays.fill(expected,(byte)0);
                    if(newHash!=null) Arrays.fill(newHash,(byte)0);
                    final boolean accepted=ok, error=failed, rateLimited=blocked;
                    runOnUiThread(()->{
                        passwordBusy.set(false);
                        if(!d.isShowing()||isFinishing()||isDestroyed()) return;
                        if(error){restorePasswordDialog(d,field,"Vérification impossible. Contactez l’administrateur.");return;}
                        if(accepted){d.dismiss();adminMenu();return;}
                        if(rateLimited){d.dismiss();toast("Trop d’essais · attente 60 secondes");return;}
                        restorePasswordDialog(d,field,"Mot de passe incorrect.");
                        field.setError("Mot de passe incorrect");
                    });
                }
            },"kiosk-password-check").start();
        }));
        d.show();
    }
    private void adminMenu() {
        if (locked() || wantsKiosk()) {
            new AlertDialog.Builder(this).setTitle("Administration")
                .setItems(new String[]{"Quitter le kiosque (maintenance)","Actualiser les températures"},(d,i)->{ if(i==0) disableKiosk(); else web.reload(); })
                .setNegativeButton("Fermer",null).show();
        } else if (owner()) {
            new AlertDialog.Builder(this).setTitle("Administration")
                .setItems(new String[]{"Activer le verrouillage kiosque","Actualiser les températures","Quitter l’application"},(d,i)->{
                    if(i==0) new AlertDialog.Builder(this).setTitle("Activer le kiosque ?").setMessage("Les boutons système et les autres applications seront bloqués. Conservez votre mot de passe administrateur.").setNegativeButton("Annuler",null).setPositiveButton("Verrouiller",(a,b)->enableKiosk()).show();
                    else if(i==1) web.reload(); else finishAndRemoveTask();
                }).setNegativeButton("Fermer",null).show();
        } else {
            new AlertDialog.Builder(this).setTitle("Configuration de la tablette")
                .setMessage("Le mode sécurisé nécessite une tablette gérée par Android Enterprise (Device Owner). Installez et configurez le mode dédié depuis le PC avec USB avant de verrouiller.")
                .setPositiveButton("Actualiser",(d,i)->web.reload()).setNeutralButton("Quitter",(d,i)->finishAndRemoveTask()).setNegativeButton("Fermer",null).show();
        }
    }
    private void enableKiosk() {
        prefs.edit().remove("remote_end").remove("maintenance_token").apply();
        MaintenanceReceiver.cancel(this);
        getSystemService(AlarmManager.class).cancel(maintenanceAlarm(this));
        if(transition || !owner() || !passwordSet()) { refreshStatus(); return; }
        transition=true;
        try {
            policy.setLockTaskPackages(admin,new String[]{getPackageName()});
            if(Build.VERSION.SDK_INT>=28) policy.setLockTaskFeatures(admin,DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
            IntentFilter home=new IntentFilter(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME); home.addCategory(Intent.CATEGORY_DEFAULT);
            policy.addPersistentPreferredActivity(admin,home,new ComponentName(this,MainActivity.class));
            if(!prefs.edit().putBoolean("kiosk",true).commit()) throw new IllegalStateException("Échec de sauvegarde");
            if(!policy.isLockTaskPermitted(getPackageName())) throw new IllegalStateException("App non autorisée");
            if(!locked()) startLockTask();
            confirmLock(0);
        } catch(Exception e) { lockFailed(); }
    }
    private void confirmLock(int attempt) {
        if(!locked()) {
            if(attempt<8) { handler.postDelayed(()->confirmLock(attempt+1),250); return; }
            lockFailed(); return;
        }
        try {
            for(String restriction:RESTRICTIONS) policy.addUserRestriction(admin,restriction);
        } catch(Exception e) { lockFailed(); return; }
        transition=false; applyImmersive(); refreshStatus();
        if(!getSystemService(KeyguardManager.class).isDeviceSecure())getWindow().addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
    }
    private void lockFailed() {
        rollbackPolicy();
        transition=false; applyImmersive(); refreshStatus();
        toast("Verrouillage impossible. Vérifiez la configuration Android.");
    }
    private boolean rollbackPolicy() {
        boolean ok=prefs.edit().putBoolean("kiosk",false).commit();
        ScreenPower.maintenance(this);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        try { if(locked()) stopLockTask(); } catch(Exception e){ok=false;}
        if(owner()) {
            for(String restriction:RESTRICTIONS) try { policy.clearUserRestriction(admin,restriction); } catch(Exception e){ok=false;}
            try { policy.clearPackagePersistentPreferredActivities(admin,getPackageName()); } catch(Exception e){ok=false;}
            try { policy.setLockTaskPackages(admin,new String[0]); } catch(Exception e){ok=false;}
        }
        return ok&&!locked();
    }
    private void disableKiosk() {
        transition=true;
        boolean ok=rollbackPolicy();
        transition=false;
        applyImmersive(); refreshStatus();
        if(ok) { toast("Maintenance autorisée"); finishAndRemoveTask(); }
        else toast("Maintenance incomplète. Réessayez depuis Administration.");
    }
    private void toast(String text){Toast.makeText(this,text,Toast.LENGTH_LONG).show();}
    @Override public void onDestroy() { if(photoCapture!=null)photoCapture.close(); if(tabletBridge!=null){tabletBridge.close();tabletBridge=null;} handler.removeCallbacksAndMessages(null); if(web!=null){web.removeJavascriptInterface("ChambertinNative");web.stopLoading();web.destroy();web=null;} super.onDestroy(); }
}
