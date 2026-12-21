import initialSchedule from "../data/schedule.json";

const DAY_KEYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const DAY_NAMES = [
  "воскресенье",
  "понедельник",
  "вторник",
  "среда",
  "четверг",
  "пятница",
  "суббота",
];
const PAGE_SIZE = 10;
const SEARCH_RESULT_LIMIT = 20;
const ERROR_REPORT_PROMPT = "📝 Опиши ошибку одним сообщением и отправь его ответом на это сообщение.";
const ERROR_REPORT_TITLE = "🆘 Сообщение об ошибке";
const ADMIN_REPLY_TITLE = "💬 Ответ администратора";
const ADMIN_REPLY_HINT = "Чтобы продолжить, ответь на это сообщение.";
const TELEGRAM_TEXT_LIMIT = 4096;
const TELEGRAM_CAPTION_LIMIT = 1024;
const SCHEDULE_MEMORY_CACHE_MS = 30_000;
const WEATHER_CACHE_MS = 5 * 60_000;
const WEATHER_ERROR_CACHE_MS = 60_000;
const SENSOR_MAX_AGE_MS = 3 * 60_000;
const GITHUB_WORKFLOW_DISPATCH_URL = "https://api.github.com/repos/dariafreshovich-coder/college-schedule-bot/actions/workflows/update_schedule.yml/dispatches";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast?latitude=53.76&longitude=87.14&current=temperature_2m,weather_code&daily=temperature_2m_min,temperature_2m_max,weather_code&forecast_days=3&timezone=Asia%2FNovokuznetsk";
const NAVIGATION = {
  today: "Сейчас",
  previous: "◀",
  next: "▶",
  enable: "🔔 Включить",
  disable: "🔕 Выключить",
  more: "Ещё",
  group: "👥 Сменить группу",
  report: "📝 Заметили ошибку?",
  back: "⬅️ Назад к расписанию",
};
const SCHEDULE_BACK_BUTTON = { text: "⬅️ Назад к расписанию", callback_data: "s:b" };
let userColumnsReady = false;
let sensorTableReady = false;
let cachedSchedule;
let cachedWeather = { value: null, expires: 0 };

// 21.12.2026 only. Morning groups count the first “Уроки о важном” as slot 2.
const SHORT_MONDAY = {
  morning: { 1: "08:30–09:40", 2: "09:50–10:20", 3: "10:30–11:40", 4: "11:55–13:05", 5: "13:15–14:25", 6: "15:15–16:25" },
  afternoon: { 1: "08:30–09:40", 2: "10:30–11:40", 3: "11:55–13:05", 4: "13:15–14:25", 5: "14:35–15:05", 6: "15:15–16:25" },
};

const SHORT_TUESDAY = {
  times: { 1: "08:30–09:50", 2: "10:00–11:20", 3: "11:35–12:55", 4: "13:05–14:25", 5: "14:35–15:55" },
  rules: [
    { afterPair: 2, start: "11:20", end: "11:35", text: "🧹 Уборка кабинетов" },
    { afterPair: 5, start: "15:55", text: "🧹 Уборка кабинетов" },
  ],
};

const BELL_SCHEDULES = {
  regular: {
    1: "08:30–10:00",
    2: "10:10–12:10",
    3: "12:25–13:55",
    4: "14:05–16:05",
    5: "16:10–17:30",
  },
  monday: {
    1: "08:30–09:50",
    2: "10:40–12:30",
    3: "12:45–14:05",
    4: "14:15–16:05",
    5: "16:50–17:50",
    6: "16:50–17:50",
  },
  mondayImportantPair: {
    1: "08:30–09:50",
    2: "10:00–10:30",
    3: "10:40–12:30",
    4: "12:45–14:05",
    5: "14:15–16:05",
    6: "16:50–17:50",
  },
};

const BELL_EXTRA_RULES = {
  regular: [
    { pair: 2, afterPair: 1, lunchShift: 1, start: "10:10", end: "10:40", text: "🍽 Обед · 10:10–10:40" },
    { pair: 2, beforePair: 3, lunchShift: 2, start: "10:40", end: "11:10", text: "🍽 Обед · 10:40–11:10" },
    { afterPair: 2, beforePair: 3, start: "12:10", end: "12:25", text: "🧹 Уборка кабинетов" },
    { pair: 4, afterPair: 3, lunchShift: 1, start: "14:05", end: "14:35", text: "🍽 Обед · 14:05–14:35" },
    { pair: 4, beforePair: 5, lunchShift: 2, start: "14:35", end: "15:05", text: "🍽 Обед · 14:35–15:05" },
    { afterPair: 5, start: "17:30", end: "17:40", text: "🧹 Уборка кабинетов" },
  ],
  monday: [
    { pair: 2, afterPair: 1, lunchShift: 1, start: "10:40", end: "11:10", text: "🍽 Обед · 10:40–11:10" },
    { pair: 2, beforePair: 3, lunchShift: 2, start: "11:10", end: "11:40", text: "🍽 Обед · 11:10–11:40" },
    { afterPair: 2, beforePair: 3, start: "12:30", end: "12:45", text: "🧹 Уборка кабинетов" },
    { pair: 4, afterPair: 3, lunchShift: 1, start: "14:15", end: "14:45", text: "🍽 Обед · 14:15–14:45" },
    { pair: 4, beforePair: 5, lunchShift: 2, start: "14:45", end: "15:15", text: "🍽 Обед · 14:45–15:15" },
    { afterPair: 5, start: "17:50", end: "18:00", text: "🧹 Уборка кабинетов" },
    { afterPair: 6, start: "17:50", end: "18:00", text: "🧹 Уборка кабинетов" },
  ],
  mondayImportantPair: [
    { pair: 3, afterPair: 2, lunchShift: 1, start: "10:40", end: "11:10", text: "🍽 Обед · 10:40–11:10" },
    { pair: 3, beforePair: 4, lunchShift: 2, start: "11:10", end: "11:40", text: "🍽 Обед · 11:10–11:40" },
    { afterPair: 3, beforePair: 4, start: "12:30", end: "12:45", text: "🧹 Уборка кабинетов" },
    { pair: 5, afterPair: 4, lunchShift: 1, start: "14:15", end: "14:45", text: "🍽 Обед · 14:15–14:45" },
    { pair: 5, beforePair: 6, lunchShift: 2, start: "14:45", end: "15:15", text: "🍽 Обед · 14:45–15:15" },
    { afterPair: 6, start: "17:50", end: "18:00", text: "🧹 Уборка кабинетов" },
  ],
};

const LUNCH_GROUP_PREFIXES = {
  1: ["тд", "тг", "м", "пкд"],
  2: ["б", "ст", "пд", "з"],
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "GET" && ["/", "/health"].includes(url.pathname)) {
      return new Response("ok");
    }

    if (request.method === "POST" && url.pathname === "/sensor") {
      return receiveSensorReading(request, env);
    }

    if (request.method === "POST" && url.pathname === "/telegram") {
      if (env.WEBHOOK_SECRET) {
        const received = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
        if (received !== env.WEBHOOK_SECRET) {
          return new Response("forbidden", { status: 403 });
        }
      }

      let update;
      try {
        update = await request.json();
      } catch {
        return new Response("bad request", { status: 400 });
      }

      // Telegram gets a quick 200; the actual reply continues in the background.
      ctx.waitUntil(handleUpdate(update, env, ctx));
      return new Response("ok");
    }

    return new Response("not found", { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    if (controller.cron === "*/15 * * * *") {
      // Cloudflare Cron starts the updater automatically. GitHub's own
      // scheduled events remain as a fallback, but are not relied upon.
      ctx.waitUntil(requestScheduleUpdate(env));
      ctx.waitUntil(checkForScheduleChanges(env));
    }
  },
};

async function handleUpdate(update, env, ctx) {
  try {
    await ensureUserScheduleColumns(env);
    if (update.callback_query) {
      await handleCallback(update.callback_query, env, ctx);
      return;
    }
    if (update.message) {
      await handleMessage(update.message, env, ctx);
    }
  } catch (error) {
    console.error("update error", error);
    const chatId = update.message?.chat?.id ?? update.callback_query?.message?.chat?.id;
    if (chatId) {
      await telegram(env, "sendMessage", {
        chat_id: chatId,
        text: "Не смог обработать запрос. Попробуй ещё раз через несколько секунд.",
      });
    }
  }
}

async function handleMessage(message, env, ctx) {
  const chatId = message.chat.id;
  const userId = message.from?.id ?? chatId;
  const text = (message.text || "").trim();
  const command = text.split(/\s+/, 1)[0].split("@")[0].toLowerCase();
  const privateChat = message.chat.type === "private";
  const navigation = privateChat && Object.values(NAVIGATION).includes(text);

  if (await handleAdminErrorReportReply(env, message)) return;

  const quotedMessage = message.reply_to_message;
  const quotedText = quotedMessage?.from?.is_bot ? quotedMessage.text : "";
  const replyingToAdmin = privateChat && quotedText?.startsWith(`${ADMIN_REPLY_TITLE}\n\n`);
  if (replyingToAdmin || (!navigation && quotedText?.startsWith(ERROR_REPORT_PROMPT))) {
    await submitErrorReport(env, message, replyingToAdmin);
    return;
  }

  const knownUser = privateChat && !navigation && !command.startsWith("/") ? await getUser(env, userId) : undefined;
  if (knownUser?.private_screen === "report") {
    await submitErrorReport(env, message);
    return;
  }

  if (privateChat && (navigation || ["/start", "/help", "/group", "/groups", "/today", "/tomorrow", "/refresh", "/notify"].includes(command))) {
    ctx.waitUntil(deleteMessage(env, chatId, message.message_id));
  }

  if (navigation && text === NAVIGATION.more) {
    await sendSettings(env, chatId, userId);
    return;
  }

  if (navigation && text === NAVIGATION.report) {
    await startErrorReport(env, chatId, userId);
    return;
  }

  if (command === "/help") {
    await sendHelp(env, chatId, userId, privateChat);
    return;
  }

  const forceRefresh = command === "/refresh";
  const [data, user] = await Promise.all([
    loadSchedule(env, forceRefresh),
    knownUser === undefined && (privateChat || command === "/start") ? getUser(env, userId) : knownUser,
  ]);

  if (command === "/start") {
    const group = findGroup(data, user?.group_name);
    if (group) {
      await showSchedule(env, chatId, userId, data, 0, { privateChat, user });
    } else {
      await showAuxiliaryScreen(env, chatId, userId, privateChat, "Привет! Напиши часть названия группы или выбери её из списка:", groupsKeyboard(data.groups));
    }
    return;
  }

  if (command === "/group" || command === "/groups" || (navigation && text === NAVIGATION.group)) {
    await showAuxiliaryScreen(
      env,
      chatId,
      userId,
      privateChat,
      "Напиши часть названия группы, например <b>ПКД1-25</b>, или выбери группу из списка:",
      groupsKeyboard(data.groups),
    );
    return;
  }

  if (command === "/today" || command === "/refresh" || (navigation && text === NAVIGATION.today)) {
    await showSchedule(env, chatId, userId, data, 0, { privateChat, user });
    return;
  }

  if (command === "/tomorrow") {
    await showSchedule(env, chatId, userId, data, 1, { privateChat, user });
    return;
  }

  if (navigation && [NAVIGATION.previous, NAVIGATION.next, NAVIGATION.back].includes(text)) {
    const selected = savedScheduleDate(user, env.TIMEZONE || "Asia/Novokuznetsk");
    const day = text === NAVIGATION.back
      ? selected
      : dateFromIso(adjacentDate(selected, text === NAVIGATION.previous ? -1 : 1));
    await showSchedule(env, chatId, userId, data, day, { privateChat, user });
    return;
  }

  if (command === "/notify" || (navigation && [NAVIGATION.enable, NAVIGATION.disable].includes(text))) {
    const enabled = await toggleNotifications(env, userId, navigation ? text === NAVIGATION.enable : null);
    const selected = navigation ? savedScheduleDate(await getUser(env, userId), env.TIMEZONE || "Asia/Novokuznetsk") : 0;
    await showSchedule(env, chatId, userId, data, selected, { privateChat, notice: notificationNotice(enabled) });
    return;
  }

  const typedGroup = findGroup(data, text);
  if (typedGroup) {
    await setGroup(env, userId, typedGroup);
    const notice = `✅ <b>Группа сохранена: ${escapeHtml(typedGroup)}</b>`;
    await showSchedule(env, chatId, userId, data, 0, { privateChat, notice });
    return;
  }

  const matches = findGroups(data, text);
  if (matches.length) {
    const message = matches.length === 1
      ? `Нашла группу: <b>${escapeHtml(matches[0].group)}</b>. Нажми на неё, чтобы сохранить выбор.`
      : `Нашла подходящие группы: <b>${matches.length}</b>. ${matches.length > SEARCH_RESULT_LIMIT ? `Показываю первые ${SEARCH_RESULT_LIMIT}, уточни запрос. ` : ""}Выбери нужную:`;
    await showAuxiliaryScreen(env, chatId, userId, privateChat, message, searchGroupsKeyboard(data.groups, matches));
    return;
  }

  await showAuxiliaryScreen(env, chatId, userId, privateChat, "Не нашла такую группу. Напиши часть названия или введи /group.");
}

async function handleCallback(callback, env, ctx) {
  const callbackId = callback.id;
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const privateChat = callback.message?.chat?.type === "private";
  const userId = callback.from?.id;
  if (!chatId || !messageId || !userId) {
    await answerCallback(env, callbackId);
    return;
  }

  const callbackData = callback.data || "";
  ctx.waitUntil(answerCallback(env, callbackId));
  if (callbackData === "noop") return;

  if (callbackData === "m:s") {
    if (privateChat) {
      await sendSettings(env, chatId, userId, messageId);
    } else {
      await editMessage(env, chatId, messageId, "⚙️ <b>Дополнительно</b>", settingsKeyboard());
    }
    return;
  }

  if (callbackData === "s:w") {
    const text = "🗓 <b>Расписание на неделю</b>\nВыбери день:";
    const markup = weekKeyboard(env.TIMEZONE || "Asia/Novokuznetsk");
    if (privateChat) {
      await showAuxiliaryScreen(env, chatId, userId, privateChat, text, markup, messageId);
    } else {
      await editMessage(env, chatId, messageId, text, markup);
    }
    return;
  }

  if (callbackData === "s:e") {
    await startErrorReport(env, chatId, privateChat ? userId : null, messageId);
    return;
  }

  const data = await loadSchedule(env, callbackData === "m:r");

  if (callbackData === "s:g" || callbackData === "m:g") {
    const text = "Напиши часть названия группы или выбери её из списка:";
    const keyboard = groupsKeyboard(data.groups);
    if (privateChat) {
      await showAuxiliaryScreen(env, chatId, userId, privateChat, text, keyboard, messageId);
    } else {
      await editMessage(env, chatId, messageId, text, keyboard);
    }
    return;
  }

  if (callbackData === "s:b") {
    await editSavedSchedule(env, chatId, messageId, userId, data, "", privateChat);
    return;
  }

  if (callbackData.startsWith("p:")) {
    const page = Number(callbackData.slice(2)) || 0;
    const text = "Выбери свою группу:";
    const keyboard = groupsKeyboard(data.groups, page);
    if (privateChat) {
      await showAuxiliaryScreen(env, chatId, userId, privateChat, text, keyboard, messageId);
    } else {
      await editMessage(env, chatId, messageId, text, keyboard);
    }
    return;
  }

  if (callbackData.startsWith("g:")) {
    const index = Number(callbackData.slice(2));
    const group = data.groups[index];
    if (!group) {
      const text = "Группа не найдена. Открой список заново: /group";
      if (privateChat) {
        await showAuxiliaryScreen(env, chatId, userId, privateChat, text, null, messageId);
      } else {
        await editMessage(env, chatId, messageId, text);
      }
      return;
    }
    await setGroup(env, userId, group);
    const notice = `✅ <b>Группа сохранена: ${escapeHtml(group)}</b>`;
    await editSchedule(env, chatId, messageId, userId, data, 0, notice, privateChat);
    return;
  }

  if (callbackData.startsWith("d:")) {
    const day = callbackData.slice(2);
    const selected = dateFromIso(day);
    if (selected || day === "0" || day === "1") {
      await editSchedule(env, chatId, messageId, userId, data, selected || Number(day), "", privateChat);
    }
    return;
  }

  if (callbackData === "m:n") {
    const enabled = await toggleNotifications(env, userId);
    const notice = notificationNotice(enabled);
    await editSavedSchedule(env, chatId, messageId, userId, data, notice, privateChat);
    return;
  }

  if (callbackData === "m:r") {
    await editSchedule(env, chatId, messageId, userId, data, 0, "", privateChat);
  }
}

async function showSchedule(env, chatId, userId, data, day, { privateChat = false, notice = "", sourceMessageId, user: savedUser } = {}) {
  const user = savedUser === undefined ? await getUser(env, userId) : savedUser;
  const group = findGroup(data, user?.group_name);
  if (!group) {
    return showAuxiliaryScreen(env, chatId, userId, privateChat, "Сначала выбери группу:", groupsKeyboard(data.groups), sourceMessageId);
  }
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const selected = typeof day === "number" ? localDate(day, timezone) : day;
  const weatherLine = await loadWeatherLine(env, selected, timezone);
  const scheduleText = formatSchedule(data, group, selected, timezone, new Date().toISOString(), new Map(), weatherLine);
  const text = notice ? `${notice}\n\n${scheduleText}` : scheduleText;
  const offset = selected.iso === localDate(1, timezone).iso ? 1 : 0;
  const notifications = Boolean(user?.notifications);
  const markup = mainKeyboard(notifications, selected);
  if (privateChat) {
    return showPrivateScreen(env, chatId, userId, {
      screen: scheduleScreen(notifications), text, markup,
      sourceMessageId, selectedDate: selected.iso, offset,
    }, user);
  }
  const result = await sendMessage(env, chatId, text, markup);
  if (result?.ok && result.result?.message_id) {
    await saveScheduleMessage(env, userId, result.result.message_id, offset, selected.iso);
  }
  return result;
}

function savedScheduleDate(user, timezone) {
  const offset = Number(user?.schedule_offset) === 1 ? 1 : 0;
  return dateFromIso(user?.schedule_selected_date) || localDate(offset, timezone);
}

function notificationNotice(enabled) {
  return enabled
    ? "🔔 <b>Уведомления включены.</b>\nБуду присылать новые изменения по этой группе с 07:00 до 00:00."
    : "🔕 <b>Уведомления выключены.</b>";
}

async function editSchedule(env, chatId, messageId, userId, data, day, notice = "", privateChat = false) {
  if (privateChat) {
    await showSchedule(env, chatId, userId, data, day, { privateChat, notice, sourceMessageId: messageId });
    return;
  }
  const user = await getUser(env, userId);
  const group = findGroup(data, user?.group_name);
  if (!group) {
    await editMessage(env, chatId, messageId, "Сначала выбери группу:", groupsKeyboard(data.groups));
    return;
  }
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const selected = typeof day === "number" ? localDate(day, timezone) : day;
  const weatherLine = await loadWeatherLine(env, selected, timezone);
  const scheduleText = formatSchedule(data, group, selected, timezone, new Date().toISOString(), new Map(), weatherLine);
  const text = notice ? `${notice}\n\n${scheduleText}` : scheduleText;
  const result = await editMessage(env, chatId, messageId, text, mainKeyboard(Boolean(user?.notifications), selected));
  if (result?.ok) {
    await saveScheduleMessage(env, userId, messageId, selected.iso === localDate(1, timezone).iso ? 1 : 0, selected.iso);
  }
}

async function editSavedSchedule(env, chatId, messageId, userId, data, notice = "", privateChat = false) {
  const user = await getUser(env, userId);
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const selected = savedScheduleDate(user, timezone);
  if (privateChat) {
    await editSchedule(env, chatId, messageId, userId, data, selected, notice, privateChat);
    return;
  }
  const group = findGroup(data, user?.group_name);
  if (!group) {
    await editMessage(env, chatId, messageId, "Сначала выбери группу:", groupsKeyboard(data.groups));
    return;
  }
  const offset = Number(user?.schedule_offset) === 1 ? 1 : 0;
  const weatherLine = await loadWeatherLine(env, selected, timezone);
  const schedule = formatSchedule(data, group, selected, timezone, new Date().toISOString(), new Map(), weatherLine);
  const text = notice ? `${notice}\n\n${schedule}` : schedule;
  const result = await editMessage(env, chatId, messageId, text, mainKeyboard(Boolean(user?.notifications), selected));
  if (result?.ok) {
    await saveScheduleMessage(env, userId, messageId, offset, selected.iso);
  }
}

async function startErrorReport(env, chatId, userId, sourceMessageId, notice = "") {
  if (!userId) {
    return sendMessage(env, chatId, ERROR_REPORT_PROMPT, {
      force_reply: true, selective: true, input_field_placeholder: "Опишите ошибку",
    });
  }
  const prompt = "📝 Опиши ошибку одним сообщением или пришли один скриншот. Если знаешь номер пары, укажи его.";
  const text = notice ? `${prompt}\n\n${notice}` : prompt;
  return showPrivateScreen(env, chatId, userId, {
    screen: "report", text, sourceMessageId,
    markup: { inline_keyboard: [[{ text: "Отмена", callback_data: "m:s" }]] },
  });
}

function sendSettings(env, chatId, userId, sourceMessageId, text = "⚙️ <b>Дополнительно</b>", finishedReport = false) {
  return showPrivateScreen(env, chatId, userId, { screen: "settings", text, markup: settingsKeyboard(), sourceMessageId, finishedReport });
}

function showAuxiliaryScreen(env, chatId, userId, privateChat, text, markup, sourceMessageId) {
  if (!privateChat) return sendMessage(env, chatId, text, markup);
  return showPrivateScreen(env, chatId, userId, { screen: "auxiliary", text, markup, sourceMessageId });
}

function scheduleScreen(notifications) {
  return notifications ? "schedule:on" : "schedule:off";
}

async function showPrivateScreen(env, chatId, userId, view, user) {
  const { screen, text, markup, sourceMessageId, selectedDate, offset, notify, finishedReport } = view;
  const current = user === undefined ? await getUser(env, userId) : user;
  const savedMessageId = current?.schedule_message_id ?? null;
  const previousMessageId = savedMessageId ?? sourceMessageId;
  const exitsReport = screen !== "report" && (finishedReport || current?.private_screen === "report");
  const reportCutoff = exitsReport
    ? (await env.DB.prepare("SELECT MAX(message_id) AS message_id FROM error_report_messages WHERE chat_id = ?")
      .bind(String(chatId)).first())?.message_id
    : null;

  const removeLegacyKeyboard = Boolean(current?.persistent_navigation);
  let result;
  let messageId = previousMessageId;
  if (messageId && !notify && !removeLegacyKeyboard) {
    result = await editMessage(env, chatId, messageId, text, markup);
    if (isUnchangedMessage(result)) {
      result = { ok: true };
    }
    if (!result?.ok && !cannotEditMessage(result)) return result;
  }
  const sent = !result?.ok;
  if (sent) {
    result = await sendMessage(env, chatId, text, markup, { disable_notification: !notify });
    messageId = result?.result?.message_id;
    if (!result?.ok || !messageId) return result;
  }

  let keyboardRemoval;
  if (removeLegacyKeyboard) {
    keyboardRemoval = await sendMessage(env, chatId, "Кнопки теперь под сообщением.", { remove_keyboard: true }, { disable_notification: true });
  }
  const keyboardRemovalId = keyboardRemoval?.result?.message_id;
  const legacyKeyboard = Number(removeLegacyKeyboard && !keyboardRemoval?.ok);
  const save = env.DB.prepare(
    `INSERT INTO users(telegram_id, schedule_message_id, private_screen, persistent_navigation, schedule_offset, schedule_selected_date)
     VALUES (?, ?, ?, ?, COALESCE(?, 0), ?)
     ON CONFLICT(telegram_id) DO UPDATE SET
       schedule_message_id = excluded.schedule_message_id,
       private_screen = excluded.private_screen,
       persistent_navigation = excluded.persistent_navigation,
       schedule_offset = CASE WHEN excluded.schedule_selected_date IS NULL THEN users.schedule_offset ELSE excluded.schedule_offset END,
       schedule_selected_date = COALESCE(excluded.schedule_selected_date, users.schedule_selected_date)
     WHERE users.schedule_message_id IS ? AND users.private_screen IS ?`,
  ).bind(String(userId), String(messageId), screen, legacyKeyboard, offset ?? null, selectedDate ?? null, savedMessageId, current?.private_screen ?? null);
  let saved;
  try {
    saved = await save.run();
  } catch (error) {
    if (sent) await deleteMessage(env, chatId, messageId);
    if (keyboardRemovalId) await deleteMessage(env, chatId, keyboardRemovalId);
    throw error;
  }
  if (!saved.meta.changes) {
    if (sent) await deleteMessage(env, chatId, messageId);
    if (keyboardRemovalId) await deleteMessage(env, chatId, keyboardRemovalId);
    return null;
  }
  const obsoleteMessage = sent && previousMessageId && String(previousMessageId) !== String(messageId) ? Number(previousMessageId) : null;
  if (keyboardRemovalId && obsoleteMessage) {
    await telegram(env, "deleteMessages", { chat_id: chatId, message_ids: [obsoleteMessage, keyboardRemovalId] });
  } else if (keyboardRemovalId || obsoleteMessage) {
    await deleteMessage(env, chatId, keyboardRemovalId || obsoleteMessage);
  }
  if (reportCutoff != null) {
    await clearReportMessages(env, chatId, reportCutoff);
  }
  return result;
}

async function clearReportMessages(env, chatId, cutoff) {
  const key = String(chatId);
  const expiredBefore = Math.floor(Date.now() / 1000) - 48 * 60 * 60;
  await env.DB.prepare("DELETE FROM error_report_messages WHERE chat_id = ? AND message_id <= ? AND sent_at <= ?")
    .bind(key, cutoff, expiredBefore).run();
  while (true) {
    const { results } = await env.DB.prepare(
      "SELECT message_id FROM error_report_messages WHERE chat_id = ? AND message_id <= ? ORDER BY message_id LIMIT 99",
    ).bind(key, cutoff).all();
    if (!results.length) return;
    const ids = results.map(({ message_id }) => message_id);
    const deleted = await telegram(env, "deleteMessages", { chat_id: chatId, message_ids: ids });
    if (!deleted?.ok) return;
    const placeholders = ids.map(() => "?").join(", ");
    await env.DB.prepare(
      `DELETE FROM error_report_messages WHERE chat_id = ? AND message_id IN (${placeholders})`,
    ).bind(key, ...ids).run();
    if (ids.length < 99) return;
  }
}

function cannotEditMessage(result) {
  return result?.error_code === 400 && /message.*(not found|can't be edited|cannot be edited)/i.test(result.description || "");
}

function isUnchangedMessage(result) {
  return result?.error_code === 400 && result.description?.includes("message is not modified");
}

function isErrorReportAdminChat(env, chatId) {
  const adminChatId = String(env.ERROR_REPORT_CHAT_ID || "").trim();
  return Boolean(adminChatId) && String(chatId) === adminChatId;
}

function extractErrorReportUserId(reportText) {
  const [title, , id] = reportText.split(/\r?\n/, 3);
  if (title !== ERROR_REPORT_TITLE) return null;
  const match = id?.match(/^(?:🆔|ID пользователя|Telegram ID)\s*:?\s*(\d+)\s*$/iu);
  return match?.[1] || null;
}

async function handleAdminErrorReportReply(env, message) {
  if (!isErrorReportAdminChat(env, message.chat?.id)) return false;
  const report = message.reply_to_message;
  if (!report?.from?.is_bot) return false;
  const reportText = report.text || report.caption || "";
  if (!reportText.startsWith(ERROR_REPORT_TITLE)) return false;

  const replyOptions = {
    reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true },
  };
  if (message.is_topic_message && message.message_thread_id) {
    replyOptions.message_thread_id = message.message_thread_id;
  }
  const replyToAdmin = (text) => sendMessage(env, message.chat.id, text, null, replyOptions);
  const userId = extractErrorReportUserId(reportText);
  if (!userId) {
    await replyToAdmin("❌ Не удалось прочитать ID пользователя. Ответь на исходное сообщение с жалобой.");
    return true;
  }
  const text = (message.text || message.caption || "").trim();
  if (!text) {
    await replyToAdmin("Напиши текст ответа на сообщение об ошибке.");
    return true;
  }
  if ([ADMIN_REPLY_TITLE, text, ADMIN_REPLY_HINT].join("\n\n").length > TELEGRAM_TEXT_LIMIT) {
    await replyToAdmin("❌ Ответ слишком длинный. Сократи его или отправь несколькими ответами на жалобу.");
    return true;
  }
  const replyStartedAt = new Date().toISOString();
  const result = await sendMessage(env, userId, `<b>${ADMIN_REPLY_TITLE}</b>\n\n${escapeHtml(text)}\n\n${ADMIN_REPLY_HINT}`);
  if (result?.ok) {
    await env.DB.prepare("UPDATE users SET last_error_report_at = NULL WHERE telegram_id = ? AND last_error_report_at <= ?")
      .bind(userId, replyStartedAt).run();
    await replyToAdmin("✅ Ответ отправлен пользователю.");
  } else {
    const detail = result.retryAfter
      ? `Telegram просит повторить через ${result.retryAfter} сек.`
      : result.description || "Telegram не ответил. Попробуй ещё раз.";
    await replyToAdmin(`❌ <b>Ответ не доставлен</b>\n${escapeHtml(detail)}`);
  }
  return true;
}

async function submitErrorReport(env, message, replyingToAdmin = false) {
  if (message.chat.type !== "private") {
    await sendMessage(env, message.chat.id, "Отправь жалобу в личном чате с ботом, чтобы получить ответ администратора.");
    return;
  }
  const userId = String(message.from?.id ?? message.chat.id);
  const sentAt = message.date ?? Math.floor(Date.now() / 1000);
  if (message.message_id) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO error_report_messages(chat_id, message_id, sent_at) VALUES (?, ?, ?)",
    ).bind(String(message.chat.id), message.message_id, sentAt).run();
  }
  const sourceMessageId = replyingToAdmin ? undefined : message.reply_to_message?.message_id;
  const replyToReporter = (reply) => sendSettings(env, message.chat.id, userId, sourceMessageId, reply, true);
  const retryReport = (notice) => startErrorReport(env, message.chat.id, userId, sourceMessageId, notice);
  const screenshot = Boolean(message.photo?.length || message.document?.mime_type?.startsWith("image/"));
  const text = (screenshot ? message.caption || "" : message.text || "").trim();
  if (message.media_group_id) {
    await retryReport("Пришли, пожалуйста, один скриншот отдельно от альбома.");
    return;
  }
  if (!text && !screenshot) {
    await retryReport("Пришли текст жалобы или скриншот как фото либо файл изображения.");
    return;
  }

  const user = await getUser(env, userId);
  const cooldownMs = 5 * 60 * 1000;
  const lastReportAt = Date.parse(user?.last_error_report_at || "");
  if (Number.isFinite(lastReportAt) && Date.now() - lastReportAt < cooldownMs) {
    const minutesLeft = Math.ceil((cooldownMs - (Date.now() - lastReportAt)) / 60000);
    await replyToReporter(`⏳ Повторно отправить жалобу можно через ${minutesLeft} мин.`);
    return;
  }

  const adminChatId = String(env.ERROR_REPORT_CHAT_ID || "").trim();
  if (!adminChatId) {
    console.error("ERROR_REPORT_CHAT_ID is not configured");
    await replyToReporter("Сообщение подготовлено, но адрес администратора ещё не настроен.");
    return;
  }

  const sender = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "пользователь";
  const username = message.from?.username ? `@${message.from.username}` : "без username";
  const attribution = `👤 ${sender} (${username})`;
  const group = user?.group_name?.replace(/\s+/g, " ").trim() || "не выбрана";
  const scheduleDate = dateFromIso(user?.schedule_selected_date);
  const context = [
    `👥 Группа: ${group}`,
    ...(scheduleDate ? [`📅 Открыто расписание на ${scheduleDate.display}`] : []),
    `🕒 Отправлено: ${formatGeneratedAt(sentAt * 1000, env.TIMEZONE || "Asia/Novokuznetsk")}`,
    ...(replyingToAdmin ? ["↪️ Ответ на сообщение администратора"] : []),
  ];
  const replyHint = "↩️ Ответьте на это сообщение, чтобы отправить ответ пользователю.";
  const detail = text || "Скриншот без подписи.";
  const limit = screenshot ? TELEGRAM_CAPTION_LIMIT : TELEGRAM_TEXT_LIMIT;
  if ([ERROR_REPORT_TITLE, attribution, `🆔 ${userId}`, ...context, "", detail, "", replyHint].join("\n").length > limit) {
    await retryReport(screenshot
      ? "Подпись слишком длинная. Пришли скриншот повторно с короткой подписью."
      : "Сообщение слишком длинное. Сократи описание ошибки.");
    return;
  }
  const report = [
    `<b>${ERROR_REPORT_TITLE}</b>`,
    escapeHtml(attribution),
    `🆔 <code>${userId}</code>`,
    ...context.map(escapeHtml),
    "",
    `<blockquote>${escapeHtml(detail)}</blockquote>`,
    "",
    replyHint,
  ].join("\n");
  const result = screenshot
    ? await telegram(env, "copyMessage", {
      chat_id: adminChatId,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
      caption: report,
      parse_mode: "HTML",
    })
    : await sendMessage(env, adminChatId, report);
  if (result?.ok) {
    const reportedAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO users(telegram_id, notifications, last_error_report_at) VALUES (?, 0, ?) ON CONFLICT(telegram_id) DO UPDATE SET last_error_report_at = excluded.last_error_report_at",
    )
      .bind(userId, reportedAt)
      .run();
    await replyToReporter("✅ Спасибо! Сообщение об ошибке отправлено.");
  } else {
    await replyToReporter("Не удалось отправить сообщение об ошибке. Попробуй ещё раз позже.");
  }
}

async function sendHelp(env, chatId, userId, privateChat) {
  await showAuxiliaryScreen(
    env,
    chatId,
    userId,
    privateChat,
    "<b>Бот расписания</b>\n\n" +
      "👥 выбрать и сохранить группу\n" +
      "📅 смотреть сегодня или завтра\n" +
      "🔄 учитывать изменения и отмены\n" +
      "🔔 получать уведомления о новых изменениях с 07:00 до 00:00\n\n" +
      "Команды: /today, /tomorrow, /group, /notify",
  );
}

async function loadSchedule(env, forceRefresh) {
  const scheduleUrl = env.SCHEDULE_URL;
  if (scheduleUrl && !scheduleUrl.includes("REPLACE_USERNAME")) {
    const started = Date.now();
    if (!forceRefresh && cachedSchedule?.url === scheduleUrl && cachedSchedule.expires > started) {
      return cachedSchedule.data;
    }
    try {
      const response = await fetch(scheduleUrl, forceRefresh ? { cache: "no-store" } : { cf: { cacheTtl: 300 } });
      if (response.ok) {
        const value = await response.json();
        if (value && Array.isArray(value.groups) && value.lessons) {
          if (cachedSchedule?.url !== scheduleUrl || cachedSchedule.started <= started) {
            cachedSchedule = { url: scheduleUrl, data: value, started, expires: Date.now() + SCHEDULE_MEMORY_CACHE_MS };
          }
          return value;
        }
      }
    } catch (error) {
      console.error("schedule fetch error", error);
    }
  }
  return initialSchedule;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function receiveSensorReading(request, env) {
  if (!env.SENSOR_TOKEN) {
    return jsonResponse({ ok: false, error: "sensor endpoint is not configured" }, 503);
  }
  if (request.headers.get("Authorization") !== `Bearer ${env.SENSOR_TOKEN}`) {
    return jsonResponse({ ok: false, error: "unauthorized" }, 401);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid JSON" }, 400);
  }

  const reading = normalizeSensorReading(payload);
  if (!reading) {
    return jsonResponse({ ok: false, error: "invalid sensor payload" }, 422);
  }

  const receivedAt = new Date().toISOString();
  try {
    await ensureSensorTable(env);
    await env.DB.prepare(
      `INSERT INTO weather_sensor_state
        (id, temperature_c, status, updated_at, last_valid_temperature_c, last_valid_at, port, detail, received_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         temperature_c = excluded.temperature_c,
         status = excluded.status,
         updated_at = excluded.updated_at,
         last_valid_temperature_c = excluded.last_valid_temperature_c,
         last_valid_at = excluded.last_valid_at,
         port = excluded.port,
         detail = excluded.detail,
         received_at = excluded.received_at`,
    )
      .bind(
        reading.temperature,
        reading.status,
        reading.updatedAt,
        reading.lastValidTemperature,
        reading.lastValidAt,
        reading.port,
        reading.detail,
        receivedAt,
      )
      .run();
  } catch (error) {
    console.error("sensor reading save error", error);
    return jsonResponse({ ok: false, error: "storage error" }, 500);
  }

  return jsonResponse({ ok: true, received_at: receivedAt });
}

function normalizeSensorReading(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const status = typeof value.status === "string" ? value.status.trim().slice(0, 32) : "";
  if (!status) return null;

  const temperature = nullableNumber(value.temperature_c);
  const lastValidTemperature = nullableNumber(value.last_valid_temperature_c);
  if (
    (temperature !== null && (temperature < -100 || temperature > 150)) ||
    (lastValidTemperature !== null && (lastValidTemperature < -100 || lastValidTemperature > 150))
  ) {
    return null;
  }

  return {
    temperature,
    status,
    updatedAt: nullableText(value.updated_at, 80),
    lastValidTemperature,
    lastValidAt: nullableText(value.last_valid_at, 80),
    port: nullableText(value.port, 32),
    detail: nullableText(value.detail, 500),
  };
}

function nullableNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function nullableText(value, maxLength) {
  if (value === null || value === undefined || value === "") return null;
  return String(value).slice(0, maxLength);
}

async function ensureSensorTable(env) {
  if (sensorTableReady) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS weather_sensor_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      temperature_c REAL,
      status TEXT NOT NULL,
      updated_at TEXT,
      last_valid_temperature_c REAL,
      last_valid_at TEXT,
      port TEXT,
      detail TEXT,
      received_at TEXT NOT NULL
    )`,
  ).run();
  sensorTableReady = true;
}

async function loadSensorTemperature(env) {
  try {
    await ensureSensorTable(env);
    const row = await env.DB.prepare(
      "SELECT temperature_c, status, updated_at, received_at FROM weather_sensor_state WHERE id = 1",
    ).first();
    const temperature = Number(row?.temperature_c);
    if (String(row?.status || "").toLowerCase() !== "ok" || !Number.isFinite(temperature)) return null;

    const sensorUpdatedAt = Date.parse(row?.updated_at || row?.received_at || "");
    if (!Number.isFinite(sensorUpdatedAt) || Date.now() - sensorUpdatedAt > SENSOR_MAX_AGE_MS) return null;
    return temperature;
  } catch (error) {
    console.warn("sensor reading load failed", error?.message || error);
    return null;
  }
}

async function loadWeatherLine(env, selected, timezone = "Asia/Novokuznetsk") {
  const now = Date.now();
  let value = null;
  if (cachedWeather.expires > now) {
    value = cachedWeather.value;
    if (!value) return null;
  }

  if (!value) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(WEATHER_URL, {
        signal: controller.signal,
        cf: { cacheTtl: 300 },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      value = await response.json();
      if (!value?.current || !value?.daily) throw new Error("weather response is incomplete");
      cachedWeather = { value, expires: Date.now() + WEATHER_CACHE_MS };
    } catch (error) {
      console.warn("weather fetch failed", error?.message || error);
      cachedWeather = { value: null, expires: Date.now() + WEATHER_ERROR_CACHE_MS };
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  const targetDate = selected?.iso || localDate(0, timezone).iso;
  if (targetDate === localDate(0, timezone).iso) {
    const sensorTemperature = await loadSensorTemperature(env);
    const temperature = sensorTemperature ?? Number(value.current?.temperature_2m);
    const weatherCode = Number(value.current?.weather_code);
    if (!Number.isFinite(temperature) || !Number.isFinite(weatherCode)) return null;
    return `${weatherIcon(weatherCode)} ${formatTemperature(temperature)} сейчас`;
  }

  const index = Array.isArray(value.daily?.time) ? value.daily.time.indexOf(targetDate) : -1;
  const temperatureMin = Number(value.daily?.temperature_2m_min?.[index]);
  const temperatureMax = Number(value.daily?.temperature_2m_max?.[index]);
  const weatherCode = Number(value.daily?.weather_code?.[index]);
  if (index < 0 || !Number.isFinite(temperatureMin) || !Number.isFinite(temperatureMax) || !Number.isFinite(weatherCode)) {
    return null;
  }
  return `${weatherIcon(weatherCode)} ${formatTemperature(temperatureMin)}…${formatTemperature(temperatureMax)}`;
}

function weatherIcon(code) {
  if (code === 0) return "☀️";
  if (code <= 2) return "⛅️";
  if (code === 3) return "☁️";
  if (code <= 48) return "🌫️";
  if (code <= 57) return "🌦️";
  if (code <= 67 || (code >= 80 && code <= 82)) return "🌧️";
  if (code <= 77 || code <= 86) return "🌨️";
  return "⛈️";
}

function formatTemperature(value) {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded < 0 ? "−" : rounded > 0 ? "+" : "";
  return `${sign}${Math.abs(rounded).toFixed(1)}°`;
}

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s+/g, " ");
}

const GROUP_ALIASES = {
  "спк-23": "спк-23/1",
};

function canonicalGroupKey(value) {
  const key = normalizeKey(value);
  return GROUP_ALIASES[key] || key;
}

function cleanScheduleText(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

function canonicalLesson(lesson) {
  if (!lesson) return null;
  return {
    subject: cleanScheduleText(lesson.subject),
    teacher: cleanScheduleText(lesson.teacher),
    room: cleanScheduleText(lesson.room),
    cancelled: Boolean(lesson.cancelled),
  };
}

function canonicalEventPayload(kind, value) {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "string" ? parsePayload(value) : value;
  if (!parsed) return String(value);
  if (kind === "lesson") return JSON.stringify(canonicalLesson(parsed));
  if (kind === "change") {
    return JSON.stringify({
      cancelled: Boolean(parsed.cancelled),
      lesson: canonicalLesson(parsed.lesson),
    });
  }
  return JSON.stringify(parsed);
}

function comparableScheduleText(value) {
  return cleanScheduleText(value)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[‐‑‒–—−]/g, "-");
}

function comparableEventPayload(kind, value) {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "string" ? parsePayload(value) : value;
  if (!parsed) return String(value);
  if (kind === "lesson") {
    return JSON.stringify({
      subject: comparableScheduleText(parsed.subject),
      teacher: comparableScheduleText(parsed.teacher),
      room: comparableScheduleText(parsed.room),
      cancelled: Boolean(parsed.cancelled),
    });
  }
  if (kind === "change") {
    return JSON.stringify({
      cancelled: Boolean(parsed.cancelled),
      lesson: parsed.lesson
        ? {
            subject: comparableScheduleText(parsed.lesson.subject),
            teacher: comparableScheduleText(parsed.lesson.teacher),
            room: comparableScheduleText(parsed.lesson.room),
            cancelled: Boolean(parsed.lesson.cancelled),
          }
        : null,
    });
  }
  return JSON.stringify(parsed);
}

function sameEventPayload(kind, left, right) {
  return comparableEventPayload(kind, left) === comparableEventPayload(kind, right);
}

function searchKey(value) {
  return normalizeKey(value).replace(/[^a-zа-я0-9]/g, "");
}

function findGroup(data, value) {
  const key = canonicalGroupKey(value);
  if (!key) return null;
  return data.groups.find((group) => canonicalGroupKey(group) === key) || null;
}

function findGroups(data, value) {
  const key = searchKey(value);
  if (!key) return [];
  return data.groups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => searchKey(group).includes(key));
}

function localDate(offset, timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  const current = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + offset));
  const year = current.getUTCFullYear();
  const month = String(current.getUTCMonth() + 1).padStart(2, "0");
  const day = String(current.getUTCDate()).padStart(2, "0");
  return dateFromIso(`${year}-${month}-${day}`);
}

function adjacentDate(selected, days) {
  const date = new Date(`${selected.iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dateFromIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return {
    iso: `${match[1]}-${match[2]}-${match[3]}`,
    display: `${match[3]}.${match[2]}.${match[1]}`,
    weekday: date.getUTCDay(),
  };
}

function getLessons(data, group, selected, timezone) {
  const targetDate = selected || localDate(0, timezone);
  const weekday = DAY_KEYS[targetDate.weekday];
  const groupKey = canonicalGroupKey(group);
  const base = data.lessons?.[weekday]?.[groupKey] || {};
  const changes = data.changes?.[targetDate.iso]?.[groupKey] || {};
  const pairs = [...new Set([...Object.keys(base), ...Object.keys(changes)])]
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const result = {};

  for (const pair of pairs) {
    const lesson = resolveLesson(base[pair], changes[pair]);
    if (lesson) result[pair] = lesson;
  }
  return { lessons: result, selected: targetDate };
}

function resolveLesson(original, change) {
  if (!change) return original;
  if (change.cancelled) {
    return { subject: "Пара отменена", cancelled: true, changed: true, change_from: change.old_description || "" };
  }
  if (!change.lesson) return null;
  return {
    ...change.lesson,
    room: change.lesson.room || original?.room || "",
    changed: true,
    change_from: change.old_description || "",
  };
}

function formatSchedule(data, group, selected, timezone, checkedAt = null, changedPairs = new Map(), weatherLine = null) {
  const { lessons, selected: targetDate } = getLessons(data, group, selected, timezone);
  const importantLessonIsSecondPair = targetDate.weekday === 1 && isImportantLesson(lessons[2]);
  const lines = [
    ...(changedPairs.size ? ["🔔 <b>Расписание изменилось</b>", ""] : []),
    `📚 <b>${escapeHtml(group)}</b>`,
    `🗓 ${targetDate.display}, ${DAY_NAMES[targetDate.weekday]}`,
    ...(weatherLine ? [weatherLine] : []),
    "",
  ];
  const shortMonday = targetDate.iso === "2026-12-21";
  const shortTuesday = targetDate.iso === "2026-12-22";
  const bellTimes = shortMonday
    ? (importantLessonIsSecondPair ? SHORT_MONDAY.morning : SHORT_MONDAY.afternoon)
    : shortTuesday ? SHORT_TUESDAY.times : bellTimesForWeekday(targetDate.weekday, importantLessonIsSecondPair);
  const entries = buildScheduleEntries(lessons, group, targetDate.weekday, importantLessonIsSecondPair, bellTimes, shortMonday, shortTuesday);
  for (const pair of changedPairs.keys()) {
    if (lessons[pair]) continue;
    const time = bellTimes[pair] || "";
    entries.push({ type: "lesson", pair, lesson: null, time, start: parseTimeRange(time)?.start ?? Infinity });
  }
  if (changedPairs.size) entries.sort(compareScheduleEntries);
  const now = checkedAt ? new Date(checkedAt) : new Date();
  const { active, remaining, summary } = scheduleProgress(entries, targetDate, timezone, now);
  if (summary) lines.push(summary, "");

  if (!entries.length) {
    lines.push("📭 На этот день занятий нет.");
  } else {
    for (const entry of entries) {
      if (entry.type === "extra") {
        lines.push(`<i>${escapeHtml(entry.text)}</i>`);
        lines.push("");
        continue;
      }
      const time = entry === active ? `${entry.time} · ⏳ ${remaining}` : entry.time;
      const marker = entry === active ? "🟢 " : "";
      if (!entry.continuation && changedPairs.has(entry.pair)) {
        appendChangedLesson(lines, { ...entry, time }, changedPairs.get(entry.pair), marker);
      } else {
        appendLessonToSchedule(lines, entry.pair, entry.lesson, time, entry.continuation, marker);
      }
    }
  }

  if (checkedAt) {
    lines.push("");
    lines.push(`<i>🕒 Сообщение обновлено: ${escapeHtml(formatGeneratedAt(checkedAt, timezone))}.</i>`);
  }
  return lines.join("\n").trim();
}

function scheduleProgress(entries, selected, timezone, now) {
  if (selected.iso !== localDate(0, timezone, now).iso) return {};
  const lessons = entries.filter((entry) => (
    entry.type === "lesson" && entry.lesson && !entry.lesson.cancelled &&
    Number.isFinite(entry.start) && Number.isFinite(entry.end)
  ));
  if (!lessons.length) return {};

  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  const minutes = timeToMinutes(clock);
  const first = lessons[0].start;
  const last = Math.max(...lessons.map((entry) => entry.end));
  if (minutes < first) return { summary: `⏳ До начала занятий <b>${formatDuration(first - minutes)}</b>` };
  if (minutes >= last) return { summary: "✅ Занятия на сегодня закончились" };

  const active = lessons.find((entry) => entry.start <= minutes && minutes < entry.end);
  const untilEnd = `🏁 До конца занятий <b>${formatDuration(last - minutes)}</b>`;
  if (active) return { active, remaining: formatDuration(active.end - minutes), summary: untilEnd };

  const next = lessons.find((entry) => entry.start > minutes);
  return { summary: `⏳ До следующей пары <b>${formatDuration(next.start - minutes)}</b>\n${untilEnd}` };
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours} ч${remainder ? ` ${remainder} мин` : ""}` : `${remainder} мин`;
}

function appendChangedLesson(lines, { pair, time, lesson }, previous, marker) {
  lines.push(`<b>${marker}🔔 ${pair}-я пара${time ? ` · ${time}` : ""}</b>`);
  if (previous) lines.push(`Было: <s>${formatLessonNotificationTitle(previous)}</s>`);
  if (!lesson) {
    lines.push("Стало: занятие убрали из расписания");
  } else {
    lines.push(`Стало: ${formatLessonNotificationTitle(lesson)}`);
  }
  lines.push("");
}

function appendLessonToSchedule(lines, pair, lesson, timeText = "", continuation = false, marker = "") {
  const time = timeText ? ` · ${timeText}` : "";
  if (continuation) {
    lines.push(`<b>${marker}↪ Продолжение ${pair}-й пары${time}</b>`);
    lines.push("");
    return;
  }
  if (lesson.cancelled) {
    lines.push(`<b>${pair}-я пара${time} — отмена</b>`);
    if (lesson.change_from) lines.push(`Было: <s>${escapeHtml(lesson.change_from)}</s>`);
    lines.push("");
    return;
  }

  if (lesson.changed) {
    lines.push(`<b>${marker}${pair}-я пара${time}</b>`);
    if (lesson.change_from) lines.push(`Было: <s>${escapeHtml(lesson.change_from)}</s>`);
    lines.push(`Стало: ${formatLessonTitle(lesson)}`);
    if (lesson.room) lines.push(`📍 ${escapeHtml(lesson.room)}`);
  } else {
    lines.push(`<b>${marker}${pair}-я пара${time}: ${escapeHtml(lesson.subject || "Занятие")}</b>`);
    if (lesson.teacher) lines.push(`👨‍🏫 ${escapeHtml(lesson.teacher)}`);
    if (lesson.room) lines.push(`📍 ${escapeHtml(lesson.room)}`);
  }
  lines.push("");
}

function isImportantLesson(lesson) {
  return /важн/i.test(String(lesson?.subject || ""));
}

function secondImportantPairForMonday(lessons) {
  return Object.keys(lessons)
    .map(Number)
    .filter((pair) => Number.isFinite(pair) && pair > 2 && isImportantLesson(lessons[pair]))
    .sort((left, right) => left - right)[0] || null;
}

function bellTimesForWeekday(weekday, importantLessonIsSecondPair = false) {
  if (weekday !== 1) return BELL_SCHEDULES.regular;
  return importantLessonIsSecondPair ? BELL_SCHEDULES.mondayImportantPair : BELL_SCHEDULES.monday;
}

function lunchShiftForGroup(group) {
  const key = searchKey(group);
  for (const shift of [1, 2]) {
    if (LUNCH_GROUP_PREFIXES[shift].some((prefix) => key.startsWith(prefix))) return shift;
  }
  return null;
}

function extraRulesForWeekday(weekday, importantLessonIsSecondPair = false) {
  if (weekday !== 1) return BELL_EXTRA_RULES.regular;
  return importantLessonIsSecondPair ? BELL_EXTRA_RULES.mondayImportantPair : BELL_EXTRA_RULES.monday;
}

function buildScheduleEntries(lessons, group, weekday, importantLessonIsSecondPair, bellTimes, shortMonday, shortTuesday) {
  const lunchShift = lunchShiftForGroup(group);
  const entries = [];
  const secondImportantPair = !shortMonday && weekday === 1 ? secondImportantPairForMonday(lessons) : null;
  const allPairNumbers = Object.keys(lessons)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const pairNumbers = allPairNumbers.filter((pair) => pair !== secondImportantPair);
  const existingPairs = new Set(allPairNumbers);
  const existingNormalPairs = new Set(pairNumbers);

  const weekdayRules = shortMonday
    ? [
        { afterPair: importantLessonIsSecondPair ? 3 : 2, start: "11:40", end: "11:55", text: "🧹 Уборка кабинетов" },
        { afterPair: 6, start: "16:25", text: "🧹 Уборка кабинетов" },
      ]
    : shortTuesday ? SHORT_TUESDAY.rules : extraRulesForWeekday(weekday, importantLessonIsSecondPair);
  for (const pair of pairNumbers) {
    const timeText = bellTimes[pair] || "";
    const range = parseTimeRange(timeText);
    const lunchRule = lunchShift
      ? weekdayRules.find((rule) => rule.pair === pair && rule.lunchShift === lunchShift)
      : null;
    const lunchBlockExists = Boolean(
      lunchRule && (!lunchRule.beforePair || existingPairs.has(lunchRule.beforePair))
    );

    if (!range || !lunchRule || !lunchBlockExists) {
      entries.push({
        type: "lesson",
        pair,
        lesson: lessons[pair],
        time: timeText,
        start: range?.start ?? Number.POSITIVE_INFINITY,
        end: range?.end ?? Number.POSITIVE_INFINITY,
      });
      continue;
    }

    const lunchStart = timeToMinutes(lunchRule.start);
    const lunchEnd = timeToMinutes(lunchRule.end);
    const showLunch = !lunchRule.afterPair || existingNormalPairs.has(lunchRule.afterPair);
    if (showLunch) {
      entries.push({
        type: "extra",
        text: lunchRule.text,
        start: lunchStart,
        end: lunchEnd,
      });
    }

    if (lunchStart === range.start) {
      entries.push({
        type: "lesson",
        pair,
        lesson: lessons[pair],
        time: formatTimeRange(lunchEnd, range.end),
        start: lunchEnd,
        end: range.end,
      });
    } else {
      entries.push({
        type: "lesson",
        pair,
        lesson: lessons[pair],
        time: formatTimeRange(range.start, lunchStart),
        start: range.start,
        end: lunchStart,
      });
      entries.push({
        type: "lesson",
        pair,
        lesson: lessons[pair],
        time: formatTimeRange(lunchEnd, range.end),
        continuation: true,
        start: lunchEnd,
        end: range.end,
      });
    }
  }

  if (secondImportantPair) {
    entries.push({
      type: "lesson",
      pair: secondImportantPair,
      lesson: lessons[secondImportantPair],
      time: "16:15–16:45",
      start: timeToMinutes("16:15"),
      end: timeToMinutes("16:45"),
    });
  }

  for (const rule of weekdayRules) {
    if (rule.lunchShift) continue;
    if (rule.pair && !existingNormalPairs.has(rule.pair)) continue;
    if (rule.afterPair && !existingNormalPairs.has(rule.afterPair)) continue;
    if (rule.beforePair && !existingPairs.has(rule.beforePair)) continue;
    entries.push({
      type: "extra",
      text: rule.text,
      start: timeToMinutes(rule.start),
      end: timeToMinutes(rule.end || rule.start),
    });
  }

  return entries.sort(compareScheduleEntries);
}

function compareScheduleEntries(left, right) {
  return (
    left.start - right.start ||
    (left.type === "lesson" ? 0 : 1) - (right.type === "lesson" ? 0 : 1) ||
    (left.pair || 0) - (right.pair || 0)
  );
}

function parseTimeRange(value) {
  const match = /^(\d{1,2}):(\d{2})[–-](\d{1,2}):(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  return {
    start: Number(match[1]) * 60 + Number(match[2]),
    end: Number(match[3]) * 60 + Number(match[4]),
  };
}

function timeToMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.POSITIVE_INFINITY;
}

function minutesToClock(value) {
  if (!Number.isFinite(value)) return "";
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function formatTimeRange(start, end) {
  return `${minutesToClock(start)}–${minutesToClock(end)}`;
}

function formatLessonTitle(lesson) {
  const subject = escapeHtml(lesson.subject || "Занятие");
  return lesson.teacher ? `${subject} (${escapeHtml(lesson.teacher)})` : subject;
}

function formatLessonNotificationTitle(lesson) {
  if (lesson.cancelled) return "❌ пара отменена";
  const title = formatLessonTitle(lesson);
  return lesson?.room ? `${title} · 📍 ${escapeHtml(lesson.room)}` : title;
}

function formatGeneratedAt(value, timezone) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: timezone,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date) + " по Новокузнецку";
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function groupsKeyboard(groups, page = 0) {
  return groupsKeyboardForIndices(groups, groups.map((_, index) => index), page);
}

function groupsKeyboardForIndices(groups, indices, page = 0) {
  const pageCount = Math.max(1, Math.ceil(indices.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pageCount - 1));
  const start = safePage * PAGE_SIZE;
  const rows = [];
  for (let position = start; position < Math.min(start + PAGE_SIZE, indices.length); position += 1) {
    const originalIndex = indices[position];
    rows.push([{ text: groups[originalIndex], callback_data: `g:${originalIndex}` }]);
  }
  const navigation = [];
  if (safePage > 0) navigation.push({ text: "⬅️", callback_data: `p:${safePage - 1}` });
  navigation.push({ text: `${safePage + 1}/${pageCount}`, callback_data: "noop" });
  if (safePage + 1 < pageCount) navigation.push({ text: "➡️", callback_data: `p:${safePage + 1}` });
  rows.push(navigation);
  return { inline_keyboard: rows };
}

function searchGroupsKeyboard(groups, matches) {
  const rows = matches.slice(0, SEARCH_RESULT_LIMIT).map(({ group, index }) => [
    { text: group, callback_data: `g:${index}` },
  ]);
  return { inline_keyboard: rows };
}

function mainKeyboard(notifications, selected) {
  return {
    inline_keyboard: [
      [
        { text: "Сейчас", callback_data: "d:0" },
        { text: "◀", callback_data: `d:${adjacentDate(selected, -1)}` },
        { text: "▶", callback_data: `d:${adjacentDate(selected, 1)}` },
      ],
      [
        { text: "🗓 Неделя", callback_data: "s:w" },
        { text: notifications ? "🔕 Выключить" : "🔔 Включить", callback_data: "m:n" },
        { text: "Ещё", callback_data: "m:s", style: "success" },
      ],
    ],
  };
}

function settingsKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "👥 Сменить группу", callback_data: "s:g" }],
      [{ text: "📝 Заметили ошибку?", callback_data: "s:e" }],
      [{ text: "⬅️ Назад к расписанию", callback_data: "s:b" }],
    ],
  };
}

function weekKeyboard(timezone) {
  const today = localDate(0, timezone);
  const daysSinceMonday = (today.weekday + 6) % 7;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = dateFromIso(adjacentDate(today, index - daysSinceMonday));
    const weekday = DAY_KEYS[date.weekday];
    return {
      text: `${weekday[0].toUpperCase()}${weekday.slice(1)} ${date.display.slice(0, 5)}`,
      callback_data: `d:${date.iso}`,
    };
  });
  const rows = [];
  for (let index = 0; index < days.length; index += 2) {
    rows.push(days.slice(index, index + 2));
  }
  rows.push([{ text: "⬅️ Назад к расписанию", callback_data: "s:b" }]);
  return { inline_keyboard: rows };
}

async function getUser(env, userId) {
  return env.DB.prepare("SELECT telegram_id, group_name, notifications, last_notification, schedule_message_id, schedule_offset, schedule_selected_date, last_error_report_at, private_screen, persistent_navigation FROM users WHERE telegram_id = ?")
    .bind(String(userId))
    .first();
}

async function setGroup(env, userId, group) {
  await env.DB.prepare(
    "INSERT INTO users(telegram_id, group_name, notifications) VALUES (?, ?, 0) ON CONFLICT(telegram_id) DO UPDATE SET group_name = excluded.group_name",
  )
    .bind(String(userId), group)
    .run();
}

async function toggleNotifications(env, userId, enabled = null) {
  const current = await getUser(env, userId);
  const next = Number(enabled ?? !current?.notifications);
  await env.DB.prepare(
    "INSERT INTO users(telegram_id, group_name, notifications) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET notifications = excluded.notifications",
  )
    .bind(String(userId), current?.group_name || null, next)
    .run();
  return Boolean(next);
}

async function ensureUserScheduleColumns(env) {
  if (userColumnsReady) return;
  const statements = [
    "ALTER TABLE users ADD COLUMN schedule_message_id TEXT",
    "ALTER TABLE users ADD COLUMN schedule_offset INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN schedule_selected_date TEXT",
    "ALTER TABLE users ADD COLUMN last_error_report_at TEXT",
    "ALTER TABLE users ADD COLUMN persistent_navigation INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN private_screen TEXT",
  ];
  for (const sql of statements) {
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      const message = String(error?.message || error).toLowerCase();
      if (!message.includes("duplicate column")) throw error;
    }
  }
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS error_report_messages (
      chat_id TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      sent_at INTEGER NOT NULL,
      PRIMARY KEY(chat_id, message_id)
    )
  `).run();
  userColumnsReady = true;
}

async function saveScheduleMessage(env, userId, messageId, offset, selectedDate) {
  await env.DB.prepare(
    "UPDATE users SET schedule_message_id = ?, schedule_offset = ?, schedule_selected_date = ? WHERE telegram_id = ?",
  )
    .bind(
      String(messageId),
      Number(offset) === 1 ? 1 : 0,
      selectedDate || null,
      String(userId),
    )
    .run();
}

async function ensureChangeTables(env) {
  await env.DB.batch([
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS schedule_event_baseline (
        snapshot_key TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        change_date TEXT,
        weekday TEXT,
        group_name TEXT NOT NULL,
        pair TEXT NOT NULL,
        payload TEXT NOT NULL,
        source_updated_at TEXT
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS schedule_event_notifications (
        event_key TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        change_date TEXT,
        weekday TEXT,
        group_name TEXT NOT NULL,
        pair TEXT NOT NULL,
        payload TEXT,
        previous_payload TEXT,
        detected_at TEXT NOT NULL,
        source_updated_at TEXT,
        sent_at TEXT
      )
    `),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS schedule_event_state (
        id INTEGER PRIMARY KEY,
        initialized INTEGER NOT NULL DEFAULT 0
      )
    `),
  ]);
}

async function executeBatches(env, statements, batchSize = 100) {
  for (let start = 0; start < statements.length; start += batchSize) {
    await env.DB.batch(statements.slice(start, start + batchSize));
  }
}

function flattenScheduleSnapshots(data) {
  const snapshots = [];
  const sourceUpdatedAt = data.generated_at || null;

  for (const [weekday, groups] of Object.entries(data.lessons || {})) {
    for (const [groupName, pairs] of Object.entries(groups || {})) {
      for (const [pair, lesson] of Object.entries(pairs || {})) {
        snapshots.push({
          key: `lesson|${weekday}|${groupName}|${pair}`,
          kind: "lesson",
          changeDate: null,
          weekday,
          groupName,
          pair: String(pair),
          payload: canonicalEventPayload("lesson", lesson),
          sourceUpdatedAt,
        });
      }
    }
  }

  for (const [date, groups] of Object.entries(data.changes || {})) {
    for (const [groupName, pairs] of Object.entries(groups || {})) {
      for (const [pair, change] of Object.entries(pairs || {})) {
        snapshots.push({
          key: `change|${date}|${groupName}|${pair}`,
          kind: "change",
          changeDate: date,
          weekday: null,
          groupName,
          pair: String(pair),
          payload: canonicalEventPayload("change", change),
          sourceUpdatedAt,
        });
      }
    }
  }

  return snapshots;
}

async function requestScheduleUpdate(env) {
  if (!env.GITHUB_ACTIONS_TOKEN) {
    console.warn("schedule update dispatch skipped: GITHUB_ACTIONS_TOKEN is not configured");
    return;
  }
  try {
    const response = await fetch(GITHUB_WORKFLOW_DISPATCH_URL, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "college-schedule-bot",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: `Bearer ${env.GITHUB_ACTIONS_TOKEN}`,
      },
      body: JSON.stringify({ ref: "main" }),
    });
    if (!response.ok) {
      console.error("schedule update dispatch failed", response.status, await response.text());
    }
  } catch (error) {
    console.error("schedule update dispatch error", error);
  }
}

async function checkForScheduleChanges(env) {
  await ensureUserScheduleColumns(env);
  await ensureChangeTables(env);
  const data = await loadSchedule(env, true);
  const now = new Date();
  const detectedAt = now.toISOString();
  const snapshots = flattenScheduleSnapshots(data);
  const state = await env.DB.prepare("SELECT initialized FROM schedule_event_state WHERE id = 1").first();
  const previousResult = await env.DB.prepare(
    "SELECT snapshot_key, kind, change_date, weekday, group_name, pair, payload, source_updated_at FROM schedule_event_baseline",
  ).all();
  const previous = new Map((previousResult.results || []).map((row) => [
    row.snapshot_key,
    { ...row, payload: canonicalEventPayload(row.kind, row.payload) },
  ]));
  const current = new Map(snapshots.map((snapshot) => [snapshot.key, snapshot]));

  if (!state) {
    await env.DB.prepare("INSERT INTO schedule_event_state(id, initialized) VALUES (1, 0)").run();
  }

  if (!state || !state.initialized) {
    await executeBatches(env, snapshots.map((snapshot) => env.DB.prepare(
      "INSERT OR REPLACE INTO schedule_event_baseline(snapshot_key, kind, change_date, weekday, group_name, pair, payload, source_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      snapshot.key,
      snapshot.kind,
      snapshot.changeDate,
      snapshot.weekday,
      snapshot.groupName,
      snapshot.pair,
      snapshot.payload,
      snapshot.sourceUpdatedAt,
    )));
    await env.DB.prepare("UPDATE schedule_event_state SET initialized = 1 WHERE id = 1").run();
    await refreshSavedScheduleMessages(env, data, detectedAt, []);
    return;
  }

  const events = [];
  const baselineWrites = [];
  const baselineDeletes = [];

  for (const snapshot of snapshots) {
    const old = previous.get(snapshot.key);
    if (!old || !sameEventPayload(snapshot.kind, old.payload, snapshot.payload)) {
      events.push({
        key: `${snapshot.key}|${snapshot.payload}`,
        kind: snapshot.kind,
        changeDate: snapshot.changeDate,
        weekday: snapshot.weekday,
        groupName: snapshot.groupName,
        pair: snapshot.pair,
        payload: snapshot.payload,
        previousPayload: old?.payload || null,
        sourceUpdatedAt: snapshot.sourceUpdatedAt,
      });
      baselineWrites.push(env.DB.prepare(
        "INSERT OR REPLACE INTO schedule_event_baseline(snapshot_key, kind, change_date, weekday, group_name, pair, payload, source_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        snapshot.key,
        snapshot.kind,
        snapshot.changeDate,
        snapshot.weekday,
        snapshot.groupName,
        snapshot.pair,
        snapshot.payload,
        snapshot.sourceUpdatedAt,
      ));
    }
  }

  for (const [snapshotKey, old] of previous) {
    if (current.has(snapshotKey)) continue;
    baselineDeletes.push(env.DB.prepare("DELETE FROM schedule_event_baseline WHERE snapshot_key = ?").bind(snapshotKey));
    // A lesson disappearing from the XLSX is a real schedule change.
    // A DOCX change disappearing is normally just an expired notice, so do not notify for it.
    if (old.kind === "lesson") {
      events.push({
        key: `${snapshotKey}|null`,
        kind: old.kind,
        changeDate: old.change_date,
        weekday: old.weekday,
        groupName: old.group_name,
        pair: old.pair,
        payload: null,
        previousPayload: old.payload,
        sourceUpdatedAt: data.generated_at || detectedAt,
      });
    }
  }

  if (events.length) {
    await executeBatches(env, events.map((event) => env.DB.prepare(
      "INSERT OR IGNORE INTO schedule_event_notifications(event_key, kind, change_date, weekday, group_name, pair, payload, previous_payload, detected_at, source_updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      event.key,
      event.kind,
      event.changeDate,
      event.weekday,
      event.groupName,
      event.pair,
      event.payload,
      event.previousPayload,
      detectedAt,
      event.sourceUpdatedAt,
    )));
  }
  await executeBatches(env, baselineWrites);
  await executeBatches(env, baselineDeletes);

  const pending = await env.DB.prepare(
    "SELECT event_key, kind, change_date, weekday, group_name, pair, payload, previous_payload, detected_at, source_updated_at FROM schedule_event_notifications WHERE sent_at IS NULL ORDER BY detected_at, rowid",
  ).all();
  const pendingRows = pending.results || [];
  const stalePending = pendingRows.filter((event) => (
    event.previous_payload !== null &&
    event.previous_payload !== undefined &&
    sameEventPayload(event.kind, event.payload, event.previous_payload)
  ));
  if (stalePending.length) {
    await executeBatches(env, stalePending.map((event) => env.DB.prepare(
      "UPDATE schedule_event_notifications SET sent_at = ? WHERE event_key = ? AND sent_at IS NULL",
    ).bind(detectedAt, event.event_key)));
  }
  const pendingEvents = pendingRows.filter((event) => !stalePending.includes(event));
  const sentKeys = await refreshSavedScheduleMessages(env, data, detectedAt, pendingEvents);

  if (sentKeys.size) {
    await executeBatches(env, [...sentKeys].map((key) => env.DB.prepare(
      "UPDATE schedule_event_notifications SET sent_at = ? WHERE event_key = ?",
    ).bind(detectedAt, key)));
  }
}

function eventMatchesSelectedDay(event, selected) {
  if (event.kind === "change") return event.change_date === selected.iso;
  return event.weekday === DAY_KEYS[selected.weekday];
}

function changedLessonsForDay(data, group, selected, events) {
  const groupKey = canonicalGroupKey(group);
  const base = data.lessons?.[DAY_KEYS[selected.weekday]]?.[groupKey] || {};
  const changes = data.changes?.[selected.iso]?.[groupKey] || {};
  const previousByPair = new Map();
  for (const event of events) {
    const pair = Number(event.pair);
    if (!Number.isFinite(pair)) continue;
    if (!previousByPair.has(pair)) previousByPair.set(pair, new Map());
    const previous = previousByPair.get(pair);
    if (!previous.has(event.kind)) previous.set(event.kind, parsePayload(event.previous_payload));
  }

  const changedPairs = new Map();
  for (const [pair, previous] of previousByPair) {
    const before = resolveLesson(
      previous.has("lesson") ? previous.get("lesson") : base[pair],
      previous.has("change") ? previous.get("change") : changes[pair],
    );
    const after = resolveLesson(base[pair], changes[pair]);
    if (before?.cancelled && after?.cancelled) continue;
    if (!sameEventPayload("lesson", before, after)) changedPairs.set(pair, before);
  }
  return changedPairs;
}

async function refreshSavedScheduleMessages(env, data, checkedAt, pendingEvents) {
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const users = await env.DB.prepare(
    "SELECT telegram_id, group_name, notifications, schedule_message_id, schedule_offset, schedule_selected_date, persistent_navigation, private_screen FROM users WHERE group_name IS NOT NULL",
  ).all();
  if (!users.results?.length) return new Set();

  const canNotify = isNotificationWindow(timezone);
  const sentKeys = new Set();

  for (const user of users.results) {
    const group = findGroup(data, user.group_name);
    if (!group) continue;
    const offset = Number(user.schedule_offset) === 1 ? 1 : 0;
    const fallbackDate = localDate(offset, timezone);
    const selected = dateFromIso(user.schedule_selected_date) || fallbackDate;
    const weatherLine = await loadWeatherLine(env, selected, timezone);
    if (!user.schedule_selected_date) {
      await env.DB.prepare("UPDATE users SET schedule_selected_date = ? WHERE telegram_id = ?")
        .bind(selected.iso, String(user.telegram_id))
        .run();
    }
    const relevantEvents = canNotify && Boolean(user.notifications)
      ? pendingEvents.filter((event) => (
        canonicalGroupKey(event.group_name) === canonicalGroupKey(user.group_name) &&
        eventMatchesSelectedDay(event, selected)
      ))
      : [];

    const changedPairs = changedLessonsForDay(data, group, selected, relevantEvents);
    if (changedPairs.size) {
      const scheduleText = formatSchedule(data, group, selected, timezone, checkedAt, changedPairs, weatherLine);
      const privateScreen = user.persistent_navigation || user.private_screen;
      let result = null;
      try {
        if (privateScreen) {
          result = await showPrivateScreen(env, user.telegram_id, user.telegram_id, {
            screen: scheduleScreen(true), text: scheduleText, markup: mainKeyboard(true, selected),
            notify: true, selectedDate: selected.iso, offset,
          }, user);
        } else {
          result = await sendMessage(env, user.telegram_id, scheduleText, mainKeyboard(true, selected));
        }
      } catch (error) {
        console.error("schedule notification send error", error);
      }

      if (result?.ok && result.result?.message_id) {
        // Mark the event for this check immediately after Telegram accepted the message.
        // A later DB/delete error must not make the same notification repeat next time.
        for (const event of relevantEvents) sentKeys.add(event.event_key);
        if (!privateScreen) {
          try {
            await saveScheduleMessage(env, user.telegram_id, result.result.message_id, offset, selected.iso);
            if (user.schedule_message_id) {
              await deleteMessage(env, user.telegram_id, user.schedule_message_id);
            }
          } catch (error) {
            console.error("schedule notification bookkeeping error", error);
          }
        }
        continue;
      }
    }

    if (!user.schedule_message_id || user.persistent_navigation || (user.private_screen && user.private_screen !== scheduleScreen(Boolean(user.notifications)))) continue;

    const text = formatSchedule(data, group, selected, timezone, checkedAt, new Map(), weatherLine);
    try {
      const result = await editMessage(
        env,
        user.telegram_id,
        user.schedule_message_id,
        text,
        mainKeyboard(Boolean(user.notifications), selected),
      );
      if (result?.error_code === 400 && /message.*not found/i.test(result.description || "")) {
        await env.DB.prepare("UPDATE users SET schedule_message_id = NULL WHERE telegram_id = ? AND schedule_message_id = ?")
          .bind(String(user.telegram_id), user.schedule_message_id)
          .run();
      }
    } catch (error) {
      console.error("schedule message refresh error", error);
    }
  }

  return sentKeys;
}

function isNotificationWindow(timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  return hour >= 7 && hour < 24;
}

function parsePayload(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function telegram(env, method, body) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    console.error("Telegram connection failed", method);
    return { ok: false };
  }
  try {
    const result = await response.json();
    if (!result.ok) {
      if (method !== "editMessageText" || !(cannotEditMessage(result) || isUnchangedMessage(result))) {
        console.error("Telegram API error", method, result.error_code, result.description);
      }
      return { ...result, retryAfter: result.parameters?.retry_after };
    }
    return result;
  } catch {
    console.error("Telegram returned a non-JSON response", method, response.status);
    return { ok: false };
  }
}

async function sendMessage(env, chatId, text, replyMarkup, options) {
  const payload = { chat_id: chatId, text, parse_mode: "HTML", ...options };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return telegram(env, "sendMessage", payload);
}

async function editMessage(env, chatId, messageId, text, replyMarkup) {
  const payload = { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML" };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return telegram(env, "editMessageText", payload);
}

async function deleteMessage(env, chatId, messageId) {
  return telegram(env, "deleteMessage", { chat_id: chatId, message_id: messageId });
}

async function answerCallback(env, callbackId, text) {
  const payload = { callback_query_id: callbackId };
  if (text) payload.text = text;
  return telegram(env, "answerCallbackQuery", payload);
}
