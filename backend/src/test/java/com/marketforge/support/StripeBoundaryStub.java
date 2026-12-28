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
    private final AtomicBoolean failRefundRequests = new AtomicBoolean(false);
    private final AtomicBoolean failTransferRequests = new AtomicBoolean(false);
    private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
    private final Map<String, StubIntent> intents = new java.util.concurrent.ConcurrentHashMap<>();
    private final List<StubBalanceTxn> balanceTransactions = new CopyOnWriteArrayList<>();
    private volatile Runnable beforeRetrieveHook;
    private volatile Runnable beforeTransferHook;

    public record StubBalanceTxn(String id, String type, long amount, long fee, long net, String currency, String source) {}

    public StripeBoundaryStub() {
        try {
            this.server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            this.port = server.getAddress().getPort();
            this.server.createContext("/v1/payment_intents", this::handlePaymentIntents);
            this.server.createContext("/v1/refunds", this::handleRefunds);
            this.server.createContext("/v1/transfers", this::handleTransfers);
            this.server.createContext("/v1/accounts", this::handleAccounts);
            this.server.createContext("/v1/account_links", this::handleAccountLinks);
            this.server.createContext("/v1/balance_transactions", this::handleBalanceTransactions);
            this.server.start();
            Stripe.overrideApiBase("http://127.0.0.1:" + port);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to start StripeBoundaryStub", e);
        }
    }

    public void failRequests(boolean fail) {
        failNextRequest.set(fail);
    }

    public void failRefunds(boolean fail) {
        failRefundRequests.set(fail);
    }

    public void failTransfers(boolean fail) {
        failTransferRequests.set(fail);
    }

    public void setBeforeTransferHook(Runnable hook) {
        this.beforeTransferHook = hook;
    }

    public void addBalanceTransaction(String id, String type, long amount, long net, String source) {
        balanceTransactions.add(new StubBalanceTxn(id, type, amount, 0L, net, "usd", source));
    }

    public void clearBalanceTransactions() {
        balanceTransactions.clear();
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
        balanceTransactions.clear();
        failNextRequest.set(false);
        failRefundRequests.set(false);
        failTransferRequests.set(false);
        beforeRetrieveHook = null;
        beforeTransferHook = null;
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
        balanceTransactions.add(new StubBalanceTxn("txn_" + id, "charge", amount, 0L, amount, currency, "ch_stub_" + id));

        byte[] bytes = serializeIntent(created).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private void handleRefunds(HttpExchange exchange) throws IOException {
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        Map<String, String> params = parseFormParams(rawBody);
        requests.add(new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().getPath(), rawBody, params));

        if (failNextRequest.get() || failRefundRequests.get()) {
            writeJson(exchange, 500, "{\"error\":{\"type\":\"api_error\",\"message\":\"Simulated Stripe refund failure\"}}");
            return;
        }
        String piId = params.getOrDefault("payment_intent", "");
        StubIntent intent = intents.get(piId);
        long amount = params.containsKey("amount")
                ? Long.parseLong(params.get("amount"))
                : (intent != null ? intent.amount : 0L);
        String id = "re_stub_" + SEQUENCE.getAndIncrement();
        balanceTransactions.add(new StubBalanceTxn("txn_" + id, "refund", -amount, 0L, -amount, "usd", id));
        String json = String.format("""
                {"id":"%s","object":"refund","amount":%d,"currency":"usd","payment_intent":"%s","status":"succeeded"}
                """, id, amount, piId);
        writeJson(exchange, 200, json);
    }

    private void handleTransfers(HttpExchange exchange) throws IOException {
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        Map<String, String> params = parseFormParams(rawBody);
        requests.add(new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().getPath(), rawBody, params));

        Runnable hook = this.beforeTransferHook;
        if (hook != null) {
            hook.run();
        }
        if (failNextRequest.get() || failTransferRequests.get()) {
            writeJson(exchange, 500, "{\"error\":{\"type\":\"api_error\",\"message\":\"Simulated Stripe transfer failure\"}}");
            return;
        }
        long amount = Long.parseLong(params.getOrDefault("amount", "0"));
        String dest = params.getOrDefault("destination", "acct_stub");
        String id = "tr_stub_" + SEQUENCE.getAndIncrement();
        balanceTransactions.add(new StubBalanceTxn("txn_" + id, "transfer", -amount, 0L, -amount, "usd", id));
        String json = String.format("""
                {"id":"%s","object":"transfer","amount":%d,"currency":"usd","destination":"%s"}
                """, id, amount, dest);
        writeJson(exchange, 200, json);
    }

    private void handleAccounts(HttpExchange exchange) throws IOException {
        String method = exchange.getRequestMethod();
        String path = exchange.getRequestURI().getPath();
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        requests.add(new RecordedRequest(method, path, rawBody, parseFormParams(rawBody)));

        if (failNextRequest.get()) {
            writeJson(exchange, 500, "{\"error\":{\"type\":\"api_error\",\"message\":\"Simulated Stripe account failure\"}}");
            return;
        }
        String acctId = ("GET".equalsIgnoreCase(method) && path.startsWith("/v1/accounts/"))
                ? path.substring("/v1/accounts/".length())
                : "acct_stub_" + SEQUENCE.getAndIncrement();
        String json = String.format("""
                {"id":"%s","object":"account","type":"express","country":"US","charges_enabled":true,"payouts_enabled":true,"details_submitted":true}
                """, acctId);
        writeJson(exchange, 200, json);
    }

    private void handleAccountLinks(HttpExchange exchange) throws IOException {
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        Map<String, String> params = parseFormParams(rawBody);
        requests.add(new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().getPath(), rawBody, params));

        String acct = params.getOrDefault("account", "acct_stub");
        String json = String.format("""
                {"object":"account_link","url":"https://connect.stripe.com/express/stub/%s"}
                """, acct);
        writeJson(exchange, 200, json);
    }

    private void handleBalanceTransactions(HttpExchange exchange) throws IOException {
        String rawBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        requests.add(new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().getPath(), rawBody, parseFormParams(rawBody)));

        StringBuilder data = new StringBuilder("[");
        for (int i = 0; i < balanceTransactions.size(); i++) {
            StubBalanceTxn t = balanceTransactions.get(i);
            if (i > 0) data.append(",");
            data.append(String.format(
                    "{\"id\":\"%s\",\"object\":\"balance_transaction\",\"type\":\"%s\",\"amount\":%d,\"fee\":%d,\"net\":%d,\"currency\":\"%s\",\"source\":\"%s\",\"created\":%d}",
                    t.id(), t.type(), t.amount(), t.fee(), t.net(), t.currency(), t.source(), Instant.now().getEpochSecond()
            ));
        }
        data.append("]");
        String json = "{\"object\":\"list\",\"has_more\":false,\"data\":" + data + "}";
        writeJson(exchange, 200, json);
    }

    private void writeJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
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

    public static String buildStripeDisputeEventJson(
            String eventId, String type, String disputeId, String chargeId, String paymentIntentId, long amountCents, String status) {
        return String.format("""
                {
                  "id": "%s",
                  "object": "event",
                  "api_version": "%s",
                  "type": "%s",
                  "data": {
                    "object": {
                      "id": "%s",
                      "object": "dispute",
                      "amount": %d,
                      "currency": "usd",
                      "charge": "%s",
                      "payment_intent": "%s",
                      "status": "%s"
                    }
                  }
                }
                """,
                eventId,
                Stripe.API_VERSION,
                type,
                disputeId,
                amountCents,
                chargeId,
                paymentIntentId,
                status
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
