/**
 * Payment methods + crypto auto-reconciliation. Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendMessage } from "./telegram.server";

const USDT_BEP20_CONTRACT = "0x55d398326f99059ff775485246999027b3197955";

export async function settings(keys: string[]) {
  const { data } = await supabaseAdmin.from("bot_settings").select("key,value").in("key", keys);
  const out: Record<string, string> = {};
  for (const row of data ?? []) out[row.key as string] = (row.value as string) ?? "";
  return out;
}

export async function paymentConfig() {
  return settings([
    "bkash_number",
    "nagad_number",
    "usdt_bep20_address",
    "binance_pay_id",
    "usdt_rate_bdt",
    "referral_commission_percent",
  ]);
}

/** Creates a unique-amount crypto intent so incoming transfers can be matched automatically. */
export async function createCryptoIntent(
  telegramId: number,
  provider: "binance" | "bep20",
  amount: number,
) {
  const cfg = await paymentConfig();
  // Verification is done by transaction hash / Pay transaction ID, so the user
  // pays the exact amount they typed — no random fingerprint cents.
  const unique = Number(amount.toFixed(2));
  const address = provider === "bep20" ? cfg.usdt_bep20_address : cfg.binance_pay_id;

  const { data, error } = await supabaseAdmin
    .from("crypto_payments")
    .insert({
      telegram_id: telegramId,
      provider,
      expected_amount: amount,
      unique_amount: unique,
      address,
      status: "pending",
    })
    .select("*")
    .single();
  if (error) throw error;
  return { intent: data, address, unique };
}

export async function creditWallet(
  telegramId: number,
  amount: number,
  method: string,
  reference: string,
) {
  const { data: user } = await supabaseAdmin
    .from("bot_users")
    .select("balance")
    .eq("telegram_id", telegramId)
    .maybeSingle();
  if (!user) return null;
  const next = Number(user.balance) + amount;
  await supabaseAdmin.from("bot_users").update({ balance: next }).eq("telegram_id", telegramId);
  await supabaseAdmin.from("transactions").insert({
    telegram_id: telegramId,
    amount,
    kind: "deposit",
    method,
    status: "completed",
    reference,
  });
  await sendMessage(
    telegramId,
    `✅ Deposit confirmed: <b>${amount.toFixed(2)} USDT</b>\n💰 New balance: <b>${next.toFixed(2)} USDT</b>`,
  ).catch(() => undefined);
  return next;
}

/**
 * Polls the BSC chain for incoming USDT (BEP20) transfers to the store wallet
 * and credits any pending intent whose unique amount matches.
 */
export async function reconcileBep20() {
  const apiKey = process.env.BSCSCAN_API_KEY;
  const cfg = await paymentConfig();
  const address = cfg.usdt_bep20_address;
  if (!apiKey || !address) return { checked: 0, credited: 0, skipped: "not configured" };

  const { data: pending } = await supabaseAdmin
    .from("crypto_payments")
    .select("*")
    .eq("status", "pending")
    .eq("provider", "bep20")
    .gte("created_at", new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString());
  if (!pending?.length) return { checked: 0, credited: 0 };

  const url = `https://api.etherscan.io/v2/api?chainid=56&module=account&action=tokentx&contractaddress=${USDT_BEP20_CONTRACT}&address=${address}&page=1&offset=50&sort=desc&apikey=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`BscScan request failed [${res.status}]: ${await res.text()}`);
    return { checked: 0, credited: 0, error: `http ${res.status}` };
  }
  const json = (await res.json()) as { status: string; result?: any[]; message?: string };
  const txs = Array.isArray(json.result) ? json.result : [];

  let credited = 0;
  for (const tx of txs) {
    if (String(tx.to).toLowerCase() !== address.toLowerCase()) continue;
    const value = Number(tx.value) / 10 ** Number(tx.tokenDecimal ?? 18);
    const match = pending.find(
      (p) => Math.abs(Number(p.unique_amount) - value) < 0.005 && !p.tx_hash,
    );
    if (!match) continue;

    const { error } = await supabaseAdmin
      .from("crypto_payments")
      .update({ tx_hash: tx.hash, status: "completed", reconciled_at: new Date().toISOString() })
      .eq("id", match.id)
      .eq("status", "pending");
    if (error) continue;

    await creditWallet(match.telegram_id as number, value, "usdt_bep20", tx.hash);
    credited += 1;
    match.tx_hash = tx.hash;
  }
  return { checked: txs.length, credited };
}

/** Credits a Binance Pay order received through the verified webhook. */
export async function reconcileBinanceOrder(payload: {
  amount: number;
  reference: string;
  payerId?: string;
}) {
  const { data: pending } = await supabaseAdmin
    .from("crypto_payments")
    .select("*")
    .eq("status", "pending")
    .eq("provider", "binance")
    .order("created_at", { ascending: true });

  const match = (pending ?? []).find(
    (p) => Math.abs(Number(p.unique_amount) - payload.amount) < 0.005,
  );
  if (!match) return { credited: false };

  await supabaseAdmin
    .from("crypto_payments")
    .update({
      tx_hash: payload.reference,
      status: "completed",
      reconciled_at: new Date().toISOString(),
    })
    .eq("id", match.id);
  await creditWallet(match.telegram_id as number, payload.amount, "binance_pay", payload.reference);
  return { credited: true };
}

const BSC_RPCS = [
  "https://bsc-dataseed.binance.org",
  "https://bsc-dataseed1.defibit.io",
  "https://rpc.ankr.com/bsc",
];
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function bscRpc(method: string, params: unknown[]) {
  for (const url of BSC_RPCS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { result?: any; error?: any };
      if (json.error) continue;
      return json.result ?? null;
    } catch {
      continue;
    }
  }
  return undefined; // all RPCs failed
}

/**
 * Verifies a user-submitted BEP20 transaction hash directly against a BSC node
 * (no explorer API key needed) and credits the wallet instantly.
 */
export async function verifyBep20TxHash(telegramId: number, rawHash: string) {
  const hash = rawHash.trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(hash)) return { ok: false as const, reason: "format" };

  const cfg = await paymentConfig();
  const address = (cfg.usdt_bep20_address || "").trim().toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) return { ok: false as const, reason: "not_configured" };

  const { data: used } = await supabaseAdmin
    .from("crypto_payments")
    .select("id")
    .eq("tx_hash", hash)
    .maybeSingle();
  if (used) return { ok: false as const, reason: "duplicate" };

  const receipt = await bscRpc("eth_getTransactionReceipt", [hash]);
  if (receipt === undefined) return { ok: false as const, reason: "network" };
  if (!receipt) return { ok: false as const, reason: "not_found" };
  if (String(receipt.status) !== "0x1") return { ok: false as const, reason: "not_found" };

  const pad = (addr: string) => "0x" + "0".repeat(24) + addr.slice(2);
  const logs: any[] = Array.isArray(receipt.logs) ? receipt.logs : [];
  const transfer = logs.find(
    (l) =>
      String(l.address).toLowerCase() === USDT_BEP20_CONTRACT &&
      String(l.topics?.[0]).toLowerCase() === TRANSFER_TOPIC &&
      String(l.topics?.[2]).toLowerCase() === pad(address),
  );
  if (!transfer) return { ok: false as const, reason: "wrong_address" };

  const value = Number(BigInt(transfer.data)) / 1e18;
  if (!(value > 0)) return { ok: false as const, reason: "not_found" };


  const { data: pending } = await supabaseAdmin
    .from("crypto_payments")
    .select("*")
    .eq("telegram_id", telegramId)
    .eq("provider", "bep20")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  const match = (pending ?? []).find(
    (p) => Math.abs(Number(p.unique_amount) - value) < 0.05,
  );

  if (match) {
    const { error } = await supabaseAdmin
      .from("crypto_payments")
      .update({ tx_hash: hash, status: "completed", reconciled_at: new Date().toISOString() })
      .eq("id", match.id)
      .eq("status", "pending");
    if (error) return { ok: false as const, reason: "duplicate" };
  } else {
    const { error } = await supabaseAdmin.from("crypto_payments").insert({
      telegram_id: telegramId,
      provider: "bep20",
      expected_amount: value,
      unique_amount: value,
      address,
      tx_hash: hash,
      status: "completed",
      reconciled_at: new Date().toISOString(),
    });
    if (error) return { ok: false as const, reason: "duplicate" };
  }

  const balance = await creditWallet(telegramId, value, "usdt_bep20", hash);
  return { ok: true as const, amount: value, balance: balance ?? 0 };
}

/**
 * Binance Pay off-chain transfers cannot be verified from a transfer ID without
 * a merchant API key, so the reference is queued for admin approval instead.
 */
export async function submitBinanceReference(telegramId: number, reference: string, amount: number) {
  await supabaseAdmin.from("transactions").insert({
    telegram_id: telegramId,
    amount,
    kind: "deposit",
    method: "binance_pay",
    status: "pending",
    reference: reference.slice(0, 200),
    sender_info: reference.slice(0, 200),
    note: "Binance Pay reference submitted from bot",
  });
}

/**
 * Verifies a Binance Pay transaction ID using the store owner's personal
 * Binance API key (read-only). Calls GET /sapi/v1/pay/transactions, which
 * lists incoming Binance Pay transfers with their transactionId.
 */
export async function verifyBinanceTxId(telegramId: number, rawId: string) {
  const reference = rawId.trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(reference)) return { ok: false as const, reason: "format" };

  const apiKey = process.env.BINANCE_API_KEY;
  const apiSecret = process.env.BINANCE_API_SECRET;
  if (!apiKey || !apiSecret) return { ok: false as const, reason: "not_configured" };

  const { data: used } = await supabaseAdmin
    .from("crypto_payments")
    .select("id")
    .eq("tx_hash", reference)
    .maybeSingle();
  if (used) return { ok: false as const, reason: "duplicate" };

  const { createHmac } = await import("crypto");
  const endTime = Date.now();
  const startTime = endTime - 1000 * 60 * 60 * 24 * 7; // Binance allows up to 90 days
  const query = `startTime=${startTime}&endTime=${endTime}&limit=100&timestamp=${endTime}&recvWindow=60000`;
  const signature = createHmac("sha256", apiSecret).update(query).digest("hex");

  const res = await fetch(`https://api.binance.com/sapi/v1/pay/transactions?${query}&signature=${signature}`, {
    headers: { "X-MBX-APIKEY": apiKey },
  });
  if (!res.ok) {
    console.error(`Binance pay lookup failed [${res.status}]: ${await res.text()}`);
    return { ok: false as const, reason: "network" };
  }
  const json = (await res.json()) as {
    code?: string;
    data?: Array<{
      transactionId: string;
      orderType?: string;
      amount: string;
      currency: string;
      payerInfo?: { name?: string; binanceId?: string; accountId?: string };
    }>;
  };
  const rows = Array.isArray(json.data) ? json.data : [];
  const tx = rows.find((r) => String(r.transactionId) === reference);
  if (!tx) return { ok: false as const, reason: "not_found" };

  const value = Number(tx.amount);
  if (!(value > 0)) return { ok: false as const, reason: "wrong_address" }; // outgoing transfer
  if (!["USDT", "BUSD", "USDC"].includes(String(tx.currency).toUpperCase())) {
    return { ok: false as const, reason: "wrong_address" };
  }

  const payer =
    tx.payerInfo?.name || tx.payerInfo?.binanceId || tx.payerInfo?.accountId || "unknown";

  const { data: pending } = await supabaseAdmin
    .from("crypto_payments")
    .select("*")
    .eq("telegram_id", telegramId)
    .eq("provider", "binance")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  const match = (pending ?? []).find((p) => Math.abs(Number(p.unique_amount) - value) < 0.05);
  if (match) {
    const { error } = await supabaseAdmin
      .from("crypto_payments")
      .update({ tx_hash: reference, status: "completed", reconciled_at: new Date().toISOString() })
      .eq("id", match.id)
      .eq("status", "pending");
    if (error) return { ok: false as const, reason: "duplicate" };
  } else {
    const { error } = await supabaseAdmin.from("crypto_payments").insert({
      telegram_id: telegramId,
      provider: "binance",
      expected_amount: value,
      unique_amount: value,
      address: String(payer),
      tx_hash: reference,
      status: "completed",
      reconciled_at: new Date().toISOString(),
    });
    if (error) return { ok: false as const, reason: "duplicate" };
  }

  const balance = await creditWallet(telegramId, value, "binance_pay", reference);
  return { ok: true as const, amount: value, balance: balance ?? 0, payer: String(payer) };
}

/**
 * Read-only Binance Pay connectivity check for the admin console.
 * Confirms the API keys work and lists the most recent incoming Pay transfers
 * so the owner can validate the auto-verify flow without spending anything.
 */
export async function binanceDiagnostics() {
  const apiKey = process.env.BINANCE_API_KEY;
  const apiSecret = process.env.BINANCE_API_SECRET;
  if (!apiKey || !apiSecret) {
    return { ok: false as const, message: "BINANCE_API_KEY / BINANCE_API_SECRET are not configured." };
  }

  const { createHmac } = await import("crypto");
  const endTime = Date.now();
  const startTime = endTime - 1000 * 60 * 60 * 24 * 30;
  const query = `startTime=${startTime}&endTime=${endTime}&limit=20&timestamp=${endTime}&recvWindow=60000`;
  const signature = createHmac("sha256", apiSecret).update(query).digest("hex");

  const res = await fetch(
    `https://api.binance.com/sapi/v1/pay/transactions?${query}&signature=${signature}`,
    { headers: { "X-MBX-APIKEY": apiKey } },
  );
  const body = await res.text();
  if (!res.ok) {
    return { ok: false as const, message: `Binance API error [${res.status}]: ${body.slice(0, 300)}` };
  }
  let rows: any[] = [];
  try {
    const json = JSON.parse(body) as { data?: any[] };
    rows = Array.isArray(json.data) ? json.data : [];
  } catch {
    return { ok: false as const, message: "Unexpected Binance response." };
  }
  const incoming = rows.filter((r) => Number(r.amount) > 0);
  return {
    ok: true as const,
    message: `Connected. ${rows.length} Pay transfer(s) in the last 30 days, ${incoming.length} incoming.`,
    recent: incoming.slice(0, 5).map((r) => ({
      transactionId: String(r.transactionId),
      amount: Number(r.amount),
      currency: String(r.currency),
      payer: r.payerInfo?.name ?? r.payerInfo?.binanceId ?? "unknown",
    })),
  };
}
