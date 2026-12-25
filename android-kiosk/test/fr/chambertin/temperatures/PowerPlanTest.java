package fr.chambertin.temperatures;
import java.text.SimpleDateFormat;
import java.util.TimeZone;
public final class PowerPlanTest {
    private static long at(String s)throws Exception{
        SimpleDateFormat f=new SimpleDateFormat("yyyy-MM-dd HH:mm");
        f.setTimeZone(TimeZone.getTimeZone("Europe/Paris"));return f.parse(s).getTime();
    }
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        int[][] week={{0,450,990},{1,450,990},{2,450,990},{3,450,990},{4,450,990}};
        PowerPlan p=new PowerPlan("schedule",1,0,week);
        check(!p.isOn(at("2026-12-25 07:29")));
        check(p.isOn(at("2026-12-25 07:30")));
        check(p.isOn(at("2026-12-25 16:29")));
        check(!p.isOn(at("2026-12-25 16:30")));
        check(!p.isOn(at("2026-12-26 12:00")));
        check(p.nextOpening(at("2026-12-25 16:30"))==at("2026-12-28 07:30"));
        check(p.nextOpening(at("2027-03-26 16:30"))==at("2027-03-29 07:30")); // DST
        check(p.nextOpening(at("2027-10-29 16:30"))==at("2027-11-01 07:30"));
        PowerPlan staff=new PowerPlan("staff",2,0,new int[][]{{0,630,960},{1,630,960},{3,630,960},{4,630,960}});
        check(!staff.isOn(at("2026-12-23 12:00")));
        check(staff.nextOpening(at("2026-12-22 16:00"))==at("2026-12-24 10:30"));
        check(staff.isOn(at("2026-12-24 12:00")));
        check(new PowerPlan("staff",2,0,new int[0][3]).isOn(at("2026-12-27 12:00")));
        long until=at("2026-12-25 12:00");
        PowerPlan manual=new PowerPlan("standby",3,until,week);
        check(!manual.isOn(until-1));check(manual.nextOpening(until-1)==until);check(manual.isOn(until));
        try{new PowerPlan("schedule",4,0,new int[0][3]);throw new AssertionError();}catch(IllegalArgumentException expected){}
        try{new PowerPlan("schedule",4,0,new int[][]{{0,450,990},{0,450,990}});throw new AssertionError();}catch(IllegalArgumentException expected){}
        long reopen=at("2027-01-04 10:30"),close=at("2027-01-04 16:00"),expiry=at("2027-01-05 00:00");
        PowerPlan dated=new PowerPlan("staff",5,0,week,expiry,new long[][]{{reopen,close}});
        check(!dated.isOn(at("2026-12-25 12:00")));
        check(dated.nextOpening(at("2026-12-25 12:00"))==reopen);
        check(dated.isOn(reopen));check(!dated.isOn(close));check(dated.nextOpening(close)==expiry);check(dated.isOn(expiry));
        System.out.println("Screen schedule, staff, DST and fallback: PASS");
    }
}
