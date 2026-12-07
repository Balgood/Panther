import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider, usePrivy, useWallets, useCreateWallet } from "@privy-io/react-auth";
import "./wallet.css";

const PRIVY_APP_ID = "cmxchxdkp02k60hjtzghr39q4";

const chainNames = {
  1: "Ethereum",
  10: "Optimism",
  56: "BNB Chain",
  137: "Polygon",
  8453: "Base",
  42161: "Arbitrum",
  43114: "Avalanche"
};
const nativeSymbols = {
  1: "ETH", 10: "ETH", 56: "BNB", 137: "POL",
  8453: "ETH", 42161: "ETH", 43114: "AVAX"
};
const shortAddress = (address) => address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "";

function WalletControl() {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const { createWallet } = useCreateWallet();
  const [details, setDetails] = useState({ network: "—", balance: "—" });
  const [busy, setBusy] = useState(false);
  const [walletError, setWalletError] = useState("");
  const creationStarted = useRef(false);
  // Prefer the Privy embedded wallet, but allow a connected external EVM wallet too.
  const wallet =
    wallets.find((item) => item.chainType === "ethereum" && item.walletClientType === "privy") ||
    wallets.find((item) => item.chainType === "ethereum");

  useEffect(() => {
    if (!ready || !authenticated || !walletsReady || wallet || creationStarted.current) return;

    // A linked external wallet may not be connected in this browser session.
    // If no Ethereum wallet is exposed by useWallets, provision an embedded one.
    creationStarted.current = true;
    setBusy(true);
    setWalletError("");
    createWallet()
      .catch((error) => {
        console.error("Privy embedded wallet creation failed", error);
        setWalletError(error?.message || "Wallet creation failed. Check Privy dashboard settings.");
      })
      .finally(() => setBusy(false));
  }, [ready, authenticated, walletsReady, wallet, user, createWallet]);

  useEffect(() => {
    let cancelled = false;
    async function loadDetails() {
      if (!authenticated || !wallet || !walletsReady) {
        setDetails({ network: "—", balance: "—" });
        return;
      }
      try {
        const provider = await wallet.getEthereumProvider();
        const [chainHex, rawBalance] = await Promise.all([
          provider.request({ method: "eth_chainId" }),
          provider.request({ method: "eth_getBalance", params: [wallet.address, "latest"] })
        ]);
        const chainId = Number.parseInt(chainHex, 16);
        const balance = Number(BigInt(rawBalance)) / 1e18;
        if (!cancelled) {
          setDetails({
            network: chainNames[chainId] || `Chain ${chainId}`,
            balance: `${balance.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${nativeSymbols[chainId] || "native"}`
          });
        }
      } catch (error) {
        console.warn("Privy wallet details unavailable", error);
        if (!cancelled) setDetails({ network: "Connected", balance: "Unavailable" });
      }
    }
    loadDetails();
    return () => { cancelled = true; };
  }, [authenticated, wallet, walletsReady]);

  const handleLogin = async () => {
    setBusy(true);
    try { await login(); }
    catch (error) { console.error("Privy login failed", error); }
    finally { setBusy(false); }
  };

  const handleLogout = async () => {
    setBusy(true);
    try { await logout(); }
    catch (error) { console.error("Privy logout failed", error); }
    finally { setBusy(false); }
  };

  if (!ready) {
    return <button className="wallet-btn privy-wallet-btn" disabled>Loading Privy…</button>;
  }

  // Wallet discovery is only needed after authentication. Do not block the
  // initial Connect Wallet action while Privy is checking available wallets.
  if (!authenticated) {
    return (
      <button className="wallet-btn privy-wallet-btn" onClick={handleLogin} disabled={busy}>
        {busy ? "Opening…" : "Connect wallet"} <span>↗</span>
      </button>
    );
  }

  if (!walletsReady) {
    return <button className="wallet-btn privy-wallet-btn" disabled>Loading wallet session…</button>;
  }

  if (!wallet) {
    return (
      <div className="privy-wallet-wrap">
        <button className="wallet-btn privy-wallet-btn" disabled>
          {busy ? "Creating wallet…" : "Wallet not available"}
        </button>
        {walletError && (
          <div className="privy-wallet-popover open" role="alert">
            <strong>Wallet setup needs attention</strong>
            <p>{walletError}</p>
            <button className="privy-disconnect" onClick={handleLogout}>Sign out</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="privy-wallet-wrap">
      <button className="wallet-btn privy-wallet-btn connected" onClick={() => document.getElementById("privy-wallet-details")?.classList.toggle("open")}>
        <i /> {shortAddress(wallet.address)} <span>⌄</span>
      </button>
      <div className="privy-wallet-popover" id="privy-wallet-details">
        <div className="privy-wallet-status"><i /> WALLET CONNECTED VIA PRIVY</div>
        <strong>{shortAddress(wallet.address)}</strong>
        <div className="privy-wallet-meta"><span>NETWORK</span><b>{details.network}</b></div>
        <div className="privy-wallet-meta"><span>NATIVE BALANCE</span><b>{details.balance}</b></div>
        <button className="privy-disconnect" onClick={handleLogout} disabled={busy}>
          {busy ? "Disconnecting…" : "Disconnect wallet"}
        </button>
      </div>
    </div>
  );
}

function PantherWalletApp() {
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["wallet", "email", "google"],
        appearance: {
          theme: "dark",
          accentColor: "#c2ff72",
          logo: "https://iili.io/ox5dEsR.png",
          showWalletLoginFirst: true
        },
        embeddedWallets: {
          ethereum: { createOnLogin: "users-without-wallets" }
        }
      }}
    >
      <WalletControl />
    </PrivyProvider>
  );
}

createRoot(document.getElementById("wallet-root")).render(<PantherWalletApp />);
