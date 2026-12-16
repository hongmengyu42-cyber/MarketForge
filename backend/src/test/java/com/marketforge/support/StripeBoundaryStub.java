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

    private final HttpServer server;
    private final int port;
    private final AtomicInteger sequence = new AtomicInteger(1);
    private final AtomicBoolean failNextRequest = new AtomicBoolean(false);
    private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();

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

    public List<RecordedRequest> getRequests() {
        return requests;
    }

    public void clearRequests() {
        requests.clear();
        failNextRequest.set(false);
    }

    private void handlePaymentIntents(HttpExchange exchange) throws IOException {
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        requests.add(new RecordedRequest(
                exchange.getRequestMethod(),
                exchange.getRequestURI().getPath(),
                rawBody,
                parseFormParams(rawBody)
        ));

        if (failNextRequest.get()) {
            byte[] err = """
                    {"error":{"type":"invalid_request_error","message":"Simulated Stripe API failure"}}
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(400, err.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(err);
            }
            return;
        }

        Map<String, String> params = parseFormParams(rawBody);
        String amount = params.getOrDefault("amount", "0");
        String currency = params.getOrDefault("currency", "usd");
        String id = "pi_stub_" + sequence.getAndIncrement();
        String responseJson = String.format("""
                {
                  "id": "%s",
                  "object": "payment_intent",
                  "amount": %s,
                  "currency": "%s",
                  "client_secret": "%s_secret_stub",
                  "status": "requires_payment_method",
                  "metadata": {
                    "order_id": "%s",
                    "listing_id": "%s"
                  }
                }
                """,
                id,
                amount,
                currency,
                id,
                params.getOrDefault("metadata[order_id]", ""),
                params.getOrDefault("metadata[listing_id]", "")
        );

        byte[] bytes = responseJson.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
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
