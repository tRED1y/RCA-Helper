// =====================================================================
// ДОПОЛНИТЕЛЬНЫЕ МОДУЛИ ДНЕВНИКА:
// Undo (Ctrl+Z), Контекстное меню (ПКМ), Задачник (Все ДЗ), Поиск (Ctrl+K),
// Статистика семестра, Семестры/Архив, Живой таймер пары, Уведомления,
// Офлайн-кэш iOS-эмодзи, Лимиты пропусков, Замены на дату, Заметки и ссылки.
// =====================================================================

(function () {
  const EMOJI_CACHE_NAME = "skeuo-ios-emoji-v1";
  const undoStack = [];
  let undoToastTimer = null;
  let notesSaveTimer = null;
  let ctxTarget = null; // { lessonId, dateISO }
  const sentNotifications = new Set();

  // ====== 1. UNDO (CTRL+Z + ТОСТ «ВЕРНУТЬ») ======
  function showUndoToast(label) {
    const toast = document.getElementById("undoToast");
    const textEl = document.getElementById("undoToastText");
    if (!toast || !textEl) return;
    textEl.textContent = label || "Действие выполнено";
    toast.classList.remove("hidden");
    clearTimeout(undoToastTimer);
    undoToastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, 4500);
  }

  window.pushUndoSnapshot = function (label) {
    syncActiveSemesterFromState();
    const sem = getActiveSemester();
    if (!sem) return;
    undoStack.push({
      label: label || "Изменение",
      semesterId: sem.id,
      snapshot: JSON.stringify({
        parityFlipped: sem.parityFlipped,
        startDate: sem.startDate,
        endDate: sem.endDate || "",
        subjects: sem.subjects,
        lessons: sem.lessons,
        attendance: sem.attendance,
        overrides: sem.overrides
      })
    });
    if (undoStack.length > 20) undoStack.shift();
    showUndoToast(label);
  };

  async function performUndo() {
    if (undoStack.length === 0) return;
    const entry = undoStack.pop();
    const sem = state.semesters.find((s) => s.id === entry.semesterId) || getActiveSemester();
    if (!sem) return;

    try {
      const restored = JSON.parse(entry.snapshot);
      sem.parityFlipped = Boolean(restored.parityFlipped);
      sem.startDate = restored.startDate || "";
      sem.endDate = restored.endDate || "";
      sem.subjects = restored.subjects || {};
      sem.lessons = restored.lessons || [];
      sem.attendance = restored.attendance || {};
      sem.overrides = restored.overrides || {};

      if (state.activeSemesterId !== sem.id) {
        state.activeSemesterId = sem.id;
      }
      bindActiveSemesterToState();
      migrateSubjects();
      await saveState();

      document.getElementById("undoToast")?.classList.add("hidden");
      if (typeof window.renderSemesterSettingsUI === "function") window.renderSemesterSettingsUI();
      if (window.AcademicCalendar && typeof window.AcademicCalendar.updateProfileSummaryBadges === "function") {
        window.AcademicCalendar.updateProfileSummaryBadges();
      }
      renderSchedule({ animate: false });
      if (!document.getElementById("lessonModalBackdrop").classList.contains("hidden")) {
        if (state.lessons.some((l) => l.id === activeLessonId)) {
          renderLessonModalContent({ animateSliders: false });
        } else {
          document.getElementById("lessonModalBackdrop").classList.add("hidden");
        }
      }
      if (!document.getElementById("tasksModalBackdrop").classList.contains("hidden")) {
        renderTasksModal();
      }
      showViewToast(`Отменено: ${entry.label}`);
    } catch (err) {
      console.error("Ошибка отмены:", err);
    }
  }

  // ====== 2. РАЗОВЫЕ ИЗМЕНЕНИЯ НА ДАТУ, ЛИМИТЫ ПРОПУСКОВ, ЗАМЕТКИ И ССЫЛКИ ======
  async function toggleCancelForDate(lessonId, dateISO) {
    if (!lessonId || !dateISO) return;
    const key = `${lessonId}_${dateISO}`;
    const existing = state.overrides[key] || {};
    const willCancel = !existing.cancelled;

    if (willCancel) {
      window.pushUndoSnapshot("Пара отменена на выбранную дату");
    }

    const updated = { ...existing, cancelled: willCancel };
    if (!updated.cancelled && !updated.room) {
      delete state.overrides[key];
    } else {
      state.overrides[key] = updated;
    }

    await saveState();
    if (!document.getElementById("lessonModalBackdrop").classList.contains("hidden") && activeLessonId === lessonId) {
      renderLessonModalContent({ animateSliders: false });
    }
    renderSchedule({ animate: false });
  }

  async function saveRoomOverrideForActive() {
    if (!activeLessonId || !activeDateStr) return;
    const key = `${activeLessonId}_${activeDateStr}`;
    const val = document.getElementById("modalOverrideRoomInput").value.trim();
    const existing = state.overrides[key] || {};
    const updated = { ...existing, room: val };
    if (!updated.cancelled && !updated.room) {
      delete state.overrides[key];
    } else {
      state.overrides[key] = updated;
    }
    await saveState();
    renderLessonModalContent({ animateSliders: false });
    renderSchedule({ animate: false });
    showViewToast(val ? `Замена аудитории на ${val}` : "Замена аудитории сброшена");
  }

  // ====== 3. СЕМЕСТРЫ И АРХИВ ======
  window.renderSemesterSettingsUI = function () {
    const sel = document.getElementById("semesterSelect");
    const showArch = document.getElementById("showArchivedSemesters")?.checked;
    const activeSem = getActiveSemester();
    if (!sel || !activeSem) return;

    const visibleSems = state.semesters.filter((s) => showArch || !s.archived || s.id === activeSem.id);
    sel.innerHTML = visibleSems
      .map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.archived ? " (архив)" : ""}</option>`)
      .join("");
    sel.value = activeSem.id;

    const startInp = document.getElementById("semesterStartDateInput");
    if (startInp) startInp.value = activeSem.startDate || "";

    const endInp = document.getElementById("semesterEndDateInput");
    if (endInp) endInp.value = activeSem.endDate || "";

    const batchStartInp = document.getElementById("batchSemesterStart");
    if (batchStartInp) batchStartInp.value = activeSem.startDate || "";

    const batchEndInp = document.getElementById("batchSemesterEnd");
    if (batchEndInp) batchEndInp.value = activeSem.endDate || "";

    const courseSel = document.getElementById("semesterCourseSelect");
    if (courseSel) courseSel.value = String(Number(activeSem.course) || 3);

    const termSel = document.getElementById("semesterTermSelect");
    if (termSel) termSel.value = inferSemesterTerm(activeSem);

    const archBtn = document.getElementById("archiveSemesterBtn");
    if (archBtn) {
      archBtn.textContent = activeSem.archived ? "Из архива" : "В архив";
    }
  };

  // ====== 4. ОБЩИЙ ЗАДАЧНИК (ВСЕ ДЗ) ======
  function openTasksModal() {
    closeKebabMenu();
    renderTasksModal();
    document.getElementById("tasksModalBackdrop").classList.remove("hidden");
  }

  function closeTasksModal() {
    document.getElementById("tasksModalBackdrop").classList.add("hidden");
  }

  function renderTasksModal() {
    const typeFilter = document.getElementById("tasksFilterType").value;
    const subjSel = document.getElementById("tasksFilterSubject");
    const prevSubjVal = subjSel.value || "all";
    const showDone = document.getElementById("tasksShowDoneToggle").checked;
    const todayISO = formatISO(new Date());

    // Заполняем фильтр предметов
    const subjectsList = Object.values(state.subjects).sort((a, b) => a.name.localeCompare(b.name, "ru"));
    subjSel.innerHTML =
      `<option value="all">Все предметы</option>` +
      subjectsList.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
    if (prevSubjVal === "all" || state.subjects[prevSubjVal]) {
      subjSel.value = prevSubjVal;
    }
    const subjFilter = subjSel.value;

    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowISO = formatISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    const weekEndISO = formatISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));

    const groups = {
      overdue: { title: "Просрочено", cls: "grp-overdue", items: [] },
      soon: { title: "Сегодня и завтра", cls: "grp-soon", items: [] },
      week: { title: "На ближайшие 7 дней", cls: "grp-week", items: [] },
      repeat: { title: "Задано на каждую пару", cls: "grp-repeat", items: [] },
      later: { title: "Позже / Без дедлайна", cls: "grp-later", items: [] }
    };

    let totalOpen = 0;
    // Помощник: находит ближайшую реальную дату проведения пары (сначала сегодня/вперёд, затем назад)
    const findNearestDateForLesson = (lesson) => {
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

    const resolveEffectiveHwDate = (subjId, lType) => {
      const l =
        state.lessons.find((x) => x.subjectId === subjId && normalizeLessonType(x.type) === lType) ||
        state.lessons.find((x) => x.subjectId === subjId);
      return findNearestDateForLesson(l);
    };

    let totalAll = 0;

    for (const subj of subjectsList) {
      if (subjFilter !== "all" && subj.id !== subjFilter) continue;
      for (const hw of subj.homeworks || []) {
        const lType = normalizeLessonType(hw.lessonType);
        if (typeFilter !== "all" && lType !== typeFilter) continue;

        const hwDateISO = hw.repeatEvery ? resolveEffectiveHwDate(subj.id, lType) : todayISO;
        const isDone = isHwDoneOnDate(hw, hwDateISO);
        totalAll++;
        if (!isDone) totalOpen++;
        if (isDone && !showDone) continue;

        const item = { subj, hw, lType, isDone, hwDateISO };
        if (hw.repeatEvery) {
          groups.repeat.items.push(item);
        } else if (hw.due) {
          const dueMid = new Date(hw.due + "T00:00:00");
          if (dueMid < todayMid && !isDone) groups.overdue.items.push(item);
          else if (hw.due >= todayISO && hw.due <= tomorrowISO) groups.soon.items.push(item);
          else if (hw.due > tomorrowISO && hw.due <= weekEndISO) groups.week.items.push(item);
          else groups.later.items.push(item);
        } else {
          groups.later.items.push(item);
        }
      }
    }

    const summaryEl = document.getElementById("tasksModalSummary");
    if (summaryEl) {
      summaryEl.textContent = `Активных: ${totalOpen} • Всего в семестре: ${totalAll}`;
    }

    const container = document.getElementById("tasksGroupsContainer");
    container.innerHTML = "";

    const ordered = [groups.overdue, groups.soon, groups.week, groups.repeat, groups.later].filter(
      (g) => g.items.length > 0
    );

    if (ordered.length === 0) {
      container.innerHTML = `<div class="empty-day">Нет домашних заданий по выбранному фильтру — красота!</div>`;
      return;
    }

    for (const grp of ordered) {
      const box = document.createElement("section");
      box.className = "tasks-group";
      box.innerHTML = `
        <div class="tasks-group-head ${grp.cls}">
          <span>${grp.title}</span>
          <span>${grp.items.length}</span>
        </div>
        <ul class="tasks-group-list"></ul>
      `;
      const ul = box.querySelector(".tasks-group-list");

      for (const { subj, hw, lType, isDone, hwDateISO } of grp.items) {
        const li = document.createElement("li");
        li.className = "task-row" + (isDone ? " done" : "");
        li.innerHTML = `
          <div class="task-row-main">
            <input type="checkbox" ${isDone ? "checked" : ""} />
            <div class="task-row-info">
              <span class="task-row-text">${esc(hw.text)}</span>
              <div class="task-row-meta">
                ${renderIosEmoji(subj.emoji || "📚", 14)}
                <button type="button" class="task-subject-jump">${esc(subj.name)}</button>
                <span class="type-pill ${typeClass(lType)}">${esc(lType)}</span>
                ${hw.repeatEvery ? `<span class="hw-repeat-badge">${REPEAT_ICON_SVG} На каждую пару</span>` : ""}
                ${hw.due ? `<span class="hw-due">до ${esc(hw.due.split("-").reverse().join("."))}</span>` : ""}
              </div>
            </div>
          </div>
          <button type="button" class="hw-del-btn" title="Удалить ДЗ">✕</button>
        `;

        li.querySelector('input[type="checkbox"]').addEventListener("change", async (e) => {
          setHwDoneOnDate(hw, hwDateISO, e.target.checked);
          if (e.target.checked) spawnConfettiFromElement(e.target);
          await saveState();
          renderTasksModal();
          renderSchedule({ animate: false });
        });

        li.querySelector(".task-subject-jump").addEventListener("click", () => {
          const matchingLesson =
            state.lessons.find((l) => l.subjectId === subj.id && normalizeLessonType(l.type) === lType) ||
            state.lessons.find((l) => l.subjectId === subj.id);
          if (matchingLesson) {
            closeTasksModal();
            openLessonModal(matchingLesson.id, findNearestDateForLesson(matchingLesson));
          }
        });

        li.querySelector(".hw-del-btn").addEventListener("click", async () => {
          window.pushUndoSnapshot("Удалено домашнее задание");
          subj.homeworks = subj.homeworks.filter((x) => x.id !== hw.id);
          await saveState();
          renderTasksModal();
          renderSchedule({ animate: false });
        });

        ul.appendChild(li);
      }

      container.appendChild(box);
    }
  }

  // ====== 5. ПОИСК ПО ВСЕМУ ДНЕВНИКУ (CTRL+K / CTRL+F) ======
  function openSearchModal() {
    closeKebabMenu();
    document.getElementById("licenseModalBackdrop")?.classList.add("hidden");
    document.getElementById("infoModalBackdrop")?.classList.add("hidden");
    const backdrop = document.getElementById("searchModalBackdrop");
    const inp = document.getElementById("globalSearchInput");
    backdrop.classList.remove("hidden");
    inp.value = "";
    renderSearchResults("");
    setTimeout(() => inp.focus(), 20);
  }

  function closeSearchModal() {
    document.getElementById("searchModalBackdrop").classList.add("hidden");
  }

  function renderSearchResults(rawQuery) {
    const container = document.getElementById("globalSearchResults");
    const q = (rawQuery || "").trim().toLowerCase();
    container.innerHTML = "";

    const todayISO = formatISO(new Date());

    // 1. Пары и предметы
    const lessonHits = [];
    for (const lesson of state.lessons) {
      const subj = state.subjects[lesson.subjectId];
      if (!subj) continue;
      const dept = getDepartmentById(subj.departmentId);
      const haystack = [
        subj.name,
        lesson.teacher,
        lesson.room,
        lesson.type,
        dept?.name || "",
        subj.notes || ""
      ]
        .join(" ")
        .toLowerCase();

      if (!q || haystack.includes(q)) {
        lessonHits.push({ lesson, subj, dept });
      }
    }

    // 2. Домашние задания
    const hwHits = [];
    if (q) {
      for (const subj of Object.values(state.subjects)) {
        for (const hw of subj.homeworks || []) {
          if ((hw.text || "").toLowerCase().includes(q)) {
            hwHits.push({ subj, hw });
          }
        }
      }
    }

    // 3. Преподаватели и кафедры из справочника
    const catHits = [];
    if (q) {
      for (const dept of state.catalog || []) {
        for (const t of dept.teachers || []) {
          if (t.toLowerCase().includes(q)) {
            catHits.push({ type: "Преподаватель", name: t, sub: dept.name, deptId: dept.id });
          }
        }
        if (dept.name.toLowerCase().includes(q)) {
          catHits.push({ type: "Кафедра", name: dept.name, sub: `Преподов: ${(dept.teachers || []).length}`, deptId: dept.id });
        }
      }
    }

    if (lessonHits.length === 0 && hwHits.length === 0 && catHits.length === 0) {
      container.innerHTML = `<div class="empty-day">Ничего не найдено по запросу «${esc(rawQuery)}»</div>`;
      return;
    }

    if (lessonHits.length > 0) {
      const title = document.createElement("div");
      title.className = "search-section-title";
      title.textContent = q ? `Пары (${lessonHits.length})` : `Ближайшие и все пары (${lessonHits.length})`;
      container.appendChild(title);

      lessonHits.slice(0, 12).forEach(({ lesson, subj }) => {
        const dayName = ALL_WEEKDAYS.find((d) => d.num === Number(lesson.dayOfWeek))?.short || "";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-hit-item";
        btn.innerHTML = `
          <div class="search-hit-left">
            ${renderIosEmoji(subj.emoji || "📚", 18)}
            <div>
              <div class="search-hit-title">${esc(subj.name)}</div>
              <div class="search-hit-sub">${esc(dayName)} • ${esc(lesson.startTime)}–${esc(lesson.endTime)}${lesson.room ? " • ауд. " + esc(lesson.room) : ""}${lesson.teacher ? " • " + esc(lesson.teacher) : ""}</div>
            </div>
          </div>
          <span class="type-pill ${typeClass(lesson.type)}">${esc(lesson.type)}</span>
        `;
        btn.addEventListener("click", () => {
          closeSearchModal();
          const targetDate = typeof window.findNearestOccurrenceDate === "function"
            ? window.findNearestOccurrenceDate(lesson)
            : (lesson.specificDate || todayISO);
          openLessonModal(lesson.id, targetDate);
        });
        container.appendChild(btn);
      });
    }

    if (hwHits.length > 0) {
      const title = document.createElement("div");
      title.className = "search-section-title";
      title.textContent = `Домашние задания (${hwHits.length})`;
      container.appendChild(title);

      hwHits.slice(0, 8).forEach(({ subj, hw }) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-hit-item";
        btn.innerHTML = `
          <div class="search-hit-left">
            ${renderIosEmoji(subj.emoji || "📚", 16)}
            <div>
              <div class="search-hit-title">${esc(hw.text)}</div>
              <div class="search-hit-sub">${esc(subj.name)} (${esc(normalizeLessonType(hw.lessonType))})</div>
            </div>
          </div>
          ${hw.due ? `<span class="hw-due">до ${esc(hw.due.split("-").reverse().join("."))}</span>` : ""}
        `;
        btn.addEventListener("click", () => {
          closeSearchModal();
          const l =
            state.lessons.find((x) => x.subjectId === subj.id && normalizeLessonType(x.type) === normalizeLessonType(hw.lessonType)) ||
            state.lessons.find((x) => x.subjectId === subj.id);
          if (l) {
            const targetDate = typeof window.findNearestOccurrenceDate === "function"
              ? window.findNearestOccurrenceDate(l)
              : todayISO;
            openLessonModal(l.id, targetDate);
          }
        });
        container.appendChild(btn);
      });
    }

    if (catHits.length > 0) {
      const title = document.createElement("div");
      title.className = "search-section-title";
      title.textContent = `Справочник РТА (${catHits.length})`;
      container.appendChild(title);

      catHits.slice(0, 8).forEach((hit) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "search-hit-item";
        btn.innerHTML = `
          <div class="search-hit-left">
            <div>
              <div class="search-hit-title">${esc(hit.name)}</div>
              <div class="search-hit-sub">${esc(hit.type)} • ${esc(hit.sub)}</div>
            </div>
          </div>
        `;
        btn.addEventListener("click", () => {
          closeSearchModal();
          openAddModal("catalog");
          const deptSel = document.getElementById("catDeptSelect");
          if (deptSel && hit.deptId) {
            deptSel.value = hit.deptId;
            renderCatalogManager();
          }
        });
        container.appendChild(btn);
      });
    }
  }

  // ====== 6. СТАТИСТИКА И АНАЛИТИКА СЕМЕСТРА ======
  function openStatsModal() {
    closeKebabMenu();
    renderStatsModal();
    document.getElementById("statsModalBackdrop").classList.remove("hidden");
  }

  function closeStatsModal() {
    document.getElementById("statsModalBackdrop").classList.add("hidden");
  }

  function renderStatsModal() {
    const body = document.getElementById("statsModalBody");
    const activeSem = getActiveSemester();
    document.getElementById("statsModalSubtitle").textContent =
      activeSem ? formatSemesterBadgeText(activeSem) : "Посещаемость, пропуски и нагрузка";

    const today = new Date();
    const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const todayISO = formatISO(todayMid);
    const nowMins = today.getHours() * 60 + today.getMinutes();

    // Конец расчётного окна — не позже сегодняшнего дня и не позже конца семестра
    let scanEnd = todayMid;
    if (state.semesterEndDate && /^\d{4}-\d{2}-\d{2}$/.test(state.semesterEndDate)) {
      const semEnd = new Date(state.semesterEndDate + "T00:00:00");
      if (!Number.isNaN(semEnd.getTime()) && semEnd < scanEnd) {
        scanEnd = semEnd;
      }
    }

    // Начало расчётного периода (якорим minScan к scanEnd, чтобы архивные семестры тоже считались!)
    let scanStart = new Date(scanEnd.getFullYear(), scanEnd.getMonth(), scanEnd.getDate() - 30);
    if (state.semesterStartDate && /^\d{4}-\d{2}-\d{2}$/.test(state.semesterStartDate)) {
      const semStart = new Date(state.semesterStartDate + "T00:00:00");
      if (!Number.isNaN(semStart.getTime()) && semStart <= scanEnd) {
        scanStart = semStart;
      }
    }
    const minScan = new Date(scanEnd.getFullYear(), scanEnd.getMonth(), scanEnd.getDate() - 240);
    if (scanStart < minScan) scanStart = minScan;

    let totalPresent = 0;
    let totalAbsent = 0;
    let totalSick = 0;
    const byMonth = {};
    const subjCounters = {};
    const countedKeys = new Set();

    const addRecord = (subjId, ym, status) => {
      if (!byMonth[ym]) byMonth[ym] = { present: 0, absent: 0, sick: 0 };
      if (subjId && !subjCounters[subjId]) subjCounters[subjId] = { p: 0, a: 0, s: 0 };
      if (status === "absent") {
        totalAbsent++;
        byMonth[ym].absent++;
        if (subjId) subjCounters[subjId].a++;
      } else if (status === "sick") {
        totalSick++;
        byMonth[ym].sick++;
        if (subjId) subjCounters[subjId].s++;
      } else {
        totalPresent++;
        byMonth[ym].present++;
        if (subjId) subjCounters[subjId].p++;
      }
    };

    // Прошедшие и уже начавшиеся сегодняшние пары: без метки болел/прогулял = посещённая
    const cursor = new Date(scanStart);
    while (cursor <= scanEnd) {
      const dISO = formatISO(cursor);
      const ym = dISO.slice(0, 7);
      const dayLessons = getLessonsForDate(cursor);
      for (const l of dayLessons) {
        const key = `${l.id}_${dISO}`;
        if (getLessonOverride(l.id, dISO)?.cancelled) {
          countedKeys.add(key);
          continue;
        }
        const raw = state.attendance?.[key];
        // Сегодняшние ещё не начавшиеся пары без явной отметки не считаем посещёнными заранее
        if (dISO === todayISO && !raw && timeStrToMins(l.startTime) > nowMins) {
          countedKeys.add(key);
          continue;
        }
        countedKeys.add(key);
        const status = raw === "absent" || raw === "sick" ? raw : "present";
        addRecord(l.subjectId, ym, status);
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    // Учитываем явные отметки вне просканированного окна (исключая удалённые и отменённые пары)
    const lessonToSubj = new Map(state.lessons.map((l) => [l.id, l.subjectId]));
    for (const [key, val] of Object.entries(state.attendance || {})) {
      if (countedKeys.has(key)) continue;
      if (val !== "present" && val !== "absent" && val !== "sick") continue;
      const lId = getAttendanceLessonIdFromKey(key);
      if (!lessonToSubj.has(lId)) continue;
      const dateISO = getAttendanceDateFromKey(key);
      if (dateISO && getLessonOverride(lId, dateISO)?.cancelled) continue;
      const ym = dateISO.slice(0, 7) || "Без даты";
      const subjId = lessonToSubj.get(lId) || "";
      addRecord(subjId, ym, val);
    }

    const totalMarked = totalPresent + totalAbsent + totalSick;
    const attPct = totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 100;

    let hwDone = 0;
    let hwTotal = 0;
    for (const subj of Object.values(state.subjects)) {
      for (const hw of subj.homeworks || []) {
        hwTotal++;
        if (isHwDoneOnDate(hw, todayISO)) hwDone++;
      }
    }

    // Статистика по предметам
    const subjectStats = Object.values(state.subjects).map((subj) => {
      const c = subjCounters[subj.id] || { p: 0, a: 0, s: 0 };
      const tot = c.p + c.a + c.s;
      const pct = tot > 0 ? Math.round((c.p / tot) * 100) : 100;
      const absInfo = getSubjectAbsenceInfo(subj.id);
      return { subj, p: c.p, a: c.a, s: c.s, tot, pct, limit: Number(subj.absenceLimit) || 0, absInfo };
    }).sort((x, y) => y.a - x.a || x.pct - y.pct);

    // Загруженность дней недели (Пн–Сб)
    const dayCounts = DAYS.map((d) => ({
      name: d.name,
      short: d.short,
      count: state.lessons.filter((l) => l.parity !== "once" && l.parity !== "dates" && Number(l.dayOfWeek) === d.num).length
    }));
    const maxDayCount = Math.max(1, ...dayCounts.map((d) => d.count));

    // Пропуски по месяцам (только месяцы, где были прогулы или болезни)
    const monthKeys = Object.keys(byMonth)
      .filter((k) => byMonth[k].absent > 0 || byMonth[k].sick > 0)
      .sort();
    const maxMonthMiss = Math.max(1, ...monthKeys.map((k) => (byMonth[k].absent + byMonth[k].sick) * 2));

    const subjRowsHtml = subjectStats.length === 0
      ? `<div class="hw-empty">Предметов пока нет</div>`
      : subjectStats.map((st) => {
          const limTxt = st.limit > 0 ? ` • лимит ${st.a}/${st.limit}` : "";
          const sickTxt = st.s > 0 ? `, болел: ${st.s * 2} ч` : "";
          const isZeroAbsent = st.tot > 0 && st.pct === 0 && st.a > 0;
          const fillStateCls =
            isZeroAbsent
              ? " is-absent is-zero-mark"
              : st.absInfo.level === "danger"
                ? " is-absent"
                : st.absInfo.level === "warn"
                  ? " is-sick"
                  : "";
          const pctHtml = st.tot > 0
            ? (isZeroAbsent ? `<strong class="stats-pct-zero">0%</strong>` : `${st.pct}%`)
            : "—";
          const fillStyle = isZeroAbsent
            ? `width: 8px;`
            : `width: ${st.tot > 0 ? st.pct : 0}%;`;
          return `
            <div class="stats-bar-row">
              <div class="stats-bar-meta">
                <span class="stats-bar-name" title="${esc(st.subj.name)}">${renderIosEmoji(st.subj.emoji || "📚", 14)} <strong>${esc(st.subj.name)}</strong></span>
                <span class="stats-bar-val">${pctHtml} (прогул: ${st.a * 2} ч${sickTxt}${limTxt})</span>
              </div>
              <div class="stats-bar-track">
                <div class="stats-bar-fill${fillStateCls}" style="${fillStyle}"></div>
              </div>
            </div>
          `;
        }).join("");

    const dayRowsHtml = dayCounts.map((d) => `
      <div class="stats-bar-row">
        <div class="stats-bar-meta">
          <span class="stats-bar-name"><strong>${d.name}</strong></span>
          <span class="stats-bar-val">${formatPairsRu(d.count)}</span>
        </div>
        <div class="stats-bar-track">
          <div class="stats-bar-fill" style="width:${Math.round((d.count / maxDayCount) * 100)}%"></div>
        </div>
      </div>
    `).join("");

    // Самые сложные предметы (для баланса правой колонки)
    const hardestSubjects = Object.values(state.subjects)
      .slice()
      .sort((a, b) => (Number(b.difficulty) || 1) - (Number(a.difficulty) || 1) || a.name.localeCompare(b.name, "ru"))
      .slice(0, 5);

    const hardestRowsHtml = hardestSubjects.length === 0
      ? `<div class="hw-empty">Предметов пока нет</div>`
      : hardestSubjects.map((subj) => {
          const diff = Math.max(1, Math.min(5, Number(subj.difficulty) || 1));
          const segmentsHtml = [1, 2, 3, 4, 5]
            .map((step) => `<span class="stats-diff-seg${step <= diff ? " is-filled" : ""}"></span>`)
            .join("");
          return `
            <div class="stats-bar-row">
              <div class="stats-bar-meta">
                <span class="stats-bar-name" title="${esc(subj.name)}">${renderIosEmoji(subj.emoji || "📚", 14)} <strong>${esc(subj.name)}</strong></span>
                <span class="stats-bar-val stats-diff-val">${"★".repeat(diff)} ${esc(DIFFICULTY_LABELS[diff] || "")}</span>
              </div>
              <div class="stats-diff-segments" aria-label="Сложность ${diff} из 5">
                ${segmentsHtml}
              </div>
            </div>
          `;
        }).join("");

    // Ближайшие дедлайны ДЗ (до 4 штук)
    const upcomingHws = [];
    for (const subj of Object.values(state.subjects)) {
      for (const hw of subj.homeworks || []) {
        if (isHwDoneOnDate(hw, todayISO)) continue;
        upcomingHws.push({ subj, hw });
      }
    }
    upcomingHws.sort((a, b) => {
      const da = a.hw.due || "9999-99-99";
      const db = b.hw.due || "9999-99-99";
      return da.localeCompare(db);
    });
    const upcomingRowsHtml = upcomingHws.slice(0, 4).map(({ subj, hw }) => {
      const dueTxt = hw.due ? `до ${hw.due.split("-").reverse().slice(0, 2).join(".")}` : "без срока";
      const isOverdue = Boolean(hw.due && hw.due < todayISO);
      return `
        <div class="stats-deadline-row">
          <span class="stats-bar-name" title="${esc(subj.name)}: ${esc(hw.text)}">${renderIosEmoji(subj.emoji || "📚", 13)} <strong>${esc(subj.name)}</strong> — ${esc(hw.text)}</span>
          <span class="stats-bar-val${isOverdue ? " stats-pct-zero" : ""}">${esc(dueTxt)}</span>
        </div>
      `;
    }).join("");

    // Итоговые пропуски за семестр (сентябрь–январь для осени, февраль–июнь для весны)
    const semTerm = activeSem && typeof inferSemesterTerm === "function"
      ? inferSemesterTerm(activeSem)
      : (today.getMonth() >= 7 ? "autumn" : "spring");
    let semYear = today.getFullYear();
    if (state.semesterStartDate && /^\d{4}/.test(state.semesterStartDate)) {
      semYear = Number(state.semesterStartDate.slice(0, 4));
    } else if (activeSem?.name) {
      const ymMatch = activeSem.name.match(/\b(20\d{2})\b/);
      if (ymMatch) semYear = Number(ymMatch[1]);
    }
    const semMonthKeys = semTerm === "spring"
      ? [`${semYear}-02`, `${semYear}-03`, `${semYear}-04`, `${semYear}-05`, `${semYear}-06`]
      : [`${semYear}-09`, `${semYear}-10`, `${semYear}-11`, `${semYear}-12`, `${semYear + 1}-01`];
    const hasJanRecords = Boolean(byMonth[`${semYear + 1}-01`]);
    const semPeriodTitle = semTerm === "spring"
      ? `февраль — июнь ${semYear} г.`
      : (hasJanRecords ? `сентябрь ${semYear} — январь ${semYear + 1} г.` : `сентябрь — декабрь ${semYear} г.`);

    let semAbsent = 0;
    let semSick = 0;
    for (const ymKey of semMonthKeys) {
      const m = byMonth[ymKey];
      if (m) {
        semAbsent += m.absent;
        semSick += m.sick;
      }
    }
    const semAbsH = semAbsent * 2;
    const semSickH = semSick * 2;
    const semMissTotalH = semAbsH + semSickH;
    const semSummaryHtml = `
      <div class="stats-bar-row stats-sem-total-row">
        <div class="stats-bar-meta">
          <span><strong>За семестр (${esc(semPeriodTitle)})</strong></span>
          <span>Прогулял: ${semAbsH} ч • Болел: ${semSickH} ч (всего ${semMissTotalH} ч)</span>
        </div>
        <div class="stats-bar-track">
          ${semMissTotalH > 0 ? `
            <div class="stats-bar-stack" style="width:100%">
              ${semAbsH > 0 ? `<div class="stats-bar-fill is-absent" style="flex:${semAbsH} 0 0%"></div>` : ""}
              ${semSickH > 0 ? `<div class="stats-bar-fill is-sick" style="flex:${semSickH} 0 0%"></div>` : ""}
            </div>
          ` : ""}
        </div>
      </div>
    `;

    const monthRowsHtml = (monthKeys.length === 0
      ? `<div class="hw-empty">Отметок посещаемости пока нет</div>`
      : monthKeys.map((ym) => {
          const m = byMonth[ym];
          const absH = m.absent * 2;
          const sickH = m.sick * 2;
          const totalH = absH + sickH;
          const totalPct = Math.round((totalH / maxMonthMiss) * 100);
          const label = /^\d{4}-\d{2}$/.test(ym)
            ? new Date(ym + "-01T12:00:00").toLocaleDateString("ru-RU", { month: "long", year: "numeric" })
            : ym;
          return `
            <div class="stats-bar-row">
              <div class="stats-bar-meta">
                <span><strong>${esc(label.charAt(0).toUpperCase() + label.slice(1))}</strong></span>
                <span>Прогулял: ${absH} ч • Болел: ${sickH} ч</span>
              </div>
              <div class="stats-bar-track">
                <div class="stats-bar-stack" style="width:${totalPct}%">
                  ${absH > 0 ? `<div class="stats-bar-fill is-absent" style="flex:${absH} 0 0%"></div>` : ""}
                  ${sickH > 0 ? `<div class="stats-bar-fill is-sick" style="flex:${sickH} 0 0%"></div>` : ""}
                </div>
              </div>
            </div>
          `;
        }).join("")) + semSummaryHtml;

    body.innerHTML = `
      <div class="stats-kpi-grid">
        <div class="stats-kpi-card">
          <span class="stats-kpi-val">${state.lessons.length}</span>
          <span class="stats-kpi-label">Пар в расписании</span>
        </div>
        <div class="stats-kpi-card">
          <span class="stats-kpi-val">${attPct}%</span>
          <span class="stats-kpi-label">Посещаемость (${totalPresent} из ${totalMarked})</span>
        </div>
        <div class="stats-kpi-card">
          <span class="stats-kpi-val">${hwDone} / ${hwTotal}</span>
          <span class="stats-kpi-label">Выполнено ДЗ</span>
        </div>
        <div class="stats-kpi-card">
          <span class="stats-kpi-val">${totalAbsent * 2} ч / ${totalSick * 2} ч</span>
          <span class="stats-kpi-label">Прогулы / Болезнь (семестр)</span>
        </div>
      </div>

      <div class="stats-two-col">
        <section class="inset-panel">
          <div class="panel-label mb-6">Посещаемость по предметам</div>
          <div class="stats-bar-list">${subjRowsHtml}</div>
        </section>

        <div class="stats-right-col">
          <section class="inset-panel">
            <div class="panel-label mb-6">Загруженность дней недели</div>
            <div class="stats-bar-list">${dayRowsHtml}</div>
          </section>

          <section class="inset-panel">
            <div class="panel-label mb-6">Сложность предметов</div>
            <div class="stats-bar-list">${hardestRowsHtml}</div>
          </section>

          ${upcomingHws.length > 0 ? `
            <section class="inset-panel">
              <div class="panel-label mb-6">Актуальные ДЗ</div>
              <div class="stats-deadline-list">${upcomingRowsHtml}</div>
            </section>
          ` : ""}
        </div>
      </div>

      <section class="inset-panel">
        <div class="panel-label mb-6">Пропуски по месяцам (красный — прогулы, жёлтый — болезнь)</div>
        <div class="stats-bar-list">${monthRowsHtml}</div>
      </section>
    `;
  }

  // ====== 7. КОНТЕКСТНОЕ МЕНЮ КАРТОЧКИ ПАРЫ (ПКМ) ======
  function closeLessonContextMenu() {
    const menu = document.getElementById("lessonContextMenu");
    if (menu) menu.classList.add("hidden");
    ctxTarget = null;
  }

  window.openLessonContextMenu = function (e, lessonId, dateISO) {
    closeKebabMenu();
    ctxTarget = { lessonId, dateISO };
    const menu = document.getElementById("lessonContextMenu");
    if (!menu) return;

    const ov = getLessonOverride(lessonId, dateISO);
    const cancelBtn = document.getElementById("ctxCancelBtn");
    if (cancelBtn) {
      cancelBtn.textContent = ov?.cancelled ? "↩ Вернуть пару на эту дату" : "🚫 Отменить на эту дату";
    }

    menu.classList.remove("hidden");
    const zoom = (state.settings?.uiScale || 100) / 100;
    const x = e.clientX / zoom;
    const y = e.clientY / zoom;
    const vw = window.innerWidth / zoom;
    const vh = window.innerHeight / zoom;
    const mw = menu.offsetWidth || 210;
    const mh = menu.offsetHeight || 270;

    menu.style.left = `${Math.max(8, Math.min(x, vw - mw - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, vh - mh - 8))}px`;
  };

  async function handleContextAction(action) {
    if (!ctxTarget) return;
    const { lessonId, dateISO } = ctxTarget;
    closeLessonContextMenu();

    if (action === "present" || action === "absent" || action === "sick" || action === "none") {
      const key = `${lessonId}_${dateISO}`;
      if (action === "none") delete state.attendance[key];
      else state.attendance[key] = action;
      await saveState();
      renderSchedule({ animate: false });
      return;
    }

    if (action === "toggle-cancel") {
      await toggleCancelForDate(lessonId, dateISO);
      return;
    }

    if (action === "edit") {
      activeLessonId = lessonId;
      activeDateStr = dateISO;
      openLessonEditModal();
      return;
    }

    if (action === "duplicate") {
      const orig = state.lessons.find((l) => l.id === lessonId);
      if (!orig) return;
      const d = new Date(dateISO + "T12:00:00");
      const existing = getLessonsForDate(d);
      const usedSlots = new Set(existing.map((l) => findTimeSlotIdByTimes(l.startTime, l.endTime)));
      const curSlot = findTimeSlotIdByTimes(orig.startTime, orig.endTime);
      const nextSlot = TIME_SLOTS.find((s) => s.id > curSlot && !usedSlots.has(s.id)) || TIME_SLOTS.find((s) => !usedSlots.has(s.id)) || getTimeSlotById(curSlot);

      const clone = {
        ...JSON.parse(JSON.stringify(orig)),
        id: uid(),
        startTime: nextSlot.start,
        endTime: nextSlot.end
      };
      state.lessons.push(clone);
      await saveState();
      renderSchedule({ animate: false });
      showViewToast(`Пара продублирована на ${nextSlot.start}–${nextSlot.end}`);
      return;
    }

    if (action === "delete") {
      const orig = state.lessons.find((l) => l.id === lessonId);
      const subjName = orig ? (state.subjects[orig.subjectId]?.name || "пара") : "пара";
      window.pushUndoSnapshot(`Удалена пара «${subjName}»`);
      state.lessons = state.lessons.filter((l) => l.id !== lessonId);
      const prefix = `${lessonId}_`;
      for (const k of Object.keys(state.attendance || {})) {
        if (k.startsWith(prefix)) delete state.attendance[k];
      }
      for (const k of Object.keys(state.overrides || {})) {
        if (k.startsWith(prefix)) delete state.overrides[k];
      }
      if (activeLessonId === lessonId) activeLessonId = null;
      await saveState();
      renderSchedule({ animate: false });
    }
  }

  // ====== 8. ЖИВОЙ ТАЙМЕР ТЕКУЩЕЙ / СЛЕДУЮЩЕЙ ПАРЫ И УВЕДОМЛЕНИЯ ======
  function timeStrToMins(str) {
    const p = String(str || "00:00").split(":");
    return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0);
  }

  function formatMinutesShort(mins) {
    if (mins < 60) return `${mins} мин`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
  }

  function showInAppNotification(text) {
    const banner = document.getElementById("notifBanner");
    const textEl = document.getElementById("notifBannerText");
    if (!banner || !textEl) return;
    textEl.textContent = text;
    banner.classList.remove("hidden");
  }

  function fireReminderNotification(title, body) {
    showInAppNotification(`${title}: ${body}`);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, { body });
      }
    } catch (_) {}
  }

  window.updateLiveLessonTimer = function () {
    const pill = document.getElementById("liveLessonTimer");
    if (!pill) return;

    const now = new Date();
    const todayISO = formatISO(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const todaysActive = getLessonsForDate(now).filter((l) => !getLessonOverride(l.id, todayISO)?.cancelled);

    if (todaysActive.length === 0) {
      pill.classList.remove("hidden", "is-live");
      pill.innerHTML = `<span>Сегодня пар нет</span>`;
      pill.title = "На сегодня занятий нет";
    } else {
      let currentLesson = null;
      let nextLesson = null;
      for (const l of todaysActive) {
        const s = timeStrToMins(l.startTime);
        const e = timeStrToMins(l.endTime);
        if (!currentLesson && nowMins >= s && nowMins < e) {
          currentLesson = { lesson: l, left: e - nowMins };
        } else if (nowMins < s && !nextLesson) {
          nextLesson = { lesson: l, inMins: s - nowMins };
        }
      }

      if (currentLesson) {
        const l = currentLesson.lesson;
        const subj = state.subjects[l.subjectId]?.name || "Пара";
        const slotId = findTimeSlotIdByTimes(l.startTime, l.endTime);
        const ov = getLessonOverride(l.id, todayISO);
        const room = ov?.room || l.room;
        pill.classList.remove("hidden");
        pill.classList.add("is-live");
        pill.innerHTML = `<span class="live-dot"></span><span>Сейчас: ${slotId} пара • осталось ${formatMinutesShort(currentLesson.left)}</span>`;
        pill.title = `${subj} (${l.type})${room ? " • ауд. " + room : ""}`;
      } else if (nextLesson) {
        const l = nextLesson.lesson;
        const subj = state.subjects[l.subjectId]?.name || "Пара";
        const slotId = findTimeSlotIdByTimes(l.startTime, l.endTime);
        const ov = getLessonOverride(l.id, todayISO);
        const room = ov?.room || l.room;
        pill.classList.remove("hidden", "is-live");
        pill.innerHTML = `<span>Далее: ${slotId} пара через ${formatMinutesShort(nextLesson.inMins)}${room ? ` • ${esc(room)}` : ""}</span>`;
        pill.title = `${subj} (${l.type}) в ${l.startTime}`;
      } else {
        pill.classList.remove("hidden", "is-live");
        pill.innerHTML = `<span>Пары на сегодня всё ✓</span>`;
        pill.title = "Все занятия на сегодня закончились";
      }

      // Проверка напоминания перед следующей парой (даже если сейчас идёт предыдущая)
      if (nextLesson && state.settings?.notifEnabled) {
        const l = nextLesson.lesson;
        const subj = state.subjects[l.subjectId]?.name || "Пара";
        const ov = getLessonOverride(l.id, todayISO);
        const room = ov?.room || l.room;
        const before = Number(state.settings.notifMinutesBefore) || 15;
        const notifKey = `lesson_${l.id}_${todayISO}`;
        if (nextLesson.inMins > 0 && nextLesson.inMins <= before && !sentNotifications.has(notifKey)) {
          sentNotifications.add(notifKey);
          fireReminderNotification(
            `Скоро пара (${l.startTime})`,
            `${subj} (${l.type})${room ? ", ауд. " + room : ""} — через ${nextLesson.inMins} мин`
          );
        }
      }
    }

    // Синхронизируем индикатор и полосу прогресса прямо на карточке идущей пары
    const nowMinsFloat = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    document.querySelectorAll(".lesson-card[data-lesson-id]").forEach((card) => {
      const cDate = card.dataset.dateIso;
      const isCanc = card.classList.contains("is-cancelled");
      const sM = timeStrToMins(card.dataset.startTime);
      const eM = timeStrToMins(card.dataset.endTime);
      const live = !isCanc && cDate === todayISO && eM > sM && nowMinsFloat >= sM && nowMinsFloat < eM;

      card.classList.toggle("is-live-now", live);
      const timeGrp = card.querySelector(".lesson-time-group");
      let badgeEl = card.querySelector(".lesson-live-badge");
      let progEl = card.querySelector(".lesson-live-progress");

      if (live) {
        const pct = Math.max(2, Math.min(100, Math.round(((nowMinsFloat - sM) / (eM - sM)) * 100)));
        if (!badgeEl && timeGrp) {
          badgeEl = document.createElement("span");
          badgeEl.className = "lesson-live-badge";
          badgeEl.innerHTML = `<span class="live-dot"></span>Сейчас`;
          timeGrp.appendChild(badgeEl);
        }
        if (!progEl) {
          progEl = document.createElement("div");
          progEl.className = "lesson-live-progress";
          progEl.innerHTML = `<div class="lesson-live-progress-fill"></div>`;
          card.appendChild(progEl);
        }
        progEl.title = `Прогресс текущей пары: ${pct}%`;
        const fillEl = progEl.querySelector(".lesson-live-progress-fill");
        if (fillEl) fillEl.style.width = `${pct}%`;
      } else {
        if (badgeEl) badgeEl.remove();
        if (progEl) progEl.remove();
      }
    });

    // Вечерняя сводка ДЗ на завтра
    if (state.settings?.notifEnabled) {
      const targetHour = Number(state.settings.notifEveningHour) || 20;
      const eveKey = `evening_${todayISO}`;
      if (now.getHours() === targetHour && !sentNotifications.has(eveKey)) {
        const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const tomorrowISO = formatISO(tomorrow);
        const tomorrowLessons = getLessonsForDate(tomorrow).filter((l) => !getLessonOverride(l.id, tomorrowISO)?.cancelled);
        let undoneTomorrow = 0;
        const seen = new Set();
        for (const l of tomorrowLessons) {
          const subj = state.subjects[l.subjectId];
          if (!subj) continue;
          for (const hw of getLessonHomeworks(subj, l.type)) {
            const k = hw.repeatEvery ? `${hw.id}_${tomorrowISO}` : hw.id;
            if (seen.has(k)) continue;
            seen.add(k);
            if (!isHwDoneOnDate(hw, tomorrowISO)) undoneTomorrow++;
          }
        }
        sentNotifications.add(eveKey);
        if (undoneTomorrow > 0) {
          fireReminderNotification("Напоминание о ДЗ на завтра", `Осталось несделанных заданий: ${undoneTomorrow}`);
        }
      }
    }
  };

  // ====== 9. ОФЛАЙН-КЭШ iOS-ЭМОДЗИ (CACHE STORAGE API) ======
  async function cacheSingleEmoji(emoji) {
    if (!("caches" in window) || !emoji) return false;
    const ver = getEmojiCdnVersion();
    const fullHex = emojiToCodepoint(emoji, false);
    const shortHex = emojiToCodepoint(emoji, true);
    if (window.__emojiBlobCache.has(`${ver}:${fullHex}`)) return true;

    const primary = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@${ver}/img/apple/64/${fullHex}.png`;
    const alt = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@${ver}/img/apple/64/${shortHex}.png`;

    try {
      const cache = await caches.open(EMOJI_CACHE_NAME);
      let resp = (await cache.match(primary)) || (await cache.match(alt));
      if (!resp) {
        resp = await fetch(primary, { mode: "cors" });
        if (!resp.ok && alt !== primary) {
          resp = await fetch(alt, { mode: "cors" });
        }
        if (resp && resp.ok) {
          await cache.put(primary, resp.clone());
        }
      }
      if (resp && resp.ok) {
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        window.__emojiBlobCache.set(`${ver}:${fullHex}`, url);
        window.__emojiBlobCache.set(`${ver}:${shortHex}`, url);
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function hydrateOfflineEmojiCache() {
    if (!("caches" in window)) return;
    try {
      const cache = await caches.open(EMOJI_CACHE_NAME);
      const keys = await cache.keys();
      let loaded = 0;
      for (const req of keys) {
        const m = req.url.match(/emoji-datasource-apple@([^/]+)\/img\/apple\/64\/([^/]+)\.png$/);
        if (!m) continue;
        const ver = m[1];
        const hex = m[2];
        const cacheKey = `${ver}:${hex}`;
        if (window.__emojiBlobCache.has(cacheKey)) { loaded++; continue; }
        const resp = await cache.match(req);
        if (!resp) continue;
        const blob = await resp.blob();
        window.__emojiBlobCache.set(cacheKey, URL.createObjectURL(blob));
        loaded++;
      }
      const statusEl = document.getElementById("emojiCacheStatus");
      if (statusEl && loaded > 0) {
        statusEl.textContent = `В офлайн-кэше: ${loaded} иконок`;
      }
      if (loaded > 0) {
        document.querySelectorAll("img.ios-emoji[data-hex]").forEach((img) => {
          const ver = img.dataset.ver || getEmojiCdnVersion();
          const blobUrl = window.__emojiBlobCache.get(`${ver}:${img.dataset.hex}`);
          if (blobUrl && img.src !== blobUrl) img.src = blobUrl;
        });
        document.querySelectorAll("span.ios-emoji-fallback[data-hex]").forEach((span) => {
          const ver = span.dataset.ver || getEmojiCdnVersion();
          const blobUrl = window.__emojiBlobCache.get(`${ver}:${span.dataset.hex}`);
          if (blobUrl) {
            const img = document.createElement("img");
            img.className = "ios-emoji";
            img.src = blobUrl;
            img.alt = span.textContent || "";
            img.width = Number(span.dataset.size) || 18;
            img.height = img.width;
            img.dataset.ver = ver;
            img.dataset.hex = span.dataset.hex;
            img.draggable = false;
            span.replaceWith(img);
          }
        });
      }
    } catch (_) {}
  }

  let emojiPrecacheInFlight = false;
  async function precacheAllPresetEmojis(showFeedback = false) {
    if (emojiPrecacheInFlight) return;
    emojiPrecacheInFlight = true;
    try {
      const statusEl = document.getElementById("emojiCacheStatus");
      const allEmojis = new Set([
        ...(window.IOS_EMOJI_PRESETS || []),
        "📓", "📝", "📅", "🗓️", "⚙️", "📋", "📊", "🔍", "✡️", "🏛️", "☕", "🛋️", "📉", "🖥️"
      ]);
      for (const s of Object.values(state.subjects || {})) {
        if (s.emoji) allEmojis.add(s.emoji);
      }

      const list = Array.from(allEmojis);
      let ok = 0;
      if (showFeedback && statusEl) statusEl.textContent = `Кэширование 0 / ${list.length}...`;

      for (let i = 0; i < list.length; i++) {
        const res = await cacheSingleEmoji(list[i]);
        if (res) ok++;
        if (showFeedback && statusEl && (i % 4 === 0 || i === list.length - 1)) {
          statusEl.textContent = `В офлайн-кэше: ${ok} из ${list.length}`;
        }
      }
      if (showFeedback) {
        showViewToast(`Сохранено офлайн-эмодзи: ${ok} из ${list.length}`);
      }
    } finally {
      emojiPrecacheInFlight = false;
    }
  }

  // ====== ИНИЦИАЛИЗАЦИЯ ВСЕХ НОВЫХ ОБРАБОТЧИКОВ ======
  window.initExtraFeatures = function () {
    if (window.__extraFeaturesInited) return;
    window.__extraFeaturesInited = true;

    // Иконки меню и заголовков
    const setIcon = (id, em, size) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = renderIosEmoji(em, size);
    };
    setIcon("menuIconTasks", "📋", 16);
    setIcon("menuIconStats", "📊", 16);
    setIcon("menuIconSearch", "🔍", 16);
    setIcon("tasksHeaderEmoji", "📋", 20);
    setIcon("statsHeaderEmoji", "📊", 20);

    // Кнопки открытия Задачника, Статистики, Поиска, Семестров
    document.getElementById("hwSummary")?.addEventListener("click", openTasksModal);
    document.getElementById("menuTasksBtn")?.addEventListener("click", openTasksModal);
    document.getElementById("closeTasksModalBtn")?.addEventListener("click", closeTasksModal);
    document.getElementById("tasksModalBackdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "tasksModalBackdrop") closeTasksModal();
    });
    document.getElementById("tasksFilterType")?.addEventListener("change", renderTasksModal);
    document.getElementById("tasksFilterSubject")?.addEventListener("change", renderTasksModal);
    document.getElementById("tasksShowDoneToggle")?.addEventListener("change", renderTasksModal);

    document.getElementById("menuStatsBtn")?.addEventListener("click", openStatsModal);
    document.getElementById("closeStatsModalBtn")?.addEventListener("click", closeStatsModal);
    document.getElementById("statsModalBackdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "statsModalBackdrop") closeStatsModal();
    });

    document.getElementById("openSearchBtn")?.addEventListener("click", openSearchModal);
    document.getElementById("menuSearchBtn")?.addEventListener("click", openSearchModal);
    document.getElementById("closeSearchModalBtn")?.addEventListener("click", closeSearchModal);
    document.getElementById("searchModalBackdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "searchModalBackdrop") closeSearchModal();
    });
    document.getElementById("globalSearchInput")?.addEventListener("input", (e) => {
      renderSearchResults(e.target.value);
    });

    // Перехват открытия настроек — обновляем список семестров
    document.getElementById("menuSettingsBtn")?.addEventListener("click", () => {
      window.renderSemesterSettingsUI();
    });

    // Семестры, курс, полугодие и архив
    document.getElementById("showArchivedSemesters")?.addEventListener("change", window.renderSemesterSettingsUI);
    document.getElementById("semesterSelect")?.addEventListener("change", async (e) => {
      activateSemester(e.target.value);
      await saveState();
    });
    document.getElementById("semesterCourseSelect")?.addEventListener("change", async (e) => {
      const sem = getActiveSemester();
      if (!sem) return;
      sem.course = Number(e.target.value) || 3;
      bindActiveSemesterToState();
      await saveState();
    });
    document.getElementById("semesterTermSelect")?.addEventListener("change", async (e) => {
      const sem = getActiveSemester();
      if (!sem) return;
      const nextTerm = e.target.value === "spring" ? "spring" : "autumn";
      sem.term = nextTerm;
      if (/^(Осень|Весна)(?=$|\s|[^А-ЯЁа-яё])/i.test(sem.name || "")) {
        sem.name = sem.name.replace(/^(Осень|Весна)(?=$|\s|[^А-ЯЁа-яё])/i, nextTerm === "spring" ? "Весна" : "Осень");
      }
      bindActiveSemesterToState();
      window.renderSemesterSettingsUI();
      await saveState();
    });
    const updateSemesterDates = async (newStart, newEnd) => {
      if (newStart !== undefined) state.semesterStartDate = newStart || "";
      if (newEnd !== undefined) state.semesterEndDate = newEnd || "";
      syncActiveSemesterFromState();
      window.renderSemesterSettingsUI();
      await saveState();
      renderSchedule({ animate: false });
    };

    document.getElementById("semesterStartDateInput")?.addEventListener("change", (e) => {
      updateSemesterDates(e.target.value, undefined);
    });
    document.getElementById("semesterEndDateInput")?.addEventListener("change", (e) => {
      updateSemesterDates(undefined, e.target.value);
    });
    document.getElementById("batchSemesterStart")?.addEventListener("change", (e) => {
      updateSemesterDates(e.target.value, undefined);
    });
    document.getElementById("batchSemesterEnd")?.addEventListener("change", (e) => {
      updateSemesterDates(undefined, e.target.value);
    });
    document.getElementById("archiveSemesterBtn")?.addEventListener("click", async () => {
      const sem = getActiveSemester();
      if (!sem) return;
      sem.archived = !sem.archived;
      bindActiveSemesterToState();
      await saveState();
      window.renderSemesterSettingsUI();
      showViewToast(sem.archived ? `Семестр «${sem.name}» в архиве` : `Семестр «${sem.name}» возвращён из архива`);
    });

    // Очистка расписания за текущий семестр (в 2 клика + поддержка отмены Ctrl+Z)
    let clearSemConfirmTimer = null;
    document.getElementById("clearSemesterScheduleBtn")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const sem = getActiveSemester();
      if (!sem) return;

      const hasData =
        (state.lessons && state.lessons.length > 0) ||
        Object.keys(state.subjects || {}).length > 0 ||
        Object.keys(state.attendance || {}).length > 0;
      if (!hasData) {
        showViewToast("Расписание за этот семестр уже пустое");
        return;
      }

      if (btn.dataset.confirmArmed !== "1") {
        btn.dataset.confirmArmed = "1";
        btn.textContent = "Точно очистить?";
        clearTimeout(clearSemConfirmTimer);
        clearSemConfirmTimer = setTimeout(() => {
          delete btn.dataset.confirmArmed;
          btn.textContent = "🗑 Очистить";
        }, 4000);
        return;
      }

      clearTimeout(clearSemConfirmTimer);
      delete btn.dataset.confirmArmed;
      btn.textContent = "🗑 Очистить";

      window.pushUndoSnapshot(`Очищено расписание («${sem.name}»)`);
      state.lessons = [];
      state.subjects = {};
      state.attendance = {};
      state.overrides = {};
      syncActiveSemesterFromState();
      await saveState();
      renderSchedule({ animate: false });
      closeSettingsModal();
    });
    document.getElementById("newSemesterForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const inp = document.getElementById("newSemesterName");
      const name = inp.value.trim();
      if (!name) return;
      syncActiveSemesterFromState();
      const curSem = getActiveSemester();
      const inferredTerm = name.toLowerCase().includes("весн") ? "spring" : "autumn";
      const newSem = {
        id: "sem_" + uid(),
        name,
        course: Number(curSem?.course) || 3,
        term: inferredTerm,
        startDate: formatISO(new Date()),
        endDate: "",
        archived: false,
        parityFlipped: false,
        subjects: {},
        lessons: [],
        attendance: {},
        overrides: {}
      };
      state.semesters.push(newSem);
      inp.value = "";
      activateSemester(newSem.id);
      await saveState();
      showViewToast(`Создан семестр «${name}»`);
    });

    // Лимит пропусков по предмету
    document.getElementById("modalAbsenceLimitSelect")?.addEventListener("change", async (e) => {
      const lesson = state.lessons.find((l) => l.id === activeLessonId);
      if (!lesson) return;
      const subj = state.subjects[lesson.subjectId];
      if (!subj) return;
      subj.absenceLimit = Number(e.target.value) || 0;
      await saveState();
      renderLessonModalContent({ animateSliders: false });
      renderSchedule({ animate: false });
    });

    // Разовая отмена и замена аудитории на конкретную дату
    document.getElementById("modalToggleCancelDateBtn")?.addEventListener("click", () => {
      toggleCancelForDate(activeLessonId, activeDateStr);
    });
    document.getElementById("modalSaveOverrideRoomBtn")?.addEventListener("click", saveRoomOverrideForActive);
    document.getElementById("modalOverrideRoomInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveRoomOverrideForActive();
      }
    });

    // Заметки и ссылки предмета
    document.getElementById("modalSubjectNotes")?.addEventListener("input", (e) => {
      const lesson = state.lessons.find((l) => l.id === activeLessonId);
      if (!lesson) return;
      const subj = state.subjects[lesson.subjectId];
      if (!subj) return;
      subj.notes = e.target.value;
      clearTimeout(notesSaveTimer);
      notesSaveTimer = setTimeout(async () => {
        await saveState();
        renderSchedule({ animate: false });
      }, 320);
    });

    document.getElementById("modalLinkForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const lesson = state.lessons.find((l) => l.id === activeLessonId);
      if (!lesson) return;
      const subj = state.subjects[lesson.subjectId];
      if (!subj) return;
      const titleInp = document.getElementById("modalLinkTitle");
      const urlInp = document.getElementById("modalLinkUrl");
      const title = titleInp.value.trim();
      const url = urlInp.value.trim();
      if (!title || !url) return;

      if (!Array.isArray(subj.links)) subj.links = [];
      subj.links.push({ id: uid(), title, url });
      titleInp.value = "";
      urlInp.value = "";
      await saveState();
      renderLessonModalContent({ animateSliders: false });
      renderSchedule({ animate: false });
    });

    // Контекстное меню (ПКМ)
    document.querySelectorAll("#lessonContextMenu .ctx-item").forEach((btn) => {
      btn.addEventListener("click", () => handleContextAction(btn.dataset.ctxAction));
    });
    document.addEventListener("click", (e) => {
      if (!(e.target instanceof Element) || !e.target.closest("#lessonContextMenu")) closeLessonContextMenu();
    });

    // Undo кнопка и горячие клавиши (Ctrl+Z, Ctrl+K, Ctrl+F, Escape, Стрелки)
    document.getElementById("undoToastBtn")?.addEventListener("click", performUndo);
    document.getElementById("closeNotifBannerBtn")?.addEventListener("click", () => {
      document.getElementById("notifBanner")?.classList.add("hidden");
    });

    document.addEventListener("keydown", (e) => {
      const inInput = e.target instanceof Element && Boolean(e.target.closest("input, textarea, select"));
      const keyLower = (e.key || "").toLowerCase();

      if (e.key === "Escape") {
        // Закрываем строго один верхний открытый слой по z-порядку
        const ctx = document.getElementById("lessonContextMenu");
        if (ctx && !ctx.classList.contains("hidden")) { closeLessonContextMenu(); return; }
        const kebab = document.getElementById("kebabMenu");
        if (kebab && !kebab.classList.contains("hidden")) { closeKebabMenu(); return; }
        const licM = document.getElementById("licenseModalBackdrop");
        if (licM && !licM.classList.contains("hidden")) { closeLicenseModal(); return; }
        const editM = document.getElementById("lessonEditModalBackdrop");
        if (editM && !editM.classList.contains("hidden")) { closeLessonEditModal(); return; }
        const acM = document.getElementById("academicCalBackdrop");
        if (acM && !acM.classList.contains("hidden")) { if (window.AcademicCalendar) window.AcademicCalendar.closeModal(); return; }
        const searchM = document.getElementById("searchModalBackdrop");
        if (searchM && !searchM.classList.contains("hidden")) { closeSearchModal(); return; }
        const tasksM = document.getElementById("tasksModalBackdrop");
        if (tasksM && !tasksM.classList.contains("hidden")) { closeTasksModal(); return; }
        const statsM = document.getElementById("statsModalBackdrop");
        if (statsM && !statsM.classList.contains("hidden")) { closeStatsModal(); return; }
        const infoM = document.getElementById("infoModalBackdrop");
        if (infoM && !infoM.classList.contains("hidden")) { closeInfoModal(); return; }
        const lessonM = document.getElementById("lessonModalBackdrop");
        if (lessonM && !lessonM.classList.contains("hidden")) { lessonM.classList.add("hidden"); return; }
        const addM = document.getElementById("addModalBackdrop");
        if (addM && !addM.classList.contains("hidden")) { addM.classList.add("hidden"); return; }
        const setM = document.getElementById("settingsModalBackdrop");
        if (setM && !setM.classList.contains("hidden")) { closeSettingsModal(); return; }
      } else if ((e.ctrlKey || e.metaKey) && (e.code === "KeyK" || keyLower === "k")) {
        e.preventDefault();
        if (document.getElementById("searchModalBackdrop").classList.contains("hidden")) {
          openSearchModal();
        } else {
          closeSearchModal();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.code === "KeyF" || keyLower === "f") && !inInput) {
        e.preventDefault();
        openSearchModal();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ" || keyLower === "z") && !inInput) {
        if (undoStack.length > 0) {
          e.preventDefault();
          performUndo();
        }
      } else if (
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !inInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const hasOpenModal = Array.from(document.querySelectorAll(".modal-backdrop")).some(
          (m) => !m.classList.contains("hidden")
        );
        if (hasOpenModal) return;
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        if (viewMode === "day") {
          shiftDay(dir, { showFlyby: true });
        } else if (viewMode === "month") {
          monthOffset += dir;
          renderSchedule();
        } else {
          weekOffset += dir;
          pendingWeekSlide = dir > 0 ? "right" : "left";
          showWeekFlybyTicker(getMondayOfWeek(weekOffset));
          renderSchedule({ animate: false });
        }
      }
    });

    // Инициализация импорта расписания из Word (.docx) и учебного графика РТА
    if (typeof window.initDocxImporter === "function") {
      window.initDocxImporter();
    }
    if (window.AcademicCalendar && typeof window.AcademicCalendar.init === "function") {
      window.AcademicCalendar.init();
    }
    document.getElementById("acPeriodBanner")?.addEventListener("click", () => {
      if (window.AcademicCalendar) window.AcademicCalendar.openModal();
    });

    // Настройки уведомлений
    document.getElementById("notifEnabledToggle")?.addEventListener("change", async (e) => {
      state.settings.notifEnabled = e.target.checked;
      if (state.settings.notifEnabled && "Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch (_) {}
      }
      await saveState();
      if (state.settings.notifEnabled) {
        showViewToast("Напоминания включены");
        window.updateLiveLessonTimer();
      }
    });
    document.getElementById("notifMinutesBefore")?.addEventListener("change", async (e) => {
      state.settings.notifMinutesBefore = Number(e.target.value) || 15;
      await saveState();
    });
    document.getElementById("notifEveningHour")?.addEventListener("change", async (e) => {
      state.settings.notifEveningHour = Number(e.target.value) || 20;
      await saveState();
    });
    document.getElementById("testNotificationBtn")?.addEventListener("click", async () => {
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch (_) {}
      }
      fireReminderNotification("Тест напоминаний", "Баннер и уведомления работают!");
    });

    // Офлайн-кэширование iOS-эмодзи
    document.getElementById("precacheEmojisBtn")?.addEventListener("click", () => {
      precacheAllPresetEmojis(true);
    });

    window.renderSemesterSettingsUI();
    window.updateLiveLessonTimer();
    setInterval(window.updateLiveLessonTimer, 30000);

    // Подгружаем локальный кэш эмодзи и тихо докэшируем пресеты в фоне
    hydrateOfflineEmojiCache().then(() => {
      setTimeout(() => precacheAllPresetEmojis(false), 1800);
    });
  };

  // Защита от гонки загрузки скриптов: если app.js уже завершил init(), запускаем сразу
  if (window.__appReady && !window.__extraFeaturesInited) {
    window.initExtraFeatures();
  }
})();
