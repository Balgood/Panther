# Panther

A responsive crypto-market terminal concept with a dark interface and lime accent palette.

## Live market data

- Live BTC, ETH, SOL, and BNB USDT prices and 24-hour percentage changes.
- Interactive candlestick chart with 1m, 5m, 15m, 1h, 4h, and 1d intervals.
- Market data is read from Binance's public Spot REST and WebSocket market-data endpoints. No API key is required for these public endpoints.
- If the feed is unavailable in a visitor's region or network, the chart displays a connection/error state.

This is **spot market data**, not perpetual futures prices or a derivatives order book.

## Deploy to Cloudflare Pages

This is a static site; no framework or build step is required.

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Open **Workers & Pages** and choose **Create application** → **Pages** → **Connect to Git**.
3. Authorize Cloudflare to access GitHub, then select **Balgood/Panther**.
4. Set the production branch to `main`.
5. Choose **None** as the framework preset.
6. Leave the build command empty.
7. Set the build output directory to `.` (the repository root).
8. Click **Save and Deploy**.

Cloudflare Pages will publish the site and automatically redeploy it when new commits are pushed to `main`. The first successful deployment provides a `*.pages.dev` URL in the Pages project overview.

## Run locally

Open `index.html` in a browser, or serve this folder with any static web server:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000.

## Current scope

- Responsive trading dashboard layout
- Live public spot prices and streaming candlestick charts
- Market selector for BTC, ETH, SOL, and BNB
- Long/short order panel with adjustable leverage and size shortcuts (visual demo only)
- Sample order-book presentation (not live depth)
- Wallet and order actions clearly marked as demo placeholders

## Important

This repository is a front-end prototype, not a trading venue. Public spot market data is supplied by Binance and can be delayed, unavailable, or region-restricted. The app does not connect a wallet, execute trades, calculate real liquidation prices, or display live derivatives order-book depth. Never use the demo order panel for real trading decisions.
