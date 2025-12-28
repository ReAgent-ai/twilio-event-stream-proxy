import { Buffer } from "node:buffer";

export interface Env {
  TWILIO_AUTH_TOKEN: string
  BETTER_STACK_TOKEN: string
  BETTER_STACK_URL: string
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const signature = request.headers.get("x-twilio-signature");
    if (!signature) {
      return new Response("Missing x-twilio-signature", { status: 401 });
    }

    const body = await request.text();
    const url = request.url;

    // Validate Twilio Signature
    const { isValid, expectedSignature, signedData } = await validateTwilioSignature(
      env.TWILIO_AUTH_TOKEN,
      signature,
      url,
      body
    );

    if (!isValid) {
      const errorMsg = `Invalid signature. 
        URL: ${url}
        Signed Data: ${signedData}
        Expected: ${expectedSignature}
        Received: ${signature}`;

      console.error(errorMsg);
      return new Response(errorMsg, { status: 401 });
    }

    try {
      const response = await fetch(env.BETTER_STACK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${env.BETTER_STACK_TOKEN}`
        },
        body
      });

      return new Response(null, { status: response.status });
    } catch (error) {
      console.error("Error forwarding to Better Stack:", error);
      return new Response("Error forwarding logs", { status: 502 });
    }
  }
};

async function validateTwilioSignature(
  authToken: string,
  signature: string,
  urlStr: string,
  body: string
): Promise<{ isValid: boolean, expectedSignature: string, signedData: string }> {
  const url = new URL(urlStr);
  const bodySHA256 = url.searchParams.get("bodySHA256");

  // For JSON webhooks (Event Streams), Twilio calculates signature on the URL ONLY
  // because the body hash is already in the query params.
  const signedData = bodySHA256 ? urlStr : urlStr + body;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(signedData)
  );

  const expectedSignature = Buffer.from(signatureBuffer).toString("base64");

  return {
    isValid: expectedSignature === signature,
    expectedSignature,
    signedData
  };
}
