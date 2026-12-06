# Panther

A responsive perpetual-markets terminal concept with a dark interface and lime accent palette.

## Deploy to Cloudflare Pages

This is a static site; no build step or framework is required.

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Open **Workers & Pages** and choose **Create application** → **Pages** → **Connect to Git**.
3. Authorize Cloudflare to access GitHub, then select **Balgood/Panther**.
4. Set the production branch to `main`.
5. Choose **None** as the framework preset.
6. Leave the build command empty.
7. Set the build output directory to `/` (the repository root).
8. Click **Save and Deploy**.

Cloudflare Pages will build and publish the site on every push to `main`. The first deployment will provide a `*.pages.dev` URL in the Pages project overview.

## Run locally

Open `index.html` in a browser, or serve this folder with any static web server:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000.

## Current scope

- Responsive trading dashboard layout
- Illustrative BTC price chart and market overview
- Long/short order panel with adjustable leverage and size shortcuts
- Market-depth / order-book presentation
- Wallet and order actions clearly marked as demo placeholders

## Important

This repository is a front-end prototype. Prices, chart, and order book are illustrative static demo data. It does not connect to a wallet, execute trades, or provide live market data. Add audited wallet, market-data, and execution integrations before any production use.
