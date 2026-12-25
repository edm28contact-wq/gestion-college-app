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
        TabletApiPolicy.validate("tablet-govee","",token);
        reject("tablet-admin","",token);
        reject("tablet-state","{}","bad");
        reject("tablet-pair","{\"code\":\"AABBCC112233\",\"admin\":true}","");
        reject("tablet-pair","{\"code\":\"AABBCC112233\"}",token);
        reject("tablet-state?operation=revoke","",token);
        reject("https://example.com","",token);
        System.out.println("Tablet API whitelist: PASS");
    }
}
