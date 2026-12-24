package fr.chambertin.temperatures;

import java.util.Arrays;
import javax.crypto.spec.SecretKeySpec;

public class PasswordKdfTest {
    private static void check(boolean value, String name) {
        if(!value) throw new AssertionError(name);
        System.out.println("PASS: "+name);
    }
    private static byte[] hex(String s) {
        byte[] bytes=new byte[s.length()/2];
        for(int i=0;i<bytes.length;i++) bytes[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);
        return bytes;
    }
    public static void main(String[] args) throws Exception {
        byte[] known=PasswordKdf.derive("password".toCharArray(),"salt".getBytes("UTF-8"),"PBKDF2WithHmacSHA1",1,160);
        check(Arrays.equals(known,hex("0c60c80f961f0e71f3a9b524af6012062fe037a6")),"RFC 6070 PBKDF2-SHA1");
        byte[] salt=new byte[32];Arrays.fill(salt,(byte)7);
        SecretKeySpec key=new SecretKeySpec(new byte[32],"HmacSHA256");
        byte[] key2data=new byte[32];Arrays.fill(key2data,(byte)11);
        SecretKeySpec key2=new SecretKeySpec(key2data,"HmacSHA256");
        char[] password="MonMotDePasseTest!".toCharArray();
        long t=System.nanoTime();
        byte[] h=PasswordKdf.local(password,salt,key,PasswordKdf.ROUNDS);
        System.out.println("Local JVM, ms: "+(System.nanoTime()-t)/1000000);
        check(h.length==32,"32-byte verifier");
        check(PasswordKdf.matches(h,PasswordKdf.local(password,salt,key,PasswordKdf.ROUNDS)),"valid password");
        check(!PasswordKdf.matches(h,PasswordKdf.local("AutreMotDePasse!".toCharArray(),salt,key,PasswordKdf.ROUNDS)),"wrong password rejected");
        check(!PasswordKdf.matches(h,PasswordKdf.local(password,salt,key2,PasswordKdf.ROUNDS)),"device key mismatch");
        byte[] salt2=salt.clone();salt2[0]=42;
        check(!PasswordKdf.matches(h,PasswordKdf.local(password,salt2,key,PasswordKdf.ROUNDS)),"salt mismatch");
        byte[] old=PasswordKdf.legacy(password,salt,"PBKDF2WithHmacSHA1",1300000);
        check(PasswordKdf.matches(old,PasswordKdf.derive(password,salt,"PBKDF2WithHmacSHA1",1300000,256)),"legacy SHA1 verifier preserved");
        byte[] old256=PasswordKdf.legacy(password,salt,"PBKDF2WithHmacSHA256",210000);
        check(PasswordKdf.matches(old256,PasswordKdf.derive(password,salt,"PBKDF2WithHmacSHA256",210000,256)),"legacy SHA256 verifier preserved");
        try {PasswordKdf.local(password,salt,key,1);throw new AssertionError("incorrect parameters accepted");}
        catch(java.security.GeneralSecurityException expected) {System.out.println("PASS: invalid parameters rejected");}
        Arrays.fill(password,'\0');
    }
}
