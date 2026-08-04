import { createServerFn } from "@tanstack/react-start";
import { requireUnlocked } from "./gate.functions";

export const getStats = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { stats } = await import("./admin.server");
  return stats();
});

export const getUsers = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { search?: string }) => data)
  .handler(async ({ data }) => {
    const { listUsers } = await import("./admin.server");
    return listUsers(data.search ?? "");
  });

export const getProducts = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { listProducts } = await import("./admin.server");
  return listProducts();
});

export const getOrders = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { listOrders } = await import("./admin.server");
  return listOrders();
});

export const getTickets = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { listTickets } = await import("./admin.server");
  return listTickets();
});

export const getChats = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { listChats } = await import("./admin.server");
  return listChats();
});

export const getChatMessages = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { telegramId: number }) => data)
  .handler(async ({ data }) => {
    const { chatMessages } = await import("./admin.server");
    return chatMessages(data.telegramId);
  });

export const sendChatMessage = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { telegramId: number; text: string }) => data)
  .handler(async ({ data }) => {
    const { sendChat } = await import("./admin.server");
    return sendChat(data.telegramId, data.text);
  });

export const sendBroadcast = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { text: string }) => data)
  .handler(async ({ data }) => {
    const { broadcast } = await import("./admin.server");
    return broadcast(data.text);
  });

export const changeBalance = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { telegramId: number; amount: number; note?: string }) => data)
  .handler(async ({ data }) => {
    const { adjustBalance } = await import("./admin.server");
    return adjustBalance(data.telegramId, data.amount, data.note ?? "Admin adjustment");
  });

export const toggleBan = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { telegramId: number; banned: boolean }) => data)
  .handler(async ({ data }) => {
    const { setBanned } = await import("./admin.server");
    return setBanned(data.telegramId, data.banned);
  });

export const upsertProduct = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator(
    (data: {
      id?: string;
      name: string;
      emoji: string;
      description: string;
      category: string;
      price: number;
      is_active: boolean;
      stock_quantity: number;
      low_stock_threshold: number;
      warranty: string;
      image_url?: string;
      delivery_type: string;
      force_out_of_stock?: boolean;
      shared_delivery?: boolean;
      shared_content?: string;
      sort_order: number;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { saveProduct } = await import("./admin.server");
    return saveProduct(data);
  });

export const updateProductFlags = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator(
    (data: {
      id: string;
      force_out_of_stock?: boolean;
      delivery_type?: string;
      is_active?: boolean;
      shared_delivery?: boolean;
      shared_content?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const { setProductFlags } = await import("./admin.server");
    const { id, ...patch } = data;
    return setProductFlags(id, patch);
  });

export const deleteProduct = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const { removeProduct } = await import("./admin.server");
    return removeProduct(data.id);
  });

export const getBotSettings = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { getSettings } = await import("./admin.server");
  return getSettings();
});

export const saveBotSettings = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { values: Record<string, string> }) => data)
  .handler(async ({ data }) => {
    const { saveSettings } = await import("./admin.server");
    return saveSettings(data.values);
  });

export const addProductCodes = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { productId: string; codes: string[] }) => data)
  .handler(async ({ data }) => {
    const { addCodes } = await import("./admin.server");
    return addCodes(data.productId, data.codes);
  });

export const getDeliveryItems = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { productId: string }) => data)
  .handler(async ({ data }) => {
    const { listDeliveryItems } = await import("./admin.server");
    return listDeliveryItems(data.productId);
  });

export const deleteDeliveryItem = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const { removeDeliveryItem } = await import("./admin.server");
    return removeDeliveryItem(data.id);
  });

export const saveDeliveryItem = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { id: string; content: string }) => data)
  .handler(async ({ data }) => {
    const { updateDeliveryItem } = await import("./admin.server");
    return updateDeliveryItem(data.id, data.content);
  });

export const announceProductToUsers = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { productId: string; added?: number }) => data)
  .handler(async ({ data }) => {
    const { announceProduct } = await import("./admin.server");
    return announceProduct(data.productId, data.added);
  });

export const answerTicket = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { id: string; reply: string }) => data)
  .handler(async ({ data }) => {
    const { replyTicket } = await import("./admin.server");
    return replyTicket(data.id, data.reply);
  });

export const getPendingTopups = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { pendingTransactions } = await import("./admin.server");
  return pendingTransactions();
});

export const approveTopup = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const { approveTransaction } = await import("./admin.server");
    return approveTransaction(data.id);
  });

export const fetchButtonLabels = createServerFn({ method: "GET" }).middleware([requireUnlocked]).handler(async () => {
  const { getButtonLabels } = await import("./admin.server");
  return getButtonLabels();
});

export const storeButtonLabels = createServerFn({ method: "POST" }).middleware([requireUnlocked])
  .inputValidator((data: { values: Record<string, string> }) => data)
  .handler(async ({ data }) => {
    const { saveButtonLabels } = await import("./admin.server");
    return saveButtonLabels(data.values);
  });

export const runBinanceTest = createServerFn({ method: "POST" }).middleware([requireUnlocked]).handler(async () => {
  const { testBinance } = await import("./admin.server");
  return testBinance();
});
