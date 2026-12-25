package fr.chambertin.temperatures;

final class TabletApiPolicy {
    private TabletApiPolicy() {}
    static void validate(String action, String body, String token) {
        if ("tablet-pair".equals(action)) {
            if (token != null && !token.isEmpty()) throw new IllegalArgumentException();
            if (body == null || body.length() > 80 || !body.matches("\\{\"code\":\"[A-F0-9a-f]{12}\"\\}"))
                throw new IllegalArgumentException();
        } else if ("tablet-history".equals(action)) {
            if (token == null || !token.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
            if (body == null || !body.matches("period=(day|week|month)&offset=(0|[1-9][0-9]{0,2})"))
                throw new IllegalArgumentException();
            int offset = Integer.parseInt(body.substring(body.indexOf("&offset=") + 8));
            int limit = body.startsWith("period=day&") ? 365 : body.startsWith("period=week&") ? 52 : 12;
            if (offset > limit) throw new IllegalArgumentException();
        } else if ("tablet-state".equals(action)) {
            if (token == null || !token.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
            if (body != null && !body.isEmpty() && !(body.matches("v=1\\.5&p=(A|B|C|Govee)&k=(locked|maintenance|unmanaged|unknown)&m=(live|unavailable|waiting)&g=(live|unavailable|waiting)&sr=(-1|0|[1-9][0-9]{0,9})&rr=(0|[1-9][0-9]{0,9})&res=(idle|ok|error)") ||
                body.matches("v=1\\.6&p=(A|B|C|Govee)&k=(locked|maintenance|unmanaged|unknown)&m=(live|unavailable|waiting)&g=(live|unavailable|waiting)&sr=(-1|0|[1-9][0-9]{0,9})&rr=(0|[1-9][0-9]{0,9})&res=(idle|ok|error)&pr=(-1|0|[1-9][0-9]{0,9})&ps=(on|off|blocked)") ||
                body.matches("v=1\\.7&p=(A|B|C|Govee)&k=(locked|maintenance|unmanaged|unknown)&m=(live|unavailable|waiting)&g=(live|unavailable|waiting)&sr=(-1|0|[1-9][0-9]{0,9})&rr=(0|[1-9][0-9]{0,9})&res=(idle|ok|error)&pr=(-1|0|[1-9][0-9]{0,9})&ps=(on|off|blocked)&ar=(0|[1-9][0-9]{0,9})&ats=(idle|ok|error|expired|busy)")))
                throw new IllegalArgumentException();
        } else if ("tablet-govee".equals(action)) {
            if (body != null && !body.isEmpty()) throw new IllegalArgumentException();
            if (token == null || !token.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
        } else {
            throw new IllegalArgumentException();
        }
    }
}
