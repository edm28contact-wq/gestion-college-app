package fr.chambertin.temperatures;

import android.app.*;
import android.content.*;
import android.util.Log;
import org.json.JSONObject;
import java.net.URL;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import javax.net.ssl.HttpsURLConnection;

public final class MaintenanceReceiver extends BroadcastReceiver {
    private static final String ACTION="fr.chambertin.temperatures.MAINTENANCE_POLL";
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("admin",Context.MODE_PRIVATE);}
    private static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,419,new Intent(c,MaintenanceReceiver.class).setAction(ACTION),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static void cancel(Context c){c.getSystemService(AlarmManager.class).cancel(alarm(c));}
    static void schedule(Context c){
        if(prefs(c).getBoolean("kiosk",false)||!prefs(c).contains("maintenance_token"))return;
        try{c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,System.currentTimeMillis()+60000,alarm(c));}catch(Exception e){Log.w("ChambertinKiosk","Maintenance poll unavailable");}
    }
    private static void relock(Context c,String token,int revision){
        SharedPreferences p=prefs(c);
        if(!token.equals(p.getString("maintenance_token",""))||p.getBoolean("kiosk",false))return;
        if(!p.edit().remove("maintenance_token").remove("remote_end").putInt("remote_revision",revision).putBoolean("kiosk",true).commit())return;
        cancel(c);
        try{c.startActivity(new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP));}catch(Exception e){Log.w("ChambertinKiosk","Open app to resume kiosk");}
    }
    @Override public void onReceive(Context context,Intent intent){
        if(!ACTION.equals(intent.getAction())&&!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()))return;
        Context c=context.getApplicationContext();SharedPreferences p=prefs(c);
        final String token=p.getString("maintenance_token","");
        if(!token.matches("[a-f0-9]{64}")||p.getBoolean("kiosk",false))return;
        long ends=p.getLong("remote_end",0);
        if(ends>0&&ends<=System.currentTimeMillis()){relock(c,token,p.getInt("remote_revision",0));return;}
        schedule(c);
        final PendingResult pending=goAsync();
        new Thread(()->{
            HttpsURLConnection conn=null;
            try{
                conn=(HttpsURLConnection)new URL("https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api?action=tablet-maintenance").openConnection();
                conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(4000);conn.setReadTimeout(4000);
                conn.setRequestProperty("x-admin-session",token);
                int status=conn.getResponseCode();
                if(status==401){relock(c,token,p.getInt("remote_revision",0));return;}
                if(status!=200)return;
                try(InputStream in=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    byte[] buf=new byte[1024];int n;while((n=in.read(buf))!=-1){if(out.size()+n>4096)return;out.write(buf,0,n);}
                    JSONObject command=new JSONObject(out.toString("UTF-8")).optJSONObject("command");
                    if(command!=null&&"lock".equals(command.optString("kind"))&&command.optInt("revision")>p.getInt("remote_revision",0))relock(c,token,command.getInt("revision"));
                }
            }catch(Exception e){Log.w("ChambertinKiosk","Maintenance poll pending");}finally{if(conn!=null)conn.disconnect();pending.finish();}
        },"ChambertinMaintenance").start();
    }
}
