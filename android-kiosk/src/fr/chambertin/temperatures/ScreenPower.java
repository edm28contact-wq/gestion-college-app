package fr.chambertin.temperatures;

import android.app.*;
import android.app.admin.DevicePolicyManager;
import android.content.*;
import android.os.*;
import org.json.*;

final class ScreenPower {
    private static final String STORE="chambertin_power_v1";
    private static final String CONFIG="config";
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences(STORE,Context.MODE_PRIVATE);}
    private static PowerPlan parse(String raw)throws JSONException{
        if(raw==null||raw.length()>8192)throw new JSONException("Invalid configuration");
        JSONObject j=new JSONObject(raw);JSONArray a=j.getJSONArray("schedule");
        if(a.length()>7)throw new JSONException("Invalid schedule");
        int[][] slots=new int[a.length()][3];
        for(int i=0;i<a.length();i++){
            JSONObject s=a.getJSONObject(i);
            slots[i]=new int[]{s.getInt("day"),s.getInt("start"),s.getInt("end")};
        }
        JSONObject calendar=j.optJSONObject("calendar");
        if(calendar!=null){
            JSONArray days=calendar.getJSONArray("windows");
            if(days.length()>120)throw new JSONException("Invalid calendar");
            long[][] windows=new long[days.length()][2];
            for(int i=0;i<days.length();i++){JSONArray day=days.getJSONArray(i);if(day.length()!=2)throw new JSONException("Invalid window");windows[i]=new long[]{day.getLong(0),day.getLong(1)};}
            return new PowerPlan(j.getString("mode"),j.getInt("revision"),j.getLong("until"),slots,calendar.getLong("valid_until"),windows);
        }
        return new PowerPlan(j.getString("mode"),j.getInt("revision"),j.getLong("until"),slots);
    }
    private static PowerPlan plan(Context c){
        try{return parse(prefs(c).getString(CONFIG,null));}catch(Exception e){return null;}
    }
    private static PendingIntent alarm(Context c){
        return PendingIntent.getBroadcast(c,417,new Intent(c,WakeReceiver.class).setAction("fr.chambertin.temperatures.SCHEDULE_WAKE"),
            PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private static boolean kiosk(Context c){
        SharedPreferences admin=c.getSharedPreferences("admin",Context.MODE_PRIVATE);
        return admin.getBoolean("kiosk",false)&&admin.contains("salt")&&admin.contains("verifier")&&
            c.getSystemService(DevicePolicyManager.class).isDeviceOwnerApp(c.getPackageName());
    }
    private static boolean locked(Context c){
        return c.getSystemService(ActivityManager.class).getLockTaskModeState()==ActivityManager.LOCK_TASK_MODE_LOCKED;
    }
    private static boolean secure(Context c){return c.getSystemService(KeyguardManager.class).isDeviceSecure();}
    private static boolean interactive(Context c){return c.getSystemService(PowerManager.class).isInteractive();}
    private static void cancel(Context c){c.getSystemService(AlarmManager.class).cancel(alarm(c));}
    private static boolean scheduleWake(Context c,long time){
        if(time<=System.currentTimeMillis())return false;
        try{
            AlarmManager manager=c.getSystemService(AlarmManager.class);
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time,alarm(c));
            return true;
        }catch(RuntimeException e){return false;}
    }
    static synchronized boolean save(Context c,String raw){
        try{
            PowerPlan next=parse(raw),previous=plan(c);
            if(previous!=null&&next.revision==previous.revision){
                if(raw.equals(prefs(c).getString(CONFIG,"")))return true;
                if(!"staff".equals(previous.mode)||!"staff".equals(next.mode))return false;
            }
            if(previous!=null&&next.revision<previous.revision)return false;
            if(next.until>System.currentTimeMillis()+3*60*60*1000L)return false;
            // Keep the previous wake alarm until a replacement is safely scheduled.
            return prefs(c).edit().putString(CONFIG,raw).remove("action").remove("error").putLong("changed",System.currentTimeMillis()).commit();
        }catch(Exception e){return false;}
    }
    static synchronized void clear(Context c){
        cancel(c);prefs(c).edit().clear().commit();
    }
    static synchronized void maintenance(Context c){
        cancel(c);prefs(c).edit().remove("action").remove("error").apply();
    }
    static String report(Context c){
        PowerPlan p=plan(c);String error=prefs(c).getString("error","");
        String status=!error.isEmpty()?"blocked":interactive(c)?"on":"off";
        return (p==null?-1:p.revision)+":"+status;
    }
    static synchronized void restore(Context c){
        PowerPlan p=plan(c);long now=System.currentTimeMillis();
        if(p!=null&&kiosk(c)&&!secure(c)&&!p.isOn(now)){
            if(!scheduleWake(c,p.nextOpening(now)))prefs(c).edit().putString("error","alarm").apply();
        }
    }
    static synchronized void tick(Context c){
        PowerPlan p=plan(c);SharedPreferences s=prefs(c);
        if(p==null)return;
        long now=System.currentTimeMillis();
        if(!kiosk(c)){maintenance(c);return;}
        if(!locked(c))return;
        boolean on=p.isOn(now);
        String action=p.revision+":"+(on?"on":"off");
        if(action.equals(s.getString("action","")))return;
        if(on){
            if(!interactive(c))wake(c);
            cancel(c);s.edit().putString("action",action).remove("error").apply();return;
        }
        if(secure(c)){
            cancel(c);s.edit().putString("error","secure").putString("action",action).apply();return;
        }
        // Give the connected tablet time to acknowledge the new configuration and keep
        // a real local wake alarm installed BEFORE locking the display.
        if(now-s.getLong("changed",0)<12000)return;
        long wake=p.nextOpening(now);
        if(!scheduleWake(c,wake)){
            s.edit().putString("error","alarm").putString("action",action).apply();return;
        }
        try{
            if(!s.edit().putString("action",action).remove("error").commit())return;
            if(interactive(c))c.getSystemService(DevicePolicyManager.class).lockNow();
        }catch(RuntimeException e){
            s.edit().putString("error","lock").apply();
        }
    }
    static synchronized void wake(Context c){
        PowerPlan p=plan(c);
        if(p==null||!kiosk(c)||secure(c))return;
        long now=System.currentTimeMillis();
        if(!p.isOn(now)){
            scheduleWake(c,p.nextOpening(now));return;
        }
        // The alarm is explicit and private; never bypass a secure Android lock screen.
        prefs(c).edit().putString("action",p.revision+":on").remove("error").apply();
        try{
            PowerManager pm=c.getSystemService(PowerManager.class);
            PowerManager.WakeLock wake=pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK|PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "Chambertin:ScheduledScreenWake");
            wake.acquire(15000);
            Intent i=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            c.startActivity(i);
        }catch(RuntimeException e){prefs(c).edit().putString("error","wake").apply();}
    }
}
