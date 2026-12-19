## Deploying the payment relay

The shop is hosted on GitHub Pages, so browsers cannot publish payment messages
directly to the public `ntfy.sh` service. A Cloudflare Worker relays validated
demo payment notifications to ntfy from the server side.

1. Install Node.js, then from the repository root run `npx wrangler login`.
2. Deploy the relay with `npx wrangler deploy`. The Worker is configured in
   `wrangler.toml`; its allowed website origin is
   `https://bharadartist.github.io`.
3. Copy the `workers.dev` URL printed after deployment.
4. Open the shopkeeper page, choose **Edit ID**, paste the Worker URL into
   **Cloudflare Worker HTTPS URL**, and choose **Save & Update QR**.
5. Use the newly generated QR code or visitor link. The Worker URL is included
   in that link so visitors can publish payment demo messages.

The relay accepts only the exhibition site's browser origin, validates the
shop ID and listed items/prices, and rate-limits requests. If the Worker URL is
changed, update it in **Edit ID** and share the newly generated QR/link. Payment
items are simulated; this app does not process real UPI transactions.