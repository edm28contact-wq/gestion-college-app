package fr.chambertin.temperatures;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

final class PasswordKdf {
    static final String MODE = "keystore-hmac-pbkdf2-v2";
    static final int ROUNDS = 60000;

    private PasswordKdf() {}

    static byte[] derive(char[] password, byte[] salt, String algorithm, int rounds, int bits)
            throws GeneralSecurityException {
        PBEKeySpec spec = new PBEKeySpec(password, salt, rounds, bits);
        try {
            return SecretKeyFactory.getInstance(algorithm).generateSecret(spec).getEncoded();
        } finally {
            spec.clearPassword();
        }
    }

    static byte[] legacy(char[] password, byte[] salt, String algorithm, int rounds)
            throws GeneralSecurityException {
        if (!"PBKDF2WithHmacSHA1".equals(algorithm) && !"PBKDF2WithHmacSHA256".equals(algorithm))
            throw new GeneralSecurityException("Algorithme inconnu");
        if (rounds < 1 || rounds > 1300000) throw new GeneralSecurityException("Paramètres invalides");
        return derive(password, salt, algorithm, rounds, 256);
    }

    static byte[] local(char[] password, byte[] salt, SecretKey deviceKey, int rounds)
            throws GeneralSecurityException {
        if (rounds != ROUNDS || salt.length != 32)
            throw new GeneralSecurityException("Paramètres invalides");
        byte[] slow = derive(password, salt, "PBKDF2WithHmacSHA1", rounds, 128);
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(deviceKey);
            mac.update("Chambertin-kiosk-admin-v2".getBytes(StandardCharsets.UTF_8));
            mac.update(salt);
            return mac.doFinal(slow);
        } finally {
            Arrays.fill(slow, (byte)0);
        }
    }

    static boolean matches(byte[] actual, byte[] expected) {
        return MessageDigest.isEqual(actual, expected);
    }
}
