package fr.chambertin.temperatures;

import java.util.Calendar;
import java.util.TimeZone;

final class PowerPlan {
    final String mode;
    final int revision;
    final long until;
    final int[][] slots;
    final long validUntil;
    final long[][] windows;
    private static final TimeZone PARIS=TimeZone.getTimeZone("Europe/Paris");

    PowerPlan(String mode,int revision,long until,int[][] slots) {
        this(mode,revision,until,slots,0,null);
    }
    PowerPlan(String mode,int revision,long until,int[][] slots,long validUntil,long[][] windows) {
        if(windows!=null&&(!"staff".equals(mode)||validUntil<=0||windows.length>120))throw new IllegalArgumentException();
        this.validUntil=validUntil;this.windows=windows;
        if(windows!=null){long previous=0;for(long[] w:windows){if(w.length!=2||w[0]<previous||w[0]>=w[1]||w[1]>validUntil)throw new IllegalArgumentException();previous=w[1];}}
        if(!("on".equals(mode)||"schedule".equals(mode)||"staff".equals(mode)||"standby".equals(mode))||revision<0||slots.length>7||
           ("schedule".equals(mode)&&slots.length==0)||("standby".equals(mode)?until<=0:until!=0))
            throw new IllegalArgumentException();
        boolean[] days=new boolean[7];
        this.slots=new int[slots.length][3];
        for(int i=0;i<slots.length;i++){
            int[] s=slots[i];
            if(s.length!=3||s[0]<0||s[0]>6||days[s[0]]||s[1]<0||s[2]>1440||s[1]>=s[2])throw new IllegalArgumentException();
            days[s[0]]=true;this.slots[i]=s.clone();
        }
        this.mode=mode;this.revision=revision;this.until=until;
    }
    private static Calendar day(long now,int offset){
        Calendar c=Calendar.getInstance(PARIS);c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY,0);c.set(Calendar.MINUTE,0);c.set(Calendar.SECOND,0);c.set(Calendar.MILLISECOND,0);
        c.add(Calendar.DATE,offset);return c;
    }
    private static int weekday(Calendar c){return (c.get(Calendar.DAY_OF_WEEK)+5)%7;}
    private static long at(Calendar day,int minute){
        Calendar c=(Calendar)day.clone();c.set(Calendar.HOUR_OF_DAY,minute/60);c.set(Calendar.MINUTE,minute%60);
        return c.getTimeInMillis();
    }
    boolean isOn(long now){
        if(windows!=null){
            if(now>=validUntil)return true;
            for(long[] w:windows)if(now>=w[0]&&now<w[1])return true;
            return false;
        }
        if("on".equals(mode)||("staff".equals(mode)&&slots.length==0))return true;
        if("standby".equals(mode))return now>=until;
        Calendar d=day(now,0);
        for(int[] s:slots)if(s[0]==weekday(d)&&now>=at(d,s[1])&&now<at(d,s[2]))return true;
        return false;
    }
    long nextOpening(long now){
        if(windows!=null){for(long[] w:windows)if(w[0]>now)return w[0];return validUntil>now?validUntil:0;}
        if("standby".equals(mode))return until>now?until:0;
        if(!"schedule".equals(mode)&&!"staff".equals(mode))return 0;
        long best=Long.MAX_VALUE;
        for(int i=0;i<=7;i++){
            Calendar d=day(now,i);
            for(int[] s:slots)if(s[0]==weekday(d)){
                long start=at(d,s[1]),end=at(d,s[2]);
                if(start>now&&start<end&&start<best)best=start;
            }
        }
        return best==Long.MAX_VALUE?0:best;
    }
}
