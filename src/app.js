const DIFFICULTY_LABELS = {
  1: "Халява",
  2: "Лайт",
  3: "Проблемно",
  4: "Запара",
  5: "Тебе пиздец"
};

const DAYS = [
  { num: 1, name: "Понедельник", short: "Пн", emoji: "" },
  { num: 2, name: "Вторник", short: "Вт", emoji: "" },
  { num: 3, name: "Среда", short: "Ср", emoji: "" },
  { num: 4, name: "Четверг", short: "Чт", emoji: "" },
  { num: 5, name: "Пятница", short: "Пт", emoji: "" },
  { num: 6, name: "Суббота", short: "Сб", emoji: "✡️" }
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
  catalog: [],
  subjects: {},
  lessons: [],
  attendance: {}
};

let weekOffset = 0;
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

function renderIosEmoji(emoji, size = 18) {
  if (!emoji) return "";
  const fullHex = emojiToCodepoint(emoji, false);
  const shortHex = emojiToCodepoint(emoji, true);
  const primary = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${fullHex}.png`;
  const alt = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${shortHex}.png`;
  return `<img class="ios-emoji" src="${primary}" alt="${esc(emoji)}" width="${size}" height="${size}" data-alt="${alt}" data-emoji="${esc(emoji)}" onerror="window.__iosEmojiFallback(this)" draggable="false" />`;
}

window.__iosEmojiFallback = function (img) {
  if (!img.dataset.triedAlt && img.dataset.alt && img.src !== img.dataset.alt) {
    img.dataset.triedAlt = "1";
    img.src = img.dataset.alt;
    return;
  }
  const span = document.createElement("span");
  span.className = "ios-emoji-fallback";
  span.style.fontSize = (img.width || 18) + "px";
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

  if (raw && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      state = {
        parityFlipped: Boolean(parsed.parityFlipped),
        catalog: Array.isArray(parsed.catalog) && parsed.catalog.length > 0
          ? parsed.catalog
          : cloneDefaultCatalog(),
        subjects: parsed.subjects || {},
        lessons: parsed.lessons || [],
        attendance: parsed.attendance || {}
      };
      migrateSubjects();
      return;
    } catch (e) {
      console.error("Ошибка парсинга JSON:", e);
    }
  }

  state.catalog = cloneDefaultCatalog();
  seedDemoData();
  await saveState();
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
  }
}

async function saveState() {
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
        { id: uid(), text: "Сделать горизонтальный анализ баланса", due: "", done: false }
      ]
    },
    [s2]: {
      id: s2,
      name: "Таможенно-тарифное регулирование ВЭД",
      departmentId: "dept_tdtr",
      emoji: "💰",
      difficulty: 3,
      homeworks: [
        { id: uid(), text: "Подготовить доклад к семинару", due: "", done: false }
      ]
    },
    [s3]: {
      id: s3,
      name: "Высшая математика",
      departmentId: "dept_itt",
      emoji: "📐",
      difficulty: 5,
      homeworks: [
        { id: uid(), text: "Решить контрольную (вариант 4)", due: "", done: false }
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

function getWeekParity(mondayDate) {
  const isoWeek = getISOWeekNumber(mondayDate);
  let isOdd = isoWeek % 2 === 1;
  if (state.parityFlipped) isOdd = !isOdd;
  return isOdd ? "odd" : "even";
}

function esc(str) {
  return String(str || "")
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

function populateTimeSlotSelect(selectEl, selectedId = 1) {
  selectEl.innerHTML = TIME_SLOTS.map(
    (s) => `<option value="${s.id}" ${s.id === Number(selectedId) ? "selected" : ""}>${s.label}</option>`
  ).join("");
}

function getTimeSlotById(id) {
  return TIME_SLOTS.find((s) => s.id === Number(id)) || TIME_SLOTS[0];
}

function findTimeSlotIdByTimes(start, end) {
  const exact = TIME_SLOTS.find((s) => s.start === start && s.end === end);
  if (exact) return exact.id;
  const byStart = TIME_SLOTS.find((s) => s.start === start);
  return byStart ? byStart.id : 1;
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

  const dName = (disciplineName || "").trim();
  if (dName) {
    const exists = (dept.disciplines || []).some((d) => d.name.toLowerCase() === dName.toLowerCase());
    if (!exists) {
      dept.disciplines.push({ name: dName, emoji: emoji || dept.emoji || "📚" });
    }
  }

  const tName = (teacherName || "").trim();
  if (tName) {
    const existsT = (dept.teachers || []).some((t) => t.toLowerCase() === tName.toLowerCase());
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
    difficulty: Number(difficulty) || 3,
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

  const rect = acTargetInput.getBoundingClientRect();
  dd.style.left = rect.left + "px";
  dd.style.top = (rect.bottom + 3) + "px";
  dd.style.width = Math.max(rect.width, 320) + "px";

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

// ====== ОТРИСОВКА ГЛАВНОГО ЭКРАНА ======
function renderSchedule() {
  const monday = getMondayOfWeek(weekOffset);
  const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);
  const parity = getWeekParity(monday);
  const todayISO = formatISO(new Date());

  document.getElementById("weekRangeLabel").textContent = `${formatShortRu(monday)} — ${formatShortRu(saturday)}`;
  const badge = document.getElementById("weekParityBadge");
  badge.textContent = parity === "odd" ? "Нечетная" : "Четная";
  badge.className = "parity-pill " + (parity === "even" ? "even" : "");

  const openHwCount = Object.values(state.subjects).reduce(
    (sum, s) => sum + (s.homeworks || []).filter((h) => !h.done).length,
    0
  );
  document.getElementById("hwSummary").textContent =
    openHwCount === 0 ? "Все ДЗ закрыты — красота" : `Активных ДЗ: ${openHwCount}`;

  const grid = document.getElementById("scheduleGrid");
  grid.innerHTML = "";

  for (const dayInfo of DAYS) {
    const dayDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + (dayInfo.num - 1));
    const dateISO = formatISO(dayDate);

    const dayLessons = state.lessons
      .filter((l) => {
        if (l.parity === "once") return l.specificDate === dateISO;
        if (Number(l.dayOfWeek) !== dayInfo.num) return false;
        return l.parity === "both" || l.parity === parity;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const card = document.createElement("section");
    card.className = "day-card" + (dateISO === todayISO ? " is-today" : "");

    const dayEmojiHtml = dayInfo.emoji ? renderIosEmoji(dayInfo.emoji, 16) : "";
    card.innerHTML = `
      <div class="day-header">
        <span class="day-name">${dayInfo.name}${dayEmojiHtml}</span>
        <span class="day-date">${formatShortRu(dayDate)}</span>
      </div>
      <div class="day-body"></div>
    `;

    const body = card.querySelector(".day-body");

    if (dayLessons.length === 0) {
      body.innerHTML = `<div class="empty-day">Пар нет</div>`;
    } else {
      for (const lesson of dayLessons) {
        const subj = state.subjects[lesson.subjectId] || { name: "Без названия", difficulty: 1, emoji: "📚", homeworks: [] };
        const undoneHw = (subj.homeworks || []).filter((h) => !h.done).length;
        const att = state.attendance[`${lesson.id}_${dateISO}`];

        let attBadge = "";
        if (att === "present") attBadge = `<span class="att-dot present" title="Был">✓</span>`;
        if (att === "absent") attBadge = `<span class="att-dot absent" title="Прогулял">✕</span>`;
        if (att === "sick") attBadge = `<span class="att-dot sick" title="Болел">✚</span>`;

        const el = document.createElement("div");
        el.className = "lesson-card";
        el.innerHTML = `
          <div class="lesson-top">
            <div class="lesson-time-group">
              <span class="lesson-time">${esc(lesson.startTime)}–${esc(lesson.endTime)}</span>
              <span class="type-pill ${typeClass(lesson.type)}">${esc(lesson.type)}</span>
            </div>
            <div class="lesson-badges">
              ${lesson.parity === "once" ? `<span class="once-badge">Разовая</span>` : ""}
              ${undoneHw > 0 ? `<span class="hw-mini-badge" title="Несделанных ДЗ: ${undoneHw}">ДЗ: ${undoneHw}</span>` : ""}
              ${attBadge}
            </div>
          </div>
          <div class="lesson-subject">
            ${renderIosEmoji(subj.emoji || "📚", 18)}
            <span>${esc(subj.name)}</span>
          </div>
          <div class="lesson-details">
            <span>${lesson.room ? "📍 " + esc(lesson.room) : ""}${lesson.room && lesson.teacher ? " • " : ""}${lesson.teacher ? "👤 " + esc(lesson.teacher) : ""}</span>
            <span class="lesson-stars" title="${subj.difficulty}★ — ${DIFFICULTY_LABELS[subj.difficulty]}">${renderStarsHtml(subj.difficulty)}</span>
          </div>
        `;
        el.addEventListener("click", () => openLessonModal(lesson.id, dateISO));
        body.appendChild(el);
      }
    }

    grid.appendChild(card);
  }
}

// ====== МОДАЛКА ПРЕДМЕТА ======
function openLessonModal(lessonId, dateISO) {
  const lesson = state.lessons.find((l) => l.id === lessonId);
  if (!lesson) return;

  activeLessonId = lessonId;
  activeDateStr = dateISO;
  document.getElementById("lessonEditAccordion").open = false;

  renderLessonModalContent();
  document.getElementById("lessonModalBackdrop").classList.remove("hidden");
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
    });
    wrap.appendChild(btn);
  }
}

function renderLessonModalContent() {
  const lesson = state.lessons.find((l) => l.id === activeLessonId);
  if (!lesson) return;
  const subj = state.subjects[lesson.subjectId];
  if (!subj) return;

  const dayName = DAYS.find((d) => d.num === Number(lesson.dayOfWeek))?.name || "";
  const dept = getDepartmentById(subj.departmentId);

  document.getElementById("modalSubjectEmoji").innerHTML = renderIosEmoji(subj.emoji || "📚", 22);
  const typeBadge = document.getElementById("modalTypeBadge");
  typeBadge.textContent = lesson.type;
  typeBadge.className = "type-pill " + typeClass(lesson.type);

  document.getElementById("modalSubjectTitle").textContent = subj.name;
  document.getElementById("modalDateInfo").textContent =
    `${dayName} • ${lesson.startTime}–${lesson.endTime}${lesson.room ? " • ауд. " + lesson.room : ""}${lesson.teacher ? " • " + lesson.teacher : ""}${dept ? " • " + dept.name : ""}`;

  // Сложность
  const diffLabel = document.getElementById("modalDifficultyLabel");
  diffLabel.textContent = `${"★".repeat(subj.difficulty)} ${DIFFICULTY_LABELS[subj.difficulty]}`;
  diffLabel.className = `difficulty-verdict lvl-${subj.difficulty}`;

  const picker = document.getElementById("modalStarPicker");
  picker.innerHTML = "";
  for (let lvl = 1; lvl <= 5; lvl++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-choice-btn" + (subj.difficulty === lvl ? " active" : "");
    btn.innerHTML = `<span class="st-icons">${"★".repeat(lvl)}</span><span>${DIFFICULTY_LABELS[lvl]}</span>`;
    btn.addEventListener("click", async () => {
      subj.difficulty = lvl;
      await saveState();
      renderLessonModalContent();
      renderSchedule();
    });
    picker.appendChild(btn);
  }

  // Посещаемость
  document.getElementById("modalAttendanceDate").textContent = activeDateStr.split("-").reverse().join(".");
  const currentStatus = state.attendance[`${lesson.id}_${activeDateStr}`] || "none";
  document.querySelectorAll(".att-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.status === currentStatus && currentStatus !== "none");
  });

  const subjectLessonIds = new Set(state.lessons.filter((l) => l.subjectId === subj.id).map((l) => l.id));
  let cPresent = 0, cAbsent = 0, cSick = 0;
  for (const [key, val] of Object.entries(state.attendance)) {
    const lId = key.split("_")[0];
    if (subjectLessonIds.has(lId)) {
      if (val === "present") cPresent++;
      if (val === "absent") cAbsent++;
      if (val === "sick") cSick++;
    }
  }
  document.getElementById("modalAttendanceStats").textContent =
    `Всего: был ${cPresent} • прогул ${cAbsent} • болел ${cSick}`;

  // Домашние задания
  const hws = subj.homeworks || [];
  const undone = hws.filter((h) => !h.done).length;
  document.getElementById("modalHwCounter").textContent = `Осталось: ${undone} из ${hws.length}`;

  const hwList = document.getElementById("modalHwList");
  hwList.innerHTML = "";
  if (hws.length === 0) {
    hwList.innerHTML = `<li class="hw-empty">Домашних заданий пока нет</li>`;
  } else {
    for (const hw of hws) {
      const li = document.createElement("li");
      li.className = "hw-item" + (hw.done ? " done" : "");
      li.innerHTML = `
        <label class="hw-left">
          <input type="checkbox" ${hw.done ? "checked" : ""} />
          <span class="hw-text">${esc(hw.text)}</span>
        </label>
        ${hw.due ? `<span class="hw-due">до ${esc(hw.due.split("-").reverse().join("."))}</span>` : ""}
        <button type="button" class="hw-del-btn" title="Удалить ДЗ">✕</button>
      `;
      li.querySelector("input").addEventListener("change", async (e) => {
        hw.done = e.target.checked;
        await saveState();
        renderLessonModalContent();
        renderSchedule();
      });
      li.querySelector(".hw-del-btn").addEventListener("click", async () => {
        subj.homeworks = subj.homeworks.filter((x) => x.id !== hw.id);
        await saveState();
        renderLessonModalContent();
        renderSchedule();
      });
      hwList.appendChild(li);
    }
  }

  // Поля редактора пары
  editSelectedEmoji = subj.emoji || "📚";
  renderEditEmojiPicker(editSelectedEmoji);
  document.getElementById("editSubjectName").value = subj.name;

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
  document.getElementById("editDay").value = String(lesson.dayOfWeek);
  document.getElementById("editParity").value = lesson.parity;
  populateTimeSlotSelect(
    document.getElementById("editTimeSlot"),
    findTimeSlotIdByTimes(lesson.startTime, lesson.endTime)
  );
  document.getElementById("editSpecificDate").value = lesson.specificDate || activeDateStr;
  toggleEditSpecificDate();
}

function toggleEditSpecificDate() {
  const isOnce = document.getElementById("editParity").value === "once";
  document.getElementById("editSpecificDateWrap").classList.toggle("hidden", !isOnce);
}

// ====== РЕДАКТОР: ПАРА / РАСПИСАНИЕ / СПРАВОЧНИК ======
function openAddModal(defaultTab = "single") {
  closeKebabMenu();
  switchAddTab(defaultTab);

  // Подготовка вкладки "Пара"
  document.getElementById("singleDate").value = formatISO(new Date());
  populateTimeSlotSelect(document.getElementById("singleTimeSlot"), 1);
  const singleDept = document.getElementById("singleDepartment");
  populateDepartmentSelect(singleDept, singleDept.value || "");
  populateTeacherSelect(
    document.getElementById("singleTeacherSelect"),
    document.getElementById("singleTeacherCustom"),
    singleDept.value,
    ""
  );
  singleSelectedEmoji = "📚";
  document.getElementById("singleEmojiPreview").innerHTML = renderIosEmoji(singleSelectedEmoji, 20);

  // Подготовка вкладки "Расписание"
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
  if (tabName === "catalog") renderCatalogManager();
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

  teachers.forEach((tName, idx) => {
    const li = document.createElement("li");
    li.className = "cat-chip";
    li.innerHTML = `<span class="cat-chip-main">👤 ${esc(tName)}</span><button type="button" class="hw-del-btn" title="Удалить">✕</button>`;
    li.querySelector("button").addEventListener("click", async () => {
      dept.teachers.splice(idx, 1);
      await saveState();
      renderCatalogManager();
    });
    tList.appendChild(li);
  });

  // Дисциплины
  const discs = dept.disciplines || [];
  document.getElementById("catDiscCount").textContent = String(discs.length);
  dList.innerHTML = discs.length === 0
    ? `<li class="hw-empty">Нет дисциплин в этой кафедре</li>`
    : "";

  discs.forEach((disc, idx) => {
    const li = document.createElement("li");
    li.className = "cat-chip";
    li.innerHTML = `
      <span class="cat-chip-main">${renderIosEmoji(disc.emoji || dept.emoji || "📚", 16)}<span>${esc(disc.name)}</span></span>
      <button type="button" class="hw-del-btn" title="Удалить">✕</button>
    `;
    li.querySelector("button").addEventListener("click", async () => {
      dept.disciplines.splice(idx, 1);
      await saveState();
      renderCatalogManager();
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

// ====== СОБЫТИЯ ======
function bindEvents() {
  // Статичные iOS-иконки в шапке и меню
  document.getElementById("appHeaderIcon").innerHTML = renderIosEmoji("📓", 22);
  document.getElementById("menuIconSingle").innerHTML = renderIosEmoji("📝", 16);
  document.getElementById("menuIconBatch").innerHTML = renderIosEmoji("📅", 16);

  // Навигация по неделям
  document.getElementById("prevWeekBtn").addEventListener("click", () => { weekOffset--; renderSchedule(); });
  document.getElementById("nextWeekBtn").addEventListener("click", () => { weekOffset++; renderSchedule(); });
  document.getElementById("todayBtn").addEventListener("click", () => { weekOffset = 0; renderSchedule(); });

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

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#kebabWrap")) closeKebabMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeKebabMenu();
      closeAutocomplete();
    }
  });
  window.addEventListener("resize", closeAutocomplete);

  // Закрытие модалок
  document.getElementById("closeLessonModalBtn").addEventListener("click", () => {
    document.getElementById("lessonModalBackdrop").classList.add("hidden");
    closeAutocomplete();
  });
  document.getElementById("closeAddModalBtn").addEventListener("click", () => {
    document.getElementById("addModalBackdrop").classList.add("hidden");
    closeAutocomplete();
  });
  document.getElementById("lessonModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "lessonModalBackdrop") {
      e.target.classList.add("hidden");
      closeAutocomplete();
    }
  });
  document.getElementById("addModalBackdrop").addEventListener("click", (e) => {
    if (e.target.id === "addModalBackdrop") {
      e.target.classList.add("hidden");
      closeAutocomplete();
    }
  });

  // Посещаемость
  document.querySelectorAll(".att-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!activeLessonId || !activeDateStr) return;
      const key = `${activeLessonId}_${activeDateStr}`;
      if (btn.dataset.status === "none") {
        delete state.attendance[key];
      } else {
        state.attendance[key] = btn.dataset.status;
      }
      await saveState();
      renderLessonModalContent();
      renderSchedule();
    });
  });

  // Домашние задания
  document.getElementById("hwAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const lesson = state.lessons.find((l) => l.id === activeLessonId);
    if (!lesson) return;
    const subj = state.subjects[lesson.subjectId];
    const input = document.getElementById("hwInputText");
    const due = document.getElementById("hwInputDue").value;
    const text = input.value.trim();
    if (!text) return;

    subj.homeworks.push({ id: uid(), text, due, done: false });
    input.value = "";
    document.getElementById("hwInputDue").value = "";
    await saveState();
    renderLessonModalContent();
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
  });

  editDeptSel.addEventListener("change", () => {
    populateTeacherSelect(editTeachSel, editTeachCustom, editDeptSel.value, "");
  });
  editTeachSel.addEventListener("change", () => {
    editTeachCustom.classList.toggle("hidden", editTeachSel.value !== "__custom__");
    if (editTeachSel.value === "__custom__") editTeachCustom.focus();
  });

  document.getElementById("editParity").addEventListener("change", toggleEditSpecificDate);

  document.getElementById("editLessonForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const lesson = state.lessons.find((l) => l.id === activeLessonId);
    if (!lesson) return;
    const subj = state.subjects[lesson.subjectId];

    const newName = editSubjInp.value.trim();
    const deptId = editDeptSel.value;
    const teacher = readTeacherValue(editTeachSel, editTeachCustom);
    const slot = getTimeSlotById(document.getElementById("editTimeSlot").value);

    if (newName) subj.name = newName;
    subj.departmentId = deptId;
    subj.emoji = editSelectedEmoji || "📚";

    lesson.type = document.getElementById("editType").value;
    lesson.room = document.getElementById("editRoom").value.trim();
    lesson.teacher = teacher;
    lesson.parity = document.getElementById("editParity").value;
    lesson.startTime = slot.start;
    lesson.endTime = slot.end;

    if (lesson.parity === "once") {
      const sd = document.getElementById("editSpecificDate").value;
      lesson.specificDate = sd;
      if (sd) {
        const d = new Date(sd + "T12:00:00");
        lesson.dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
      }
    } else {
      lesson.dayOfWeek = Number(document.getElementById("editDay").value);
      lesson.specificDate = "";
    }

    rememberCatalogEntries(deptId, subj.name, subj.emoji, teacher);
    await saveState();
    renderLessonModalContent();
    renderSchedule();
  });

  document.getElementById("deleteLessonBtn").addEventListener("click", async () => {
    if (!activeLessonId) return;
    state.lessons = state.lessons.filter((l) => l.id !== activeLessonId);
    await saveState();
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
    const isOnce = e.target.value === "once";
    document.getElementById("singleDateWrap").classList.toggle("hidden", !isOnce);
    document.getElementById("singleDayWrap").classList.toggle("hidden", isOnce);
  });

  document.getElementById("singleAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const subjName = singleSubjInp.value.trim();
    if (!subjName) return;

    const deptId = singleDeptSel.value;
    const teacher = readTeacherValue(singleTeachSel, singleTeachCustom);
    const diff = Number(document.getElementById("singleDifficulty").value);
    const slot = getTimeSlotById(document.getElementById("singleTimeSlot").value);

    const subj = getOrCreateSubject(subjName, diff, deptId, singleSelectedEmoji);
    if (deptId) subj.departmentId = deptId;

    const parity = document.getElementById("singleParity").value;
    let dayOfWeek = Number(document.getElementById("singleDay").value);
    let specificDate = "";

    if (parity === "once") {
      specificDate = document.getElementById("singleDate").value;
      if (specificDate) {
        const d = new Date(specificDate + "T12:00:00");
        dayOfWeek = d.getDay() === 0 ? 7 : d.getDay();
      }
    }

    state.lessons.push({
      id: uid(),
      subjectId: subj.id,
      dayOfWeek,
      startTime: slot.start,
      endTime: slot.end,
      type: document.getElementById("singleType").value,
      room: document.getElementById("singleRoom").value.trim(),
      teacher,
      parity,
      specificDate
    });

    rememberCatalogEntries(deptId, subj.name, subj.emoji, teacher);
    await saveState();
    e.target.reset();
    document.getElementById("addModalBackdrop").classList.add("hidden");
    renderSchedule();
  });

  // Массовое добавление (Расписание)
  document.getElementById("addBatchRowBtn").addEventListener("click", addBatchRow);

  document.getElementById("saveBatchBtn").addEventListener("click", async () => {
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
        teacher,
        parity,
        specificDate: ""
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
  });

  // Вкладка «Кафедры и преподы РТА»
  document.getElementById("catDeptSelect").addEventListener("change", renderCatalogManager);

  document.getElementById("catAddTeachersBtn").addEventListener("click", async () => {
    const dept = getDepartmentById(document.getElementById("catDeptSelect").value);
    const area = document.getElementById("catBulkTeachers");
    if (!dept || !area.value.trim()) return;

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
    await saveState();
    renderCatalogManager();
  });

  document.getElementById("catAddDiscForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const dept = getDepartmentById(document.getElementById("catDeptSelect").value);
    const nameInp = document.getElementById("catDiscName");
    const emoji = document.getElementById("catDiscEmoji").value;
    const name = nameInp.value.trim();
    if (!dept || !name) return;

    if (!dept.disciplines.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      dept.disciplines.push({ name, emoji });
    }
    nameInp.value = "";
    await saveState();
    renderCatalogManager();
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
    await saveState();
    renderCatalogManager();
    document.getElementById("catDeptSelect").value = newDept.id;
    renderCatalogManager();
  });

  document.getElementById("catDeleteDeptBtn").addEventListener("click", async () => {
    const id = document.getElementById("catDeptSelect").value;
    if (!id) return;
    state.catalog = state.catalog.filter((d) => d.id !== id);
    await saveState();
    renderCatalogManager();
  });
}

(async function init() {
  bindEvents();
  await loadState();
  renderSchedule();
})();