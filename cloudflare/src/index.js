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
const SCHEDULE_BACK_BUTTON = { text: "⬅️ Назад к расписанию", callback_data: "s:b" };
let userColumnsReady = false;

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
      ctx.waitUntil(handleUpdate(update, env));
      return new Response("ok");
    }

    return new Response("not found", { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    if (controller.cron === "*/15 * * * *") {
      ctx.waitUntil(checkForScheduleChanges(env));
    }
  },
};

async function handleUpdate(update, env) {
  try {
    await ensureUserScheduleColumns(env);
    if (update.callback_query) {
      await handleCallback(update.callback_query, env);
      return;
    }
    if (update.message) {
      await handleMessage(update.message, env);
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

async function handleMessage(message, env) {
  const chatId = message.chat.id;
  const userId = message.from?.id ?? chatId;
  const text = (message.text || "").trim();
  const command = text.split(/\s+/, 1)[0].split("@")[0].toLowerCase();

  if (await handleAdminErrorReportReply(env, message, text)) return;

  const quotedMessage = message.reply_to_message;
  const quotedText = quotedMessage?.from?.is_bot ? quotedMessage.text : "";
  const replyingToAdmin = message.chat.type === "private" && quotedText?.startsWith(`${ADMIN_REPLY_TITLE}\n\n`);
  if (replyingToAdmin || quotedText?.startsWith(ERROR_REPORT_PROMPT)) {
    await submitErrorReport(env, message, replyingToAdmin);
    return;
  }

  if (command === "/help") {
    await sendHelp(env, chatId);
    return;
  }

  const forceRefresh = command === "/refresh";
  const data = await loadSchedule(env, forceRefresh);

  if (command === "/start") {
    const user = await getUser(env, userId);
    const group = findGroup(data, user?.group_name);
    if (group) {
      await showSchedule(env, chatId, userId, data, 0);
    } else {
      await sendMessage(env, chatId, "Привет! Напиши часть названия группы или выбери её из списка:", groupsKeyboard(data.groups));
    }
    return;
  }

  if (command === "/group" || command === "/groups") {
    await sendMessage(
      env,
      chatId,
      "Напиши часть названия группы, например <b>ПКД1-25</b>, или выбери группу из списка:",
      groupsKeyboard(data.groups),
    );
    return;
  }

  if (command === "/today" || command === "/refresh") {
    await showSchedule(env, chatId, userId, data, 0);
    return;
  }

  if (command === "/tomorrow") {
    await showSchedule(env, chatId, userId, data, 1);
    return;
  }

  if (command === "/notify") {
    const enabled = await toggleNotifications(env, userId);
    const notice = enabled
      ? "🔔 <b>Уведомления включены.</b>\nБуду присылать новые изменения по этой группе с 07:00 до 00:00."
      : "🔕 <b>Уведомления выключены.</b>";
    await showSchedule(env, chatId, userId, data, 0, notice);
    return;
  }

  const typedGroup = findGroup(data, text);
  if (typedGroup) {
    await setGroup(env, userId, typedGroup);
    const notice = `✅ <b>Группа сохранена: ${escapeHtml(typedGroup)}</b>`;
    await showSchedule(env, chatId, userId, data, 0, notice);
    return;
  }

  const matches = findGroups(data, text);
  if (matches.length) {
    const message = matches.length === 1
      ? `Нашла группу: <b>${escapeHtml(matches[0].group)}</b>. Нажми на неё, чтобы сохранить выбор.`
      : `Нашла подходящие группы: <b>${matches.length}</b>. ${matches.length > SEARCH_RESULT_LIMIT ? `Показываю первые ${SEARCH_RESULT_LIMIT}, уточни запрос. ` : ""}Выбери нужную:`;
    await sendMessage(env, chatId, message, searchGroupsKeyboard(data.groups, matches));
    return;
  }

  await sendMessage(env, chatId, "Не нашла такую группу. Напиши часть названия или введи /group.");
}

async function handleCallback(callback, env) {
  const callbackId = callback.id;
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const userId = callback.from?.id;
  if (!chatId || !messageId || !userId) {
    await answerCallback(env, callbackId);
    return;
  }

  const data = await loadSchedule(env, false);
  const callbackData = callback.data || "";
  await answerCallback(env, callbackId);

  if (callbackData === "noop") return;

  if (callbackData === "m:s") {
    const user = await getUser(env, userId);
    await editMessage(env, chatId, messageId, "⚙️ <b>Настройки</b>", settingsKeyboard());
    return;
  }

  if (callbackData === "s:g") {
    await editMessage(env, chatId, messageId, "Напиши часть названия группы или выбери её из списка:", groupsKeyboard(data.groups));
    return;
  }

  if (callbackData === "s:e") {
    await startErrorReport(env, chatId);
    return;
  }

  if (callbackData === "s:b") {
    await editSavedSchedule(env, chatId, messageId, userId, data);
    return;
  }

  if (callbackData.startsWith("p:")) {
    const page = Number(callbackData.slice(2)) || 0;
    await editMessage(env, chatId, messageId, "Выбери свою группу:", groupsKeyboard(data.groups, page));
    return;
  }

  if (callbackData.startsWith("g:")) {
    const index = Number(callbackData.slice(2));
    const group = data.groups[index];
    if (!group) {
      await editMessage(env, chatId, messageId, "Группа не найдена. Открой список заново: /group");
      return;
    }
    await setGroup(env, userId, group);
    const notice = `✅ <b>Группа сохранена: ${escapeHtml(group)}</b>`;
    await editSchedule(env, chatId, messageId, userId, data, 0, notice);
    return;
  }

  if (callbackData.startsWith("d:")) {
    const offset = Number(callbackData.slice(2)) || 0;
    await editSchedule(env, chatId, messageId, userId, data, offset);
    return;
  }

  if (callbackData === "m:g") {
    await editMessage(env, chatId, messageId, "Напиши часть названия группы или выбери её из списка:", groupsKeyboard(data.groups));
    return;
  }

  if (callbackData === "m:n") {
    const enabled = await toggleNotifications(env, userId);
    const notice = enabled
      ? "🔔 <b>Уведомления включены.</b>\nБуду присылать новые изменения по этой группе с 07:00 до 00:00."
      : "🔕 <b>Уведомления выключены.</b>";
    await editSchedule(env, chatId, messageId, userId, data, 0, notice);
    return;
  }

  if (callbackData === "m:r") {
    const freshData = await loadSchedule(env, true);
    await editSchedule(env, chatId, messageId, userId, freshData, 0);
  }
}

async function showSchedule(env, chatId, userId, data, offset, notice = "") {
  const user = await getUser(env, userId);
  const group = findGroup(data, user?.group_name);
  if (!group) {
    await sendMessage(env, chatId, "Сначала выбери группу:", groupsKeyboard(data.groups));
    return;
  }
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const selected = localDate(offset, timezone);
  const scheduleText = formatSchedule(data, group, selected, timezone, new Date().toISOString());
  const text = notice ? `${notice}\n\n${scheduleText}` : scheduleText;
  const result = await sendMessage(env, chatId, text, mainKeyboard(Boolean(user?.notifications)));
  if (result?.ok && result.result?.message_id) {
    await saveScheduleMessage(env, userId, result.result.message_id, offset, selected.iso);
  }
}

async function editSchedule(env, chatId, messageId, userId, data, offset, notice = "") {
  const user = await getUser(env, userId);
  const group = findGroup(data, user?.group_name);
  if (!group) {
    await editMessage(env, chatId, messageId, "Сначала выбери группу:", groupsKeyboard(data.groups));
    return;
  }
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const selected = localDate(offset, timezone);
  const scheduleText = formatSchedule(data, group, selected, timezone, new Date().toISOString());
  const text = notice ? `${notice}\n\n${scheduleText}` : scheduleText;
  const result = await editMessage(env, chatId, messageId, text, mainKeyboard(Boolean(user?.notifications)));
  if (result?.ok) {
    await saveScheduleMessage(env, userId, messageId, offset, selected.iso);
  }
}

async function editSavedSchedule(env, chatId, messageId, userId, data) {
  const user = await getUser(env, userId);
  const group = findGroup(data, user?.group_name);
  if (!group) {
    await editMessage(env, chatId, messageId, "Сначала выбери группу:", groupsKeyboard(data.groups));
    return;
  }
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const offset = Number(user?.schedule_offset) === 1 ? 1 : 0;
  const selected = dateFromIso(user?.schedule_selected_date) || localDate(offset, timezone);
  const text = formatSchedule(data, group, selected, timezone, new Date().toISOString());
  const result = await editMessage(env, chatId, messageId, text, mainKeyboard(Boolean(user?.notifications)));
  if (result?.ok) {
    await saveScheduleMessage(env, userId, messageId, offset, selected.iso);
  }
}

async function startErrorReport(env, chatId) {
  const prompt = `${ERROR_REPORT_PROMPT}\n\nМожно прикрепить один скриншот как фото или файл.`;
  await sendMessage(env, chatId, prompt, {
    force_reply: true,
    selective: true,
    input_field_placeholder: "Опишите ошибку",
  });
}

function isErrorReportAdminChat(env, chatId) {
  const adminChatId = String(env.ERROR_REPORT_CHAT_ID || "").trim();
  return Boolean(adminChatId) && String(chatId) === adminChatId;
}

function extractErrorReportUserId(reportText) {
  const [title, , id] = reportText.split(/\r?\n/, 3);
  if (title !== ERROR_REPORT_TITLE) return null;
  const match = id?.match(/^(?:🆔|ID пользователя|Telegram ID)\s*:?\s*(?:<code>)?(-?\d+)(?:<\/code>)?\s*$/iu);
  return match?.[1] || null;
}

async function handleAdminErrorReportReply(env, message, text) {
  if (!isErrorReportAdminChat(env, message.chat?.id)) return false;
  const report = message.reply_to_message;
  if (!report?.from?.is_bot) return false;

  const userId = extractErrorReportUserId(report.text || report.caption || "");
  if (!userId) return false;
  if (!text) {
    await sendMessage(env, message.chat.id, "Напиши текст ответа и отправь его ответом на сообщение об ошибке.");
    return true;
  }
  if ([ADMIN_REPLY_TITLE, text, ADMIN_REPLY_HINT].join("\n\n").length > TELEGRAM_TEXT_LIMIT) {
    await sendMessage(env, message.chat.id, "Ответ слишком длинный. Сократи его или разбей на несколько сообщений.");
    return true;
  }

  const replyStartedAt = new Date().toISOString();
  const result = await sendMessage(
    env,
    userId,
    `<b>${ADMIN_REPLY_TITLE}</b>\n\n${escapeHtml(text)}\n\n${ADMIN_REPLY_HINT}`,
  );
  if (result?.ok) {
    await env.DB.prepare("UPDATE users SET last_error_report_at = NULL WHERE telegram_id = ? AND last_error_report_at <= ?")
      .bind(userId, replyStartedAt).run();
    await sendMessage(env, message.chat.id, "✅ Ответ отправлен пользователю.");
  } else {
    await sendMessage(
      env,
      message.chat.id,
      "❌ Не удалось отправить ответ пользователю. Возможно, он заблокировал бота.",
    );
  }
  return true;
}

async function submitErrorReport(env, message, replyingToAdmin = false) {
  const replyToReporter = (text) => sendMessage(
    env, message.chat.id, text, { inline_keyboard: [[SCHEDULE_BACK_BUTTON]] },
  );
  const screenshot = Boolean(message.photo?.length || message.document?.mime_type?.startsWith("image/"));
  const text = (screenshot ? message.caption || "" : message.text || "").trim();
  if (message.media_group_id) {
    await replyToReporter("Пришли, пожалуйста, один скриншот отдельно от альбома.");
    return;
  }
  if (!text && !screenshot) {
    await replyToReporter("Пришли текст жалобы или один скриншот в ответ на приглашение.");
    return;
  }

  const userId = String(message.from?.id ?? message.chat.id);
  const user = await getUser(env, userId);
  const cooldownMs = 5 * 60 * 1000;
  const lastReportAt = Date.parse(user?.last_error_report_at || "");
  if (Number.isFinite(lastReportAt) && Date.now() - lastReportAt < cooldownMs) {
    const minutesLeft = Math.ceil((cooldownMs - (Date.now() - lastReportAt)) / 60000);
    await replyToReporter(`⏳ Повторно отправить жалобу можно через ${minutesLeft} мин.`);
    return;
  }

  const adminChatId = env.ERROR_REPORT_CHAT_ID;
  if (!adminChatId) {
    console.error("ERROR_REPORT_CHAT_ID is not configured");
    await replyToReporter("Сообщение подготовлено, но адрес администратора ещё не настроен.");
    return;
  }

  const sender = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "пользователь";
  const username = message.from?.username ? `@${message.from.username}` : "без username";
  const attribution = `👤 ${sender} (${username})`;
  const sentAt = (message.date ?? Math.floor(Date.now() / 1000)) * 1000;
  const group = user?.group_name?.replace(/\s+/g, " ").trim() || "не выбрана";
  const scheduleDate = dateFromIso(user?.schedule_selected_date);
  const context = [
    `👥 Группа: ${group}`,
    ...(scheduleDate ? [`📅 Открыто расписание на ${scheduleDate.display}`] : []),
    `🕒 Отправлено: ${formatGeneratedAt(sentAt, env.TIMEZONE || "Asia/Novokuznetsk")}`,
    ...(replyingToAdmin ? ["↪️ Ответ на сообщение администратора"] : []),
  ];
  const detail = text || "Скриншот без подписи.";
  const replyHint = "↩️ Ответьте на это сообщение, чтобы отправить ответ пользователю.";
  const limit = screenshot ? TELEGRAM_CAPTION_LIMIT : TELEGRAM_TEXT_LIMIT;
  if ([ERROR_REPORT_TITLE, attribution, `🆔 ${userId}`, ...context, "", detail, "", replyHint].join("\n").length > limit) {
    await replyToReporter(screenshot
      ? "Подпись слишком длинная. Пришли скриншот повторно с короткой подписью."
      : "Сообщение слишком длинное. Сократи описание ошибки.");
    return;
  }
  const report = [
    "🆘 <b>Сообщение об ошибке</b>",
    escapeHtml(attribution),
    `🆔 <code>${escapeHtml(userId)}</code>`,
    ...context.map(escapeHtml),
    "",
    escapeHtml(detail),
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
    if (message.chat.type === "private" && message.message_id) {
      await deleteMessage(env, message.chat.id, message.message_id);
    }
  } else {
    await replyToReporter("Не удалось отправить сообщение об ошибке. Попробуй ещё раз позже.");
  }
}

async function sendHelp(env, chatId) {
  await sendMessage(
    env,
    chatId,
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
    try {
      const response = await fetch(scheduleUrl, forceRefresh ? { cache: "no-store" } : { cf: { cacheTtl: 300 } });
      if (response.ok) {
        const value = await response.json();
        if (value && Array.isArray(value.groups) && value.lessons) return value;
      }
    } catch (error) {
      console.error("schedule fetch error", error);
    }
  }
  return initialSchedule;
}

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s+/g, " ");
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
  const key = normalizeKey(value);
  if (!key) return null;
  return data.groups.find((group) => normalizeKey(group) === key) || null;
}

function findGroups(data, value) {
  const key = searchKey(value);
  if (!key) return [];
  return data.groups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => searchKey(group).includes(key));
}

function localDate(offset, timezone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  const current = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + offset));
  const year = current.getUTCFullYear();
  const month = String(current.getUTCMonth() + 1).padStart(2, "0");
  const day = String(current.getUTCDate()).padStart(2, "0");
  return dateFromIso(`${year}-${month}-${day}`);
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
  const groupKey = normalizeKey(group);
  const base = data.lessons?.[weekday]?.[groupKey] || {};
  const changes = data.changes?.[targetDate.iso]?.[groupKey] || {};
  const pairs = [...new Set([...Object.keys(base), ...Object.keys(changes)])]
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const result = {};

  for (const pair of pairs) {
    const original = base[String(pair)];
    const change = changes[String(pair)];
    if (!change) {
      if (original) result[pair] = original;
      continue;
    }
    if (change.cancelled) {
      result[pair] = {
        subject: "Пара отменена",
        cancelled: true,
        changed: true,
        change_from: change.old_description || "",
      };
      continue;
    }
    if (change.lesson) {
      result[pair] = {
        ...change.lesson,
        room: change.lesson.room || original?.room || "",
        changed: true,
        change_from: change.old_description || "",
      };
    }
  }
  return { lessons: result, selected: targetDate };
}

function formatSchedule(data, group, selected, timezone, checkedAt = null) {
  const { lessons, selected: targetDate } = getLessons(data, group, selected, timezone);
  const importantLessonIsSecondPair = targetDate.weekday === 1 && isImportantLesson(lessons[2]);
  const lines = [
    `📚 <b>${escapeHtml(group)}</b>`,
    `🗓 ${targetDate.display}, ${DAY_NAMES[targetDate.weekday]}`,
    "",
  ];
  const entries = buildScheduleEntries(lessons, group, targetDate.weekday, importantLessonIsSecondPair);

  if (!entries.length) {
    lines.push("📭 На этот день занятий нет.");
  } else {
    for (const entry of entries) {
      if (entry.type === "extra") {
        lines.push(`<i>${escapeHtml(entry.text)}</i>`);
        lines.push("");
        continue;
      }
      appendLessonToSchedule(lines, entry.pair, entry.lesson, entry.time, entry.continuation);
    }
  }

  if (checkedAt) {
    lines.push("");
    lines.push(`<i>🕒 Сообщение обновлено: ${escapeHtml(formatGeneratedAt(checkedAt, timezone))}.</i>`);
  }
  return lines.join("\n").trim();
}

function appendLessonToSchedule(lines, pair, lesson, timeText = "", continuation = false) {
  const time = timeText ? ` · ${timeText}` : "";
  if (continuation) {
    lines.push(`<b>↪ Продолжение ${pair}-й пары${time}</b>`);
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
    lines.push(`<b>${pair}-я пара${time}</b>`);
    if (lesson.change_from) lines.push(`Было: <s>${escapeHtml(lesson.change_from)}</s>`);
    lines.push(`Стало: ${formatLessonTitle(lesson)}`);
    if (lesson.room) lines.push(`📍 ${escapeHtml(lesson.room)}`);
  } else {
    lines.push(`<b>${pair}-я пара${time}: ${escapeHtml(lesson.subject || "Занятие")}</b>`);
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

function buildScheduleEntries(lessons, group, weekday, importantLessonIsSecondPair = false) {
  const bellTimes = bellTimesForWeekday(weekday, importantLessonIsSecondPair);
  const lunchShift = lunchShiftForGroup(group);
  const entries = [];
  const secondImportantPair = weekday === 1 ? secondImportantPairForMonday(lessons) : null;
  const allPairNumbers = Object.keys(lessons)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const pairNumbers = allPairNumbers.filter((pair) => pair !== secondImportantPair);
  const existingPairs = new Set(allPairNumbers);
  const existingNormalPairs = new Set(pairNumbers);

  const weekdayRules = extraRulesForWeekday(weekday, importantLessonIsSecondPair);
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
      end: timeToMinutes(rule.end),
    });
  }

  return entries.sort((left, right) => (
    left.start - right.start ||
    (left.type === "lesson" ? 0 : 1) - (right.type === "lesson" ? 0 : 1) ||
    (left.pair || 0) - (right.pair || 0)
  ));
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

function weekdayFromIso(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return null;
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function formatLessonTitle(lesson) {
  const subject = escapeHtml(lesson.subject || "Занятие");
  return lesson.teacher ? `${subject} (${escapeHtml(lesson.teacher)})` : subject;
}

function formatLessonNotificationTitle(lesson) {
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

function formatDateOnly(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return String(value);
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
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

function mainKeyboard(notifications) {
  return {
    inline_keyboard: [
      [
        { text: "📅 Сегодня", callback_data: "d:0" },
        { text: "📆 Завтра", callback_data: "d:1" },
      ],
      [{ text: notifications ? "🔕 Выключить уведомления" : "🔔 Включить уведомления", callback_data: "m:n" }],
      [{ text: "⚙️ Настройки", callback_data: "m:s" }],
    ],
  };
}

function settingsKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "👥 Сменить группу", callback_data: "s:g" }],
      [{ text: "📝 Заметили ошибку?", callback_data: "s:e" }],
      [SCHEDULE_BACK_BUTTON],
    ],
  };
}

async function getUser(env, userId) {
  return env.DB.prepare("SELECT telegram_id, group_name, notifications, last_notification, schedule_message_id, schedule_offset, schedule_selected_date, last_error_report_at FROM users WHERE telegram_id = ?")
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

async function toggleNotifications(env, userId) {
  const current = await getUser(env, userId);
  const next = current?.notifications ? 0 : 1;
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
  ];
  for (const sql of statements) {
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      const message = String(error?.message || error).toLowerCase();
      if (!message.includes("duplicate column")) throw error;
    }
  }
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
    "SELECT event_key, kind, change_date, weekday, group_name, pair, payload, previous_payload, detected_at, source_updated_at FROM schedule_event_notifications WHERE sent_at IS NULL ORDER BY COALESCE(change_date, weekday), group_name, CAST(pair AS INTEGER)",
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

async function refreshSavedScheduleMessages(env, data, checkedAt, pendingEvents) {
  const timezone = env.TIMEZONE || "Asia/Novokuznetsk";
  const users = await env.DB.prepare(
    "SELECT telegram_id, group_name, notifications, schedule_message_id, schedule_offset, schedule_selected_date FROM users WHERE group_name IS NOT NULL",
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
    if (!user.schedule_selected_date) {
      await env.DB.prepare("UPDATE users SET schedule_selected_date = ? WHERE telegram_id = ?")
        .bind(selected.iso, String(user.telegram_id))
        .run();
    }
    const relevantEvents = canNotify && Boolean(user.notifications)
      ? pendingEvents.filter((event) => (
        normalizeKey(event.group_name) === normalizeKey(user.group_name) &&
        eventMatchesSelectedDay(event, selected)
      ))
      : [];

    if (relevantEvents.length) {
      const notice = formatEventNotification(user.group_name, relevantEvents, timezone);
      const scheduleText = formatSchedule(data, group, selected, timezone, checkedAt);
      let result = null;
      try {
        result = await sendMessage(
          env,
          user.telegram_id,
          `${notice}\n\n${scheduleText}`,
          mainKeyboard(true),
        );
      } catch (error) {
        console.error("schedule notification send error", error);
      }

      if (result?.ok && result.result?.message_id) {
        // Mark the event for this check immediately after Telegram accepted the message.
        // A later DB/delete error must not make the same notification repeat next time.
        for (const event of relevantEvents) sentKeys.add(event.event_key);
        try {
          await saveScheduleMessage(env, user.telegram_id, result.result.message_id, offset, selected.iso);
          if (user.schedule_message_id) {
            await deleteMessage(env, user.telegram_id, user.schedule_message_id);
          }
        } catch (error) {
          console.error("schedule notification bookkeeping error", error);
        }
        continue;
      }
    }

    if (!user.schedule_message_id) continue;

    const text = formatSchedule(data, group, selected, timezone, checkedAt);
    try {
      const result = await editMessage(
        env,
        user.telegram_id,
        user.schedule_message_id,
        text,
        mainKeyboard(Boolean(user.notifications)),
      );
      if (!result?.ok && result?.error_code === 400 && /message.*(not found|can't be edited|cannot be edited)/i.test(result.description || "")) {
        await env.DB.prepare("UPDATE users SET schedule_message_id = NULL WHERE telegram_id = ?")
          .bind(String(user.telegram_id))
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

function dayNameFromKey(weekday) {
  const index = DAY_KEYS.indexOf(weekday);
  return index >= 0 ? DAY_NAMES[index] : weekday || "день";
}

function formatEventNotification(groupName, events, timezone) {
  const lines = [
    "⚠️ <b>Изменения в расписании</b>",
    `📚 <b>${escapeHtml(groupName)}</b>`,
    "",
  ];

  for (const event of events) {
    const payload = parsePayload(event.payload);
    const previous = parsePayload(event.previous_payload);

    if (event.kind === "lesson") {
      const dayIndex = DAY_KEYS.indexOf(event.weekday);
      const bellTimes = dayIndex >= 0 ? bellTimesForWeekday(dayIndex) : {};
      const time = bellTimes[event.pair] ? ` · ${bellTimes[event.pair]}` : "";
      lines.push(`<b>📅 ${escapeHtml(dayNameFromKey(event.weekday))}, ${escapeHtml(event.pair)}-я пара${time}</b>`);
      if (previous) lines.push(`Было: <s>${formatLessonNotificationTitle(previous)}</s>`);
      if (payload) {
        lines.push(`Стало: ${formatLessonNotificationTitle(payload)}`);
      } else {
        lines.push("Стало: ❌ занятие убрано из расписания");
      }
    } else {
      const lesson = payload?.lesson || null;
      const previousLesson = previous?.lesson || null;
      const weekday = weekdayFromIso(event.change_date);
      const bellTimes = weekday === null ? {} : bellTimesForWeekday(weekday);
      const time = bellTimes[event.pair] ? ` · ${bellTimes[event.pair]}` : "";
      lines.push(`<b>🗓 ${escapeHtml(formatDateOnly(event.change_date))}, ${escapeHtml(event.pair)}-я пара${time}</b>`);
      const oldDescription = previousLesson ? formatLessonNotificationTitle(previousLesson) : "";
      if (oldDescription) lines.push(`Было: <s>${oldDescription}</s>`);
      if (payload?.cancelled || lesson?.cancelled) {
        lines.push("Стало: ❌ пара отменена");
      } else if (lesson) {
        lines.push(`Стало: ${formatLessonNotificationTitle(lesson)}`);
      } else {
        lines.push("Стало: ❌ изменение отменено");
      }
    }

    lines.push("");
  }
  return lines.join("\n").trim();
}

async function telegram(env, method, body) {
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  try {
    const result = await response.json();
    if (!result.ok) console.error("Telegram API error", method, result);
    return result;
  } catch {
    console.error("Telegram returned a non-JSON response", method, response.status);
    return { ok: false };
  }
}

async function sendMessage(env, chatId, text, replyMarkup) {
  const payload = { chat_id: chatId, text, parse_mode: "HTML" };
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
