const token = process.env.BOT_TOKEN?.trim();
const username = process.env.BOT_USERNAME?.trim().replace(/^@/, "").toLowerCase();
const webhook = process.env.TELEGRAM_WEBHOOK_URL?.trim();
const webhookSecret = process.env.WEBHOOK_SECRET;

async function telegram(method, body = {}) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error(`${method}: нет связи с Telegram API.`);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    throw new Error(`${method}: ошибка Telegram ${data?.error_code || response.status}.`);
  }
  return data.result;
}

async function setup() {
  if (!token || !username) throw new Error("Задайте BOT_TOKEN и BOT_USERNAME.");
  if (webhook) {
    let url;
    try { url = new URL(webhook); } catch { /* Handled by the check below. */ }
    if (url?.protocol !== "https:" || url.pathname !== "/telegram" || url.username || url.password || url.search || url.hash) {
      throw new Error("TELEGRAM_WEBHOOK_URL должен быть HTTPS-адресом Worker с путём /telegram.");
    }
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret || "")) {
      throw new Error("Задайте тот же WEBHOOK_SECRET, что и у Worker.");
    }
  }

  const bot = await telegram("getMe");
  if (bot.username.toLowerCase() !== username) {
    throw new Error("Токен принадлежит другому боту. Проверьте BOT_USERNAME.");
  }

  const commands = await telegram("getMyCommands");
  await telegram("setMyCommands", {
    commands: [
      { command: "start", description: "Открыть расписание" },
      ...commands.filter(({ command }) => command !== "start"),
    ],
  });
  await telegram("setChatMenuButton", { menu_button: { type: "commands" } });
  if (webhook) {
    await telegram("setWebhook", { url: webhook, secret_token: webhookSecret });
  }
  console.log(`Меню /start настроено для @${bot.username}.${webhook ? " Webhook подключён." : ""}`);
}

setup().catch(({ message }) => {
  console.error(message);
  process.exitCode = 1;
});
