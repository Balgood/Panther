import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider, usePrivy, useWallets } from "@privy-io/react-auth";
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
  const { ready, authenticated, login, logout, user, exportWallet } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const [details, setDetails] = useState({ network: "—", balance: "—" });
  const [busy, setBusy] = useState(false);
  // useWallets contains connected wallets; linkedAccounts also includes an
  // existing embedded wallet even when it is not exposed as a connected session.
  const linkedEthereumAccount = user?.linkedAccounts?.find(
    (account) => account.type === "wallet" && account.chainType === "ethereum" && account.walletClientType === "privy"
  ) || user?.linkedAccounts?.find(
    (account) => account.type === "wallet" && account.chainType === "ethereum"
  );
  const wallet =
    wallets.find((item) => item.chainType === "ethereum" && item.walletClientType === "privy") ||
    wallets.find((item) => item.chainType === "ethereum");
  const walletAddress = wallet?.address || linkedEthereumAccount?.address;
  const isEmbeddedWallet = wallet?.walletClientType === "privy" || linkedEthereumAccount?.walletClientType === "privy";

  useEffect(() => {
    let cancelled = false;
    async function loadDetails() {
      if (!authenticated || !walletAddress || !wallet || !walletsReady) {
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
  }, [authenticated, wallet, walletAddress, walletsReady]);

  const handleLogin = async () => {
    setBusy(true);
    try { await login(); }
    catch (error) { console.error("Privy login failed", error); }
    finally { setBusy(false); }
  };

  const handleExportWallet = async () => {
    if (!isEmbeddedWallet || busy) return;
    setBusy(true);
    try {
      await exportWallet();
    } catch (error) {
      console.error("Privy wallet export was not completed", error);
    } finally {
      setBusy(false);
    }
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

  if (!walletsReady && !linkedEthereumAccount) {
    return <button className="wallet-btn privy-wallet-btn" disabled>Loading wallet session…</button>;
  }

  if (!walletAddress) {
    return (
      <div className="privy-wallet-wrap">
        <button className="wallet-btn privy-wallet-btn" disabled>Ethereum wallet not linked</button>
        <div className="privy-wallet-popover open" role="status">
          <strong>Wallet account not found</strong>
          <p>Privy login is active, but this account has no linked Ethereum wallet visible to Panther.</p>
          <button className="privy-disconnect" onClick={handleLogout}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="privy-wallet-wrap">
      <button className="wallet-btn privy-wallet-btn connected" onClick={() => document.getElementById("privy-wallet-details")?.classList.toggle("open")}>
        <i /> {shortAddress(walletAddress)} <span>⌄</span>
      </button>
      <div className="privy-wallet-popover" id="privy-wallet-details">
        <div className="privy-wallet-status"><i /> WALLET CONNECTED VIA PRIVY</div>
        <strong>{shortAddress(walletAddress)}</strong>
        <div className="privy-wallet-meta"><span>NETWORK</span><b>{wallet ? details.network : "Wallet linked"}</b></div>
        <div className="privy-wallet-meta"><span>NATIVE BALANCE</span><b>{wallet ? details.balance : "Session not connected"}</b></div>
        {isEmbeddedWallet && (
          <div className="privy-export-section">
            <p>Export your embedded wallet key to use it in another wallet app. Privy will handle the secure export flow.</p>
            <button className="privy-export" onClick={handleExportWallet} disabled={busy}>
              {busy ? "Please wait…" : "Export wallet key"}
            </button>
            <small>Never share your private key. Anyone who has it can control your wallet and its assets.</small>
          </div>
        )}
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
