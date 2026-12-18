package com.marketforge.support;

import com.stripe.Stripe;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Local HTTP stub for Stripe API calls made by stripe-java at the HTTP transport boundary.
 * Redirects {@link Stripe#overrideApiBase(String)} to an in-process JDK HttpServer without modifying
 * any production code.
 */
public class StripeBoundaryStub implements AutoCloseable {

    public record RecordedRequest(String method, String path, String rawFormBody, Map<String, String> formParams) {}

    public static final class StubIntent {
        public final String id;
        public final long amount;
        public final String currency;
        public volatile String status;
        public final String orderId;
        public final String listingId;

        public StubIntent(String id, long amount, String currency, String status, String orderId, String listingId) {
            this.id = id;
            this.amount = amount;
            this.currency = currency;
            this.status = status;
            this.orderId = orderId;
            this.listingId = listingId;
        }
    }

    private final HttpServer server;
    private final int port;
    private static final AtomicInteger SEQUENCE = new AtomicInteger(1);
    private final AtomicBoolean failNextRequest = new AtomicBoolean(false);
    private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
    private final Map<String, StubIntent> intents = new java.util.concurrent.ConcurrentHashMap<>();
    private volatile Runnable beforeRetrieveHook;

    public StripeBoundaryStub() {
        try {
            this.server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            this.port = server.getAddress().getPort();
            this.server.createContext("/v1/payment_intents", this::handlePaymentIntents);
            this.server.start();
            Stripe.overrideApiBase("http://127.0.0.1:" + port);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to start StripeBoundaryStub", e);
        }
    }

    public void failRequests(boolean fail) {
        failNextRequest.set(fail);
    }

    public void setIntentStatus(String paymentIntentId, String status) {
        StubIntent intent = intents.get(paymentIntentId);
        if (intent != null) {
            intent.status = status;
        }
    }

    public void registerIntent(String id, long amount, String currency, String status, Long orderId, Long listingId) {
        intents.put(id, new StubIntent(
                id,
                amount,
                currency,
                status,
                orderId != null ? String.valueOf(orderId) : "",
                listingId != null ? String.valueOf(listingId) : ""
        ));
    }

    public void setBeforeRetrieveHook(Runnable hook) {
        this.beforeRetrieveHook = hook;
    }

    public List<RecordedRequest> getRequests() {
        return requests;
    }

    public void clearRequests() {
        requests.clear();
        intents.clear();
        failNextRequest.set(false);
        beforeRetrieveHook = null;
    }

    private void handlePaymentIntents(HttpExchange exchange) throws IOException {
        String method = exchange.getRequestMethod();
        String path = exchange.getRequestURI().getPath();
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        requests.add(new RecordedRequest(method, path, rawBody, parseFormParams(rawBody)));

        if (failNextRequest.get()) {
            byte[] err = """
                    {"error":{"type":"api_error","message":"Simulated Stripe API failure"}}
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(500, err.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(err);
            }
            return;
        }

        if ("GET".equalsIgnoreCase(method) && path.startsWith("/v1/payment_intents/")) {
            Runnable hook = this.beforeRetrieveHook;
            if (hook != null) {
                hook.run();
            }
            String piId = path.substring("/v1/payment_intents/".length());
            StubIntent found = intents.get(piId);
            if (found == null) {
                byte[] err = ("{\"error\":{\"type\":\"invalid_request_error\",\"code\":\"resource_missing\",\"message\":\"No such payment_intent: " + piId + "\"}}")
                        .getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(404, err.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(err);
                }
                return;
            }
            byte[] bytes = serializeIntent(found).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
            return;
        }

        Map<String, String> params = parseFormParams(rawBody);
        long amount = Long.parseLong(params.getOrDefault("amount", "0"));
        String currency = params.getOrDefault("currency", "usd");
        String id = "pi_stub_" + SEQUENCE.getAndIncrement();
        StubIntent created = new StubIntent(
                id,
                amount,
                currency,
                "succeeded",
                params.getOrDefault("metadata[order_id]", ""),
                params.getOrDefault("metadata[listing_id]", "")
        );
        intents.put(id, created);

        byte[] bytes = serializeIntent(created).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private String serializeIntent(StubIntent i) {
        StringBuilder meta = new StringBuilder();
        if (i.orderId != null && !i.orderId.isBlank()) {
            meta.append("\"order_id\": \"").append(i.orderId).append("\"");
        }
        if (i.listingId != null && !i.listingId.isBlank()) {
            if (!meta.isEmpty()) meta.append(", ");
            meta.append("\"listing_id\": \"").append(i.listingId).append("\"");
        }
        return String.format("""
                {
                  "id": "%s",
                  "object": "payment_intent",
                  "amount": %d,
                  "currency": "%s",
                  "client_secret": "%s_secret_stub",
                  "status": "%s",
                  "latest_charge": "ch_stub_%s",
                  "metadata": {
                    %s
                  }
                }
                """,
                i.id,
                i.amount,
                i.currency,
                i.id,
                i.status,
                i.id,
                meta
        );
    }

    private Map<String, String> parseFormParams(String rawBody) {
        Map<String, String> map = new LinkedHashMap<>();
        if (rawBody == null || rawBody.isBlank()) {
            return map;
        }
        for (String pair : rawBody.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                String v = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                map.put(k, v);
            }
        }
        return map;
    }

    public static String buildStripeEventJson(String eventId, String type, String paymentIntentId, long amountCents, Long orderId) {
        String orderMeta = orderId != null ? "\"order_id\": \"" + orderId + "\"" : "";
        return String.format("""
                {
                  "id": "%s",
                  "object": "event",
                  "api_version": "%s",
                  "type": "%s",
                  "data": {
                    "object": {
                      "id": "%s",
                      "object": "payment_intent",
                      "amount": %d,
                      "currency": "usd",
                      "status": "%s",
                      "metadata": {
                        %s
                      }
                    }
                  }
                }
                """,
                eventId,
                Stripe.API_VERSION,
                type,
                paymentIntentId,
                amountCents,
                "payment_intent.succeeded".equals(type) ? "succeeded" : "canceled",
                orderMeta
        );
    }

    public static String signWebhookPayload(String payload, String secret) {
        long timestamp = Instant.now().getEpochSecond();
        String signedPayload = timestamp + "." + payload;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String sig = HexFormat.of().formatHex(mac.doFinal(signedPayload.getBytes(StandardCharsets.UTF_8)));
            return "t=" + timestamp + ",v1=" + sig;
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Failed to sign Stripe webhook payload", e);
        }
    }

    @Override
    public void close() {
        Stripe.overrideApiBase(Stripe.LIVE_API_BASE);
        server.stop(0);
    }
}
