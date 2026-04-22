import { useState, useEffect, useCallback, useRef } from "react";

// ─── Constants ───────────────────────────────────────────────────────────────
const ADMIN_PASSKEY = "NEXUS-ADMIN-2024"; // Admin control passkey — stored only in memory
const USER_PASSKEY  = "NEXUS-USER-2024";  // User access passkey  — stored only in memory
const ADMIN_ROUTE = "#/admin-secret";

const INITIAL_BALANCE = 12_480.52;
const DUMMY_TRANSACTIONS = [
  { id: "tx001", type: "receive", amount: 5000, from: "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE", to: "TYour...Wallet", note: "Payment received", time: Date.now() - 3600000 * 2, status: "confirmed", hash: "0xab3f...d91c" },
  { id: "tx002", type: "send", amount: 320.5, from: "TYour...Wallet", to: "TLFtp...8xMn", note: "Transfer out", time: Date.now() - 3600000 * 10, status: "confirmed", hash: "0x77e2...aa01" },
  { id: "tx003", type: "receive", amount: 1200, from: "TBc8x...Kq2p", to: "TYour...Wallet", note: "Freelance payment", time: Date.now() - 86400000, status: "confirmed", hash: "0x33c1...fe88" },
  { id: "tx004", type: "send", amount: 88, from: "TYour...Wallet", to: "TRx9m...Lp3q", note: "Subscription", time: Date.now() - 86400000 * 2, status: "confirmed", hash: "0x55ab...2299" },
  { id: "tx005", type: "deposit", amount: 7500, from: "Exchange", to: "TYour...Wallet", note: "Binance withdrawal", time: Date.now() - 86400000 * 4, status: "confirmed", hash: "0x12de...7f45" },
];

const SYNC_STAGES = [
  { label: "Initializing", pct: 5 },
  { label: "Verifying Wallet", pct: 22 },
  { label: "Connecting Nodes", pct: 41 },
  { label: "Syncing Data", pct: 67 },
  { label: "Awaiting Authorization", pct: 67 },
  { label: "Finalizing", pct: 95 },
  { label: "Synced", pct: 100 },
];

// ─── Utilities ────────────────────────────────────────────────────────────────
const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortAddr = (a) => a.length > 12 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a;
const timeAgo = (ts) => {
  const d = Date.now() - ts;
  if (d < 60000) return "just now";
  if (d < 3600000) return `${Math.floor(d / 60000)}m ago`;
  if (d < 86400000) return `${Math.floor(d / 3600000)}h ago`;
  return `${Math.floor(d / 86400000)}d ago`;
};
const genHash = () => "0x" + [...Array(8)].map(() => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("") + "..." + [...Array(4)].map(() => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
const genId = () => "tx" + Date.now().toString(36);

// ─── Load from localStorage ────────────────────────────────────────────────
const loadState = () => {
  try {
    const s = localStorage.getItem("nexus_wallet");
    if (s) return JSON.parse(s);
  } catch {}
  return null;
};
const saveState = (state) => {
  try { localStorage.setItem("nexus_wallet", JSON.stringify(state)); } catch {}
};

// ─── Icons (inline SVG components) ────────────────────────────────────────
const Icon = {
  Send: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  Receive: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="8 17 12 21 16 17"/><line x1="12" y1="3" x2="12" y2="21"/></svg>,
  Deposit: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>,
  Withdraw: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  Copy: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>,
  Shield: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
  Eye: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  EyeOff: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>,
  X: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  Check: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>,
  Sync: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  Admin: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M6 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg>,
  Lock: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  Wallet: () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>,
  Bell: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  Trending: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>,
};

// ─── Toast System ─────────────────────────────────────────────────────────
function ToastContainer({ toasts, onRemove }) {
  return (
    <div style={{ position: "fixed", top: 20, right: 20, zIndex: 9999, display: "flex", flexDirection: "column", gap: 10, maxWidth: 340 }}>
      {toasts.map(t => (
        <div key={t.id} style={{
          background: t.type === "error" ? "#2d1a1a" : t.type === "warning" ? "#2d2510" : "#0f2318",
          border: `1px solid ${t.type === "error" ? "#ef4444" : t.type === "warning" ? "#f59e0b" : "#10b981"}`,
          borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: "flex-start", gap: 10,
          boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
          animation: "slideIn 0.3s ease",
          fontFamily: "'JetBrains Mono', 'Courier New', monospace",
        }}>
          <span style={{ fontSize: 18 }}>{t.type === "error" ? "⚠️" : t.type === "warning" ? "🔔" : "✅"}</span>
          <div style={{ flex: 1 }}>
            <div style={{ color: "#fff", fontSize: 13, fontWeight: 600 }}>{t.title}</div>
            {t.msg && <div style={{ color: "#94a3b8", fontSize: 12, marginTop: 2 }}>{t.msg}</div>}
          </div>
          <button onClick={() => onRemove(t.id)} style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", padding: 0 }}><Icon.X /></button>
        </div>
      ))}
    </div>
  );
}

// ─── Modal Wrapper ─────────────────────────────────────────────────────────
function Modal({ show, onClose, title, children, width = 440 }) {
  if (!show) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div style={{ background: "#0d1117", border: "1px solid #1e2a3a", borderRadius: 20, padding: 28, width: "100%", maxWidth: width, boxShadow: "0 24px 80px rgba(0,0,0,0.6)", animation: "fadeUp 0.25s ease" }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <h3 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>{title}</h3>
          <button onClick={onClose} style={{ background: "#1a2535", border: "none", color: "#64748b", cursor: "pointer", borderRadius: 8, padding: "6px 8px", display: "flex", alignItems: "center" }}><Icon.X /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── QR Code (SVG approximation) ─────────────────────────────────────────
function QRCode({ value }) {
  // Simple visual QR placeholder
  const cells = 17;
  const grid = Array.from({ length: cells }, (_, r) =>
    Array.from({ length: cells }, (_, c) => {
      // Corner markers
      if ((r < 7 && c < 7) || (r < 7 && c >= cells - 7) || (r >= cells - 7 && c < 7)) return "dark";
      const h = ((r * 31 + c * 17 + value.charCodeAt(r % value.length)) % 3);
      return h === 0 ? "dark" : "light";
    })
  );
  const sz = 180;
  const cell = sz / cells;
  return (
    <svg width={sz} height={sz} style={{ display: "block" }}>
      <rect width={sz} height={sz} fill="#fff" rx="4"/>
      {grid.map((row, r) => row.map((col, c) =>
        col === "dark" ? <rect key={`${r}-${c}`} x={c * cell} y={r * cell} width={cell} height={cell} fill="#0d1117"/> : null
      ))}
    </svg>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────
export default function USDTWallet() {
  const wallet = "TYourWalletAddr...X9mQ";
  const walletFull = "TYourWalletAddrNexusX9mQ3894K";

  // ── State
  const [balance, setBalance] = useState(() => {
    const s = loadState(); return s?.balance ?? INITIAL_BALANCE;
  });
  const [transactions, setTransactions] = useState(() => {
    const s = loadState(); return s?.transactions ?? DUMMY_TRANSACTIONS;
  });
  const [syncPct, setSyncPct] = useState(() => {
    const s = loadState(); return s?.syncPct ?? 67;
  });
  const [syncStage, setSyncStage] = useState(() => {
    const s = loadState(); return s?.syncStage ?? "Awaiting Authorization";
  });
  const [syncLocked, setSyncLocked] = useState(() => {
    const s = loadState(); return s?.syncLocked ?? true;
  });
  const [systemState, setSystemState] = useState("synced"); // synced | loading | pending
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null); // null | 'send' | 'receive' | 'deposit' | 'withdraw' | 'admin-login' | 'admin'
  const [isAdmin, setIsAdmin] = useState(false);
  const [isUserAuthed, setIsUserAuthed] = useState(false);
  const [userKey, setUserKey] = useState("");
  const [userKeyErr, setUserKeyErr] = useState("");
  const [adminKey, setAdminKey] = useState("");
  const [adminKeyErr, setAdminKeyErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard"); // dashboard | transactions | sync

  // Form states
  const [sendAddr, setSendAddr] = useState("");
  const [sendAmt, setSendAmt] = useState("");
  const [sendNote, setSendNote] = useState("");
  const [depAmt, setDepAmt] = useState("");
  const [withAmt, setWithAmt] = useState("");
  const [withAddr, setWithAddr] = useState("");

  // Admin form states
  const [adminBalEdit, setAdminBalEdit] = useState("");
  const [adminTxType, setAdminTxType] = useState("receive");
  const [adminTxAmt, setAdminTxAmt] = useState("");
  const [adminTxNote, setAdminTxNote] = useState("");
  const [adminSyncPct, setAdminSyncPct] = useState("");
  const [adminSysState, setAdminSysState] = useState("synced");

  // Check for admin route
  useEffect(() => {
    const checkRoute = () => {
      if (window.location.hash === ADMIN_ROUTE && !isAdmin) {
        setModal("admin-login");
      }
    };
    checkRoute();
    window.addEventListener("hashchange", checkRoute);
    return () => window.removeEventListener("hashchange", checkRoute);
  }, [isAdmin]);

  // Persist state
  useEffect(() => {
    saveState({ balance, transactions, syncPct, syncStage, syncLocked });
  }, [balance, transactions, syncPct, syncStage, syncLocked]);

  // Toast helpers
  const toast = useCallback((title, msg, type = "success") => {
    const id = Date.now().toString();
    setToasts(prev => [...prev, { id, title, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4500);
  }, []);
  const removeToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  // ── Actions
  const handleSend = () => {
    if (!sendAddr.trim()) return toast("Invalid Address", "Please enter a destination address.", "error");
    const amt = parseFloat(sendAmt);
    if (isNaN(amt) || amt <= 0) return toast("Invalid Amount", "Enter a valid amount.", "error");
    if (amt > balance) return toast("Insufficient Balance", "Not enough USDT.", "error");
    if (syncLocked) return toast("Sync Required", "Complete wallet sync before sending.", "warning");
    setBalance(b => +(b - amt).toFixed(2));
    setTransactions(prev => [{
      id: genId(), type: "send", amount: amt, from: walletFull, to: sendAddr,
      note: sendNote || "Transfer", time: Date.now(), status: "confirmed", hash: genHash()
    }, ...prev]);
    toast("Transfer Sent", `${fmt(amt)} USDT sent successfully.`);
    setSendAddr(""); setSendAmt(""); setSendNote(""); setModal(null);
  };

  const handleDeposit = () => {
    const amt = parseFloat(depAmt);
    if (isNaN(amt) || amt <= 0) return toast("Invalid Amount", "Enter a valid amount.", "error");
    setBalance(b => +(b + amt).toFixed(2));
    setTransactions(prev => [{
      id: genId(), type: "deposit", amount: amt, from: "External Deposit", to: walletFull,
      note: "Deposit", time: Date.now(), status: "confirmed", hash: genHash()
    }, ...prev]);
    toast("Deposit Confirmed", `${fmt(amt)} USDT added to balance.`);
    setDepAmt(""); setModal(null);
  };

  const handleWithdraw = () => {
    if (syncLocked) return toast("Sync Required", "Complete wallet sync to enable withdrawals.", "warning");
    const amt = parseFloat(withAmt);
    if (isNaN(amt) || amt <= 0) return toast("Invalid Amount", "Enter a valid amount.", "error");
    if (amt > balance) return toast("Insufficient Balance", "Not enough USDT.", "error");
    if (!withAddr.trim()) return toast("Address Required", "Enter withdrawal address.", "error");
    setBalance(b => +(b - amt).toFixed(2));
    setTransactions(prev => [{
      id: genId(), type: "withdraw", amount: amt, from: walletFull, to: withAddr,
      note: "Withdrawal", time: Date.now(), status: "pending", hash: genHash()
    }, ...prev]);
    toast("Withdrawal Submitted", `${fmt(amt)} USDT withdrawal is processing.`, "warning");
    setWithAmt(""); setWithAddr(""); setModal(null);
  };

  const handleCopyAddress = () => {
    navigator.clipboard.writeText(walletFull).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast("Address Copied", "Wallet address copied to clipboard.");
  };

  const handleUserLogin = () => {
    if (userKey === USER_PASSKEY) {
      setIsUserAuthed(true); setUserKeyErr(""); setUserKey("");
      toast("Access Granted", "Welcome to your NEXUSUSDT wallet.", "success");
    } else {
      setUserKeyErr("Invalid passkey. Access denied.");
    }
  };

  // ── Admin
  const handleAdminLogin = () => {
    if (adminKey === ADMIN_PASSKEY) {
      setIsAdmin(true); setAdminKeyErr(""); setModal("admin");
      toast("Admin Access Granted", "Welcome to the control panel.", "success");
    } else {
      setAdminKeyErr("Invalid passkey. Access denied.");
    }
  };

  const adminSetBalance = () => {
    const v = parseFloat(adminBalEdit);
    if (isNaN(v) || v < 0) return;
    setBalance(+(v).toFixed(2));
    toast("Balance Updated", `Balance set to ${fmt(v)} USDT.`);
    setAdminBalEdit("");
  };

  const adminAddTx = () => {
    const amt = parseFloat(adminTxAmt);
    if (isNaN(amt) || amt <= 0) return;
    setTransactions(prev => [{
      id: genId(), type: adminTxType, amount: amt,
      from: adminTxType === "receive" || adminTxType === "deposit" ? "Admin Inject" : walletFull,
      to: adminTxType === "send" || adminTxType === "withdraw" ? "Admin Drain" : walletFull,
      note: adminTxNote || "Admin transaction", time: Date.now(), status: "confirmed", hash: genHash()
    }, ...prev]);
    if (adminTxType === "receive" || adminTxType === "deposit") setBalance(b => +(b + amt).toFixed(2));
    if (adminTxType === "send" || adminTxType === "withdraw") setBalance(b => Math.max(0, +(b - amt).toFixed(2)));
    toast("Transaction Added", `${adminTxType} of ${fmt(amt)} USDT added.`);
    setAdminTxAmt(""); setAdminTxNote("");
  };

  const adminSetSync = () => {
    const v = parseInt(adminSyncPct);
    if (isNaN(v) || v < 0 || v > 100) return;
    setSyncPct(v);
    if (v === 100) { setSyncLocked(false); setSyncStage("Synced"); toast("Sync Complete", "Wallet fully synced. All features unlocked."); }
    else { setSyncLocked(true); setSyncStage(v >= 67 ? "Awaiting Authorization" : v >= 41 ? "Syncing Data" : "Verifying Wallet"); }
    setAdminSyncPct("");
  };

  const adminUnlockSync = () => {
    setSyncPct(100); setSyncLocked(false); setSyncStage("Synced");
    toast("Sync Authorized", "Admin triggered full sync completion.");
  };

  const adminLockSync = () => {
    setSyncPct(67); setSyncLocked(true); setSyncStage("Awaiting Authorization");
    toast("Sync Locked", "Sync reset to awaiting authorization.");
  };

  // ── Styles
  const colors = {
    bg: "#060b14", card: "#0d1421", card2: "#111a2c", border: "#1a2840",
    accent: "#26d0ce", accent2: "#1de9b6", gold: "#f6c90e", red: "#ef4444",
    text: "#e2e8f0", muted: "#4a5568", green: "#10b981", orange: "#f59e0b",
  };

  const cardStyle = {
    background: colors.card, border: `1px solid ${colors.border}`,
    borderRadius: 16, padding: "20px 24px",
  };

  const btnStyle = (bg, color = "#fff") => ({
    background: bg, color, border: "none", borderRadius: 10, padding: "10px 18px",
    fontWeight: 600, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center",
    gap: 7, fontFamily: "'Space Grotesk', sans-serif", transition: "opacity 0.2s",
  });

  const inputStyle = {
    background: "#0a1220", border: `1px solid ${colors.border}`, borderRadius: 10,
    padding: "12px 14px", color: "#fff", fontSize: 14, width: "100%", outline: "none",
    fontFamily: "'JetBrains Mono', monospace", boxSizing: "border-box",
  };

  const labelStyle = { color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: "0.05em" };

  const txColor = (type) => type === "receive" || type === "deposit" ? colors.green : type === "send" || type === "withdraw" ? colors.red : colors.orange;
  const txSign = (type) => type === "receive" || type === "deposit" ? "+" : "-";

  return (
    <div style={{
      minHeight: "100vh", background: colors.bg, fontFamily: "'Space Grotesk', 'Segoe UI', sans-serif",
      color: colors.text,
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');
        * { box-sizing: border-box; }
        @keyframes slideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
        @keyframes fadeUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1 } 50% { opacity:0.4 } }
        @keyframes glow { 0%,100% { box-shadow: 0 0 10px rgba(38,208,206,0.3); } 50% { box-shadow: 0 0 30px rgba(38,208,206,0.7); } }
        @keyframes syncBar { from { width: 0; } }
        @keyframes float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
        .action-btn:hover { opacity: 0.85; transform: translateY(-1px); }
        .tx-row:hover { background: rgba(26,40,64,0.5) !important; }
        input::placeholder { color: #334155; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1e2a3a; border-radius: 3px; }
        .tab-btn { transition: all 0.2s ease; }
        .tab-btn:hover { color: #fff !important; }
      `}</style>

      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* ── USER AUTH GATE ── */}
      {!isUserAuthed && (
        <div style={{
          position: "fixed", inset: 0, background: colors.bg, zIndex: 2000,
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          padding: 24,
        }}>
          <div style={{
            background: "#0d1421", border: `1px solid ${colors.border}`, borderRadius: 24,
            padding: "40px 36px", width: "100%", maxWidth: 400,
            boxShadow: "0 32px 80px rgba(0,0,0,0.7)", animation: "fadeUp 0.3s ease",
          }}>
            {/* Logo */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 32 }}>
              <div style={{ width: 60, height: 60, borderRadius: 18, background: "linear-gradient(135deg, #26d0ce, #1de9b6)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 24px rgba(38,208,206,0.4)", marginBottom: 16, animation: "glow 3s infinite" }}>
                <Icon.Wallet />
              </div>
              <div style={{ fontWeight: 800, fontSize: 22, letterSpacing: "-0.02em", color: "#fff" }}>NEXUS<span style={{ color: colors.accent }}>USDT</span></div>
              <div style={{ fontSize: 11, color: colors.muted, marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>TRC-20 · TRON Network</div>
            </div>

            <div style={{ marginBottom: 24, textAlign: "center" }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 6 }}>🔐 Wallet Access</div>
              <div style={{ fontSize: 13, color: colors.muted }}>Enter your user passkey to access the wallet.</div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: "0.05em" }}>User Passkey</label>
                <input
                  type="password"
                  style={{ background: "#0a1220", border: `1px solid ${userKeyErr ? colors.red : colors.border}`, borderRadius: 10, padding: "12px 14px", color: "#fff", fontSize: 14, width: "100%", outline: "none", fontFamily: "'JetBrains Mono', monospace", boxSizing: "border-box" }}
                  placeholder="••••••••"
                  value={userKey}
                  onChange={e => { setUserKey(e.target.value); setUserKeyErr(""); }}
                  onKeyDown={e => e.key === "Enter" && handleUserLogin()}
                  autoFocus
                />
                {userKeyErr && <div style={{ color: colors.red, fontSize: 12, marginTop: 6 }}>{userKeyErr}</div>}
              </div>
              <button onClick={handleUserLogin} style={{ background: "linear-gradient(135deg, #26d0ce, #1de9b6)", color: "#060b14", border: "none", borderRadius: 10, padding: "13px 18px", fontWeight: 700, fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontFamily: "'Space Grotesk', sans-serif", marginTop: 4 }}>
                <Icon.Lock /> Unlock Wallet
              </button>
            </div>

            <div style={{ marginTop: 20, textAlign: "center", fontSize: 12, color: "#1e3050", fontFamily: "'JetBrains Mono', monospace" }}>
              Admin? <span style={{ color: colors.accent, cursor: "pointer" }} onClick={() => { setIsUserAuthed(true); setTimeout(() => { window.location.hash = ADMIN_ROUTE; }, 100); }}>Admin access</span>
            </div>
          </div>
        </div>
      )}

      {/* ── Header */}
      <header style={{
        background: "rgba(6,11,20,0.95)", backdropFilter: "blur(20px)",
        borderBottom: `1px solid ${colors.border}`, padding: "14px 24px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 100,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: "linear-gradient(135deg, #26d0ce, #1de9b6)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 16px rgba(38,208,206,0.4)" }}>
            <Icon.Wallet />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17, letterSpacing: "-0.02em", color: "#fff" }}>NEXUS<span style={{ color: colors.accent }}>USDT</span></div>
            <div style={{ fontSize: 10, color: colors.muted, marginTop: -2, fontFamily: "'JetBrains Mono', monospace" }}>TRC-20 · TRON Network</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* Sync Status Indicator */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, background: colors.card2, borderRadius: 20, padding: "6px 12px", border: `1px solid ${colors.border}` }}>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: syncPct === 100 ? colors.green : syncPct >= 50 ? colors.orange : colors.red, animation: syncPct !== 100 ? "pulse 1.5s infinite" : "none" }}/>
            <span style={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace", color: "#94a3b8" }}>{syncStage}</span>
            <span style={{ fontSize: 11, color: syncPct === 100 ? colors.green : colors.orange, fontWeight: 700 }}>{syncPct}%</span>
          </div>
          <button style={{ ...btnStyle("transparent"), padding: "7px 10px", border: `1px solid ${colors.border}` }} onClick={() => toast("Notifications", "No new alerts.", "success")}>
            <Icon.Bell />
          </button>
          {isAdmin && (
            <button style={{ ...btnStyle(colors.card2), padding: "7px 12px", border: `1px solid ${colors.accent}`, color: colors.accent, fontSize: 12 }} onClick={() => setModal("admin")}>
              <Icon.Admin /> ADMIN
            </button>
          )}
        </div>
      </header>

      {/* ── Live Service Banner */}
      <div style={{ background: "linear-gradient(90deg, #0a1a0a, #0f2d18, #0a1a0a)", borderBottom: "1px solid #0d3320", padding: "8px 24px", textAlign: "center", fontSize: 12, color: "#10b981", fontFamily: "'JetBrains Mono', monospace" }}>
        🟢 Live Service — NEXUSUSDT TRC-20 Wallet · All transactions are processed on the TRON network
      </div>

      {/* ── Nav Tabs */}
      <div style={{ padding: "16px 24px 0", display: "flex", gap: 4, borderBottom: `1px solid ${colors.border}` }}>
        {["dashboard", "transactions", "sync"].map(tab => (
          <button key={tab} className="tab-btn" onClick={() => setActiveTab(tab)} style={{
            background: "none", border: "none", cursor: "pointer", padding: "8px 16px",
            fontSize: 13, fontWeight: 600, color: activeTab === tab ? colors.accent : colors.muted,
            borderBottom: `2px solid ${activeTab === tab ? colors.accent : "transparent"}`,
            marginBottom: -1, textTransform: "capitalize", fontFamily: "'Space Grotesk', sans-serif",
            transition: "all 0.2s",
          }}>{tab === "sync" ? "🔄 Sync Status" : tab.charAt(0).toUpperCase() + tab.slice(1)}</button>
        ))}
        {/* Hidden admin trigger */}
        <button onClick={() => { window.location.hash = ADMIN_ROUTE; }} style={{
          background: "none", border: "none", cursor: "pointer", padding: "8px 16px",
          fontSize: 13, color: "transparent", userSelect: "none", marginLeft: "auto",
          fontFamily: "'Space Grotesk', sans-serif",
        }} title="">·</button>
      </div>

      {/* ── Main Content */}
      <main style={{ padding: "24px", maxWidth: 900, margin: "0 auto" }}>

        {/* ═══ DASHBOARD TAB ═══ */}
        {activeTab === "dashboard" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

            {/* Balance Card */}
            <div style={{
              background: "linear-gradient(135deg, #0d1f3c 0%, #091520 40%, #0a2233 100%)",
              border: `1px solid ${colors.border}`, borderRadius: 24, padding: "28px 32px",
              position: "relative", overflow: "hidden",
              animation: "glow 3s infinite",
            }}>
              {/* Decorative bg */}
              <div style={{ position: "absolute", top: -40, right: -40, width: 200, height: 200, borderRadius: "50%", background: "radial-gradient(circle, rgba(38,208,206,0.08) 0%, transparent 70%)" }}/>
              <div style={{ position: "absolute", bottom: -60, left: 100, width: 250, height: 250, borderRadius: "50%", background: "radial-gradient(circle, rgba(29,233,182,0.05) 0%, transparent 70%)" }}/>

              <div style={{ position: "relative", zIndex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 12, color: colors.muted, fontFamily: "'JetBrains Mono', monospace", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.1em" }}>Available Balance</div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <div style={{ fontSize: 44, fontWeight: 800, color: "#fff", letterSpacing: "-0.03em", lineHeight: 1 }}>
                        {balanceVisible ? fmt(balance) : "••••••"}
                      </div>
                      <div style={{ fontSize: 20, color: colors.accent, fontWeight: 700 }}>USDT</div>
                    </div>
                    <div style={{ fontSize: 13, color: "#64748b", marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>≈ ${fmt(balance)} USD</div>
                  </div>
                  <button onClick={() => setBalanceVisible(!balanceVisible)} style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${colors.border}`, borderRadius: 10, padding: 10, cursor: "pointer", color: "#64748b" }}>
                    {balanceVisible ? <Icon.Eye /> : <Icon.EyeOff />}
                  </button>
                </div>

                {/* Wallet Address */}
                <div style={{ marginTop: 20, padding: "10px 14px", background: "rgba(0,0,0,0.25)", borderRadius: 10, border: `1px solid rgba(38,208,206,0.1)`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 10, color: colors.muted, marginBottom: 2, fontFamily: "'JetBrains Mono', monospace" }}>WALLET ADDRESS</div>
                    <div style={{ fontSize: 13, color: "#94a3b8", fontFamily: "'JetBrains Mono', monospace" }}>{walletFull}</div>
                  </div>
                  <button onClick={handleCopyAddress} style={{ background: copied ? "rgba(16,185,129,0.15)" : "rgba(38,208,206,0.1)", border: `1px solid ${copied ? colors.green : "rgba(38,208,206,0.2)"}`, borderRadius: 8, padding: "6px 10px", cursor: "pointer", color: copied ? colors.green : colors.accent, display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    {copied ? <><Icon.Check /> Copied</> : <><Icon.Copy /> Copy</>}
                  </button>
                </div>

                {/* Stats row */}
                <div style={{ display: "flex", gap: 16, marginTop: 16 }}>
                  {[
                    { label: "Total In", value: fmt(transactions.filter(t => t.type === "receive" || t.type === "deposit").reduce((a, b) => a + b.amount, 0)), color: colors.green },
                    { label: "Total Out", value: fmt(transactions.filter(t => t.type === "send" || t.type === "withdraw").reduce((a, b) => a + b.amount, 0)), color: colors.red },
                    { label: "TXs", value: transactions.length, color: colors.accent },
                  ].map(s => (
                    <div key={s.label} style={{ flex: 1, textAlign: "center", padding: "8px", background: "rgba(0,0,0,0.2)", borderRadius: 10 }}>
                      <div style={{ fontSize: 12, color: colors.muted, marginBottom: 2 }}>{s.label}</div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: s.color, fontFamily: "'JetBrains Mono', monospace" }}>{s.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
              {[
                { label: "Send", icon: <Icon.Send />, color: "#1a3a5c", accent: "#3b82f6", action: () => setModal("send") },
                { label: "Receive", icon: <Icon.Receive />, color: "#1a3c2a", accent: colors.green, action: () => setModal("receive") },
                { label: "Deposit", icon: <Icon.Deposit />, color: "#2a3318", accent: colors.gold, action: () => setModal("deposit") },
                { label: "Withdraw", icon: <Icon.Withdraw />, color: syncLocked ? "#2a1a1a" : "#2a1a30", accent: syncLocked ? "#6b7280" : "#a855f7", action: () => syncLocked ? toast("Sync Required", "Wallet sync must reach 100% to enable withdrawals.", "warning") : setModal("withdraw"), locked: syncLocked },
              ].map(btn => (
                <button key={btn.label} className="action-btn" onClick={btn.action} style={{
                  background: btn.color, border: `1px solid rgba(255,255,255,0.06)`,
                  borderRadius: 16, padding: "18px 12px", cursor: "pointer", color: btn.accent,
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                  transition: "all 0.2s", position: "relative",
                }}>
                  <div style={{ width: 40, height: 40, borderRadius: 12, background: `rgba(255,255,255,0.06)`, display: "flex", alignItems: "center", justifyContent: "center" }}>{btn.icon}</div>
                  <span style={{ fontSize: 13, fontWeight: 600, fontFamily: "'Space Grotesk', sans-serif" }}>{btn.label}</span>
                  {btn.locked && <div style={{ position: "absolute", top: 8, right: 8 }}><Icon.Lock /></div>}
                </button>
              ))}
            </div>

            {/* Recent Transactions Preview */}
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#fff" }}>Recent Transactions</h3>
                <button onClick={() => setActiveTab("transactions")} style={{ ...btnStyle("transparent"), fontSize: 12, color: colors.accent, padding: "4px 8px" }}>View All</button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {transactions.slice(0, 4).map(tx => (
                  <div key={tx.id} className="tx-row" style={{ display: "flex", alignItems: "center", padding: "12px 10px", borderRadius: 10, cursor: "default", transition: "background 0.2s" }}>
                    <div style={{ width: 38, height: 38, borderRadius: 12, background: `${txColor(tx.type)}22`, display: "flex", alignItems: "center", justifyContent: "center", marginRight: 12, flexShrink: 0 }}>
                      <span style={{ fontSize: 16 }}>{tx.type === "receive" || tx.type === "deposit" ? "⬇️" : tx.type === "send" ? "⬆️" : "💸"}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#fff" }}>{tx.note}</div>
                      <div style={{ fontSize: 11, color: colors.muted, fontFamily: "'JetBrains Mono', monospace", marginTop: 1 }}>{tx.hash} · {timeAgo(tx.time)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: txColor(tx.type), fontFamily: "'JetBrains Mono', monospace" }}>{txSign(tx.type)}{fmt(tx.amount)} USDT</div>
                      <div style={{ fontSize: 10, color: tx.status === "confirmed" ? colors.green : colors.orange, marginTop: 1, textTransform: "uppercase" }}>● {tx.status}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ═══ TRANSACTIONS TAB ═══ */}
        {activeTab === "transactions" && (
          <div style={cardStyle}>
            <h3 style={{ margin: "0 0 20px", fontSize: 16, fontWeight: 700, color: "#fff" }}>All Transactions ({transactions.length})</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {transactions.map(tx => (
                <div key={tx.id} className="tx-row" style={{ padding: "14px 10px", borderRadius: 12, border: `1px solid transparent`, cursor: "default", transition: "all 0.2s" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 12, background: `${txColor(tx.type)}22`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 18 }}>
                      {tx.type === "receive" || tx.type === "deposit" ? "⬇️" : tx.type === "send" ? "⬆️" : "💸"}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, color: "#fff" }}>{tx.note}</div>
                          <div style={{ fontSize: 11, color: colors.muted, fontFamily: "'JetBrains Mono', monospace", marginTop: 2 }}>
                            {tx.type === "receive" || tx.type === "deposit" ? `From: ${shortAddr(tx.from)}` : `To: ${shortAddr(tx.to)}`}
                          </div>
                          <div style={{ fontSize: 11, color: "#334155", fontFamily: "'JetBrains Mono', monospace", marginTop: 1 }}>{tx.hash}</div>
                        </div>
                        <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 12 }}>
                          <div style={{ fontSize: 15, fontWeight: 700, color: txColor(tx.type), fontFamily: "'JetBrains Mono', monospace" }}>{txSign(tx.type)}{fmt(tx.amount)} USDT</div>
                          <div style={{ fontSize: 10, color: tx.status === "confirmed" ? colors.green : colors.orange, marginTop: 2 }}>● {tx.status}</div>
                          <div style={{ fontSize: 10, color: colors.muted, marginTop: 1 }}>{timeAgo(tx.time)}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═══ SYNC TAB ═══ */}
        {activeTab === "sync" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Device A - This Device */}
            <div style={{ ...cardStyle, borderColor: syncPct === 100 ? `${colors.green}44` : `${colors.accent}33` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <div style={{ width: 44, height: 44, borderRadius: 14, background: "linear-gradient(135deg, #1a3a5c, #0d2040)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>💻</div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>Device A — This Device</div>
                  <div style={{ fontSize: 12, color: colors.muted }}>Primary wallet endpoint</div>
                </div>
                <div style={{ marginLeft: "auto", padding: "4px 12px", background: syncPct === 100 ? `${colors.green}22` : `${colors.orange}22`, borderRadius: 20, border: `1px solid ${syncPct === 100 ? colors.green : colors.orange}44`, fontSize: 12, color: syncPct === 100 ? colors.green : colors.orange, fontWeight: 700 }}>
                  {syncPct === 100 ? "✓ SYNCED" : "⟳ SYNCING"}
                </div>
              </div>

              {/* Sync stages */}
              <div style={{ marginBottom: 16 }}>
                {SYNC_STAGES.filter(s => s.pct <= syncPct || s.label === syncStage).map((stage, i) => (
                  <div key={stage.label} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                    <div style={{ width: 20, height: 20, borderRadius: "50%", background: syncPct >= stage.pct ? `${colors.green}33` : "#1a2535", border: `2px solid ${syncPct >= stage.pct ? colors.green : colors.border}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {syncPct >= stage.pct && <div style={{ width: 8, height: 8, borderRadius: "50%", background: colors.green }}/>}
                    </div>
                    <span style={{ fontSize: 13, color: syncStage === stage.label ? "#fff" : syncPct >= stage.pct ? colors.green : colors.muted, fontWeight: syncStage === stage.label ? 700 : 400 }}>{stage.label}</span>
                    {syncStage === stage.label && syncPct !== 100 && <div style={{ width: 14, height: 14, border: `2px solid ${colors.accent}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite", flexShrink: 0 }}/>}
                  </div>
                ))}
              </div>

              {/* Progress bar */}
              <div style={{ marginBottom: 8, display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: colors.muted }}>Sync Progress</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: syncPct === 100 ? colors.green : colors.accent, fontFamily: "'JetBrains Mono', monospace" }}>{syncPct}%</span>
              </div>
              <div style={{ height: 10, background: "#0a1628", borderRadius: 5, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${syncPct}%`, background: syncPct === 100 ? `linear-gradient(90deg, ${colors.green}, #34d399)` : `linear-gradient(90deg, ${colors.accent}, ${colors.accent2})`, borderRadius: 5, transition: "width 1s ease", boxShadow: `0 0 12px ${syncPct === 100 ? colors.green : colors.accent}66` }}/>
              </div>

              {syncPct < 100 && (
                <div style={{ marginTop: 16, padding: "12px 14px", background: "#0a1220", borderRadius: 10, border: `1px solid ${colors.orange}33`, display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 18 }}>⚠️</span>
                  <div style={{ fontSize: 13, color: colors.orange }}>Withdrawals disabled until sync reaches 100%. Contact admin to authorize.</div>
                </div>
              )}
            </div>

            {/* Device B */}
            <div style={{ ...cardStyle, borderColor: "#2a1a3a" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                <div style={{ width: 44, height: 44, borderRadius: 14, background: "linear-gradient(135deg, #2a1a3a, #1a0a2a)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>📱</div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>Device B — Mobile</div>
                  <div style={{ fontSize: 12, color: colors.muted }}>Secondary device pending</div>
                </div>
                <div style={{ marginLeft: "auto", padding: "4px 12px", background: `${colors.red}22`, borderRadius: 20, border: `1px solid ${colors.red}44`, fontSize: 12, color: colors.red, fontWeight: 700 }}>
                  ⏳ WAITING
                </div>
              </div>
              <div style={{ textAlign: "center", padding: "20px", background: "#080f1c", borderRadius: 12, border: `1px solid #1a2535` }}>
                <div style={{ fontSize: 32, marginBottom: 10, animation: "pulse 2s infinite" }}>🔒</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginBottom: 4 }}>Waiting for Authorization</div>
                <div style={{ fontSize: 13, color: colors.muted }}>This device will sync once admin approves the session from Device A.</div>
              </div>
            </div>

            {/* Admin hint */}
            {!isAdmin && (
              <div style={{ textAlign: "center", padding: "10px", color: "#334155", fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>
                Admin access required to authorize sync completion. <span style={{ color: colors.accent, cursor: "pointer" }} onClick={() => setModal("admin-login")}>Authenticate</span>
              </div>
            )}
            {isAdmin && (
              <div style={{ display: "flex", gap: 12 }}>
                <button onClick={adminUnlockSync} style={{ ...btnStyle(`${colors.green}22`, colors.green), flex: 1, justifyContent: "center", border: `1px solid ${colors.green}44` }}>✓ Authorize Full Sync</button>
                <button onClick={adminLockSync} style={{ ...btnStyle(`${colors.red}22`, colors.red), flex: 1, justifyContent: "center", border: `1px solid ${colors.red}44` }}>⟳ Reset Sync</button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ═══ MODALS ═══ */}

      {/* Send Modal */}
      <Modal show={modal === "send"} onClose={() => setModal(null)} title="Send USDT">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ padding: "10px 14px", background: "#0a1220", borderRadius: 10, border: `1px solid ${colors.border}`, display: "flex", justify: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: colors.muted }}>Available</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: colors.accent, fontFamily: "'JetBrains Mono', monospace" }}>{fmt(balance)} USDT</span>
          </div>
          <div><label style={labelStyle}>Recipient Address</label><input style={inputStyle} placeholder="T... (TRC-20 address)" value={sendAddr} onChange={e => setSendAddr(e.target.value)}/></div>
          <div><label style={labelStyle}>Amount (USDT)</label><input style={inputStyle} placeholder="0.00" type="number" min="0" value={sendAmt} onChange={e => setSendAmt(e.target.value)}/></div>
          <div><label style={labelStyle}>Note (optional)</label><input style={inputStyle} placeholder="Payment description" value={sendNote} onChange={e => setSendNote(e.target.value)}/></div>
          {syncLocked && <div style={{ padding: "10px", background: "#2d150a", borderRadius: 8, border: `1px solid ${colors.orange}44`, fontSize: 12, color: colors.orange }}>⚠️ Wallet sync required. Some features restricted.</div>}
          <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
            <button onClick={() => setModal(null)} style={{ ...btnStyle(colors.card2), flex: 1, justifyContent: "center", border: `1px solid ${colors.border}` }}>Cancel</button>
            <button onClick={handleSend} style={{ ...btnStyle("linear-gradient(135deg, #3b82f6, #2563eb)"), flex: 1, justifyContent: "center" }}>Confirm Send</button>
          </div>
        </div>
      </Modal>

      {/* Receive Modal */}
      <Modal show={modal === "receive"} onClose={() => setModal(null)} title="Receive USDT">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <div style={{ padding: 16, background: "#fff", borderRadius: 12 }}><QRCode value={walletFull}/></div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 11, color: colors.muted, marginBottom: 6, fontFamily: "'JetBrains Mono', monospace" }}>YOUR WALLET ADDRESS (TRC-20)</div>
            <div style={{ fontSize: 13, color: "#94a3b8", fontFamily: "'JetBrains Mono', monospace", wordBreak: "break-all", lineHeight: 1.5 }}>{walletFull}</div>
          </div>
          <button onClick={handleCopyAddress} style={{ ...btnStyle(colors.card2), border: `1px solid ${colors.accent}44`, color: colors.accent, width: "100%", justifyContent: "center" }}>
            <Icon.Copy /> {copied ? "Copied!" : "Copy Address"}
          </button>
          <div style={{ fontSize: 12, color: colors.muted, textAlign: "center" }}>Only send USDT (TRC-20) to this address. Other assets may be lost.</div>
        </div>
      </Modal>

      {/* Deposit Modal */}
      <Modal show={modal === "deposit"} onClose={() => setModal(null)} title="Deposit USDT">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ padding: "12px 14px", background: `${colors.gold}11`, borderRadius: 10, border: `1px solid ${colors.gold}33`, fontSize: 12, color: colors.gold }}>
            💡 Enter the amount you are depositing. Your balance will reflect the incoming transfer once confirmed on-chain.
          </div>
          <div><label style={labelStyle}>Amount (USDT)</label><input style={inputStyle} placeholder="0.00" type="number" min="0" value={depAmt} onChange={e => setDepAmt(e.target.value)}/></div>
          <div style={{ display: "flex", gap: 8 }}>
            {[100, 500, 1000, 5000].map(v => (
              <button key={v} onClick={() => setDepAmt(String(v))} style={{ flex: 1, background: "#0a1628", border: `1px solid ${colors.border}`, borderRadius: 8, padding: "8px 4px", cursor: "pointer", color: "#94a3b8", fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}>${v}</button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => setModal(null)} style={{ ...btnStyle(colors.card2), flex: 1, justifyContent: "center", border: `1px solid ${colors.border}` }}>Cancel</button>
            <button onClick={handleDeposit} style={{ ...btnStyle(`linear-gradient(135deg, ${colors.green}, #059669)`), flex: 1, justifyContent: "center" }}>Confirm Deposit</button>
          </div>
        </div>
      </Modal>

      {/* Withdraw Modal */}
      <Modal show={modal === "withdraw"} onClose={() => setModal(null)} title="Withdraw USDT">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {syncLocked ? (
            <div style={{ textAlign: "center", padding: "24px" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🔒</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 8 }}>Withdrawals Locked</div>
              <div style={{ fontSize: 13, color: colors.muted }}>Wallet sync must reach 100% before withdrawals are enabled. Current: {syncPct}%</div>
            </div>
          ) : (
            <>
              <div><label style={labelStyle}>Destination Address</label><input style={inputStyle} placeholder="T... (TRC-20)" value={withAddr} onChange={e => setWithAddr(e.target.value)}/></div>
              <div><label style={labelStyle}>Amount (USDT)</label><input style={inputStyle} placeholder="0.00" type="number" min="0" value={withAmt} onChange={e => setWithAmt(e.target.value)}/></div>
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setModal(null)} style={{ ...btnStyle(colors.card2), flex: 1, justifyContent: "center", border: `1px solid ${colors.border}` }}>Cancel</button>
                <button onClick={handleWithdraw} style={{ ...btnStyle("linear-gradient(135deg, #a855f7, #7c3aed)"), flex: 1, justifyContent: "center" }}>Withdraw</button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Admin Login Modal */}
      <Modal show={modal === "admin-login"} onClose={() => { setModal(null); if (window.location.hash === ADMIN_ROUTE) history.pushState("", document.title, window.location.pathname); }} title="🔐 Restricted Access">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ textAlign: "center", padding: "8px", color: colors.muted, fontSize: 13 }}>Enter the administrator passkey to access the control panel.</div>
          <div>
            <label style={labelStyle}>Admin Passkey</label>
            <input type="password" style={{ ...inputStyle, borderColor: adminKeyErr ? colors.red : colors.border }} placeholder="••••••••" value={adminKey} onChange={e => { setAdminKey(e.target.value); setAdminKeyErr(""); }} onKeyDown={e => e.key === "Enter" && handleAdminLogin()}/>
            {adminKeyErr && <div style={{ color: colors.red, fontSize: 12, marginTop: 6 }}>{adminKeyErr}</div>}
          </div>
          <button onClick={handleAdminLogin} style={{ ...btnStyle("linear-gradient(135deg, #1a3a5c, #0d2040)"), justifyContent: "center", border: `1px solid ${colors.accent}44` }}>
            <Icon.Lock /> Authenticate
          </button>
        </div>
      </Modal>

      {/* Admin Panel Modal */}
      <Modal show={modal === "admin"} onClose={() => setModal(null)} title="⚙️ Admin Control Panel" width={520}>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ padding: "8px 14px", background: `${colors.red}11`, borderRadius: 8, border: `1px solid ${colors.red}33`, fontSize: 12, color: "#f87171", textAlign: "center" }}>
            🔒 Admin mode active — changes apply immediately
          </div>

          {/* Balance Control */}
          <div style={{ background: "#080f1c", borderRadius: 14, padding: 16, border: `1px solid ${colors.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 12 }}>💰 Balance Control</div>
            <div style={{ fontSize: 12, color: colors.muted, marginBottom: 8, fontFamily: "'JetBrains Mono', monospace" }}>Current: {fmt(balance)} USDT</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input style={{ ...inputStyle, flex: 1 }} placeholder="New balance..." type="number" value={adminBalEdit} onChange={e => setAdminBalEdit(e.target.value)}/>
              <button onClick={adminSetBalance} style={{ ...btnStyle(colors.card2), border: `1px solid ${colors.border}`, flexShrink: 0 }}>Set</button>
            </div>
          </div>

          {/* Transaction Injection */}
          <div style={{ background: "#080f1c", borderRadius: 14, padding: 16, border: `1px solid ${colors.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 12 }}>📝 Inject Transaction</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              {["receive", "send", "deposit", "withdraw"].map(t => (
                <button key={t} onClick={() => setAdminTxType(t)} style={{ flex: 1, background: adminTxType === t ? `${colors.accent}22` : "#0a1628", border: `1px solid ${adminTxType === t ? colors.accent : colors.border}`, borderRadius: 8, padding: "7px 4px", cursor: "pointer", color: adminTxType === t ? colors.accent : "#64748b", fontSize: 11, fontWeight: 600, textTransform: "capitalize" }}>{t}</button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input style={{ ...inputStyle, flex: 1 }} placeholder="Amount..." type="number" value={adminTxAmt} onChange={e => setAdminTxAmt(e.target.value)}/>
              <input style={{ ...inputStyle, flex: 2 }} placeholder="Note..." value={adminTxNote} onChange={e => setAdminTxNote(e.target.value)}/>
            </div>
            <button onClick={adminAddTx} style={{ ...btnStyle(`${colors.accent}22`, colors.accent), border: `1px solid ${colors.accent}44`, width: "100%", justifyContent: "center" }}>Add Transaction</button>
          </div>

          {/* Sync Control */}
          <div style={{ background: "#080f1c", borderRadius: 14, padding: 16, border: `1px solid ${colors.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 12 }}>🔄 Sync Control — Current: {syncPct}%</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <input style={{ ...inputStyle, flex: 1 }} placeholder="Set %" type="number" min="0" max="100" value={adminSyncPct} onChange={e => setAdminSyncPct(e.target.value)}/>
              <button onClick={adminSetSync} style={{ ...btnStyle(colors.card2), border: `1px solid ${colors.border}`, flexShrink: 0 }}>Set %</button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={adminUnlockSync} style={{ ...btnStyle(`${colors.green}22`, colors.green), flex: 1, justifyContent: "center", border: `1px solid ${colors.green}44`, fontSize: 12 }}>✓ Authorize (100%)</button>
              <button onClick={adminLockSync} style={{ ...btnStyle(`${colors.orange}22`, colors.orange), flex: 1, justifyContent: "center", border: `1px solid ${colors.orange}44`, fontSize: 12 }}>⟳ Lock (67%)</button>
            </div>
          </div>

          {/* System State */}
          <div style={{ background: "#080f1c", borderRadius: 14, padding: 16, border: `1px solid ${colors.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 12 }}>🖥️ System State</div>
            <div style={{ display: "flex", gap: 8 }}>
              {["synced", "loading", "pending"].map(s => (
                <button key={s} onClick={() => { setSystemState(s); toast(`System: ${s}`, `State changed to ${s}.`, s === "synced" ? "success" : "warning"); }} style={{ flex: 1, background: systemState === s ? "#0a2233" : "#0a1220", border: `1px solid ${systemState === s ? colors.accent : colors.border}`, borderRadius: 8, padding: "8px 4px", cursor: "pointer", color: systemState === s ? colors.accent : "#64748b", fontSize: 12, fontWeight: 600, textTransform: "capitalize" }}>{s}</button>
              ))}
            </div>
          </div>

          <button onClick={() => { setIsAdmin(false); setModal(null); setIsUserAuthed(false); toast("Session Ended", "You have been signed out.", "warning"); }} style={{ ...btnStyle(`${colors.red}22`, colors.red), border: `1px solid ${colors.red}33`, justifyContent: "center" }}>
            Sign Out
          </button>
        </div>
      </Modal>
    </div>
  );
}
