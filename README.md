# Twilio Event Stream Proxy (Cloudflare Worker)

```mermaid
graph TD
    subgraph Mismatch ["🚫 The Mismatch"]
        direction TB
        T1["Twilio Event Stream<br/>(Sends: x-twilio-signature)"]
        BS1["Better Stack<br/>(Expects: Bearer Token)"]

        T1 -- "❌" --> BS1
    end

    subgraph Solution ["✅ The Solution"]
        direction TB
        T2["Twilio Event Stream"]
        P["Cloudflare Proxy<br/>(Validates & Injects)"]
        BS2["Better Stack"]

        T2 -- "Signature" --> P
        P -- "Signature + Bearer" --> BS2
    end

    style P fill:#4ade80,stroke:#166534,stroke-width:2px,color:#000
```

## Why this exists
Twilio Event Streams are rigid about authentication: they only support **HTTP Basic Auth** (via the URL). However, modern logging providers like **Better Stack (Logtail)** require a `Bearer` token in the `Authorization` header.

To bridge this gap without adding "glue code" or middleware to our main application server (keeping responsibilities separate), we use this Cloudflare Worker as a **Header Injection Proxy**.

## What it does
1.  **Intercepts** POST requests from Twilio Event Streams.
2.  **Validates Signature**: It uses the `x-twilio-signature` header and our Twilio `AUTH_TOKEN` to cryptographically verify the request is genuine.
3.  **Injects Header**: It adds the `Authorization: Bearer <TOKEN>` header required by Better Stack.
4.  **Relays**: It forwards the JSON payload to the Better Stack ingress URL.

## Configuration (Cloudflare Secrets)
The following secrets are stored in Cloudflare and are NOT hardcoded in the script:
- `TWILIO_AUTH_TOKEN`: Used to verify the `x-twilio-signature`.
- `BETTER_STACK_TOKEN`: The source token for your Better Stack HTTP source.
- `BETTER_STACK_URL`: The destination URL for logs.

## Deployment
If you make changes to `src/index.ts`:
```bash
cd twilio-proxy
npx wrangler deploy
```

## Twilio Setup

### 1. Create the Sink
The Twilio CLI has limitations with complex JSON configuration, so it is recommended to use `curl` to create or update the Sink:

```bash
curl -X POST https://events.twilio.com/v1/Sinks \
-u $TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN \
-d "Description=Better Stack Proxy" \
-d "SinkType=webhook" \
-d 'SinkConfiguration={"destination":"https://twilio-proxy.maurits-bos.workers.dev","method":"post"}'
```

### 2. Subscribe to Events
Use the Twilio CLI to subscribe the Sink to specific event types:

```bash
twilio api:events:v1:subscriptions:create --description "Better Stack Subscription" \
  --sink-sid DG44037c2befd49d04a7f878204361237f \
  --types '{"type":"com.twilio.error-logs.error.logged","schema_version":1}' \
  --types '{"type":"com.twilio.messaging.message.failed","schema_version":1}' \
  --types '{"type":"com.twilio.messaging.message.undelivered","schema_version":1}' \
  --types '{"type":"com.twilio.voice.twiml.request.failed","schema_version":1}'
```

## Testing the Setup
To verify that everything is working (Twilio -> Proxy -> Better Stack), you can trigger a synthetic test event via the CLI:

```bash
twilio api:events:v1:sinks:test:create --sid DG44037c2befd49d04a7f878204361237f
```

If the test is successful, the CLI will return `submitted`, and you should see a JSON payload in **Better Stack** within seconds.

## Maintenance
- **Observability**: Enabled in `wrangler.toml`. You can view real-time logs and success rates in the Cloudflare Workers dashboard.
- **Twilio Sink**: Current Sink SID: `DG44037c2befd49d04a7f878204361237f`.
