package fr.chambertin.temperatures;

final class TabletApiPolicy {
    private TabletApiPolicy() {}
    static void validate(String action, String body, String token) {
        if ("tablet-pair".equals(action)) {
            if (token != null && !token.isEmpty()) throw new IllegalArgumentException();
            if (body == null || body.length() > 80 || !body.matches("\\{\"code\":\"[A-F0-9a-f]{12}\"\\}"))
                throw new IllegalArgumentException();
        } else if ("tablet-state".equals(action) || "tablet-govee".equals(action)) {
            if (body != null && !body.isEmpty()) throw new IllegalArgumentException();
            if (token == null || !token.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
        } else {
            throw new IllegalArgumentException();
        }
    }
}
