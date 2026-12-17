const DIFFICULTY_LABELS = {
  1: "Легкая",
  2: "Обычная",
  3: "Сложная",
  4: "Очень сложная",
  5: "Нереальная"
};

const THEMES = {
  "ios-old": "IOS Old"
};

const COLOR_SCHEMES = {
  "fcs-classic": "FCS Classic",
  "blue": "Admiralty Astrolabe",
  "copper": "Verdigris Deco",
  "orange": "Marrakech Zellige",
  "black": "Obsidian Nocturne",
  "glacial-white": "Boreal Frostglass",
  "golden": "Byzantine Aurum",
  "coral": "Pacifica Shibori",
  "green": "Malachite Herbarium",
  "retro": "Arcade Memphis '84",
  "cherry": "Kyoto Urushi Sakura"
};

const VIEW_ORDER = ["day", "week", "month"];

const DAYS = [
  { num: 1, name: "Понедельник", short: "Пн", emoji: "" },
  { num: 2, name: "Вторник", short: "Вт", emoji: "" },
  { num: 3, name: "Среда", short: "Ср", emoji: "" },
  { num: 4, name: "Четверг", short: "Чт", emoji: "" },
  { num: 5, name: "Пятница", short: "Пт", emoji: "" },
  { num: 6, name: "Суббота", short: "Сб", emoji: "✡️" }
];

const ALL_WEEKDAYS = [
  ...DAYS,
  { num: 7, name: "Воскресенье", short: "Вс", emoji: "" }
];

// Фиксированное расписание звонков
const TIME_SLOTS = [
  { id: 1, label: "1 пара • 08:30 – 10:00", start: "08:30", end: "10:00" },
  { id: 2, label: "2 пара • 10:10 – 11:40", start: "10:10", end: "11:40" },
  { id: 3, label: "3 пара • 12:20 – 13:50", start: "12:20", end: "13:50" },
  { id: 4, label: "4 пара • 14:00 – 15:30", start: "14:00", end: "15:30" },
  { id: 5, label: "5 пара • 16:00 – 17:30", start: "16:00", end: "17:30" },
  { id: 6, label: "6 пара • 17:40 – 19:10", start: "17:40", end: "19:10" }
];

let state = {
  parityFlipped: false,
  semesterStartDate: "",
  activeSemesterId: "",
  semesters: [],
  settings: {
    theme: "ios-old",
    colorScheme: "fcs-classic",
    uiScale: 100,
    notifEnabled: false,
    notifMinutesBefore: 15,
    notifEveningHour: 20
  },
  catalog: [],
  subjects: {},
  lessons: [],
  attendance: {},
  overrides: {}
};

let viewMode = "week"; // "day" | "week" | "month"
let dayOffset = 0;
let weekOffset = 0;
let monthOffset = 0;
let pendingDaySlide = "";
let suppressNextClick = false;
let toastTimer = null;
let activeLessonId = null;
let activeDateStr = null;
let singleSelectedEmoji = "📚";
let editSelectedEmoji = "📚";

// ====== КЛАССИЧЕСКИЕ iOS СМАЙЛИКИ (Apple Color Emoji + офлайн-фолбэк) ======
function emojiToCodepoint(emoji, stripFe0f = false) {
  const parts = [];
  for (const ch of emoji) {
    const cp = ch.codePointAt(0);
    if (stripFe0f && cp === 0xfe0f) continue;
    parts.push(cp.toString(16));
  }
  return parts.join("-");
}

window.__emojiBlobCache = window.__emojiBlobCache || new Map();

function getEmojiCdnVersion() {
  return "15.1.2";
}

function renderIosEmoji(emoji, size = 18) {
  if (!emoji) return "";
  const ver = getEmojiCdnVersion();
  const fullHex = emojiToCodepoint(emoji, false);
  const shortHex = emojiToCodepoint(emoji, true);
  const primary = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@${ver}/img/apple/64/${fullHex}.png`;
  const alt = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@${ver}/img/apple/64/${shortHex}.png`;
  const legacyAlt = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${shortHex}.png`;
  const cachedUrl =
    window.__emojiBlobCache.get(`${ver}:${fullHex}`) ||
    window.__emojiBlobCache.get(`${ver}:${shortHex}`) ||
    window.__emojiBlobCache.get(fullHex) ||
    window.__emojiBlobCache.get(shortHex);
  const src = cachedUrl || primary;
  return `<img class="ios-emoji" src="${src}" alt="${esc(emoji)}" width="${size}" height="${size}" data-ver="${ver}" data-hex="${fullHex}" data-primary="${primary}" data-alt="${alt}" data-legacy="${legacyAlt}" data-emoji="${esc(emoji)}" onerror="window.__iosEmojiFallback(this)" draggable="false" />`;
}

window.__iosEmojiFallback = function (img) {
  if (!img.dataset.triedAlt && img.dataset.alt && img.src !== img.dataset.alt) {
    img.dataset.triedAlt = "1";
    img.src = img.dataset.alt;
    return;
  }
  if (!img.dataset.triedLegacy && img.dataset.legacy && img.src !== img.dataset.legacy) {
    img.dataset.triedLegacy = "1";
    img.src = img.dataset.legacy;
    return;
  }
  const span = document.createElement("span");
  span.className = "ios-emoji-fallback";
  span.style.fontSize = (img.width || 18) + "px";
  span.dataset.hex = img.dataset.hex || "";
  span.dataset.ver = img.dataset.ver || "";
  span.dataset.size = String(img.width || 18);
  span.textContent = img.dataset.emoji || img.alt || "";
  img.replaceWith(span);
};

// ====== ХРАНИЛИЩЕ (Rust Tauri + fallback на localStorage) ======
function hasTauriApi() {
  return Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
}

function cloneDefaultCatalog() {
  return JSON.parse(JSON.stringify(window.DEFAULT_RTA_CATALOG || []));
}

function getActiveSemester() {
  if (!Array.isArray(state.semesters) || state.semesters.length === 0) return null;
  return state.semesters.find((s) => s.id === state.activeSemesterId) || state.semesters[0];
}

function inferSemesterTerm(sem) {
  if (sem.term === "spring" || sem.term === "autumn") return sem.term;
  const n = (sem.name || "").toLowerCase();
  return n.includes("весн") ? "spring" : "autumn";
}

function formatSemesterBadgeText(sem) {
  const course = Math.max(1, Math.min(6, Number(sem.course) || 3));
  const term = inferSemesterTerm(sem);
  const semNum = term === "autumn" ? course * 2 - 1 : course * 2;
  return `${semNum} семестр • ${sem.name}` + (sem.archived ? " (архив)" : "");
}

function bindActiveSemesterToState() {
  const sem = getActiveSemester();
  if (!sem) return;
  if (!sem.course) sem.course = 3;
  if (!sem.term) sem.term = inferSemesterTerm(sem);
  state.activeSemesterId = sem.id;
  state.parityFlipped = Boolean(sem.parityFlipped);
  state.semesterStartDate = sem.startDate || "";
  state.semesterEndDate = sem.endDate || "";
  state.subjects = sem.subjects || (sem.subjects = {});
  state.lessons = sem.lessons || (sem.lessons = []);
  state.attendance = sem.attendance || (sem.attendance = {});
  state.overrides = sem.overrides || (sem.overrides = {});

  const badge = document.getElementById("activeSemesterBadge");
  if (badge) {
    badge.textContent = formatSemesterBadgeText(sem);
  }
}

function syncActiveSemesterFromState() {
  const sem = getActiveSemester();
  if (!sem) return;
  sem.parityFlipped = Boolean(state.parityFlipped);
  sem.startDate = state.semesterStartDate || "";
  sem.endDate = state.semesterEndDate || "";
  sem.subjects = state.subjects;
  sem.lessons = state.lessons;
  sem.attendance = state.attendance;
  sem.overrides = state.overrides;
}

function activateSemester(semId) {
  syncActiveSemesterFromState();
  const target = state.semesters.find((s) => s.id === semId);
  if (!target) return;
  state.activeSemesterId = target.id;
  bindActiveSemesterToState();
  migrateSubjects();
  renderSchedule({ animate: true });
  if (typeof window.renderSemesterSettingsUI === "function") window.renderSemesterSettingsUI();
  if (window.AcademicCalendar && typeof window.AcademicCalendar.updateProfileSummaryBadges === "function") {
    window.AcademicCalendar.updateProfileSummaryBadges();
  }
  if (typeof window.updateLiveLessonTimer === "function") window.updateLiveLessonTimer();
}

async function loadState() {
  let raw = "";
  try {
    if (hasTauriApi()) {
      raw = await window.__TAURI__.core.invoke("load_diary");
    } else {
      raw = localStorage.getItem("skeuo_diary_state") || "";
    }
  } catch (err) {
    console.error("Ошибка загрузки:", err);
  }

  let parseFailed = false;
  if (raw && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      const rawSettings = parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {};
      const settings = {
        ...rawSettings,
        theme: THEMES[rawSettings.theme] ? rawSettings.theme : "ios-old",
        colorScheme: COLOR_SCHEMES[rawSettings.colorScheme] ? rawSettings.colorScheme : "fcs-classic",
        uiScale: clampUiScale(rawSettings.uiScale),
        notifEnabled: Boolean(rawSettings.notifEnabled),
        notifMinutesBefore: Number(rawSettings.notifMinutesBefore) || 15,
        notifEveningHour: Number(rawSettings.notifEveningHour) || 20
      };
      const catalog = Array.isArray(parsed.catalog)
        ? parsed.catalog
        : cloneDefaultCatalog();

      let semesters = Array.isArray(parsed.semesters) && parsed.semesters.length > 0
        ? parsed.semesters
        : [{
            id: "sem_default",
            name: "Осень 2026",
            startDate: parsed.semesterStartDate || "2026-09-14",
            endDate: parsed.semesterEndDate || "",
            archived: false,
            parityFlipped: Boolean(parsed.parityFlipped),
            subjects: parsed.subjects || {},
            lessons: parsed.lessons || [],
            attendance: parsed.attendance || {},
            overrides: parsed.overrides || {}
          }];

      const activeId = semesters.some((s) => s.id === parsed.activeSemesterId)
        ? parsed.activeSemesterId
        : semesters[0].id;

      state = {
        parityFlipped: false,
        semesterStartDate: "",
        semesterEndDate: "",
        activeSemesterId: activeId,
        semesters,
        settings,
        catalog,
        subjects: {},
        lessons: [],
        attendance: {},
        overrides: {}
      };
      bindActiveSemesterToState();
      migrateSubjects();
      applySettings();
      return;
    } catch (e) {
      parseFailed = true;
      console.error("Ошибка парсинга JSON (данные на диске НЕ перезаписаны):", e);
    }
  }

  state.settings = {
    theme: "ios-old",
    colorScheme: "fcs-classic",
    uiScale: 100,
    notifEnabled: false,
    notifMinutesBefore: 15,
    notifEveningHour: 20
  };
  state.catalog = cloneDefaultCatalog();
  state.semesters = [{
    id: "sem_default",
    name: "Осень 2026",
    startDate: "2026-09-14",
    endDate: "",
    archived: false,
    parityFlipped: false,
    subjects: {},
    lessons: [],
    attendance: {},
    overrides: {}
  }];
  state.activeSemesterId = "sem_default";
  bindActiveSemesterToState();
  if (!parseFailed) {
    seedDemoData();
    migrateSubjects();
    syncActiveSemesterFromState();
    applySettings();
    await saveState();
  } else {
    applySettings();
    if (typeof showViewToast === "function") {
      showViewToast("Файл данных повреждён — старые данные на диске сохранены без перезаписи");
    }
  }
}

function clampUiScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 100;
  return Math.max(80, Math.min(140, Math.round(n / 5) * 5));
}

function applySettings() {
  const theme = THEMES[state.settings?.theme] ? state.settings.theme : "ios-old";
  const colorScheme = COLOR_SCHEMES[state.settings?.colorScheme] ? state.settings.colorScheme : "fcs-classic";
  const uiScale = clampUiScale(state.settings?.uiScale);
  state.settings = {
    ...state.settings,
    theme,
    colorScheme,
    uiScale,
    notifEnabled: Boolean(state.settings?.notifEnabled),
    notifMinutesBefore: Number(state.settings?.notifMinutesBefore) || 15,
    notifEveningHour: Number(state.settings?.notifEveningHour) || 20
  };

  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.color = colorScheme;
  const factor = uiScale / 100;
  document.documentElement.style.setProperty("--ui-scale", String(factor));
  document.documentElement.style.zoom = String(factor);

  // Синхронизируем контролы в окне настроек
  const themeLabel = document.getElementById("currentThemeLabel");
  if (themeLabel) themeLabel.textContent = THEMES[theme];

  document.querySelectorAll(".theme-card[data-theme-id]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themeId === theme);
  });

  const colorLabel = document.getElementById("currentColorLabel");
  if (colorLabel) colorLabel.textContent = COLOR_SCHEMES[colorScheme];

  document.querySelectorAll(".color-scheme-card").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.colorId === colorScheme);
  });

  const scaleLabel = document.getElementById("uiScaleValueLabel");
  if (scaleLabel) scaleLabel.textContent = `${uiScale}%`;

  const range = document.getElementById("uiScaleRange");
  if (range) range.value = String(uiScale);

  document.querySelectorAll(".scale-preset-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.scale) === uiScale);
  });

  const notifToggle = document.getElementById("notifEnabledToggle");
  if (notifToggle) notifToggle.checked = state.settings.notifEnabled;
  const notifMins = document.getElementById("notifMinutesBefore");
  if (notifMins) notifMins.value = String(state.settings.notifMinutesBefore);
  const notifHour = document.getElementById("notifEveningHour");
  if (notifHour) notifHour.value = String(state.settings.notifEveningHour);

  requestAnimationFrame(() => syncAllVisibleSlidingThumbs(false));
}

function migrateSubjects() {
  for (const subj of Object.values(state.subjects)) {
    const match = findDisciplineInCatalog(subj.name);
    if (!subj.emoji) {
      subj.emoji = match ? match.discipline.emoji : "📚";
    }
    if (subj.departmentId === undefined) {
      subj.departmentId = match ? match.dept.id : "";
    }
    if (!Array.isArray(subj.homeworks)) {
      subj.homeworks = [];
    }
    if (subj.absenceLimit === undefined) subj.absenceLimit = 0;
    if (typeof subj.notes !== "string") subj.notes = "";
    if (!Array.isArray(subj.links)) subj.links = [];
    subj.difficulty = Math.max(1, Math.min(5, Number(subj.difficulty) || 3));

    const defaultLesson = state.lessons.find((l) => l.subjectId === subj.id);
    const defaultType = normalizeLessonType(defaultLesson?.type);
    for (const hw of subj.homeworks) {
      if (!hw.lessonType) hw.lessonType = defaultType;
      hw.repeatEvery = Boolean(hw.repeatEvery);
      if (hw.repeatEvery && (!hw.doneDates || typeof hw.doneDates !== "object")) {
        hw.doneDates = {};
      }
    }
  }
  for (const lesson of state.lessons) {
    if (!Array.isArray(lesson.excludedDates)) lesson.excludedDates = [];
    if (!Array.isArray(lesson.onlyDates)) lesson.onlyDates = [];
    if (lesson.dateFrom === undefined) lesson.dateFrom = "";
    if (lesson.dateTo === undefined) lesson.dateTo = "";
  }
}

let __saveChain = Promise.resolve();
let __saveQueued = false;

async function flushSaveState() {
  syncActiveSemesterFromState();
  const payload = JSON.stringify(state, null, 2);
  try {
    if (hasTauriApi()) {
      await window.__TAURI__.core.invoke("save_diary", { data: payload });
    } else {
      localStorage.setItem("skeuo_diary_state", payload);
    }
  } catch (err) {
    console.error("Ошибка сохранения:", err);
  }
  if (typeof window.updateLiveLessonTimer === "function") {
    window.updateLiveLessonTimer();
  }
}

function saveState() {
  if (__saveQueued) return __saveChain;
  __saveQueued = true;
  __saveChain = __saveChain
    .catch(() => {})
    .then(async () => {
      __saveQueued = false;
      await flushSaveState();
    });
  return __saveChain;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function seedDemoData() {
  const s1 = "sub_fin";
  const s2 = "sub_tam";
  const s3 = "sub_math";
  state.subjects = {
    [s1]: {
      id: s1,
      name: "Финансовый анализ",
      departmentId: "dept_econ_td",
      emoji: "📊",
      difficulty: 4,
      homeworks: [
        { id: uid(), text: "Сделать горизонтальный анализ баланса", due: "", done: false, lessonType: "л.", repeatEvery: false }
      ]
    },
    [s2]: {
      id: s2,
      name: "Таможенно-тарифное регулирование ВЭД",
      departmentId: "dept_tdtr",
      emoji: "💰",
      difficulty: 3,
      homeworks: [
        { id: uid(), text: "Подготовить доклад к семинару", due: "", done: false, lessonType: "п.з.", repeatEvery: false }
      ]
    },
    [s3]: {
      id: s3,
      name: "Высшая математика",
      departmentId: "dept_itt",
      emoji: "📐",
      difficulty: 5,
      homeworks: [
        { id: uid(), text: "Решить контрольную (вариант 4)", due: "", done: false, lessonType: "л.р.", repeatEvery: false }
      ]
    }
  };
  state.lessons = [
    { id: uid(), subjectId: s1, dayOfWeek: 1, startTime: "08:30", endTime: "10:00", type: "л.", room: "304", teacher: "", parity: "both", specificDate: "" },
    { id: uid(), subjectId: s2, dayOfWeek: 1, startTime: "10:10", endTime: "11:40", type: "п.з.", room: "215", teacher: "", parity: "odd", specificDate: "" },
    { id: uid(), subjectId: s3, dayOfWeek: 3, startTime: "12:20", endTime: "13:50", type: "л.р.", room: "ВЦ-2", teacher: "", parity: "both", specificDate: "" }
  ];
}

// ====== УТИЛИТЫ ДАТ, ВРЕМЕНИ И КАТАЛОГА ======
function getMondayOfWeek(offset) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day === 0 ? -6 : 1 - day) + offset * 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
}

function formatISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatShortRu(date) {
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function getISOWeekNumber(date) {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  return Math.ceil((((temp - yearStart) / 86400000) + 1) / 7);
}

function parseFlexibleDateList(rawStr) {
  const text = String(rawStr || "").trim();
  if (!text) return [];
  const defaultYear = state.semesterStartDate
    ? Number(state.semesterStartDate.slice(0, 4))
    : new Date().getFullYear();
  const semStartMonth = state.semesterStartDate && /^\d{4}-\d{2}/.test(state.semesterStartDate)
    ? Number(state.semesterStartDate.slice(5, 7))
    : 0;

  const isValidYMD = (y, m, d) => {
    if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };

  const parts = text.split(/[,;\sи]+/i).map((s) => s.trim()).filter(Boolean);
  const out = new Set();
  for (const part of parts) {
    // YYYY-MM-DD
    const isoMatch = part.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      if (isValidYMD(y, m, d)) {
        out.add(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
      }
      continue;
    }
    // DD.MM or DD.MM.YY or DD.MM.YYYY
    const ruMatch = part.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{2}|\d{4}))?$/);
    if (ruMatch) {
      const d = Number(ruMatch[1]);
      const m = Number(ruMatch[2]);
      let y = defaultYear;
      if (ruMatch[3]) {
        y = ruMatch[3].length === 2 ? 2000 + Number(ruMatch[3]) : Number(ruMatch[3]);
      } else if (semStartMonth >= 8 && m <= 3) {
        y = defaultYear + 1;
      }
      if (isValidYMD(y, m, d)) {
        out.add(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
      }
    }
  }
  return Array.from(out).sort();
}

function formatDateListRu(isoList) {
  if (!Array.isArray(isoList) || isoList.length === 0) return "";
  return isoList
    .map((iso) => {
      const p = String(iso).split("-");
      return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : iso;
    })
    .join(", ");
}

function getWeekParity(mondayDate) {
  let isOdd;
  if (state.semesterStartDate && /^\d{4}-\d{2}-\d{2}$/.test(state.semesterStartDate)) {
    const startRef = new Date(state.semesterStartDate + "T12:00:00");
    const startMon = getMondayForDate(startRef);
    const monNoon = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate(), 12, 0, 0);
    const startNoon = new Date(startMon.getFullYear(), startMon.getMonth(), startMon.getDate(), 12, 0, 0);
    const diffWeeks = Math.round((monNoon - startNoon) / (7 * 86400000));
    isOdd = ((diffWeeks % 2) + 2) % 2 === 0;
  } else {
    const isoWeek = getISOWeekNumber(mondayDate);
    isOdd = isoWeek % 2 === 1;
  }
  if (state.parityFlipped) isOdd = !isOdd;
  return isOdd ? "odd" : "even";
}

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderStarsHtml(level) {
  const n = Math.max(1, Math.min(5, Number(level) || 1));
  return "★".repeat(n) + `<span class="dim-star">${"★".repeat(5 - n)}</span>`;
}

function typeClass(type) {
  if (type === "л.") return "type-lec";
  if (type === "п.з.") return "type-prac";
  return "type-lab";
}

function parseTimeToMinsSafe(t) {
  const parts = String(t || "").split(":");
  if (parts.length < 2) return 0;
  return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
}

function populateTimeSlotSelect(selectEl, selectedId = 1, customStart = "", customEnd = "") {
  let html = TIME_SLOTS.map(
    (s) => `<option value="${s.id}" ${s.id === Number(selectedId) ? "selected" : ""}>${s.label}</option>`
  ).join("");
  if (selectedId === "custom" && customStart && customEnd) {
    html = `<option value="custom:${esc(customStart)}-${esc(customEnd)}" selected>Своё время • ${esc(customStart)} – ${esc(customEnd)}</option>` + html;
  }
  selectEl.innerHTML = html;
}

function getTimeSlotById(id) {
  const str = String(id || "");
  if (str.startsWith("custom:")) {
    const [start, end] = str.slice(7).split("-");
    if (start && end) return { id: 0, start, end, label: `${start} – ${end}` };
  }
  return TIME_SLOTS.find((s) => s.id === Number(id)) || TIME_SLOTS[0];
}

function findTimeSlotIdByTimes(start, end, { strict = false } = {}) {
  const exact = TIME_SLOTS.find((s) => s.start === start && s.end === end);
  if (exact) return exact.id;
  const byStart = TIME_SLOTS.find((s) => s.start === start);
  if (byStart) return byStart.id;
  if (strict) return null;
  // Подбираем ближайший по времени слот вместо слепого отката на 1-ю пару
  const targetM = parseTimeToMinsSafe(start);
  let best = TIME_SLOTS[0];
  let bestDiff = Infinity;
  for (const s of TIME_SLOTS) {
    const diff = Math.abs(parseTimeToMinsSafe(s.start) - targetM);
    if (diff < bestDiff) { bestDiff = diff; best = s; }
  }
  return best.id;
}

function getDepartmentById(deptId) {
  return state.catalog.find((d) => d.id === deptId) || null;
}

function findDisciplineInCatalog(name) {
  const target = (name || "").trim().toLowerCase();
  if (!target) return null;
  for (const dept of state.catalog) {
    const disc = (dept.disciplines || []).find((d) => d.name.toLowerCase() === target);
    if (disc) return { dept, discipline: disc };
  }
  return null;
}

function populateDepartmentSelect(selectEl, selectedId = "") {
  let html = `<option value="">— Без кафедры —</option>`;
  for (const dept of state.catalog) {
    html += `<option value="${esc(dept.id)}" ${dept.id === selectedId ? "selected" : ""}>${esc(dept.name)}</option>`;
  }
  selectEl.innerHTML = html;
}

function populateTeacherSelect(selectEl, customInputEl, deptId, currentTeacher = "") {
  const dept = getDepartmentById(deptId);
  const teachers = dept ? (dept.teachers || []) : [];
  let html = `<option value="">— Не указан —</option>`;
  for (const t of teachers) {
    html += `<option value="${esc(t)}">${esc(t)}</option>`;
  }
  html += `<option value="__custom__">＋ Ввести вручную...</option>`;
  selectEl.innerHTML = html;

  const trimmed = (currentTeacher || "").trim();
  if (trimmed && teachers.includes(trimmed)) {
    selectEl.value = trimmed;
    customInputEl.classList.add("hidden");
    customInputEl.value = "";
  } else if (trimmed) {
    selectEl.value = "__custom__";
    customInputEl.classList.remove("hidden");
    customInputEl.value = trimmed;
  } else {
    selectEl.value = "";
    customInputEl.classList.add("hidden");
    customInputEl.value = "";
  }
}

function readTeacherValue(selectEl, customInputEl) {
  if (selectEl.value === "__custom__") {
    return customInputEl.value.trim();
  }
  return selectEl.value.trim();
}

function rememberCatalogEntries(deptId, disciplineName, emoji, teacherName) {
  const dept = getDepartmentById(deptId);
  if (!dept) return;
  if (!Array.isArray(dept.disciplines)) dept.disciplines = [];
  if (!Array.isArray(dept.teachers)) dept.teachers = [];

  const dName = (disciplineName || "").trim();
  if (dName) {
    const exists = dept.disciplines.some((d) => d.name.toLowerCase() === dName.toLowerCase());
    if (!exists) {
      dept.disciplines.push({ name: dName, emoji: emoji || dept.emoji || "📚" });
    }
  }

  const tName = (teacherName || "").trim();
  if (tName) {
    const existsT = dept.teachers.some((t) => t.toLowerCase() === tName.toLowerCase());
    if (!existsT) {
      dept.teachers.push(tName);
      dept.teachers.sort((a, b) => a.localeCompare(b, "ru"));
    }
  }
}

function getOrCreateSubject(name, difficulty = 3, departmentId = "", emoji = "") {
  const trimmed = name.trim();
  const existing = Object.values(state.subjects).find(
    (s) => s.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (existing) {
    if (departmentId && !existing.departmentId) existing.departmentId = departmentId;
    if (emoji && !existing.emoji) existing.emoji = emoji;
    return existing;
  }
  const match = findDisciplineInCatalog(trimmed);
  const dept = getDepartmentById(departmentId) || (match ? match.dept : null);
  const finalEmoji = emoji || (match ? match.discipline.emoji : (dept ? dept.emoji : "📚"));
  const id = "sub_" + uid();
  const subj = {
    id,
    name: trimmed,
    departmentId: dept ? dept.id : "",
    emoji: finalEmoji,
    difficulty: Math.max(1, Math.min(5, Number(difficulty) || 3)),
    absenceLimit: 0,
    notes: "",
    links: [],
    homeworks: []
  };
  state.subjects[id] = subj;
  return subj;
}

// ====== АВТОДОПОЛНЕНИЕ ДИСЦИПЛИН ПО КАФЕДРАМ ======
let acTargetInput = null;
let acOnSelect = null;

function closeAutocomplete() {
  const dd = document.getElementById("subjectAutocomplete");
  dd.classList.add("hidden");
  dd.innerHTML = "";
  acTargetInput = null;
  acOnSelect = null;
}

function openAutocompleteFor(inputEl, onSelect) {
  acTargetInput = inputEl;
  acOnSelect = onSelect;
  renderAutocomplete(inputEl.value);
}

function renderAutocomplete(query) {
  if (!acTargetInput) return;
  const dd = document.getElementById("subjectAutocomplete");
  const q = (query || "").trim().toLowerCase();

  const zoom = (state.settings?.uiScale || 100) / 100;
  const rect = acTargetInput.getBoundingClientRect();
  dd.style.left = (rect.left / zoom) + "px";
  dd.style.top = (rect.bottom / zoom + 3) + "px";
  dd.style.width = Math.max(rect.width / zoom, 320) + "px";

  let html = "";
  let matchCount = 0;

  for (const dept of state.catalog) {
    const deptMatches = dept.name.toLowerCase().includes(q);
    const items = (dept.disciplines || []).filter(
      (d) => !q || deptMatches || d.name.toLowerCase().includes(q)
    );
    if (items.length === 0) continue;

    html += `<div class="ac-group-header">${renderIosEmoji(dept.emoji || "🏛️", 14)}<span>${esc(dept.name)}</span></div>`;
    for (const disc of items) {
      matchCount++;
      const itemEmoji = disc.emoji || dept.emoji || "📚";
      html += `
        <button type="button" class="ac-item" data-dept="${esc(dept.id)}" data-name="${esc(disc.name)}" data-emoji="${esc(itemEmoji)}">
          ${renderIosEmoji(itemEmoji, 16)}
          <span>${esc(disc.name)}</span>
        </button>
      `;
    }
  }

  if (matchCount === 0) {
    html = `<div class="ac-empty">Совпадений нет — будет добавлена новая дисциплина</div>`;
  }

  dd.innerHTML = html;
  dd.classList.remove("hidden");

  dd.querySelectorAll(".ac-item").forEach((btn) => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const payload = {
        name: btn.dataset.name,
        deptId: btn.dataset.dept,
        emoji: btn.dataset.emoji
      };
      if (acOnSelect) acOnSelect(payload);
      closeAutocomplete();
    });
  });
}

function attachSubjectAutocomplete(inputEl, onSelect) {
  inputEl.addEventListener("focus", () => openAutocompleteFor(inputEl, onSelect));
  inputEl.addEventListener("input", () => openAutocompleteFor(inputEl, onSelect));
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAutocomplete();
  });
  inputEl.addEventListener("blur", () => {
    setTimeout(() => {
      if (acTargetInput === inputEl) closeAutocomplete();
    }, 120);
  });
}

// ====== КОНФЕТТИ ПРИ ВЫПОЛНЕНИИ ДЗ ======
function spawnConfettiFromElement(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return;
  const zoom = (state.settings?.uiScale || 100) / 100;
  const rect = el.getBoundingClientRect();
  const originX = (rect.left + rect.width / 2) / zoom;
  const originY = (rect.top + rect.height / 2) / zoom;

  const colors = ["#22c55e", "#4ade80", "#facc15", "#fb7185", "#38bdf8", "#a78bfa", "#fb923c"];
  const count = 16;

  for (let i = 0; i < count; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    const size = 4 + Math.random() * 4;
    const isCircle = Math.random() > 0.65;
    piece.style.width = `${size}px`;
    piece.style.height = isCircle ? `${size}px` : `${size * 0.6}px`;
    piece.style.borderRadius = isCircle ? "50%" : "1.5px";
    piece.style.background = colors[i % colors.length];
    piece.style.left = `${originX}px`;
    piece.style.top = `${originY}px`;
    document.body.appendChild(piece);

    const angle = (-Math.PI * 0.9) + Math.random() * (Math.PI * 0.8);
    const speed = 22 + Math.random() * 34;
    const dx = Math.cos(angle) * speed;
    const dyUp = Math.sin(angle) * speed;
    const dyFall = dyUp + 36 + Math.random() * 24;
    const rot = (Math.random() - 0.5) * 320;
    const duration = 1050 + Math.random() * 420;

    if (typeof piece.animate === "function") {
      const anim = piece.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.65) rotate(0deg)", opacity: 1 },
          { transform: `translate(calc(-50% + ${dx * 0.65}px), calc(-50% + ${dyUp}px)) scale(1) rotate(${rot * 0.45}deg)`, opacity: 0.95, offset: 0.42 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dyFall}px)) scale(0.5) rotate(${rot}deg)`, opacity: 0 }
        ],
        { duration, easing: "cubic-bezier(0.22, 0.72, 0.36, 1)", fill: "forwards" }
      );
      anim.onfinish = () => piece.remove();
    } else {
      piece.remove();
    }
  }
}

// ====== ПОЛЗУНОК СЛАЙДЕРОВ-СЕГМЕНТОВ ======
function positionSlidingThumb(container, activeBtn, { animate = true, tone = "" } = {}) {
  if (!container || container.classList.contains("is-dragging")) return;
  const thumb = container.querySelector(".seg-slider-thumb");
  if (!thumb) return;

  if (!activeBtn || activeBtn.offsetWidth === 0) {
    thumb.classList.remove("is-visible");
    return;
  }

  if (tone) thumb.dataset.tone = tone;
  else thumb.removeAttribute("data-tone");

  if (!animate) {
    thumb.classList.add("no-anim");
  }

  thumb.style.width = `${activeBtn.offsetWidth}px`;
  thumb.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  thumb.classList.add("is-visible");

  if (!animate) {
    void thumb.offsetWidth;
    requestAnimationFrame(() => thumb.classList.remove("no-anim"));
  }
}

function syncAllVisibleSlidingThumbs(animate = false) {
  const viewSwitch = document.getElementById("viewModeSwitch");
  if (viewSwitch) {
    const activeViewBtn = viewSwitch.querySelector(".view-pill.active");
    positionSlidingThumb(viewSwitch, activeViewBtn, { animate });
  }

  const weekdaySlider = document.getElementById("weekdaySlider");
  if (weekdaySlider && !weekdaySlider.classList.contains("hidden")) {
    const activeDowBtn = weekdaySlider.querySelector(".weekday-seg-btn.active");
    positionSlidingThumb(weekdaySlider, activeDowBtn, { animate });
  }

  if (!document.getElementById("lessonModalBackdrop").classList.contains("hidden")) {
    const starPicker = document.getElementById("modalStarPicker");
    const activeStar = starPicker?.querySelector(".star-choice-btn.active");
    if (starPicker && activeStar) {
      positionSlidingThumb(starPicker, activeStar, {
        animate,
        tone: `lvl-${activeStar.dataset.level || 3}`
      });
    }

    const attSlider = document.getElementById("attendanceSlider");
    const activeAtt = attSlider?.querySelector(".att-btn.active");
    if (attSlider && activeAtt) {
      positionSlidingThumb(attSlider, activeAtt, {
        animate,
        tone: activeAtt.dataset.status || "none"
      });
    }
  }
}

function enableSlidingSegmentDrag(container, { getTone = () => "", onHoverChange = null, onCommit } = {}) {
  if (!container || container.dataset.dragWired === "1") return;
  container.dataset.dragWired = "1";

  let activePointerId = null;
  let startX = 0;
  let isDragging = false;
  let buttons = [];
  let hoveredBtn = null;
  let rect = null;
  let zoom = 1;

  function pickButtonAt(localX) {
    if (!buttons.length) return null;
    let best = buttons[0];
    let bestDist = Infinity;
    for (const btn of buttons) {
      if (localX >= btn.offsetLeft && localX <= btn.offsetLeft + btn.offsetWidth) {
        return btn;
      }
      const center = btn.offsetLeft + btn.offsetWidth / 2;
      const dist = Math.abs(localX - center);
      if (dist < bestDist) {
        bestDist = dist;
        best = btn;
      }
    }
    return best;
  }

  container.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    buttons = Array.from(container.querySelectorAll("button"));
    if (buttons.length < 2) return;

    activePointerId = e.pointerId;
    startX = e.clientX;
    isDragging = false;
    hoveredBtn = container.querySelector("button.active") || buttons[0];
    rect = container.getBoundingClientRect();
    zoom = (state.settings?.uiScale || 100) / 100;
  });

  window.addEventListener("pointermove", (e) => {
    if (activePointerId !== e.pointerId) return;
    if (!isDragging && Math.abs(e.clientX - startX) < 5) return;

    const thumb = container.querySelector(".seg-slider-thumb");
    if (!thumb) return;

    if (!isDragging) {
      isDragging = true;
      container.classList.add("is-dragging");
      thumb.classList.add("no-anim");
    }

    const localX = (e.clientX - rect.left) / zoom;
    const candidate = pickButtonAt(localX);
    if (!candidate) return;
    const changed = candidate !== hoveredBtn;
    hoveredBtn = candidate;

    const w = candidate.offsetWidth;
    const minX = buttons[0].offsetLeft;
    const maxX = buttons[buttons.length - 1].offsetLeft + buttons[buttons.length - 1].offsetWidth - w;
    const clampedX = Math.max(minX, Math.min(maxX, localX - w / 2));

    const tone = getTone(candidate);
    if (tone) thumb.dataset.tone = tone;
    else thumb.removeAttribute("data-tone");

    thumb.style.width = `${w}px`;
    thumb.style.transform = `translateX(${clampedX}px)`;
    thumb.classList.add("is-visible");

    buttons.forEach((b) => b.classList.toggle("active", b === candidate));

    if (changed && typeof onHoverChange === "function") {
      onHoverChange(candidate);
    }
  });

  function finishDrag(e) {
    if (activePointerId !== e.pointerId) return;
    const wasDragging = isDragging;
    const finalBtn = hoveredBtn;
    const isCancelled = e.type === "pointercancel" || !container.isConnected;

    activePointerId = null;
    isDragging = false;
    container.classList.remove("is-dragging");

    const thumb = container.querySelector(".seg-slider-thumb");
    if (thumb) thumb.classList.remove("no-anim");

    if (wasDragging && finalBtn) {
      if (isCancelled) {
        // При отмене жеста возвращаем ползунок без фиксации
        syncAllVisibleSlidingThumbs(false);
        return;
      }
      container.dataset.dragSuppressed = "1";
      setTimeout(() => { delete container.dataset.dragSuppressed; }, 140);

      const tone = getTone(finalBtn);
      positionSlidingThumb(container, finalBtn, { animate: true, tone });
      if (typeof onCommit === "function") onCommit(finalBtn);
    }
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  container.addEventListener("click", (e) => {
    if (container.dataset.dragSuppressed === "1") {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

let flybyTimer = null;
let pendingWeekSlide = "";

function showDayFlybyTicker(targetDate) {
  const el = document.getElementById("flybyTicker");
  if (!el) return;

  const prev = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() - 1);
  const next = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1);
  const labelFor = (d) => {
    const dow = ALL_WEEKDAYS.find((x) => x.num === getDayOfWeekNum(d))?.short || "";
    return `${dow}, ${formatShortRu(d)}`;
  };

  el.innerHTML = `
    <span class="flyby-item side">${esc(labelFor(prev))}</span>
    <span class="flyby-sep">›</span>
    <span class="flyby-item current">${esc(labelFor(targetDate))}</span>
    <span class="flyby-sep">›</span>
    <span class="flyby-item side">${esc(labelFor(next))}</span>
  `;
  el.classList.remove("hidden");
  clearTimeout(flybyTimer);
  flybyTimer = setTimeout(() => el.classList.add("hidden"), 1150);
}

function showWeekFlybyTicker(mondayDate) {
  const el = document.getElementById("flybyTicker");
  if (!el) return;

  const fmtWeek = (mon) => {
    const sat = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 5);
    return `${formatShortRu(mon)} — ${formatShortRu(sat)}`;
  };
  const prevMon = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate() - 7);
  const nextMon = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate() + 7);

  el.innerHTML = `
    <span class="flyby-item side">${esc(fmtWeek(prevMon))}</span>
    <span class="flyby-sep">›</span>
    <span class="flyby-item current">${esc(fmtWeek(mondayDate))}</span>
    <span class="flyby-sep">›</span>
    <span class="flyby-item side">${esc(fmtWeek(nextMon))}</span>
  `;
  el.classList.remove("hidden");
  clearTimeout(flybyTimer);
  flybyTimer = setTimeout(() => el.classList.add("hidden"), 1250);
}

const REPEAT_ICON_SVG = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`;

function normalizeLessonType(type) {
  return type === "п.з." || type === "л.р." ? type : "л.";
}

function getLessonHomeworks(subj, lessonType) {
  if (!subj || !Array.isArray(subj.homeworks)) return [];
  const targetType = normalizeLessonType(lessonType);
  return subj.homeworks.filter((h) => normalizeLessonType(h.lessonType) === targetType);
}

function isHwDoneOnDate(hw, dateISO) {
  if (hw.repeatEvery) {
    return Boolean(hw.doneDates && dateISO && hw.doneDates[dateISO]);
  }
  return Boolean(hw.done);
}

function setHwDoneOnDate(hw, dateISO, checked) {
  if (hw.repeatEvery) {
    if (!hw.doneDates || typeof hw.doneDates !== "object") hw.doneDates = {};
    if (checked) hw.doneDates[dateISO] = true;
    else delete hw.doneDates[dateISO];
  } else {
    hw.done = Boolean(checked);
  }
}

function calcHomeworkStatsForLessons(lessonEntries) {
  const seenKeys = new Set();
  let done = 0;
  let total = 0;
  for (const entry of lessonEntries) {
    const lesson = entry.lesson || entry;
    const dateISO = entry.dateISO || "";
    if (dateISO && getLessonOverride(lesson.id, dateISO)?.cancelled) continue;
    const subj = state.subjects[lesson.subjectId];
    if (!subj) continue;
    const hws = getLessonHomeworks(subj, lesson.type);
    for (const hw of hws) {
      const uniqKey = hw.repeatEvery ? `${hw.id}::${dateISO}` : hw.id;
      if (seenKeys.has(uniqKey)) continue;
      seenKeys.add(uniqKey);
      total++;
      if (isHwDoneOnDate(hw, dateISO)) done++;
    }
  }
  return { done, total };
}

let lastTopBarMode = "";
function updateWorkspaceTopBar({ mode, lessons = [], dayOfWeek = 1 }) {
  const bar = document.getElementById("workspaceTopBar");
  const weekdaySlider = document.getElementById("weekdaySlider");
  const pill = document.getElementById("hwProgressPill");
  const label = document.getElementById("hwProgressLabel");
  const fill = document.getElementById("hwProgressFill");
  if (!bar) return;

  bar.classList.remove("hidden");

  if (mode === "month") {
    bar.classList.remove("day-bar-centered", "align-right");
    weekdaySlider.classList.add("hidden");
    if (pill) pill.classList.add("hidden");
    lastTopBarMode = mode;
    return;
  }

  if (pill) pill.classList.remove("hidden");
  const { done, total } = calcHomeworkStatsForLessons(lessons);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  pill.classList.toggle("is-complete", total > 0 && done === total);
  fill.style.width = `${pct}%`;

  if (mode === "day") {
    bar.classList.remove("align-right", "day-bar-centered");
    weekdaySlider.classList.remove("hidden");
    label.textContent = `ДЗ за день: ${done} из ${total}`;

    let activeBtn = null;
    weekdaySlider.querySelectorAll(".weekday-seg-btn").forEach((btn) => {
      const isAct = Number(btn.dataset.dow) === Number(dayOfWeek);
      btn.classList.toggle("active", isAct);
      if (isAct) activeBtn = btn;
    });
    positionSlidingThumb(weekdaySlider, activeBtn, { animate: lastTopBarMode === "day" });
  } else {
    bar.classList.remove("align-right", "day-bar-centered");
    weekdaySlider.classList.add("hidden");
    label.textContent = `ДЗ за неделю: ${done} из ${total}`;
  }

  lastTopBarMode = mode;
}

// ====== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДАТ, ПРОПУСКОВ И «ОКОН» ======
function formatHoursRu(hours) {
  const abs = Math.abs(hours);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${hours} часов`;
  if (mod10 === 1) return `${hours} час`;
  if (mod10 >= 2 && mod10 <= 4) return `${hours} часа`;
  return `${hours} часов`;
}

function formatPairsRu(count) {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} пар`;
  if (mod10 === 1) return `${count} пара`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} пары`;
  return `${count} пар`;
}

function getAttendanceDateFromKey(key) {
  const idx = key.lastIndexOf("_");
  return idx >= 0 ? key.slice(idx + 1) : "";
}

function getAttendanceLessonIdFromKey(key) {
  const idx = key.lastIndexOf("_");
  return idx >= 0 ? key.slice(0, idx) : key;
}

function getMonthKeyFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getActiveViewMonthDate() {
  const now = new Date();
  if (viewMode === "month") {
    return new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  }
  if (viewMode === "day") {
    return getDateByDayOffset(dayOffset);
  }
  if (weekOffset === 0) {
    return now;
  }
  const mon = getMondayOfWeek(weekOffset);
  return new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
}

function updateAttendanceToolbarSummary() {
  const monthDate = getActiveViewMonthDate();
  const monthPrefix = getMonthKeyFromDate(monthDate);
  const existingIds = new Set(state.lessons.map((l) => l.id));
  let absentPairs = 0;
  let sickPairs = 0;

  for (const [key, val] of Object.entries(state.attendance || {})) {
    const lId = getAttendanceLessonIdFromKey(key);
    if (!existingIds.has(lId)) continue;
    const dateISO = getAttendanceDateFromKey(key);
    if (!dateISO.startsWith(monthPrefix)) continue;
    if (getLessonOverride(lId, dateISO)?.cancelled) continue;
    if (val === "absent") absentPairs++;
    else if (val === "sick") sickPairs++;
  }

  const absentEl = document.getElementById("absentHoursVal");
  const sickEl = document.getElementById("sickHoursVal");
  if (absentEl) absentEl.textContent = formatHoursRu(absentPairs * 2);
  if (sickEl) sickEl.textContent = formatHoursRu(sickPairs * 2);

  const summaryWrap = document.getElementById("toolbarAttSummary");
  if (summaryWrap) {
    const monthLabel = monthDate.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
    summaryWrap.title = `Пропуски за ${monthLabel} (по 2 часа за пару)`;
  }
}

function getDateByDayOffset(offset) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
}

function getDayOffsetFromDate(targetDate) {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetMidnight = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
  return Math.round((targetMidnight - todayMidnight) / 86400000);
}

function getMondayForDate(date) {
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + diff);
}

function getDayOfWeekNum(date) {
  const d = date.getDay();
  return d === 0 ? 7 : d;
}

function getLessonOverride(lessonId, dateISO) {
  if (!state.overrides || !lessonId || !dateISO) return null;
  return state.overrides[`${lessonId}_${dateISO}`] || null;
}

function getSubjectAbsenceInfo(subjId) {
  const subj = state.subjects[subjId];
  const limit = Number(subj?.absenceLimit) || 0;
  const subjLessons = state.lessons.filter((l) => l.subjectId === subjId);
  const lessonIds = new Set(subjLessons.map((l) => l.id));

  let absentCount = 0;
  let lastAbsentDate = "";
  let lastAbsentEndMins = -1;
  let lastExplicitPresentDate = "";
  let lastExplicitPresentStartMins = -1;
  const lessonById = new Map(subjLessons.map((l) => [l.id, l]));

  for (const [key, val] of Object.entries(state.attendance || {})) {
    const lId = getAttendanceLessonIdFromKey(key);
    if (!lessonIds.has(lId)) continue;
    const dateISO = getAttendanceDateFromKey(key);
    if (getLessonOverride(lId, dateISO)?.cancelled) continue;
    const lObj = lessonById.get(lId);
    if (val === "absent") {
      absentCount++;
      const endM = parseTimeToMinsSafe(lObj?.endTime);
      if (dateISO > lastAbsentDate || (dateISO === lastAbsentDate && endM > lastAbsentEndMins)) {
        lastAbsentDate = dateISO;
        lastAbsentEndMins = endM;
      }
    } else if (val === "present") {
      const startM = parseTimeToMinsSafe(lObj?.startTime);
      if (dateISO > lastExplicitPresentDate || (dateISO === lastExplicitPresentDate && startM > lastExplicitPresentStartMins)) {
        lastExplicitPresentDate = dateISO;
        lastExplicitPresentStartMins = startM;
      }
    }
    // Показатель "sick" (болел) не учитывается и никогда не триггерит предупреждение
  }

  // Проверяем, было ли посещение ПОСЛЕ последнего прогула
  // (посещённой считается любая прошедшая пара без метки болел/прогулял; на сегодня — только после окончания пары или при явном «present»)
  let attendedAfterLastAbsent = false;
  if (lastAbsentDate) {
    if (
      lastExplicitPresentDate > lastAbsentDate ||
      (lastExplicitPresentDate === lastAbsentDate && lastExplicitPresentStartMins >= lastAbsentEndMins)
    ) {
      attendedAfterLastAbsent = true;
    } else {
      const now = new Date();
      const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const todayISO = formatISO(todayMid);
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const cursor = new Date(lastAbsentDate + "T00:00:00");
      let guard = 0;
      while (cursor <= todayMid && guard < 180) {
        guard++;
        const dISO = formatISO(cursor);
        const dayLessons = getLessonsForDate(cursor).filter(
          (l) => l.subjectId === subjId && !getLessonOverride(l.id, dISO)?.cancelled
        );
        for (const l of dayLessons) {
          if (dISO === lastAbsentDate && parseTimeToMinsSafe(l.startTime) < lastAbsentEndMins) continue;
          const st = state.attendance?.[`${l.id}_${dISO}`];
          if (st === "absent" || st === "sick") continue;
          if (dISO === todayISO && st !== "present" && parseTimeToMinsSafe(l.endTime) > nowMins) continue;
          attendedAfterLastAbsent = true;
          break;
        }
        if (attendedAfterLastAbsent) break;
        cursor.setDate(cursor.getDate() + 1);
      }
    }
  }

  let level = "ok";
  if (limit > 0 && absentCount > 0 && !attendedAfterLastAbsent) {
    if (absentCount >= limit) level = "danger";
    else if (absentCount >= Math.max(1, limit - 1)) level = "warn";
  }
  return { absentCount, limit, level, attendedAfterLastAbsent };
}

function getLessonsForDate(date) {
  const dateISO = formatISO(date);
  const dayNum = getDayOfWeekNum(date);
  const parity = getWeekParity(getMondayForDate(date));

  return state.lessons
    .filter((l) => {
      if (Array.isArray(l.excludedDates) && l.excludedDates.includes(dateISO)) return false;
      if (l.parity === "dates") {
        return Array.isArray(l.onlyDates) && l.onlyDates.includes(dateISO);
      }
      if (l.parity === "once") return l.specificDate === dateISO;
      if (Number(l.dayOfWeek) !== dayNum) return false;
      const effFrom = l.dateFrom || state.semesterStartDate || "";
      const effTo = l.dateTo || state.semesterEndDate || "";
      if (effFrom && dateISO < effFrom) return false;
      if (effTo && dateISO > effTo) return false;
      return l.parity === "both" || l.parity === parity;
    })
    .sort((a, b) => parseTimeToMinsSafe(a.startTime) - parseTimeToMinsSafe(b.startTime));
}

window.findNearestOccurrenceDate = function (lesson) {
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayISO = formatISO(todayMid);
  if (!lesson) return todayISO;
  if (lesson.parity === "once" && lesson.specificDate) return lesson.specificDate;
  if (lesson.parity === "dates" && Array.isArray(lesson.onlyDates) && lesson.onlyDates.length > 0) {
    const sorted = [...lesson.onlyDates].sort();
    return sorted.find((d) => d >= todayISO) || sorted[sorted.length - 1];
  }
  for (let off = 0; off <= 35; off++) {
    const d = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() + off);
    if (getLessonsForDate(d).some((x) => x.id === lesson.id)) return formatISO(d);
  }
  for (let off = 1; off <= 35; off++) {
    const d = new Date(todayMid.getFullYear(), todayMid.getMonth(), todayMid.getDate() - off);
    if (getLessonsForDate(d).some((x) => x.id === lesson.id)) return formatISO(d);
  }
  return todayISO;
};

function buildDayItemsWithGaps(dayLessons) {
  if (dayLessons.length < 2) {
    return dayLessons.map((lesson) => ({ kind: "lesson", lesson }));
  }

  // Если среди пар дня есть нестандартное время (например из .ics), сохраняем точный хронологический порядок без искажения слотами
  const hasNonStandard = dayLessons.some((l) => findTimeSlotIdByTimes(l.startTime, l.endTime, { strict: true }) === null);
  if (hasNonStandard) {
    return dayLessons.map((lesson) => ({ kind: "lesson", lesson }));
  }

  const bySlot = new Map();
  let minSlot = Infinity;
  let maxSlot = -Infinity;

  for (const lesson of dayLessons) {
    const slotId = findTimeSlotIdByTimes(lesson.startTime, lesson.endTime);
    if (slotId < minSlot) minSlot = slotId;
    if (slotId > maxSlot) maxSlot = slotId;
    if (!bySlot.has(slotId)) bySlot.set(slotId, []);
    bySlot.get(slotId).push(lesson);
  }

  const items = [];
  for (let s = minSlot; s <= maxSlot; s++) {
    if (bySlot.has(s)) {
      for (const lesson of bySlot.get(s)) {
        items.push({ kind: "lesson", lesson });
      }
    } else {
      items.push({ kind: "gap", slot: getTimeSlotById(s) });
    }
  }
  return items;
}

function createGapCardElement(slot) {
  const gapEl = document.createElement("div");
  gapEl.className = "lesson-gap-card";
  gapEl.setAttribute("aria-disabled", "true");
  gapEl.innerHTML = `
    <span class="lesson-gap-time">${esc(slot.start)}–${esc(slot.end)}</span>
    <span class="lesson-gap-label">Окно</span>
  `;
  return gapEl;
}

function createLessonCardElement(lesson, dateISO, { showInlineHw = false } = {}) {
  const subj = state.subjects[lesson.subjectId] || { name: "Без названия", difficulty: 1, emoji: "📚", homeworks: [] };
  const hws = getLessonHomeworks(subj, lesson.type);
  const undoneHw = hws.filter((h) => !isHwDoneOnDate(h, dateISO)).length;
  const att = state.attendance[`${lesson.id}_${dateISO}`];
  const ov = getLessonOverride(lesson.id, dateISO);
  const isCancelled = Boolean(ov?.cancelled);
  const effectiveRoom = ov?.room ? ov.room : lesson.room;
  const isRoomOverride = Boolean(ov?.room && ov.room !== lesson.room);
  const absInfo = getSubjectAbsenceInfo(lesson.subjectId);
  const hasNotes = Boolean((subj.notes && subj.notes.trim()) || (subj.links && subj.links.length > 0));

  let attBadge = "";
  if (!isCancelled) {
    if (att === "absent") {
      attBadge = `<button type="button" class="att-dot absent" title="Прогулял (клик — сменить статус)">✕</button>`;
    } else if (att === "sick") {
      attBadge = `<button type="button" class="att-dot sick" title="Болел (клик — сменить статус)">✚</button>`;
    } else {
      attBadge = `<button type="button" class="att-dot unmarked" title="Отметить пропуск в 1 клик">○</button>`;
    }
  }

  // Проверяем, идёт ли эта пара прямо сейчас
  const nowObj = new Date();
  const todayIsoNow = formatISO(nowObj);
  let isLiveNow = false;
  let livePct = 0;
  if (!isCancelled && dateISO === todayIsoNow) {
    const parseMins = (t) => {
      const p = String(t || "00:00").split(":");
      return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0);
    };
    const nowM = nowObj.getHours() * 60 + nowObj.getMinutes() + nowObj.getSeconds() / 60;
    const sM = parseMins(lesson.startTime);
    const eM = parseMins(lesson.endTime);
    if (eM > sM && nowM >= sM && nowM < eM) {
      isLiveNow = true;
      livePct = Math.max(2, Math.min(100, Math.round(((nowM - sM) / (eM - sM)) * 100)));
    }
  }

  let limitBadge = "";
  if (absInfo.level === "danger") {
    limitBadge = `<span class="limit-badge-danger" title="Лимит пропусков по предмету достигнут">🔥 ${absInfo.absentCount}/${absInfo.limit}</span>`;
  } else if (absInfo.level === "warn") {
    limitBadge = `<span class="limit-badge-warn" title="Близко к лимиту пропусков">⚠ ${absInfo.absentCount}/${absInfo.limit}</span>`;
  }

  const roomHtml = effectiveRoom
    ? (isRoomOverride
        ? `<span class="override-room-badge" title="Замена аудитории на эту дату">📍 ${esc(effectiveRoom)} (замена)</span>`
        : "📍 " + esc(effectiveRoom))
    : "";

  const el = document.createElement("div");
  el.className =
    "lesson-card" +
    (showInlineHw ? " day-view-lesson" : "") +
    (isCancelled ? " is-cancelled" : "") +
    (isLiveNow ? " is-live-now" : "");
  el.dataset.lessonId = lesson.id;
  el.dataset.dateIso = dateISO;
  el.dataset.startTime = lesson.startTime;
  el.dataset.endTime = lesson.endTime;
  el.innerHTML = `
    <div class="lesson-top">
      <div class="lesson-time-group">
        <span class="lesson-time">${esc(lesson.startTime)}–${esc(lesson.endTime)}</span>
        <span class="type-pill ${typeClass(lesson.type)}">${esc(lesson.type)}</span>
        ${isLiveNow ? `<span class="lesson-live-badge"><span class="live-dot"></span>Сейчас</span>` : ""}
      </div>
      <div class="lesson-badges">
        ${isCancelled ? `<span class="cancelled-badge">Отменена</span>` : ""}
        ${lesson.parity === "once" ? `<span class="once-badge">Разовая</span>` : ""}
        ${lesson.parity === "dates" ? `<span class="once-badge">По датам</span>` : ""}
        ${lesson.needLectures ? `<span class="needs-mini-badge" title="Нужны лекции">Лек✓</span>` : ""}
        ${lesson.needPracticals ? `<span class="needs-mini-badge" title="Нужны п.з.">П.з.✓</span>` : ""}
        ${hasNotes ? `<span class="notes-mini-badge" title="Есть заметки или ссылки">📎</span>` : ""}
        ${limitBadge}
        ${undoneHw > 0 ? `<span class="hw-mini-badge" title="Несделанных ДЗ: ${undoneHw}">ДЗ: ${undoneHw}</span>` : ""}
        ${attBadge}
      </div>
    </div>
    <div class="lesson-subject">
      ${renderIosEmoji(subj.emoji || "📚", showInlineHw ? 22 : 18)}
      <span>${esc(subj.name)}</span>
    </div>
    <div class="lesson-details">
      <span>${roomHtml}${effectiveRoom && lesson.teacher ? " • " : ""}${lesson.teacher ? "👤 " + esc(lesson.teacher) : ""}</span>
      <span class="lesson-stars" title="${subj.difficulty}★ — ${DIFFICULTY_LABELS[subj.difficulty] || ""}">${renderStarsHtml(subj.difficulty)}</span>
    </div>
    ${isLiveNow ? `<div class="lesson-live-progress" title="Прогресс текущей пары: ${livePct}%"><div class="lesson-live-progress-fill" style="width:${livePct}%"></div></div>` : ""}
  `;

  // 1-клик переключение посещаемости прямо на карточке: — → ✕ → ✚ → —
  const attDotBtn = el.querySelector(".att-dot");
  if (attDotBtn) {
    attDotBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const key = `${lesson.id}_${dateISO}`;
      const raw = state.attendance[key];
      const cur = raw === "absent" || raw === "sick" ? raw : "none";
      const order = ["none", "absent", "sick"];
      const next = order[(order.indexOf(cur) + 1) % order.length];
      if (next === "none") delete state.attendance[key];
      else state.attendance[key] = next;
      await saveState();
      renderSchedule({ animate: false });
    });
  }

  if (showInlineHw) {
    const hwBlock = document.createElement("div");
    hwBlock.className = "day-inline-hw";
    hwBlock.addEventListener("click", (e) => e.stopPropagation());

    const doneHw = hws.length - undoneHw;
    const headHtml = `
      <div class="day-inline-hw-head">
        <span>Домашнее задание (${esc(lesson.type)})</span>
        <span>${hws.length > 0 ? `Сделано: ${doneHw} из ${hws.length}` : ""}</span>
      </div>
    `;

    if (hws.length === 0) {
      hwBlock.innerHTML = headHtml + `<div class="day-inline-hw-empty">Нет домашнего задания</div>`;
    } else {
      hwBlock.innerHTML = headHtml + `<ul class="day-inline-hw-list"></ul>`;
      const list = hwBlock.querySelector(".day-inline-hw-list");
      for (const hw of hws) {
        const isDone = isHwDoneOnDate(hw, dateISO);
        const li = document.createElement("li");
        li.className = "day-inline-hw-item" + (isDone ? " done" : "");
        li.innerHTML = `
          <label class="day-inline-hw-label">
            <input type="checkbox" ${isDone ? "checked" : ""} />
            <span class="day-inline-hw-text">${esc(hw.text)}</span>
          </label>
          ${hw.repeatEvery ? `<span class="hw-repeat-badge" title="Задано на каждую пару">${REPEAT_ICON_SVG} На каждую пару</span>` : ""}
          ${hw.due ? `<span class="hw-due">до ${esc(hw.due.split("-").reverse().join("."))}</span>` : ""}
        `;
        li.querySelector("input").addEventListener("change", async (e) => {
          e.stopPropagation();
          setHwDoneOnDate(hw, dateISO, e.target.checked);
          if (e.target.checked) spawnConfettiFromElement(e.target);
          await saveState();
          renderSchedule();
        });
        list.appendChild(li);
      }
    }

    el.appendChild(hwBlock);
  }

  el.addEventListener("click", () => {
    if (suppressNextClick) return;
    openLessonModal(lesson.id, dateISO);
  });

  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (typeof window.openLessonContextMenu === "function") {
      window.openLessonContextMenu(e, lesson.id, dateISO);
    }
  });

  return el;
}

function showViewToast(text) {
  const toast = document.getElementById("viewToast");
  if (!toast) return;
  toast.textContent = text;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 1500);
}

function setViewMode(newMode, showToast = false) {
  if (!VIEW_ORDER.includes(newMode)) return;
  if (viewMode === newMode) return;

  const prevMode = viewMode;
  viewMode = newMode;

  // Подстраиваем дату при переходе между режимами, чтобы контекст сохранялся
  if (newMode === "day" && prevMode === "week") {
    if (weekOffset === 0) {
      dayOffset = 0;
    } else {
      dayOffset = getDayOffsetFromDate(getMondayOfWeek(weekOffset));
    }
  } else if (newMode === "week" && prevMode === "day") {
    const selected = getDateByDayOffset(dayOffset);
    const selMon = getMondayForDate(selected);
    const curMon = getMondayOfWeek(0);
    weekOffset = Math.round((selMon - curMon) / (7 * 86400000));
  } else if (prevMode === "month") {
    const now = new Date();
    const targetDate = monthOffset === 0
      ? now
      : new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    if (newMode === "day") {
      dayOffset = getDayOffsetFromDate(targetDate);
    } else if (newMode === "week") {
      const selMon = getMondayForDate(targetDate);
      const curMon = getMondayOfWeek(0);
      weekOffset = Math.round((selMon - curMon) / (7 * 86400000));
    }
  } else if (newMode === "month") {
    const refDate = prevMode === "day"
      ? getDateByDayOffset(dayOffset)
      : (weekOffset === 0 ? new Date() : new Date(getMondayOfWeek(weekOffset).getFullYear(), getMondayOfWeek(weekOffset).getMonth(), getMondayOfWeek(weekOffset).getDate() + 3));
    const now = new Date();
    monthOffset = (refDate.getFullYear() - now.getFullYear()) * 12 + (refDate.getMonth() - now.getMonth());
  }

  document.querySelectorAll(".view-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewMode);
  });

  renderSchedule({ animate: true });

  // Плавная анимация смены масштаба сетки (День / Неделя / Месяц)
  const grid = document.getElementById("scheduleGrid");
  if (grid) {
    const prevIdx = VIEW_ORDER.indexOf(prevMode);
    const nextIdx = VIEW_ORDER.indexOf(newMode);
    const morphCls = nextIdx > prevIdx ? "view-morph-out" : "view-morph-in";
    grid.classList.remove("view-morph-in", "view-morph-out");
    void grid.offsetWidth;
    grid.classList.add(morphCls);
    clearTimeout(grid._morphTimer);
    grid._morphTimer = setTimeout(() => grid.classList.remove("view-morph-in", "view-morph-out"), 280);
  }

  if (showToast) {
    const names = {
      day: "Режим: День (свайп ◀ ▶ для смены дня)",
      week: "Режим: Неделя",
      month: "Режим: Месяц"
    };
    showViewToast(names[viewMode]);
  }
}

function shiftDay(delta, { showFlyby = false } = {}) {
  if (delta === 0) return;
  dayOffset += delta;
  pendingDaySlide = delta > 0 ? "right" : "left";
  renderSchedule();
  if (showFlyby) {
    showDayFlybyTicker(getDateByDayOffset(dayOffset));
  }
}

function shiftWeek(delta, { showFlyby = false } = {}) {
  if (delta === 0) return;
  weekOffset += delta;
  pendingWeekSlide = delta > 0 ? "right" : "left";
  renderSchedule({ animate: false });
  if (showFlyby) {
    showWeekFlybyTicker(getMondayOfWeek(weekOffset));
  }
}

function isAnyModalOpen() {
  return (
    !document.getElementById("lessonModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("lessonEditModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("addModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("settingsModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("tasksModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("searchModalBackdrop").classList.contains("hidden") ||
    !document.getElementById("statsModalBackdrop").classList.contains("hidden") ||
    Boolean(document.getElementById("infoModalBackdrop") && !document.getElementById("infoModalBackdrop").classList.contains("hidden")) ||
    Boolean(document.getElementById("licenseModalBackdrop") && !document.getElementById("licenseModalBackdrop").classList.contains("hidden")) ||
    Boolean(document.getElementById("academicCalBackdrop") && !document.getElementById("academicCalBackdrop").classList.contains("hidden"))
  );
}

function updateAcademicPeriodBanner(refDate) {
  const banner = document.getElementById("acPeriodBanner");
  if (!banner) return;
  if (!refDate || !window.AcademicCalendar || typeof window.AcademicCalendar.getAcademicPeriodForDate !== "function") {
    banner.classList.add("hidden");
    return;
  }
  const info = window.AcademicCalendar.getAcademicPeriodForDate(refDate);
  if (!info || !info.isSpecial) {
    banner.classList.add("hidden");
    return;
  }
  banner.className = `ac-period-banner cat-${info.category}`;
  const rangeTxt = `${info.startISO.split("-").reverse().slice(0, 2).join(".")}–${info.endISO.split("-").reverse().slice(0, 2).join(".")}`;
  banner.innerHTML = `
    <span class="ac-banner-pill cat-${info.category}">${esc(info.code || info.short)}</span>
    <span class="ac-banner-text"><strong>Неделя ${info.weekNum} (${rangeTxt}):</strong> ${esc(info.label)}</span>
    <span class="ac-banner-link">График ›</span>
  `;
}

// ====== ОТРИСОВКА ГЛАВНОГО ЭКРАНА ======
function renderSchedule({ animate = false } = {}) {
  const todayISO = formatISO(new Date());

  const openHwCount = Object.values(state.subjects).reduce((sum, s) => {
    const hws = s.homeworks || [];
    let cnt = 0;
    for (const h of hws) {
      let refDate = todayISO;
      if (h.repeatEvery) {
        const lType = normalizeLessonType(h.lessonType);
        const matchL = state.lessons.find((l) => l.subjectId === s.id && normalizeLessonType(l.type) === lType)
          || state.lessons.find((l) => l.subjectId === s.id);
        if (matchL) refDate = window.findNearestOccurrenceDate(matchL);
      }
      if (!isHwDoneOnDate(h, refDate)) cnt++;
    }
    return sum + cnt;
  }, 0);
  document.getElementById("hwSummary").textContent =
    openHwCount === 0 ? "Все ДЗ закрыты — красота" : `Активных ДЗ: ${openHwCount}`;

  updateAttendanceToolbarSummary();

  const viewSwitch = document.getElementById("viewModeSwitch");
  let activeViewBtn = null;
  document.querySelectorAll(".view-pill").forEach((btn) => {
    const isAct = btn.dataset.view === viewMode;
    btn.classList.toggle("active", isAct);
    if (isAct) activeViewBtn = btn;
  });
  positionSlidingThumb(viewSwitch, activeViewBtn, { animate: lastTopBarMode !== "" });

  const grid = document.getElementById("scheduleGrid");
  grid.innerHTML = "";
  grid.classList.remove("view-day", "view-week", "view-month", "week-slide-from-right", "week-slide-from-left");

  if (viewMode === "day") {
    renderDayView(grid, todayISO, animate);
  } else if (viewMode === "month") {
    renderMonthView(grid, todayISO);
  } else {
    renderWeekView(grid, todayISO, animate);
  }

  if (typeof window.updateLiveLessonTimer === "function") {
    window.updateLiveLessonTimer();
  }
}

function renderWeekView(grid, todayISO, animate = false) {
  grid.classList.add("view-week");
  if (pendingWeekSlide === "right") {
    void grid.offsetWidth;
    grid.classList.add("week-slide-from-right");
  } else if (pendingWeekSlide === "left") {
    void grid.offsetWidth;
    grid.classList.add("week-slide-from-left");
  }
  pendingWeekSlide = "";

  const monday = getMondayOfWeek(weekOffset);
  const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);
  const parity = getWeekParity(monday);

  document.getElementById("weekRangeLabel").textContent = `${formatShortRu(monday)} — ${formatShortRu(saturday)}`;
  const badge = document.getElementById("weekParityBadge");
  badge.classList.remove("hidden");
  badge.textContent = parity === "odd" ? "Нечетная" : "Четная";
  badge.className = "parity-pill " + (parity === "even" ? "even" : "");

  const weekLessonsAll = [];
  updateAcademicPeriodBanner(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 2));

  DAYS.forEach((dayInfo, idx) => {
    const dayDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (dayInfo.num - 1));
    const dateISO = formatISO(dayDate);
    const dayLessons = getLessonsForDate(dayDate);
    dayLessons.forEach((lesson) => weekLessonsAll.push({ lesson, dateISO }));

    const card = document.createElement("section");
    card.className =
      "day-card" +
      (dateISO === todayISO ? " is-today" : "") +
      (animate ? " animate-enter" : "");
    card.style.setProperty("--stagger", String(idx));

    const dayEmojiHtml = dayInfo.emoji ? renderIosEmoji(dayInfo.emoji, 16) : "";
    card.innerHTML = `
      <div class="day-header" title="Нажми, чтобы открыть подробный вид дня">
        <span class="day-name">${dayInfo.name}${dayEmojiHtml}</span>
        <span class="day-header-right">
          <span class="day-date">${formatShortRu(dayDate)}</span>
          <button type="button" class="day-add-btn" title="Добавить пару на этот день">＋</button>
        </span>
      </div>
      <div class="day-body"></div>
    `;

    card.querySelector(".day-add-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openAddModal("single", { dayOfWeek: dayInfo.num, dateISO, forceOnce: true });
    });

    card.querySelector(".day-header").addEventListener("click", () => {
      dayOffset = getDayOffsetFromDate(dayDate);
      viewMode = "day";
      pendingDaySlide = "";
      renderSchedule({ animate: true });
    });

    const body = card.querySelector(".day-body");

    if (dayLessons.length === 0) {
      body.innerHTML = `
        <div class="empty-day empty-day-box">
          <span class="empty-day-emoji">${renderIosEmoji("☕", 22)}</span>
          <span class="empty-day-title">Свободный день</span>
          <button type="button" class="empty-day-add-btn">＋ Добавить пару</button>
        </div>
      `;
      body.querySelector(".empty-day-add-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        openAddModal("single", { dayOfWeek: dayInfo.num, dateISO, forceOnce: true });
      });
    } else {
      const items = buildDayItemsWithGaps(dayLessons);
      for (const item of items) {
        if (item.kind === "gap") {
          body.appendChild(createGapCardElement(item.slot));
        } else {
          body.appendChild(createLessonCardElement(item.lesson, dateISO));
        }
      }
    }

    grid.appendChild(card);
  });

  updateWorkspaceTopBar({ mode: "week", lessons: weekLessonsAll });
}

function renderDayView(grid, todayISO, animate = false) {
  grid.classList.add("view-day");

  const targetDate = getDateByDayOffset(dayOffset);
  updateAcademicPeriodBanner(targetDate);
  const dateISO = formatISO(targetDate);
  const dayNum = getDayOfWeekNum(targetDate);
  const dayInfo = ALL_WEEKDAYS.find((d) => d.num === dayNum) || ALL_WEEKDAYS[0];
  const parity = getWeekParity(getMondayForDate(targetDate));

  const fullDateRu = targetDate.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  document.getElementById("weekRangeLabel").textContent = `${dayInfo.short}, ${formatShortRu(targetDate)}`;
  const badge = document.getElementById("weekParityBadge");
  badge.classList.remove("hidden");
  badge.textContent = parity === "odd" ? "Нечетная" : "Четная";
  badge.className = "parity-pill " + (parity === "even" ? "even" : "");

  const shell = document.createElement("div");
  shell.className = "day-view-shell";
  if (pendingDaySlide === "right") shell.classList.add("slide-from-right");
  else if (pendingDaySlide === "left") shell.classList.add("slide-from-left");
  pendingDaySlide = "";

  const swipeBar = document.createElement("div");
  swipeBar.className = "day-swipe-bar";
  swipeBar.innerHTML = `
    <span class="day-swipe-hint">◀ Свайп, колесо или стрелки ← → для смены дня ▶</span>
    <span class="day-swipe-hint">Ctrl + колесо — масштаб (День / Неделя / Месяц)</span>
  `;
  shell.appendChild(swipeBar);

  const card = document.createElement("section");
  card.className =
    "day-card day-view-card" +
    (dateISO === todayISO ? " is-today" : "") +
    (animate ? " animate-enter" : "");

  const dayEmojiHtml = dayInfo.emoji ? renderIosEmoji(dayInfo.emoji, 18) : "";
  card.innerHTML = `
    <div class="day-header">
      <span class="day-name">${dayInfo.name}${dayEmojiHtml}</span>
      <span class="day-header-right">
        <span class="day-date">${esc(fullDateRu)}</span>
        <button type="button" class="day-add-btn" title="Добавить пару на этот день">＋</button>
      </span>
    </div>
    <div class="day-body"></div>
  `;

  card.querySelector(".day-add-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    openAddModal("single", { dayOfWeek: dayNum, dateISO, forceOnce: true });
  });

  const body = card.querySelector(".day-body");
  const dayLessons = getLessonsForDate(targetDate);

  updateWorkspaceTopBar({
    mode: "day",
    lessons: dayLessons.map((lesson) => ({ lesson, dateISO })),
    dayOfWeek: dayNum
  });

  if (dayLessons.length === 0) {
    const emptyEmoji = dayNum === 7 ? "🛋️" : "☕";
    body.innerHTML = `
      <div class="empty-day empty-day-box is-day-view">
        <span class="empty-day-emoji">${renderIosEmoji(emptyEmoji, 30)}</span>
        <strong class="empty-day-title">Свободный день</strong>
        <span class="empty-day-sub">На этот день занятия не запланированы</span>
        <button type="button" class="metal-btn small-btn empty-day-add-btn">＋ Добавить пару</button>
      </div>
    `;
    body.querySelector(".empty-day-add-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      openAddModal("single", { dayOfWeek: dayNum, dateISO, forceOnce: true });
    });
  } else {
    const items = buildDayItemsWithGaps(dayLessons);
    for (const item of items) {
      if (item.kind === "gap") {
        body.appendChild(createGapCardElement(item.slot));
      } else {
        body.appendChild(createLessonCardElement(item.lesson, dateISO, { showInlineHw: true }));
      }
    }
  }

  shell.appendChild(card);
  grid.appendChild(shell);
}

function renderMonthView(grid, todayISO) {
  grid.classList.add("view-month");
  updateWorkspaceTopBar({ mode: "month" });
  updateAcademicPeriodBanner(null);

  const now = new Date();
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const targetMonth = firstOfMonth.getMonth();

  const monthTitleRaw = firstOfMonth.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
  const monthTitle = monthTitleRaw.charAt(0).toUpperCase() + monthTitleRaw.slice(1);
  document.getElementById("weekRangeLabel").textContent = monthTitle;

  const badge = document.getElementById("weekParityBadge");
  badge.classList.add("hidden");

  // Заголовки дней недели (Пн..Вс)
  const weekdaysRow = document.createElement("div");
  weekdaysRow.className = "month-weekdays";
  for (const d of ALL_WEEKDAYS) {
    const head = document.createElement("div");
    head.className = "month-weekday-head";
    head.textContent = d.short;
    weekdaysRow.appendChild(head);
  }
  grid.appendChild(weekdaysRow);

  // Вычисляем границы календарной сетки (с понедельника первой недели по воскресенье последней)
  const startDate = getMondayForDate(firstOfMonth);
  const lastOfMonth = new Date(firstOfMonth.getFullYear(), targetMonth + 1, 0);
  const lastDow = getDayOfWeekNum(lastOfMonth);
  const endDate = new Date(lastOfMonth.getFullYear(), lastOfMonth.getMonth(), lastOfMonth.getDate() + (7 - lastDow));

  const monthGrid = document.createElement("div");
  monthGrid.className = "month-grid";

  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    const cellDate = new Date(cursor);
    const dateISO = formatISO(cellDate);
    const isOtherMonth = cellDate.getMonth() !== targetMonth;
    const isToday = dateISO === todayISO;
    const dow = getDayOfWeekNum(cellDate);
    const parity = getWeekParity(getMondayForDate(cellDate));
    const dayLessons = getLessonsForDate(cellDate);

    const cell = document.createElement("div");
    cell.className =
      "month-cell" +
      (isOtherMonth ? " is-other-month" : "") +
      (isToday ? " is-today" : "") +
      (dow === 7 ? " is-sunday" : "");

    const acQueryDate = dow === 1
      ? new Date(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate() + 3)
      : cellDate;
    const acInfo =
      dow === 1 && window.AcademicCalendar
        ? window.AcademicCalendar.getAcademicPeriodForDate(acQueryDate)
        : null;
    const acMonthTag =
      acInfo && acInfo.isSpecial
        ? `<span class="month-ac-tag cat-${acInfo.category}" title="Неделя ${acInfo.weekNum}: ${esc(acInfo.label)}">${esc(acInfo.short)}</span>`
        : "";

    const parityTag =
      dow === 1
        ? `<span class="month-parity-tag ${parity === "even" ? "even" : ""}">${parity === "odd" ? "Неч" : "Чет"}</span>`
        : "";

    cell.innerHTML = `
      <div class="month-cell-top">
        <span class="month-day-num">${cellDate.getDate()}</span>
        <span class="month-top-tags">${acMonthTag}${parityTag}</span>
      </div>
      <div class="month-lessons-list"></div>
    `;

    const listEl = cell.querySelector(".month-lessons-list");
    for (const lesson of dayLessons) {
      const subj = state.subjects[lesson.subjectId] || { name: "Без названия", emoji: "📚", homeworks: [] };
      const ov = getLessonOverride(lesson.id, dateISO);
      const isCancelled = Boolean(ov?.cancelled);
      const undoneHw = isCancelled ? 0 : getLessonHomeworks(subj, lesson.type).filter((h) => !isHwDoneOnDate(h, dateISO)).length;
      const chip = document.createElement("div");
      chip.className = `month-lesson-chip ${typeClass(lesson.type)}` + (isCancelled ? " is-cancelled" : "");
      chip.title = `${lesson.startTime}–${lesson.endTime} • ${subj.name} (${lesson.type})` + (isCancelled ? " • ОТМЕНЕНА" : "");
      chip.innerHTML = `
        <span class="month-chip-time">${esc(lesson.startTime)}</span>
        ${renderIosEmoji(subj.emoji || "📚", 13)}
        <span class="month-chip-name">${esc(subj.name)}</span>
        ${undoneHw > 0 ? `<span class="month-chip-hw" title="Несделанных ДЗ: ${undoneHw}"></span>` : ""}
      `;
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        openLessonModal(lesson.id, dateISO);
      });
      listEl.appendChild(chip);
    }

    cell.addEventListener("click", () => {
      dayOffset = getDayOffsetFromDate(cellDate);
      viewMode = "day";
      pendingDaySlide = "";
      renderSchedule();
    });

    monthGrid.appendChild(cell);
    cursor.setDate(cursor.getDate() + 1);
  }

  grid.appendChild(monthGrid);
}

let hwRepeatDraft = false;

function setHwRepeatDraft(val) {
  hwRepeatDraft = Boolean(val);
  const btn = document.getElementById("hwRepeatToggleBtn");
  if (btn) {
    btn.classList.toggle("active", hwRepeatDraft);
    btn.setAttribute("aria-pressed", String(hwRepeatDraft));
    btn.title = hwRepeatDraft
      ? "Включено: ДЗ будет повторяться на каждую такую пару"
      : "Повторять ДЗ на каждую такую пару";
  }
}

// ====== МОДАЛКА ПРЕДМЕТА И ОТДЕЛЬНОЕ ОКНО РЕДАКТИРОВАНИЯ ======
function openLessonModal(lessonId, dateISO) {
  const lesson = state.lessons.find((l) => l.id === lessonId);
  if (!lesson) return;

  activeLessonId = lessonId;
  activeDateStr = dateISO;
  setHwRepeatDraft(false);

  document.getElementById("lessonModalBackdrop").classList.remove("hidden");
  renderLessonModalContent({ animateSliders: false });
}

let editOriginalSnapshot = null;

function updateLessonEditPreview() {
  if (!editOriginalSnapshot) return;
  const orig = editOriginalSnapshot;

  const emojiBadge = document.getElementById("editModalHeaderEmoji");
  const curEmoji = editSelectedEmoji || "📚";
  const emojiChanged = curEmoji !== orig.emoji;
  if (emojiBadge) {
    emojiBadge.innerHTML = renderIosEmoji(curEmoji, 20);
    emojiBadge.classList.toggle("is-changed", emojiChanged);
  }

  const thumbEl = document.getElementById("editEmojiCurrentThumb");
  if (thumbEl) {
    thumbEl.innerHTML = renderIosEmoji(curEmoji, 18);
  }

  const subtitleEl = document.getElementById("editModalSubtitle");
  if (!subtitleEl) return;

  const curName = document.getElementById("editSubjectName").value.trim();
  if (curName && curName !== orig.name) {
    subtitleEl.innerHTML = `<div class="edit-preview-line"><span class="edit-preview-token is-name">${esc(curName)}</span></div>`;
  } else {
    subtitleEl.innerHTML = `<span class="edit-preview-muted">Измените параметры пары ниже</span>`;
  }
}

function populateLessonEditForm() {
  const lesson = state.lessons.find((l) => l.id === activeLessonId);
  if (!lesson) return false;
  const subj = state.subjects[lesson.subjectId];
  if (!subj) return false;

  editSelectedEmoji = subj.emoji || "📚";
  renderEditEmojiPicker(editSelectedEmoji);
  document.getElementById("editSubjectName").value = subj.name;

  const emojiCollapse = document.getElementById("editEmojiCollapse");
  if (emojiCollapse) emojiCollapse.open = false;
  const mainAccordion = document.getElementById("editMainAccordion");
  if (mainAccordion) mainAccordion.open = false;
  const advAccordion = document.getElementById("editAdvancedAccordion");
  if (advAccordion) advAccordion.open = false;

  const editDeptSel = document.getElementById("editDepartment");
  populateDepartmentSelect(editDeptSel, subj.departmentId || "");
  populateTeacherSelect(
    document.getElementById("editTeacherSelect"),
    document.getElementById("editTeacherCustom"),
    editDeptSel.value,
    lesson.teacher || ""
  );

  document.getElementById("editType").value = lesson.type;
  document.getElementById("editRoom").value = lesson.room || "";
  document.getElementById("editNeedLec").checked = Boolean(lesson.needLectures);
  document.getElementById("editNeedPrac").checked = Boolean(lesson.needPracticals);
  const editDayEl = document.getElementById("editDay");
  editDayEl.value = String(lesson.dayOfWeek || 1);
  if (!editDayEl.value) editDayEl.value = "1";
  document.getElementById("editParity").value = lesson.parity;
  const strictSlotId = findTimeSlotIdByTimes(lesson.startTime, lesson.endTime, { strict: true });
  if (strictSlotId !== null) {
    populateTimeSlotSelect(document.getElementById("editTimeSlot"), strictSlotId);
  } else {
    populateTimeSlotSelect(document.getElementById("editTimeSlot"), "custom", lesson.startTime, lesson.endTime);
  }
  const specDateVal = lesson.specificDate || activeDateStr;
  document.getElementById("editSpecificDate").value = specDateVal;
  document.getElementById("editOnlyDates").value = formatDateListRu(lesson.onlyDates || []);
  document.getElementById("editDateFrom").value = lesson.dateFrom || "";
  document.getElementById("editDateTo").value = lesson.dateTo || "";
  document.getElementById("editExcludedDates").value = formatDateListRu(lesson.excludedDates || []);
  toggleEditSpecificDate();

  editOriginalSnapshot = {
    name: subj.name,
    emoji: subj.emoji || "📚"
  };
  updateLessonEditPreview();
  return true;
}

function openLessonEditModal() {
  if (!populateLessonEditForm()) return;
  document.getElementById("lessonEditModalBackdrop").classList.remove("hidden");
}

function closeLessonEditModal() {
  document.getElementById("lessonEditModalBackdrop").classList.add("hidden");
  editOriginalSnapshot = null;
  closeAutocomplete();
}

function renderEditEmojiPicker(selected) {
  const wrap = document.getElementById("editEmojiPicker");
  wrap.innerHTML = "";
  for (const em of window.IOS_EMOJI_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "emoji-pick-btn" + (em === selected ? " active" : "");
    btn.innerHTML = renderIosEmoji(em, 18);
    btn.addEventListener("click", () => {
      editSelectedEmoji = em;
      renderEditEmojiPicker(em);
      updateLessonEditPreview();
    });
    wrap.appendChild(btn);
  }
}

async function setActiveLessonDifficulty(lvl) {
  const lesson = state.lessons.find((l) => l.id === activeLessonId);
  if (!lesson) return;
  const subj = state.subjects[lesson.subjectId];
  if (!subj) return;
  subj.difficulty = lvl;
  await saveState();
  renderLessonModalContent({ animateSliders: true });
  renderSchedule({ animate: false });
}

async function setActiveLessonAttendance(status) {
  if (!activeLessonId || !activeDateStr) return;
  const key = `${activeLessonId}_${activeDateStr}`;
  if (status === "none") {
    delete state.attendance[key];
  } else {
    state.attendance[key] = status;
  }
  await saveState();
  renderLessonModalContent({ animateSliders: true });
  renderSchedule({ animate: false });
}

function ensureDifficultySliderButtons() {
  const picker = document.getElementById("modalStarPicker");
  if (!picker || picker.querySelector(".star-choice-btn")) return;

  for (let lvl = 1; lvl <= 5; lvl++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-choice-btn";
    btn.dataset.level = String(lvl);
    btn.innerHTML = `<span class="st-icons">${"★".repeat(lvl)}</span><span>${DIFFICULTY_LABELS[lvl]}</span>`;
    btn.addEventListener("click", () => setActiveLessonDifficulty(lvl));
    picker.appendChild(btn);
  }
}

function renderLessonModalContent({ animateSliders = true } = {}) {
  const lesson = state.lessons.find((l) => l.id === activeLessonId);
  if (!lesson) return;
  const subj = state.subjects[lesson.subjectId];
  if (!subj) return;

  document.getElementById("modalSubjectEmoji").innerHTML = renderIosEmoji(subj.emoji || "📚", 26);
  const typeBadge = document.getElementById("modalTypeBadge");
  typeBadge.textContent = lesson.type;
  typeBadge.className = "type-pill " + typeClass(lesson.type);

  const titleEl = document.getElementById("modalSubjectTitle");
  titleEl.textContent = subj.name;
  titleEl.title = subj.name;

  // Сложность (слайдер-сегмент)
  const diffVal = Math.max(1, Math.min(5, Number(subj.difficulty) || 3));
  subj.difficulty = diffVal;
  const diffLabel = document.getElementById("modalDifficultyLabel");
  diffLabel.textContent = `${"★".repeat(diffVal)} ${DIFFICULTY_LABELS[diffVal] || ""}`;
  diffLabel.className = `difficulty-verdict lvl-${diffVal}`;

  ensureDifficultySliderButtons();
  const picker = document.getElementById("modalStarPicker");
  let activeDiffBtn = null;
  picker.querySelectorAll(".star-choice-btn").forEach((btn) => {
    const isAct = Number(btn.dataset.level) === diffVal;
    btn.classList.toggle("active", isAct);
    if (isAct) activeDiffBtn = btn;
  });
  positionSlidingThumb(picker, activeDiffBtn, {
    animate: animateSliders,
    tone: `lvl-${diffVal}`
  });

  // Посещаемость (слайдер-сегмент)
  document.getElementById("modalAttendanceDate").textContent = activeDateStr.split("-").reverse().join(".");
  const rawStatus = state.attendance[`${lesson.id}_${activeDateStr}`] || "none";
  const currentStatus = rawStatus === "absent" || rawStatus === "sick" ? rawStatus : "none";
  const attSlider = document.getElementById("attendanceSlider");
  let activeAttBtn = null;
  document.querySelectorAll(".att-btn").forEach((btn) => {
    const isAct = btn.dataset.status === currentStatus;
    btn.classList.toggle("active", isAct);
    if (isAct) activeAttBtn = btn;
  });
  positionSlidingThumb(attSlider, activeAttBtn, {
    animate: animateSliders,
    tone: currentStatus
  });

  const subjectLessonIds = new Set(state.lessons.filter((l) => l.subjectId === subj.id).map((l) => l.id));
  const activeMonthPrefix = (activeDateStr || "").slice(0, 7);
  let cAbsent = 0, cSick = 0;
  for (const [key, val] of Object.entries(state.attendance || {})) {
    const lId = getAttendanceLessonIdFromKey(key);
    const dateISO = getAttendanceDateFromKey(key);
    if (getLessonOverride(lId, dateISO)?.cancelled) continue;
    if (subjectLessonIds.has(lId) && (!activeMonthPrefix || dateISO.startsWith(activeMonthPrefix))) {
      if (val === "absent") cAbsent++;
      if (val === "sick") cSick++;
    }
  }
  const activeMonthLabel = activeDateStr
    ? new Date(activeDateStr + "T12:00:00").toLocaleDateString("ru-RU", { month: "long" })
    : "месяц";
  document.getElementById("modalAttendanceStats").textContent =
    `За ${activeMonthLabel}: прогул ${cAbsent} • болел ${cSick}`;

  // Лимит пропусков по предмету
  const limitSel = document.getElementById("modalAbsenceLimitSelect");
  if (limitSel) limitSel.value = String(Number(subj.absenceLimit) || 0);
  const absInfo = getSubjectAbsenceInfo(subj.id);
  const limitAlert = document.getElementById("modalLimitAlert");
  if (limitAlert) {
    if (absInfo.level === "danger") {
      limitAlert.textContent = `🔥 Лимит пропусков достигнут (${absInfo.absentCount} из ${absInfo.limit})`;
      limitAlert.className = "limit-alert-pill is-danger";
    } else if (absInfo.level === "warn") {
      limitAlert.textContent = `⚠ До лимита 1 пропуск (${absInfo.absentCount} из ${absInfo.limit})`;
      limitAlert.className = "limit-alert-pill is-warn";
    } else {
      limitAlert.className = "limit-alert-pill hidden";
    }
  }

  // Разовые изменения только на эту дату (отмена / замена аудитории)
  const ov = getLessonOverride(lesson.id, activeDateStr);
  const cancelBtn = document.getElementById("modalToggleCancelDateBtn");
  if (cancelBtn) {
    cancelBtn.textContent = ov?.cancelled ? "↩ Вернуть пару на эту дату" : "🚫 Отменить на эту дату";
  }
  const ovRoomInp = document.getElementById("modalOverrideRoomInput");
  if (ovRoomInp) {
    ovRoomInp.value = ov?.room || "";
  }

  // Заметки и ссылки по предмету
  const notesArea = document.getElementById("modalSubjectNotes");
  if (notesArea && document.activeElement !== notesArea) {
    notesArea.value = subj.notes || "";
  }
  const links = Array.isArray(subj.links) ? subj.links : [];
  const notesCountEl = document.getElementById("modalNotesCount");
  if (notesCountEl) {
    const parts = [];
    if (subj.notes && subj.notes.trim()) parts.push("есть заметка");
    if (links.length > 0) parts.push(`ссылок: ${links.length}`);
    notesCountEl.textContent = parts.join(" • ");
  }
  const linksList = document.getElementById("modalLinksList");
  if (linksList) {
    linksList.innerHTML = "";
    for (const lnk of links) {
      const li = document.createElement("li");
      li.className = "link-chip";
      const rawUrl = String(lnk.url || "").trim().replace(/[\u0000-\u001F\u007F]/g, "");
      let safeHref = "#";
      if (/^(https?|mailto|file):/i.test(rawUrl)) {
        safeHref = rawUrl;
      } else if (/^[a-zA-Z]:[\\/]/.test(rawUrl)) {
        safeHref = "file:///" + rawUrl.replace(/\\/g, "/");
      } else if (rawUrl && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl)) {
        safeHref = `https://${rawUrl}`;
      }
      li.innerHTML = `
        <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" title="${esc(lnk.url)}">🔗 ${esc(lnk.title)}</a>
        <button type="button" class="hw-del-btn" title="Удалить ссылку">✕</button>
      `;
      li.querySelector("button").addEventListener("click", async () => {
        if (typeof window.pushUndoSnapshot === "function") window.pushUndoSnapshot(`Удалена ссылка «${lnk.title}»`);
        subj.links = (subj.links || []).filter((x) => x.id !== lnk.id);
        await saveState();
        renderLessonModalContent({ animateSliders: false });
        renderSchedule();
      });
      linksList.appendChild(li);
    }
  }

  // Домашние задания (раздельно по виду пары: л. / п.з. / л.р.)
  const hws = getLessonHomeworks(subj, lesson.type);
  const doneCount = hws.filter((h) => isHwDoneOnDate(h, activeDateStr)).length;
  const hwTitleEl = document.getElementById("modalHwPanelTitle");
  if (hwTitleEl) hwTitleEl.textContent = `Домашние задания (${lesson.type})`;
  document.getElementById("modalHwCounter").textContent = `Сделано: ${doneCount} из ${hws.length}`;

  const hwList = document.getElementById("modalHwList");
  hwList.innerHTML = "";
  if (hws.length === 0) {
    hwList.innerHTML = `<li class="hw-empty">Домашних заданий для «${esc(lesson.type)}» пока нет</li>`;
  } else {
    for (const hw of hws) {
      const isDone = isHwDoneOnDate(hw, activeDateStr);
      const li = document.createElement("li");
      li.className = "hw-item" + (isDone ? " done" : "");
      li.innerHTML = `
        <label class="hw-left">
          <input type="checkbox" ${isDone ? "checked" : ""} />
          <span class="hw-text">${esc(hw.text)}</span>
        </label>
        ${hw.repeatEvery ? `<span class="hw-repeat-badge" title="Задано на каждую такую пару">${REPEAT_ICON_SVG} На каждую пару</span>` : ""}
        ${hw.due ? `<span class="hw-due">до ${esc(hw.due.split("-").reverse().join("."))}</span>` : ""}
        <span class="hw-item-actions">
          <button type="button" class="hw-item-repeat-btn ${hw.repeatEvery ? "active" : ""}" title="${hw.repeatEvery ? "Отключить повтор на каждую пару" : "Повторять на каждую пару"}">${REPEAT_ICON_SVG}</button>
          <button type="button" class="hw-del-btn" title="Удалить ДЗ">✕</button>
        </span>
      `;
      li.querySelector("input").addEventListener("change", async (e) => {
        setHwDoneOnDate(hw, activeDateStr, e.target.checked);
        if (e.target.checked) spawnConfettiFromElement(e.target);
        await saveState();
        renderLessonModalContent({ animateSliders: false });
        renderSchedule();
      });
      li.querySelector(".hw-item-repeat-btn").addEventListener("click", async () => {
        const wasDoneHere = isHwDoneOnDate(hw, activeDateStr);
        hw.repeatEvery = !hw.repeatEvery;
        if (hw.repeatEvery) {
          if (!hw.doneDates || typeof hw.doneDates !== "object") hw.doneDates = {};
          if (wasDoneHere && activeDateStr) hw.doneDates[activeDateStr] = true;
          hw.done = false;
        } else {
          hw.done = wasDoneHere;
        }
        await saveState();
        renderLessonModalContent({ animateSliders: false });
        renderSchedule();
      });
      li.querySelector(".hw-del-btn").addEventListener("click", async () => {
        if (typeof window.pushUndoSnapshot === "function") window.pushUndoSnapshot("Удалено домашнее задание");
        subj.homeworks = subj.homeworks.filter((x) => x.id !== hw.id);
        await saveState();
        renderLessonModalContent({ animateSliders: false });
        renderSchedule();
      });
      hwList.appendChild(li);
    }
  }
}

function toggleEditSpecificDate() {
  const parityVal = document.getElementById("editParity").value;
  const isOnce = parityVal === "once";
  const isDates = parityVal === "dates";
  const isRecurring = !isOnce && !isDates;
  document.getElementById("editSpecificDateWrap").classList.toggle("hidden", !isOnce);
  document.getElementById("editOnlyDatesWrap").classList.toggle("hidden", !isDates);
  document.getElementById("editDateFromWrap").classList.toggle("hidden", !isRecurring);
  document.getElementById("editDateToWrap").classList.toggle("hidden", !isRecurring);
  document.getElementById("editExcludedDatesWrap").classList.toggle("hidden", isOnce);
}

// ====== РЕДАКТОР: ПАРА / РАСПИСАНИЕ / СПРАВОЧНИК ======
function openAddModal(defaultTab = "single", preset = null) {
  closeKebabMenu();
  document.getElementById("singleAddForm").reset();
  switchAddTab(defaultTab);

  // Подготовка вкладки "Пара"
  const targetDateISO = preset?.dateISO || formatISO(new Date());
  document.getElementById("singleDate").value = targetDateISO;

  // Автоматически подбираем первый свободный слот на выбранный день
  let defaultSlotId = 1;
  if (preset?.dateISO) {
    const d = new Date(preset.dateISO + "T12:00:00");
    const existing = getLessonsForDate(d);
    const usedSlots = new Set(existing.map((l) => findTimeSlotIdByTimes(l.startTime, l.endTime)));
    const firstFree = TIME_SLOTS.find((s) => !usedSlots.has(s.id));
    if (firstFree) defaultSlotId = firstFree.id;
  }
  populateTimeSlotSelect(document.getElementById("singleTimeSlot"), defaultSlotId);

  const singleParitySel = document.getElementById("singleParity");
  const singleDaySel = document.getElementById("singleDay");
  if (preset && preset.forceOnce) {
    singleParitySel.value = "once";
    if (preset.dayOfWeek && Number(preset.dayOfWeek) <= 6) {
      singleDaySel.value = String(preset.dayOfWeek);
    }
  } else if (preset && preset.dayOfWeek) {
    if (Number(preset.dayOfWeek) === 7) {
      singleParitySel.value = "once";
    } else {
      singleParitySel.value = "both";
      singleDaySel.value = String(preset.dayOfWeek);
    }
  } else {
    // При открытии из меню трёх точек (⋮) всегда сбрасываем на обычную повторяющуюся пару
    singleParitySel.value = "both";
  }
  const singleNeedLecEl = document.getElementById("singleNeedLec");
  const singleNeedPracEl = document.getElementById("singleNeedPrac");
  if (singleNeedLecEl) singleNeedLecEl.checked = false;
  if (singleNeedPracEl) singleNeedPracEl.checked = false;
  singleParitySel.dispatchEvent(new Event("change"));

  const singleDept = document.getElementById("singleDepartment");
  populateDepartmentSelect(singleDept, "");
  populateTeacherSelect(
    document.getElementById("singleTeacherSelect"),
    document.getElementById("singleTeacherCustom"),
    singleDept.value,
    ""
  );
  singleSelectedEmoji = "";
  document.getElementById("singleEmojiPreview").innerHTML = renderIosEmoji("📚", 20);

  // Подготовка вкладки "Расписание"
  const batchStartInp = document.getElementById("batchSemesterStart");
  if (batchStartInp) batchStartInp.value = state.semesterStartDate || "";
  const batchEndInp = document.getElementById("batchSemesterEnd");
  if (batchEndInp) batchEndInp.value = state.semesterEndDate || "";

  const tbody = document.getElementById("batchRowsBody");
  if (tbody.children.length === 0) {
    addBatchRow();
    addBatchRow();
    addBatchRow();
  }

  // Подготовка вкладки "Кафедры и преподы"
  renderCatalogManager();

  document.getElementById("addModalBackdrop").classList.remove("hidden");
}

function switchAddTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  document.getElementById("singleAddForm").classList.toggle("active", tabName === "single");
  document.getElementById("batchAddPane").classList.toggle("active", tabName === "batch");
  document.getElementById("catalogPane").classList.toggle("active", tabName === "catalog");
  if (tabName === "catalog") {
    renderCatalogManager();
  } else if (tabName === "single") {
    const singleDept = document.getElementById("singleDepartment");
    const curDept = singleDept.value || "";
    const curTeach = readTeacherValue(document.getElementById("singleTeacherSelect"), document.getElementById("singleTeacherCustom"));
    populateDepartmentSelect(singleDept, curDept);
    populateTeacherSelect(document.getElementById("singleTeacherSelect"), document.getElementById("singleTeacherCustom"), singleDept.value, curTeach);
  } else if (tabName === "batch") {
    document.querySelectorAll("#batchRowsBody tr").forEach((tr) => {
      const deptSel = tr.querySelector(".b-dept");
      const tSel = tr.querySelector(".b-teacher-sel");
      const tCustom = tr.querySelector(".b-teacher-custom");
      if (!deptSel || !tSel || !tCustom) return;
      const curD = deptSel.value || "";
      const curT = readTeacherValue(tSel, tCustom);
      populateDepartmentSelect(deptSel, curD);
      populateTeacherSelect(tSel, tCustom, deptSel.value, curT);
    });
  }
}

function addBatchRow() {
  const tbody = document.getElementById("batchRowsBody");
  const slotId = Math.min(tbody.children.length + 1, TIME_SLOTS.length);

  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><select class="skeuo-input b-slot"></select></td>
    <td>
      <select class="skeuo-input b-type">
        <option value="л.">л.</option>
        <option value="п.з.">п.з.</option>
        <option value="л.р.">л.р.</option>
      </select>
    </td>
    <td><input type="text" class="skeuo-input b-subj" placeholder="Дисциплина" autocomplete="off" /></td>
    <td><select class="skeuo-input b-dept"></select></td>
    <td>
      <select class="skeuo-input b-teacher-sel"></select>
      <input type="text" class="skeuo-input b-teacher-custom hidden mt-4" placeholder="ФИО" />
    </td>
    <td><input type="text" class="skeuo-input b-room" placeholder="Каб." style="width:72px" /></td>
    <td>
      <select class="skeuo-input b-diff">
        <option value="1">1★</option>
        <option value="2">2★</option>
        <option value="3" selected>3★</option>
        <option value="4">4★</option>
        <option value="5">5★</option>
      </select>
    </td>
    <td class="b-needs-cell">
      <label class="b-need-chk"><input type="checkbox" class="b-need-lec" /> Лек.</label>
      <label class="b-need-chk"><input type="checkbox" class="b-need-prac" /> П.з.</label>
    </td>
    <td><button type="button" class="hw-del-btn" title="Убрать строку">✕</button></td>
  `;

  const slotSel = tr.querySelector(".b-slot");
  const subjInp = tr.querySelector(".b-subj");
  const deptSel = tr.querySelector(".b-dept");
  const teachSel = tr.querySelector(".b-teacher-sel");
  const teachCustom = tr.querySelector(".b-teacher-custom");

  populateTimeSlotSelect(slotSel, slotId);
  populateDepartmentSelect(deptSel, "");
  populateTeacherSelect(teachSel, teachCustom, "", "");

  deptSel.addEventListener("change", () => {
    populateTeacherSelect(teachSel, teachCustom, deptSel.value, "");
  });
  teachSel.addEventListener("change", () => {
    teachCustom.classList.toggle("hidden", teachSel.value !== "__custom__");
    if (teachSel.value === "__custom__") teachCustom.focus();
  });

  subjInp.addEventListener("input", () => {
    delete subjInp.dataset.emoji;
  });

  attachSubjectAutocomplete(subjInp, ({ name, deptId, emoji }) => {
    subjInp.value = name;
    subjInp.dataset.emoji = emoji || "";
    deptSel.value = deptId;
    populateTeacherSelect(teachSel, teachCustom, deptId, "");
  });

  tr.querySelector(".hw-del-btn").addEventListener("click", () => tr.remove());
  tbody.appendChild(tr);
}

// ====== ВКЛАДКА УПРАВЛЕНИЯ КАФЕДРАМИ И ПРЕПОДАМИ ======
function renderCatalogManager() {
  const deptSel = document.getElementById("catDeptSelect");
  const prevVal = deptSel.value;

  deptSel.innerHTML = state.catalog
    .map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`)
    .join("");

  if (prevVal && getDepartmentById(prevVal)) {
    deptSel.value = prevVal;
  }

  // Заполнить селекторы смайликов один раз
  const discEmojiSel = document.getElementById("catDiscEmoji");
  const deptEmojiSel = document.getElementById("catNewDeptEmoji");
  if (discEmojiSel.options.length === 0) {
    const opts = window.IOS_EMOJI_PRESETS.map((e) => `<option value="${e}">${e}</option>`).join("");
    discEmojiSel.innerHTML = opts;
    deptEmojiSel.innerHTML = opts;
  }

  const dept = getDepartmentById(deptSel.value);
  const tList = document.getElementById("catTeacherList");
  const dList = document.getElementById("catDiscList");

  if (!dept) {
    document.getElementById("catTeacherCount").textContent = "0";
    document.getElementById("catDiscCount").textContent = "0";
    tList.innerHTML = "";
    dList.innerHTML = "";
    return;
  }

  // Преподаватели
  const teachers = dept.teachers || [];
  document.getElementById("catTeacherCount").textContent = String(teachers.length);
  tList.innerHTML = teachers.length === 0
    ? `<li class="hw-empty">Пока пусто — вставь ФИО с academy.customs.gov.ru выше</li>`
    : "";

  teachers.forEach((tName) => {
    const li = document.createElement("li");
    li.className = "cat-chip";
    li.innerHTML = `<span class="cat-chip-main">👤 ${esc(tName)}</span><button type="button" class="hw-del-btn" title="Удалить">✕</button>`;
    li.querySelector("button").addEventListener("click", async () => {
      dept.teachers = (dept.teachers || []).filter((t) => t !== tName);
      renderCatalogManager();
      await saveState();
    });
    tList.appendChild(li);
  });

  // Дисциплины
  const discs = dept.disciplines || [];
  document.getElementById("catDiscCount").textContent = String(discs.length);
  dList.innerHTML = discs.length === 0
    ? `<li class="hw-empty">Нет дисциплин в этой кафедре</li>`
    : "";

  discs.forEach((disc) => {
    const li = document.createElement("li");
    li.className = "cat-chip";
    li.innerHTML = `
      <span class="cat-chip-main">${renderIosEmoji(disc.emoji || dept.emoji || "📚", 16)}<span>${esc(disc.name)}</span></span>
      <button type="button" class="hw-del-btn" title="Удалить">✕</button>
    `;
    li.querySelector("button").addEventListener("click", async () => {
      dept.disciplines = (dept.disciplines || []).filter((d) => d !== disc);
      renderCatalogManager();
      await saveState();
    });
    dList.appendChild(li);
  });
}

// ====== МЕНЮ ТРЁХ ТОЧЕК ======
function closeKebabMenu() {
  document.getElementById("kebabMenu").classList.add("hidden");
  document.getElementById("kebabBtn").setAttribute("aria-expanded", "false");
}

function toggleKebabMenu() {
  const menu = document.getElementById("kebabMenu");
  const isHidden = menu.classList.toggle("hidden");
  document.getElementById("kebabBtn").setAttribute("aria-expanded", String(!isHidden));
}

// ====== МОДАЛКА НАСТРОЕК ======
function openSettingsModal() {
  closeKebabMenu();
  applySettings();
  document.getElementById("settingsModalBackdrop").classList.remove("hidden");
}

function closeSettingsModal() {
  document.getElementById("settingsModalBackdrop").classList.add("hidden");
}

function openInfoModal() {
  closeKebabMenu();
  document.getElementById("infoModalBackdrop")?.classList.remove("hidden");
}

function closeInfoModal() {
  document.getElementById("infoModalBackdrop")?.classList.add("hidden");
}

function openLicenseModal() {
  closeKebabMenu();
  document.getElementById("licenseModalBackdrop")?.classList.remove("hidden");
}

function closeLicenseModal() {
  document.getElementById("licenseModalBackdrop")?.classList.add("hidden");
}

// ====== СОБЫТИЯ ======
function bindEvents() {
  // Статичные iOS-иконки в шапке и меню
  document.getElementById("appHeaderIcon").innerHTML = renderIosEmoji("📓", 22);
  document.getElementById("menuIconSingle").innerHTML = renderIosEmoji("📝", 16);
  document.getElementById("menuIconBatch").innerHTML = renderIosEmoji("📅", 16);
  document.getElementById("menuIconSettings").innerHTML = renderIosEmoji("⚙️", 16);
  document.getElementById("settingsHeaderEmoji").innerHTML = renderIosEmoji("⚙️", 20);
  const infoEmojiEl = document.getElementById("infoHeaderEmoji");
  if (infoEmojiEl) infoEmojiEl.innerHTML = renderIosEmoji("ℹ️", 20);
  const licenseEmojiEl = document.getElementById("licenseHeaderEmoji");
  if (licenseEmojiEl) licenseEmojiEl.innerHTML = renderIosEmoji("⚖️", 20);

  // Навигация по дням / неделям / месяцам
  document.getElementById("prevWeekBtn").addEventListener("click", () => {
    if (viewMode === "day") shiftDay(-1);
    else if (viewMode === "month") { monthOffset--; renderSchedule(); }
    else { weekOffset--; renderSchedule({ animate: true }); }
  });
  document.getElementById("nextWeekBtn").addEventListener("click", () => {
    if (viewMode === "day") shiftDay(1);
    else if (viewMode === "month") { monthOffset++; renderSchedule(); }
    else { weekOffset++; renderSchedule({ animate: true }); }
  });
  document.getElementById("todayBtn").addEventListener("click", () => {
    if (viewMode === "day") { dayOffset = 0; pendingDaySlide = ""; }
    else if (viewMode === "month") monthOffset = 0;
    else weekOffset = 0;
    renderSchedule({ animate: true });
  });

  // Переключатель режимов (клик + живой захват/перетаскивание слайдера + прокрутка колесом)
  const viewSwitchEl = document.getElementById("viewModeSwitch");
  document.querySelectorAll(".view-pill").forEach((btn) => {
    btn.addEventListener("click", () => setViewMode(btn.dataset.view, false));
  });
  enableSlidingSegmentDrag(viewSwitchEl, {
    onHoverChange: (btn) => setViewMode(btn.dataset.view, false),
    onCommit: (btn) => setViewMode(btn.dataset.view, false)
  });
  let viewWheelLock = false;
  viewSwitchEl?.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (viewWheelLock || Math.abs(e.deltaY) < 4) return;
    viewWheelLock = true;
    const idx = VIEW_ORDER.indexOf(viewMode);
    const nextIdx = Math.max(0, Math.min(VIEW_ORDER.length - 1, idx + (e.deltaY > 0 ? 1 : -1)));
    if (nextIdx !== idx) setViewMode(VIEW_ORDER[nextIdx], false);
    setTimeout(() => { viewWheelLock = false; }, 160);
  }, { passive: false });

  // Слайдер выбора дня недели в режиме «День» (клик + захват с пролетающими днями)
  const applyWeekdayBtn = (btn, { showFlyby = false } = {}) => {
    const targetDow = Number(btn.dataset.dow);
    const currentDate = getDateByDayOffset(dayOffset);
    const currentDow = getDayOfWeekNum(currentDate);
    if (targetDow === currentDow) return;
    shiftDay(targetDow - currentDow, { showFlyby });
  };

  document.querySelectorAll(".weekday-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyWeekdayBtn(btn, { showFlyby: false }));
  });
  enableSlidingSegmentDrag(document.getElementById("weekdaySlider"), {
    onHoverChange: (btn) => applyWeekdayBtn(btn, { showFlyby: true }),
    onCommit: (btn) => applyWeekdayBtn(btn, { showFlyby: true })
  });

  // Захват слайдеров сложности и посещаемости в модалке пары
  ensureDifficultySliderButtons();
  enableSlidingSegmentDrag(document.getElementById("modalStarPicker"), {
    getTone: (btn) => `lvl-${btn.dataset.level || 3}`,
    onHoverChange: (btn) => {
      const lvl = Number(btn.dataset.level) || 3;
      const diffLabel = document.getElementById("modalDifficultyLabel");
      if (diffLabel) {
        diffLabel.textContent = `${"★".repeat(lvl)} ${DIFFICULTY_LABELS[lvl]}`;
        diffLabel.className = `difficulty-verdict lvl-${lvl}`;
      }
    },
    onCommit: (btn) => setActiveLessonDifficulty(Number(btn.dataset.level))
  });
  enableSlidingSegmentDrag(document.getElementById("attendanceSlider"), {
    getTone: (btn) => btn.dataset.status || "none",
    onCommit: (btn) => setActiveLessonAttendance(btn.dataset.status || "none")
  });

  document.getElementById("flipParityBtn").addEventListener("click", async () => {
    state.parityFlipped = !state.parityFlipped;
    await saveState();
    renderSchedule();
  });

  // Вертикальные три точки (⋮)
  document.getElementById("kebabBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleKebabMenu();
  });
  document.getElementById("menuSingleAddBtn").addEventListener("click", () => openAddModal("single"));
  document.getElementById("menuBatchAddBtn").addEventListener("click", () => openAddModal("batch"));
  document.getElementById("menuSettingsBtn").addEventListener("click", openSettingsModal);

  // Не закрываем автодополнение при клике/прокрутке его скроллбара
  const acDdEl = document.getElementById("subjectAutocomplete");
  if (acDdEl) {
    acDdEl.addEventListener("mousedown", (e) => e.preventDefault());
  }

  // Настройки: выбор темы и цветовой схемы
  document.querySelectorAll(".theme-card[data-theme-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const themeId = btn.dataset.themeId;
      if (!THEMES[themeId]) return;
      state.settings.theme = themeId;
      applySettings();
      await saveState();
    });
  });

  document.querySelectorAll(".color-scheme-card").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const colorId = btn.dataset.colorId;
      if (!COLOR_SCHEMES[colorId]) return;
      state.settings.colorScheme = colorId;
      applySettings();
      await saveState();
    });
  });

  // Настройки: размер интерфейса (ползунок с дебаунсом сохранения и пресеты)
  let scaleSaveTimer = null;
  document.getElementById("uiScaleRange").addEventListener("input", (e) => {
    state.settings.uiScale = clampUiScale(e.target.value);
    applySettings();
    clearTimeout(scaleSaveTimer);
    scaleSaveTimer = setTimeout(() => { saveState(); }, 180);
  });

  document.querySelectorAll(".scale-preset-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.settings.uiScale = clampUiScale(btn.dataset.scale);
      applySettings();
      await saveState();
    });
  });

  // Ctrl + колесо мыши (масштаб: День ↔ Неделя ↔ Месяц) + колесо мыши на экране Дня и Недели
  let lastZoomWheelTs = 0;
  let lastNavWheelTs = 0;

  window.addEventListener("wheel", (e) => {
    if (isAnyModalOpen()) return;
    const kebabOpen = !document.getElementById("kebabMenu")?.classList.contains("hidden");
    const ctxOpen = !document.getElementById("lessonContextMenu")?.classList.contains("hidden");
    if (kebabOpen || ctxOpen) return;

    if (e.ctrlKey) {
      e.preventDefault();
      const now = Date.now();
      if (now - lastZoomWheelTs < 220) return;
      if (Math.abs(e.deltaY) < 4) return;

      const curIdx = VIEW_ORDER.indexOf(viewMode);
      // Колесо вверх (deltaY < 0) — приближение (к Дню); вниз (deltaY > 0) — отдаление (к Месяцу)
      const nextIdx = e.deltaY < 0
        ? Math.max(0, curIdx - 1)
        : Math.min(VIEW_ORDER.length - 1, curIdx + 1);

      if (nextIdx !== curIdx) {
        lastZoomWheelTs = now;
        setViewMode(VIEW_ORDER[nextIdx], true);
      }
      return;
    }

    // Прокрутка колесом мыши и горизонтальный свайп тачпадом на экранах Дня и Недели
    if (viewMode === "day" || viewMode === "week") {
      const now = Date.now();
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);

      // Горизонтальный свайп тачпадом
      if (absX > absY * 1.3 && absX > 30) {
        e.preventDefault();
        const cooldown = viewMode === "day" ? 180 : 280;
        if (now - lastNavWheelTs < cooldown) return;
        lastNavWheelTs = now;
        if (viewMode === "day") {
          shiftDay(e.deltaX > 0 ? 1 : -1, { showFlyby: true });
        } else {
          shiftWeek(e.deltaX > 0 ? 1 : -1, { showFlyby: true });
        }
        return;
      }

      // Вертикальное колесо мыши (используем doc.clientHeight, чтобы работало при любом uiScale/zoom)
      if (absY >= 12) {
        const doc = document.documentElement;
        const maxScroll = Math.max(0, doc.scrollHeight - doc.clientHeight);
        const pageFits = maxScroll <= 6;
        const atTop = doc.scrollTop <= 2;
        const atBottom = doc.scrollTop >= maxScroll - 2;

        if (pageFits || (e.deltaY > 0 && atBottom) || (e.deltaY < 0 && atTop)) {
          e.preventDefault();
          const cooldown = viewMode === "day" ? 160 : 260;
          if (now - lastNavWheelTs < cooldown) return;
          lastNavWheelTs = now;
          if (viewMode === "day") {
            shiftDay(e.deltaY > 0 ? 1 : -1, { showFlyby: true });
          } else {
            shiftWeek(e.deltaY > 0 ? 1 : -1, { showFlyby: true });
          }
        }
      }
    }
  }, { passive: false });

  // Свайп влево/вправо в режиме Дня (тачскрин и перетаскивание мышью)
  const workspaceEl = document.getElementById("workspace");
  let touchStartX = 0;
  let touchStartY = 0;

  workspaceEl.addEventListener("touchstart", (e) => {
    if (viewMode !== "day" || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  workspaceEl.addEventListener("touchend", (e) => {
    if (viewMode !== "day" || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      shiftDay(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  let mouseSwipeActive = false;
  let mouseStartX = 0;
  let mouseStartY = 0;

  workspaceEl.addEventListener("pointerdown", (e) => {
    if (viewMode !== "day" || e.pointerType !== "mouse" || e.button !== 0) return;
    if (e.target.closest("input, button, select, textarea, label, .sliding-segment")) return;
    mouseSwipeActive = true;
    mouseStartX = e.clientX;
    mouseStartY = e.clientY;
  });

  window.addEventListener("pointerup", (e) => {
    if (!mouseSwipeActive) return;
    mouseSwipeActive = false;
    if (viewMode !== "day") return;
    if (window.getSelection && window.getSelection().toString().trim().length > 0) return;
    const dx = e.clientX - mouseStartX;
    const dy = e.clientY - mouseStartY;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      suppressNextClick = true;
      setTimeout(() => { suppressNextClick = false; }, 160);
      shiftDay(dx < 0 ? 1 : -1);
    }
  });
  window.addEventListener("pointercancel", () => { mouseSwipeActive = false; });
  window.addEventListener("blur", () => { mouseSwipeActive = false; });

  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element) || !e.target.closest("#kebabWrap")) closeKebabMenu();
  });

  const pressedHotkeys = new Set();
  document.addEventListener("keydown", (e) => {
    if (e.key === "F6" || e.key === "F7") {
      e.preventDefault();
      pressedHotkeys.add(e.key);
      if (pressedHotkeys.has("F6") && pressedHotkeys.has("F7")) {
        openLicenseModal();
      }
      return;
    }
    if (e.key === "Escape") {
      closeAutocomplete();
    } else if (e.key === "F11") {
      e.preventDefault();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    }
  });
  window.addEventListener("keyup", (e) => {
    pressedHotkeys.delete(e.key);
  });
  window.addEventListener("blur", () => {
    pressedHotkeys.clear();
  });
  window.addEventListener("resize", () => {
    closeAutocomplete();
    syncAllVisibleSlidingThumbs(false);
  });

  // Отдельное окно редактирования пары (кнопка рядом с «✕»)
  document.getElementById("openLessonEditModalBtn").addEventListener("click", openLessonEditModal);
  document.getElementById("closeLessonEditModalBtn").addEventListener("click", closeLessonEditModal);
  document.getElementById("lessonEditModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "lessonEditModalBackdrop") {
      closeLessonEditModal();
    }
  });

  // Закрытие модалок
  document.getElementById("closeLessonModalBtn").addEventListener("click", () => {
    document.getElementById("lessonModalBackdrop").classList.add("hidden");
    closeLessonEditModal();
    closeAutocomplete();
  });
  document.getElementById("closeAddModalBtn").addEventListener("click", () => {
    document.getElementById("addModalBackdrop").classList.add("hidden");
    closeAutocomplete();
  });
  document.getElementById("closeSettingsModalBtn").addEventListener("click", closeSettingsModal);
  document.getElementById("lessonModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "lessonModalBackdrop") {
      e.target.classList.add("hidden");
      closeLessonEditModal();
      closeAutocomplete();
    }
  });
  document.getElementById("addModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "addModalBackdrop") {
      e.target.classList.add("hidden");
      closeAutocomplete();
    }
  });
  document.getElementById("settingsModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "settingsModalBackdrop") {
      closeSettingsModal();
    }
  });
  document.getElementById("openInfoBtn")?.addEventListener("click", openInfoModal);
  document.getElementById("closeInfoModalBtn")?.addEventListener("click", closeInfoModal);
  document.getElementById("infoModalBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "infoModalBackdrop") {
      closeInfoModal();
    }
  });
  document.getElementById("closeLicenseModalBtn")?.addEventListener("click", closeLicenseModal);
  document.getElementById("licenseModalBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "licenseModalBackdrop") {
      closeLicenseModal();
    }
  });

  // Посещаемость
  document.querySelectorAll(".att-btn").forEach((btn) => {
    btn.addEventListener("click", () => setActiveLessonAttendance(btn.dataset.status || "none"));
  });

  // Домашние задания (раздельно по виду пары + повтор на каждую пару)
  document.getElementById("hwRepeatToggleBtn").addEventListener("click", () => {
    setHwRepeatDraft(!hwRepeatDraft);
  });

  document.getElementById("hwAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const lesson = state.lessons.find((l) => l.id === activeLessonId);
    if (!lesson) return;
    const subj = state.subjects[lesson.subjectId];
    if (!subj) return;
    if (!Array.isArray(subj.homeworks)) subj.homeworks = [];
    const input = document.getElementById("hwInputText");
    const due = document.getElementById("hwInputDue").value;
    const text = input.value.trim();
    if (!text) return;

    subj.homeworks.push({
      id: uid(),
      text,
      due,
      done: false,
      lessonType: normalizeLessonType(lesson.type),
      repeatEvery: hwRepeatDraft,
      doneDates: {}
    });
    input.value = "";
    document.getElementById("hwInputDue").value = "";
    setHwRepeatDraft(false);
    await saveState();
    renderLessonModalContent({ animateSliders: false });
    renderSchedule();
  });

  // Автодополнение + кафедра + преподы в редакторе пары
  const editSubjInp = document.getElementById("editSubjectName");
  const editDeptSel = document.getElementById("editDepartment");
  const editTeachSel = document.getElementById("editTeacherSelect");
  const editTeachCustom = document.getElementById("editTeacherCustom");

  attachSubjectAutocomplete(editSubjInp, ({ name, deptId, emoji }) => {
    editSubjInp.value = name;
    editDeptSel.value = deptId;
    editSelectedEmoji = emoji || "📚";
    renderEditEmojiPicker(editSelectedEmoji);
    populateTeacherSelect(editTeachSel, editTeachCustom, deptId, "");
    updateLessonEditPreview();
  });

  editDeptSel.addEventListener("change", () => {
    populateTeacherSelect(editTeachSel, editTeachCustom, editDeptSel.value, "");
    updateLessonEditPreview();
  });
  editTeachSel.addEventListener("change", () => {
    editTeachCustom.classList.toggle("hidden", editTeachSel.value !== "__custom__");
    if (editTeachSel.value === "__custom__") editTeachCustom.focus();
    updateLessonEditPreview();
  });

  document.getElementById("editParity").addEventListener("change", () => {
    toggleEditSpecificDate();
    updateLessonEditPreview();
  });

  const editFormEl = document.getElementById("editLessonForm");
  editFormEl.addEventListener("input", updateLessonEditPreview);
  editFormEl.addEventListener("change", updateLessonEditPreview);

  let editSubmitBusy = false;
  document.getElementById("editLessonForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (editSubmitBusy) return;
    const lesson = state.lessons.find((l) => l.id === activeLessonId);
    if (!lesson) return;
    const oldSubj = state.subjects[lesson.subjectId];
    if (!oldSubj) return;

    const newName = editSubjInp.value.trim();
    if (!newName) {
      const acc = document.getElementById("editMainAccordion");
      if (acc) acc.open = true;
      editSubjInp.focus();
      showViewToast("Введите название дисциплины");
      return;
    }

    const nextParity = document.getElementById("editParity").value;
    if (nextParity === "once") {
      const sd = document.getElementById("editSpecificDate").value;
      if (!sd) {
        showViewToast("Укажите дату проведения разовой пары");
        return;
      }
    } else if (nextParity === "dates") {
      const parsedOnly = parseFlexibleDateList(document.getElementById("editOnlyDates").value);
      if (parsedOnly.length === 0) {
        showViewToast("Укажите хотя бы одну корректную дату проведения");
        return;
      }
    }

    editSubmitBusy = true;
    try {
      const oldType = normalizeLessonType(lesson.type);
      const newType = normalizeLessonType(document.getElementById("editType").value);
      const deptId = editDeptSel.value;
      const newEmoji = editSelectedEmoji || "📚";
      const teacher = readTeacherValue(editTeachSel, editTeachCustom);
      const slot = getTimeSlotById(document.getElementById("editTimeSlot").value);

      const sharedByOthers = state.lessons.some(
        (l) => l.id !== lesson.id && l.subjectId === lesson.subjectId
      );
      const otherUsesSameType = state.lessons.some(
        (l) =>
          l.id !== lesson.id &&
          l.subjectId === lesson.subjectId &&
          normalizeLessonType(l.type) === oldType
      );
      const nameChanged = newName.toLowerCase() !== (oldSubj.name || "").toLowerCase();

      let targetSubj = oldSubj;

      if (sharedByOthers && nameChanged) {
        // Если дисциплина с таким именем уже есть — привязываем пару к ней, иначе создаём новую копируя лимит/заметки/ссылки
        const existingMatch = Object.values(state.subjects).find(
          (s) => s.id !== oldSubj.id && (s.name || "").toLowerCase() === newName.toLowerCase()
        );
        if (existingMatch) {
          targetSubj = existingMatch;
          if (deptId) targetSubj.departmentId = deptId;
          if (newEmoji) targetSubj.emoji = newEmoji;
          lesson.subjectId = existingMatch.id;
        } else {
          const newSubjId = "sub_" + uid();
          const movedHomeworks = [];
          if (Array.isArray(oldSubj.homeworks)) {
            if (otherUsesSameType) {
              for (const hw of oldSubj.homeworks) {
                if (normalizeLessonType(hw.lessonType) === oldType) {
                  movedHomeworks.push({
                    ...JSON.parse(JSON.stringify(hw)),
                    id: uid(),
                    lessonType: newType
                  });
                }
              }
            } else {
              const remaining = [];
              for (const hw of oldSubj.homeworks) {
                if (normalizeLessonType(hw.lessonType) === oldType) {
                  hw.lessonType = newType;
                  movedHomeworks.push(hw);
                } else {
                  remaining.push(hw);
                }
              }
              oldSubj.homeworks = remaining;
            }
          }

          targetSubj = {
            id: newSubjId,
            name: newName,
            departmentId: deptId,
            emoji: newEmoji,
            difficulty: Math.max(1, Math.min(5, Number(oldSubj.difficulty) || 3)),
            absenceLimit: Number(oldSubj.absenceLimit) || 0,
            notes: typeof oldSubj.notes === "string" ? oldSubj.notes : "",
            links: Array.isArray(oldSubj.links) ? JSON.parse(JSON.stringify(oldSubj.links)) : [],
            homeworks: movedHomeworks
          };
          state.subjects[newSubjId] = targetSubj;
          lesson.subjectId = newSubjId;
        }
      } else {
        targetSubj.name = newName;
        targetSubj.departmentId = deptId;
        targetSubj.emoji = newEmoji;
        // Если вид пары поменялся и других пар этого вида у предмета нет — переносим ДЗ на новый вид
        if (!otherUsesSameType && oldType !== newType && Array.isArray(targetSubj.homeworks)) {
          for (const hw of targetSubj.homeworks) {
            if (normalizeLessonType(hw.lessonType) === oldType) {
              hw.lessonType = newType;
            }
          }
        }
      }

      lesson.type = newType;
      lesson.room = document.getElementById("editRoom").value.trim();
      lesson.needLectures = Boolean(document.getElementById("editNeedLec")?.checked);
      lesson.needPracticals = Boolean(document.getElementById("editNeedPrac")?.checked);
      lesson.teacher = teacher;
      lesson.parity = nextParity;
      lesson.startTime = slot.start;
      lesson.endTime = slot.end;

      if (lesson.parity === "once") {
        const sd = document.getElementById("editSpecificDate").value;
        lesson.specificDate = sd;
        lesson.onlyDates = [];
        lesson.dateFrom = "";
        lesson.dateTo = "";
        lesson.excludedDates = [];
        if (sd) {
          const d = new Date(sd + "T12:00:00");
          lesson.dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
          activeDateStr = sd;
        }
      } else if (lesson.parity === "dates") {
        lesson.specificDate = "";
        lesson.onlyDates = parseFlexibleDateList(document.getElementById("editOnlyDates").value);
        lesson.dateFrom = "";
        lesson.dateTo = "";
        lesson.excludedDates = parseFlexibleDateList(document.getElementById("editExcludedDates").value);
        if (lesson.onlyDates.length > 0) {
          const d0 = new Date(lesson.onlyDates[0] + "T12:00:00");
          lesson.dayOfWeek = d0.getDay() === 0 ? 7 : d0.getDay();
          if (!lesson.onlyDates.includes(activeDateStr)) activeDateStr = lesson.onlyDates[0];
        } else {
          lesson.dayOfWeek = Number(document.getElementById("editDay").value) || 1;
        }
      } else {
        lesson.dayOfWeek = Number(document.getElementById("editDay").value) || 1;
        lesson.specificDate = "";
        lesson.onlyDates = [];
        lesson.dateFrom = document.getElementById("editDateFrom").value || "";
        lesson.dateTo = document.getElementById("editDateTo").value || "";
        lesson.excludedDates = parseFlexibleDateList(document.getElementById("editExcludedDates").value);
        if (activeDateStr) {
          const curDt = new Date(activeDateStr + "T12:00:00");
          if (!getLessonsForDate(curDt).some((x) => x.id === lesson.id)) {
            activeDateStr = window.findNearestOccurrenceDate(lesson);
          }
        }
      }

      rememberCatalogEntries(deptId, targetSubj.name, targetSubj.emoji, teacher);
      await saveState();
      closeLessonEditModal();
      renderLessonModalContent({ animateSliders: false });
      renderSchedule({ animate: false });
    } finally {
      editSubmitBusy = false;
    }
  });

  document.getElementById("deleteLessonBtn").addEventListener("click", async () => {
    if (!activeLessonId) return;
    const delId = activeLessonId;
    const lesson = state.lessons.find((l) => l.id === delId);
    const subjName = lesson ? (state.subjects[lesson.subjectId]?.name || "пара") : "пара";
    if (typeof window.pushUndoSnapshot === "function") window.pushUndoSnapshot(`Удалена пара «${subjName}»`);
    state.lessons = state.lessons.filter((l) => l.id !== delId);
    const prefix = `${delId}_`;
    for (const k of Object.keys(state.attendance || {})) {
      if (k.startsWith(prefix)) delete state.attendance[k];
    }
    for (const k of Object.keys(state.overrides || {})) {
      if (k.startsWith(prefix)) delete state.overrides[k];
    }
    activeLessonId = null;
    await saveState();
    closeLessonEditModal();
    document.getElementById("lessonModalBackdrop").classList.add("hidden");
    renderSchedule();
  });

  // Вкладки модалки добавления
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchAddTab(btn.dataset.tab));
  });

  // Одиночное добавление: автодополнение + кафедра + преподы
  const singleSubjInp = document.getElementById("singleSubject");
  const singleDeptSel = document.getElementById("singleDepartment");
  const singleTeachSel = document.getElementById("singleTeacherSelect");
  const singleTeachCustom = document.getElementById("singleTeacherCustom");

  attachSubjectAutocomplete(singleSubjInp, ({ name, deptId, emoji }) => {
    singleSubjInp.value = name;
    singleDeptSel.value = deptId;
    singleSelectedEmoji = emoji || "📚";
    document.getElementById("singleEmojiPreview").innerHTML = renderIosEmoji(singleSelectedEmoji, 20);
    populateTeacherSelect(singleTeachSel, singleTeachCustom, deptId, "");
  });

  singleDeptSel.addEventListener("change", () => {
    const d = getDepartmentById(singleDeptSel.value);
    if (d && d.emoji) {
      singleSelectedEmoji = d.emoji;
      document.getElementById("singleEmojiPreview").innerHTML = renderIosEmoji(singleSelectedEmoji, 20);
    }
    populateTeacherSelect(singleTeachSel, singleTeachCustom, singleDeptSel.value, "");
  });

  singleTeachSel.addEventListener("change", () => {
    singleTeachCustom.classList.toggle("hidden", singleTeachSel.value !== "__custom__");
    if (singleTeachSel.value === "__custom__") singleTeachCustom.focus();
  });

  document.getElementById("singleParity").addEventListener("change", (e) => {
    const val = e.target.value;
    const isOnce = val === "once";
    const isDates = val === "dates";
    const isRecurring = !isOnce && !isDates;
    document.getElementById("singleDateWrap").classList.toggle("hidden", !isOnce);
    document.getElementById("singleDayWrap").classList.toggle("hidden", isOnce || isDates);
    document.getElementById("singleOnlyDatesWrap").classList.toggle("hidden", !isDates);
    document.getElementById("singleDateFromWrap").classList.toggle("hidden", !isRecurring);
    document.getElementById("singleDateToWrap").classList.toggle("hidden", !isRecurring);
    document.getElementById("singleExcludedDatesWrap").classList.toggle("hidden", isOnce);
  });

  singleSubjInp.addEventListener("input", () => {
    singleSelectedEmoji = "";
    const match = findDisciplineInCatalog(singleSubjInp.value);
    document.getElementById("singleEmojiPreview").innerHTML = renderIosEmoji(match ? match.discipline.emoji : "📚", 20);
  });

  let singleSubmitBusy = false;
  document.getElementById("singleAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (singleSubmitBusy) return;
    const subjName = singleSubjInp.value.trim();
    if (!subjName) return;

    const parity = document.getElementById("singleParity").value;
    let dayOfWeek = Number(document.getElementById("singleDay").value) || 1;
    let specificDate = "";
    let onlyDates = [];
    let dateFrom = "";
    let dateTo = "";
    let excludedDates = [];

    if (parity === "once") {
      specificDate = document.getElementById("singleDate").value;
      if (!specificDate) {
        showViewToast("Укажите дату проведения разовой пары");
        return;
      }
      const d = new Date(specificDate + "T12:00:00");
      dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
    } else if (parity === "dates") {
      onlyDates = parseFlexibleDateList(document.getElementById("singleOnlyDates").value);
      if (onlyDates.length === 0) {
        showViewToast("Укажите хотя бы одну корректную дату проведения");
        return;
      }
      const d0 = new Date(onlyDates[0] + "T12:00:00");
      dayOfWeek = d0.getDay() === 0 ? 7 : d0.getDay();
      excludedDates = parseFlexibleDateList(document.getElementById("singleExcludedDates").value);
    } else {
      dateFrom = document.getElementById("singleDateFrom").value || "";
      dateTo = document.getElementById("singleDateTo").value || "";
      excludedDates = parseFlexibleDateList(document.getElementById("singleExcludedDates").value);
    }

    singleSubmitBusy = true;
    try {
      const deptId = singleDeptSel.value;
      const teacher = readTeacherValue(singleTeachSel, singleTeachCustom);
      const diff = Number(document.getElementById("singleDifficulty").value);
      const slot = getTimeSlotById(document.getElementById("singleTimeSlot").value);

      const subj = getOrCreateSubject(subjName, diff, deptId, singleSelectedEmoji);
      if (deptId) subj.departmentId = deptId;

      state.lessons.push({
        id: uid(),
        subjectId: subj.id,
        dayOfWeek,
        startTime: slot.start,
        endTime: slot.end,
        type: document.getElementById("singleType").value,
        room: document.getElementById("singleRoom").value.trim(),
        needLectures: Boolean(document.getElementById("singleNeedLec")?.checked),
        needPracticals: Boolean(document.getElementById("singleNeedPrac")?.checked),
        teacher,
        parity,
        specificDate,
        onlyDates,
        dateFrom,
        dateTo,
        excludedDates
      });

      rememberCatalogEntries(deptId, subj.name, subj.emoji, teacher);
      await saveState();
      e.target.reset();
      singleSelectedEmoji = "";
      document.getElementById("addModalBackdrop").classList.add("hidden");
      renderSchedule();
    } finally {
      singleSubmitBusy = false;
    }
  });

  // Массовое добавление (Расписание)
  document.getElementById("addBatchRowBtn").addEventListener("click", addBatchRow);

  let batchSubmitBusy = false;
  document.getElementById("saveBatchBtn").addEventListener("click", async () => {
    if (batchSubmitBusy) return;
    batchSubmitBusy = true;
    try {
      const dayOfWeek = Number(document.getElementById("batchDay").value);
      const parity = document.getElementById("batchParity").value;
      const rows = document.querySelectorAll("#batchRowsBody tr");
      let added = 0;

      rows.forEach((tr) => {
        const subjInp = tr.querySelector(".b-subj");
        const subjName = subjInp.value.trim();
        if (!subjName) return;

        const deptId = tr.querySelector(".b-dept").value;
        const teacher = readTeacherValue(tr.querySelector(".b-teacher-sel"), tr.querySelector(".b-teacher-custom"));
        const diff = Number(tr.querySelector(".b-diff").value);
        const slot = getTimeSlotById(tr.querySelector(".b-slot").value);
        const emoji = subjInp.dataset.emoji || "";

        const subj = getOrCreateSubject(subjName, diff, deptId, emoji);
        if (deptId) subj.departmentId = deptId;

        state.lessons.push({
          id: uid(),
          subjectId: subj.id,
          dayOfWeek,
          startTime: slot.start,
          endTime: slot.end,
          type: tr.querySelector(".b-type").value,
          room: tr.querySelector(".b-room").value.trim(),
          needLectures: Boolean(tr.querySelector(".b-need-lec")?.checked),
          needPracticals: Boolean(tr.querySelector(".b-need-prac")?.checked),
          teacher,
          parity,
          specificDate: "",
          onlyDates: [],
          dateFrom: "",
          dateTo: "",
          excludedDates: []
        });

        rememberCatalogEntries(deptId, subj.name, subj.emoji, teacher);
        added++;
      });

      if (added > 0) {
        await saveState();
        document.getElementById("batchRowsBody").innerHTML = "";
        document.getElementById("addModalBackdrop").classList.add("hidden");
        renderSchedule();
      }
    } finally {
      batchSubmitBusy = false;
    }
  });

  // Вкладка «Кафедры и преподы РТА»
  document.getElementById("catDeptSelect").addEventListener("change", renderCatalogManager);

  document.getElementById("catAddTeachersBtn").addEventListener("click", async () => {
    const dept = getDepartmentById(document.getElementById("catDeptSelect").value);
    const area = document.getElementById("catBulkTeachers");
    if (!dept || !area.value.trim()) return;
    if (!Array.isArray(dept.teachers)) dept.teachers = [];

    const lines = area.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    for (const name of lines) {
      if (!dept.teachers.some((t) => t.toLowerCase() === name.toLowerCase())) {
        dept.teachers.push(name);
      }
    }
    dept.teachers.sort((a, b) => a.localeCompare(b, "ru"));
    area.value = "";
    renderCatalogManager();
    await saveState();
  });

  document.getElementById("catAddDiscForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const dept = getDepartmentById(document.getElementById("catDeptSelect").value);
    const nameInp = document.getElementById("catDiscName");
    const emoji = document.getElementById("catDiscEmoji").value;
    const name = nameInp.value.trim();
    if (!dept || !name) return;
    if (!Array.isArray(dept.disciplines)) dept.disciplines = [];

    if (!dept.disciplines.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      dept.disciplines.push({ name, emoji });
    }
    nameInp.value = "";
    renderCatalogManager();
    await saveState();
  });

  document.getElementById("catNewDeptForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nameInp = document.getElementById("catNewDeptName");
    const emoji = document.getElementById("catNewDeptEmoji").value;
    const name = nameInp.value.trim();
    if (!name) return;

    const newDept = { id: "dept_" + uid(), name, emoji, disciplines: [], teachers: [] };
    state.catalog.push(newDept);
    nameInp.value = "";
    renderCatalogManager();
    document.getElementById("catDeptSelect").value = newDept.id;
    renderCatalogManager();
    await saveState();
  });

  document.getElementById("catDeleteDeptBtn").addEventListener("click", async () => {
    const id = document.getElementById("catDeptSelect").value;
    if (!id) return;
    state.catalog = state.catalog.filter((d) => d.id !== id);
    renderCatalogManager();
    await saveState();
  });
}

(async function init() {
  await loadState();
  bindEvents();
  renderSchedule({ animate: true });
  window.__appReady = true;
  if (typeof window.initExtraFeatures === "function") {
    window.initExtraFeatures();
  }
  requestAnimationFrame(() => syncAllVisibleSlidingThumbs(false));
})();