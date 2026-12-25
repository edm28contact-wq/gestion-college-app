package fr.chambertin.temperatures;
public final class TabletApiPolicyTest {
    private static void reject(String a,String b,String t) {
        try { TabletApiPolicy.validate(a,b,t); } catch(IllegalArgumentException expected) { return; }
        throw new AssertionError("Unexpected permission");
    }
    public static void main(String[] args) {
        String token = new String(new char[64]).replace('\0','a');
        TabletApiPolicy.validate("tablet-pair","{\"code\":\"AABBCC112233\"}","");
        TabletApiPolicy.validate("tablet-state","",token);
        TabletApiPolicy.validate("tablet-state","v=1.5&p=Govee&k=locked&m=live&g=waiting&sr=-1&rr=0&res=idle",token);
        TabletApiPolicy.validate("tablet-state","v=1.6&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=1&ps=on",token);
        reject("tablet-state","v=1.6&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=1&ps=unlock",token);
        TabletApiPolicy.validate("tablet-state","v=1.7&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=1&ps=on&ar=1&ats=ok",token);
        reject("tablet-state","v=1.7&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=1&ps=on&ar=1&ats=unlock",token);
        reject("tablet-state","v=1.6&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle",token);
        reject("tablet-state","v=1.5&p=A&k=unlock&m=live&g=live&sr=1&rr=1&res=ok",token);
        reject("tablet-state","v=1.5&p=A&k=locked&m=live&g=live&sr=1&rr=1&res=ok&operation=revoke",token);

        TabletApiPolicy.validate("tablet-govee","",token);
        TabletApiPolicy.validate("tablet-history","period=day&offset=365",token);
        TabletApiPolicy.validate("tablet-history","period=week&offset=52",token);
        TabletApiPolicy.validate("tablet-history","period=month&offset=12",token);
        reject("tablet-history","period=month&offset=13",token);
        reject("tablet-history","period=week&offset=999",token);
        reject("tablet-history","period=day&offset=0&other=1",token);
        reject("tablet-history","period=day&offset=0","");
        reject("tablet-admin","",token);
        reject("tablet-state","{}","bad");
        reject("tablet-pair","{\"code\":\"AABBCC112233\",\"admin\":true}","");
        reject("tablet-pair","{\"code\":\"AABBCC112233\"}",token);
        reject("tablet-state?operation=revoke","",token);
        reject("https://example.com","",token);
        System.out.println("Tablet API whitelist: PASS");
    }
}
