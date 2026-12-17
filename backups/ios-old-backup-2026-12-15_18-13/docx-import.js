/* =====================================================================
   ИМПОРТ РАСПИСАНИЯ ИЗ WORD (.DOCX) БЕЗ ВНЕШНИХ ЗАВИСИМОСТЕЙ
   Распаковка ZIP (DecompressionStream) + разбор таблиц расписания РТА
   ===================================================================== */

(function () {
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

  const DAY_PATTERNS = [
    { num: 1, short: "Пн", rx: /(?:^|[^А-ЯЁа-яё])ПОНЕДЕЛЬНИК(?=$|[^А-ЯЁа-яё])/i },
    { num: 2, short: "Вт", rx: /(?:^|[^А-ЯЁа-яё])ВТОРНИК(?=$|[^А-ЯЁа-яё])/i },
    { num: 3, short: "Ср", rx: /(?:^|[^А-ЯЁа-яё])СРЕДА(?=$|[^А-ЯЁа-яё])/i },
    { num: 4, short: "Чт", rx: /(?:^|[^А-ЯЁа-яё])ЧЕТВЕРГ(?=$|[^А-ЯЁа-яё])/i },
    { num: 5, short: "Пт", rx: /(?:^|[^А-ЯЁа-яё])ПЯТНИЦА(?=$|[^А-ЯЁа-яё])/i },
    { num: 6, short: "Сб", rx: /(?:^|[^А-ЯЁа-яё])СУББОТА(?=$|[^А-ЯЁа-яё])/i }
  ];

  // ====== 1. ЧТЕНИЕ ZIP-АРХИВА .DOCX (word/document.xml) ======
  // Универсальный распаковщик ZIP: извлекает файлы, подходящие под фильтр
  async function extractZipEntries(arrayBuffer, filterFn) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    let eocdOffset = -1;
    const minSearch = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error("Файл не является корректным ZIP-архивом");
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder("utf-8");
    const results = [];

    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) {
        break;
      }
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const entryName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (!filterFn(entryName)) continue;

      if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
        throw new Error(`Повреждённый заголовок ${entryName}`);
      }
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      const compressed = bytes.subarray(dataStart, dataStart + compSize);

      let text = "";
      if (method === 0) {
        text = decoder.decode(compressed);
      } else if (method === 8) {
        if (typeof DecompressionStream !== "function") {
          throw new Error("Браузер не поддерживает DecompressionStream для распаковки ZIP");
        }
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const outBuf = await new Response(stream).arrayBuffer();
        text = decoder.decode(outBuf);
      } else {
        throw new Error(`Неподдерживаемый метод сжатия ZIP (${method})`);
      }
      results.push({ name: entryName, text });
    }
    return results;
  }

  async function extractDocxDocumentXml(arrayBuffer) {
    const found = await extractZipEntries(arrayBuffer, (n) => n.toLowerCase() === "word/document.xml");
    if (found.length === 0) {
      throw new Error("Внутри .docx не найден файл word/document.xml");
    }
    return found[0].text;
  }

  // ====== 1B. РАЗБОР ICALENDAR (.ICS / .ICAL.ZIP) ======
  function unescapeIcsText(s) {
    return String(s || "")
      .replace(/\\n/gi, " ")
      .replace(/\\,/g, ",")
      .replace(/\\;/g, ";")
      .replace(/\\\\/g, "\\")
      .trim();
  }

  function parseIcsDateTime(rawVal, params = "") {
    const val = String(rawVal || "").trim();
    const isDateOnly = /VALUE=DATE\b/i.test(params) || /^\d{8}$/.test(val);
    const mDate = val.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!mDate) return null;
    const y = Number(mDate[1]);
    const mo = Number(mDate[2]);
    const d = Number(mDate[3]);

    if (isDateOnly) {
      const dt = new Date(y, mo - 1, d, 12, 0, 0);
      return { date: dt, iso: `${mDate[1]}-${mDate[2]}-${mDate[3]}`, time: "", isDateOnly: true };
    }

    const mTime = val.match(/T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
    if (!mTime) {
      const dt = new Date(y, mo - 1, d, 12, 0, 0);
      return { date: dt, iso: `${mDate[1]}-${mDate[2]}-${mDate[3]}`, time: "", isDateOnly: true };
    }
    const hh = Number(mTime[1]);
    const mm = Number(mTime[2]);
    const ss = Number(mTime[3] || 0);
    const isUtc = Boolean(mTime[4]);
    const dt = isUtc ? new Date(Date.UTC(y, mo - 1, d, hh, mm, ss)) : new Date(y, mo - 1, d, hh, mm, ss);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const time = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    return { date: dt, iso, time, isDateOnly: false };
  }

  function parseIcsCalendarText(icsText, fallbackName = "Календарь") {
    const unfolded = String(icsText || "").replace(/\r?\n[ \t]/g, "");
    const lines = unfolded.split(/\r?\n/);

    let calName = fallbackName.replace(/\.ics$/i, "");
    const rawEvents = [];
    let cur = null;

    for (const line of lines) {
      if (!line) continue;
      if (line === "BEGIN:VEVENT") {
        cur = { exdates: [] };
        continue;
      }
      if (line === "END:VEVENT") {
        if (cur) rawEvents.push(cur);
        cur = null;
        continue;
      }

      const colonIdx = line.indexOf(":");
      if (colonIdx < 0) continue;
      const left = line.slice(0, colonIdx);
      const val = line.slice(colonIdx + 1);
      const semiIdx = left.indexOf(";");
      const prop = (semiIdx >= 0 ? left.slice(0, semiIdx) : left).toUpperCase();
      const params = semiIdx >= 0 ? left.slice(semiIdx + 1) : "";

      if (!cur) {
        if (prop === "X-WR-CALNAME" && val.trim()) {
          calName = unescapeIcsText(val);
        }
        continue;
      }

      if (prop === "SUMMARY") cur.summary = unescapeIcsText(val);
      else if (prop === "LOCATION") cur.location = unescapeIcsText(val);
      else if (prop === "DTSTART") cur.dtstart = parseIcsDateTime(val, params);
      else if (prop === "DTEND") cur.dtend = parseIcsDateTime(val, params);
      else if (prop === "RRULE") cur.rrule = val.trim();
      else if (prop === "EXDATE") {
        val.split(",").forEach((part) => {
          const p = parseIcsDateTime(part, params);
          if (p && p.iso) cur.exdates.push(p.iso);
        });
      }
    }

    const lessons = [];
    let earliestStart = "";
    let baseYear = new Date().getFullYear();

    for (const ev of rawEvents) {
      if (!ev.summary || !ev.dtstart) continue;

      const startDt = ev.dtstart.date;
      const dayOfWeek = typeof getDayOfWeekNum === "function" ? getDayOfWeekNum(startDt) : (startDt.getDay() === 0 ? 7 : startDt.getDay());
      const startTime = ev.dtstart.time || "08:30";
      const endTime = ev.dtend && ev.dtend.time ? ev.dtend.time : (ev.dtstart.isDateOnly ? "10:00" : startTime);
      const slotId = typeof findTimeSlotIdByTimes === "function" ? findTimeSlotIdByTimes(startTime, endTime) : 1;

      // Разбираем SUMMARY тем же парсером, что и для Word (тип, предмет, препод, аудитория)
      const parsed = parseSingleEntry(ev.summary, {
        dayOfWeek: Math.min(6, Math.max(1, dayOfWeek)),
        time: { startTime, endTime, slotId },
        baseYear: startDt.getFullYear(),
        startMonth: startDt.getMonth() + 1
      });

      const subject = parsed ? parsed.subject : ev.summary;
      const type = parsed ? parsed.type : "п.з.";
      const teacher = parsed ? parsed.teacher : "";
      const room = (parsed && parsed.room) || ev.location || "";
      const deptId = parsed ? parsed.deptId : "";
      const emoji = parsed ? parsed.emoji : "";

      let parity = "once";
      let specificDate = ev.dtstart.iso;
      let dateFrom = "";
      let dateTo = "";
      const excludedDates = [...new Set(ev.exdates)].sort();

      if (ev.rrule) {
        const rules = {};
        ev.rrule.split(";").forEach((kv) => {
          const [k, v] = kv.split("=");
          if (k && v) rules[k.toUpperCase()] = v;
        });

        if (rules.FREQ === "WEEKLY") {
          const interval = Number(rules.INTERVAL) || 1;
          specificDate = "";
          dateFrom = ev.dtstart.iso;
          if (interval === 2 && typeof getWeekParity === "function" && typeof getMondayForDate === "function") {
            parity = getWeekParity(getMondayForDate(startDt));
          } else {
            parity = "both";
          }
          if (rules.UNTIL) {
            const u = parseIcsDateTime(rules.UNTIL, "");
            if (u && u.iso) dateTo = u.iso;
          } else if (rules.COUNT) {
            const cnt = Number(rules.COUNT) || 1;
            const lastDt = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + (cnt - 1) * interval * 7);
            dateTo = `${lastDt.getFullYear()}-${String(lastDt.getMonth() + 1).padStart(2, "0")}-${String(lastDt.getDate()).padStart(2, "0")}`;
          }
        }
      }

      if (!earliestStart || ev.dtstart.iso < earliestStart) {
        earliestStart = ev.dtstart.iso;
        baseYear = startDt.getFullYear();
      }

      lessons.push({
        dayOfWeek: Math.min(6, Math.max(1, dayOfWeek)),
        startTime,
        endTime,
        slotId,
        type,
        subject,
        teacher,
        room,
        parity,
        specificDate,
        onlyDates: [],
        dateFrom,
        dateTo,
        excludedDates,
        deptId,
        emoji
      });
    }

    lessons.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
    return { name: calName, lessons, earliestStart, baseYear };
  }

  // ====== 2. ПОМОЩНИКИ XML И ДАТ ======
  function getDirectChildren(parent, localName) {
    const out = [];
    for (let n = parent.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && n.localName === localName) out.push(n);
    }
    return out;
  }

  function getFirstDescendant(parent, localName) {
    const list = parent.getElementsByTagNameNS(W_NS, localName);
    return list && list.length > 0 ? list[0] : null;
  }

  function collectParagraphSegments(pNode) {
    const segs = [];
    let buf = "";
    const walk = (node) => {
      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType !== 1) continue;
        const ln = child.localName;
        if (ln === "t") {
          buf += child.textContent || "";
        } else if (ln === "br" || ln === "cr") {
          const cleaned = buf.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
          if (cleaned) segs.push(cleaned);
          buf = "";
        } else if (ln === "tab") {
          buf += " ";
        } else if (ln !== "delText" && ln !== "instrText") {
          walk(child);
        }
      }
    };
    walk(pNode);
    const tail = buf.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
    if (tail) segs.push(tail);
    return segs;
  }

  // Разделяет склеенные в одну строку пары (например "...416ВЛаб/раб.Основы...")
  const INLINE_NEXT_LESSON_RX =
    /(?:Лекция\s*\.?|Лек\.\s*|П\s*\/\s*з\s*\.?|П\.з\s*\.?|Лаб\s*\/\s*раб\s*\.?|Лаб\.?\s*раб\s*\.?|Лаб\.\s*|Л\s*\/\s*р\s*\.?|Л\.р\s*\.?|Курсовой\s+час\s*:?)/g;

  function splitInlineGluedLessons(line) {
    const src = String(line || "").trim();
    if (!src) return [];
    const cutPoints = [0];
    let m;
    INLINE_NEXT_LESSON_RX.lastIndex = 0;
    while ((m = INLINE_NEXT_LESSON_RX.exec(src)) !== null) {
      if (m.index === 0) continue;
      const before = src.slice(0, m.index);
      // Режем только если в предыдущей части уже есть осмысленный текст пары (название/преподаватель/аудитория)
      if (before.trim().length >= 8 && (before.includes("/") || /\d{2,3}/.test(before))) {
        cutPoints.push(m.index);
      }
    }
    if (cutPoints.length === 1) return [src];
    const out = [];
    for (let i = 0; i < cutPoints.length; i++) {
      const part = src.slice(cutPoints[i], cutPoints[i + 1]).trim();
      if (part) out.push(part);
    }
    return out;
  }

  function getCellParagraphLines(tc) {
    const paras = tc.getElementsByTagNameNS(W_NS, "p");
    const lines = [];
    for (let i = 0; i < paras.length; i++) {
      const segs = collectParagraphSegments(paras[i]);
      for (const seg of segs) {
        const split = splitInlineGluedLessons(seg);
        for (const s of split) {
          if (s) lines.push(s);
        }
      }
    }
    return lines;
  }

  function getCellProps(tc) {
    const tcPr = getDirectChildren(tc, "tcPr")[0];
    let gridSpan = 1;
    let vMerge = ""; // "", "restart", "cont"
    if (tcPr) {
      const gs = getFirstDescendant(tcPr, "gridSpan");
      if (gs) {
        const val = parseInt(gs.getAttributeNS(W_NS, "val") || gs.getAttribute("w:val") || gs.getAttribute("val") || "1", 10);
        if (val > 0) gridSpan = val;
      }
      const vm = getFirstDescendant(tcPr, "vMerge");
      if (vm) {
        const val = (vm.getAttributeNS(W_NS, "val") || vm.getAttribute("w:val") || vm.getAttribute("val") || "").toLowerCase();
        vMerge = val === "restart" ? "restart" : "cont";
      }
    }
    return { gridSpan, vMerge };
  }

  function parseTimeSlotFromText(text) {
    const m = String(text || "").match(/(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})/);
    if (!m) return null;
    const start = `${m[1].padStart(2, "0")}:${m[2]}`;
    const end = `${m[3].padStart(2, "0")}:${m[4]}`;
    const slotId = typeof findTimeSlotIdByTimes === "function" ? findTimeSlotIdByTimes(start, end) : 1;
    return { startTime: start, endTime: end, slotId };
  }

  function dmToIso(dd, mm, baseYear, startMonth) {
    const day = Number(dd);
    const month = Number(mm);
    if (day < 1 || day > 31 || month < 1 || month > 12) return "";
    let year = baseYear;
    if (startMonth >= 8 && month <= 6) {
      year = baseYear + 1;
    }
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function extractDatesFromFragment(fragment, baseYear, startMonth) {
    const out = [];
    const rx = /(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?/g;
    let m;
    while ((m = rx.exec(fragment)) !== null) {
      let y = baseYear;
      if (m[3]) {
        y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        const iso = `${y}-${m[2]}-${m[1].padStart(2, "0")}`;
        if (!out.includes(iso)) out.push(iso);
      } else {
        const iso = dmToIso(m[1], m[2], baseYear, startMonth);
        if (iso && !out.includes(iso)) out.push(iso);
      }
    }
    return out;
  }

  function cleanSubjectName(raw) {
    let s = String(raw || "").trim();
    // Исправляем частые склейки из реальных таблиц Word
    s = s
      .replace(/Экономическаябезопасность/gi, "Экономическая безопасность")
      .replace(/Иностранныйязык/gi, "Иностранный язык")
      .replace(/([а-яё])([А-ЯЁ])/g, "$1 $2")
      .replace(/\s+/g, " ")
      .replace(/^[:.\-–—\s]+/, "")
      .replace(/[:.\-–—\s]+$/, "")
      .trim();
    if (!s) return "";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function cleanTeacherName(raw) {
    let s = String(raw || "")
      .replace(/\s+/g, " ")
      .replace(/проф\.\.+/gi, "проф.")
      .replace(/(^|\s)пр,/gi, "$1пр.")
      .replace(/зав\.каф\./gi, "зав.каф. ")
      .replace(/отв\.декан/gi, "отв. декан")
      .replace(/деканфакультета/gi, "декан факультета")
      .replace(/отв\.зав\./gi, "отв. зав.")
      .replace(/([А-ЯЁ]\.[А-ЯЁ]\.)([А-ЯЁ][а-яё])/g, "$1 $2")
      .replace(/\s+/g, " ")
      .trim();
    return s;
  }

  function matchCatalogSubject(name) {
    const target = name.toLowerCase().trim();
    if (!target || !state || !Array.isArray(state.catalog)) return null;
    for (const dept of state.catalog) {
      for (const disc of dept.disciplines || []) {
        const dn = (disc.name || "").toLowerCase().trim();
        if (!dn) continue;
        if (dn === target || (target.length >= 10 && (dn.includes(target) || target.includes(dn)))) {
          return { deptId: dept.id, emoji: disc.emoji || dept.emoji || "📚" };
        }
      }
    }
    return null;
  }

  // ====== 3. РАЗБОР ОДНОЙ ЯЧЕЙКИ НА ОДНУ ИЛИ НЕСКОЛЬКО ПАР ======
  const ENTRY_START_RX = /^(?:Лекция|Лек\.|П\s*\/\s*з\.?|П\.з\.?|Пз\.|Лаб(?:\/раб\.?|\.раб\.?|\.)|Л\s*\/\s*р\.?|Л\.р\.?|Семинар|Сем\.|Курсовой\s+час)/i;

  function splitParagraphsIntoEntries(lines) {
    const entries = [];
    for (const line of lines) {
      if (!line) continue;
      if (entries.length === 0 || ENTRY_START_RX.test(line)) {
        entries.push(line);
      } else {
        entries[entries.length - 1] += " " + line;
      }
    }
    return entries;
  }

  function parseSingleEntry(rawText, ctx) {
    let text = String(rawText || "").replace(/\s+/g, " ").trim();
    if (!text) return null;

    // Определяем тип пары и убираем префикс
    let type = "п.з.";
    if (/^(?:Лекция|Лек\.)\s*\.?\s*/i.test(text)) {
      type = "л.";
      text = text.replace(/^(?:Лекция|Лек\.)\s*\.?\s*/i, "");
    } else if (/^Курсовой\s+час\s*:?\s*/i.test(text)) {
      type = "л.";
      text = text.replace(/^Курсовой\s+час\s*:?\s*/i, "Курсовой час ");
    } else if (/^(?:Лаб\s*\/\s*раб\.?|Лаб\.?\s*раб\.?|Лаб\.|Л\s*\/\s*р\.?|Л\.р\.?)\s*/i.test(text)) {
      type = "л.р.";
      text = text.replace(/^(?:Лаб\s*\/\s*раб\.?|Лаб\.?\s*раб\.?|Лаб\.|Л\s*\/\s*р\.?|Л\.р\.?)\s*/i, "");
    } else if (/^(?:П\s*\/\s*з\.?|П\.з\.?|Пз\.|Семинар\.?|Сем\.)\s*/i.test(text)) {
      type = "п.з.";
      text = text.replace(/^(?:П\s*\/\s*з\.?|П\.з\.?|Пз\.|Семинар\.?|Сем\.)\s*/i, "");
    }

    // Разбиваем на: название / преподаватель / хвост (чётность, даты, аудитория)
    let subjectRaw = "";
    let teacherRaw = "";
    let tailRaw = "";

    const slashIdx1 = text.indexOf("/");
    if (slashIdx1 >= 0) {
      subjectRaw = text.slice(0, slashIdx1);
      const after1 = text.slice(slashIdx1 + 1);
      const slashIdx2 = after1.indexOf("/");
      if (slashIdx2 >= 0) {
        teacherRaw = after1.slice(0, slashIdx2);
        tailRaw = after1.slice(slashIdx2 + 1);
      } else {
        // Нет второго слеша: отделяем хвост по ч.н / н.н / цифрам аудитории или дате
        const mSplit = after1.match(/(.*?)(?=(?:ч\.?н|н\.?н|(?:\s|^)по\s+\d|(?:\s|^)кроме\s*\d|\b\d{3}[А-ЯЁа-яё]?|\b\d{1,2}\.\d{2}))(.*)$/i);
        if (mSplit) {
          teacherRaw = mSplit[1];
          tailRaw = mSplit[2];
        } else {
          teacherRaw = after1;
        }
      }
    } else {
      // Нет слешей вообще (например: "Иностранныйязыкотв.декан факультета 410, 411")
      const mNoSlash = text.match(/^(.*?)(отв\.?\s*декан\s*факультета|отв\.?\s*зав\.?\s*каф\.?|зав\.?\s*каф\.?[^0-9]*|доц\.?[^0-9]*|ст\.?\s*пр\.?[^0-9]*|проф\.?[^0-9]*)(.*)$/i);
      if (mNoSlash) {
        subjectRaw = mNoSlash[1];
        teacherRaw = mNoSlash[2];
        tailRaw = mNoSlash[3];
      } else {
        subjectRaw = text;
      }
    }

    const subject = cleanSubjectName(subjectRaw);
    if (!subject) return null;

    const teacher = cleanTeacherName(teacherRaw);

    // Разбираем хвост: чётность, "по DD.MM", "с DD.MM", "кроме ...", отдельные даты, аудитория
    let tail = String(tailRaw || "")
      .replace(/\+{2,}/g, " ")
      .replace(/совм\.?\s*с\s+.*$/i, "")
      .replace(/доп\.?\s*\d{1,2}\.\d{2}\*?/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    const hadAsterisk = tail.includes("*");
    tail = tail.replace(/\*/g, " ").trim();

    // 1. Исключения: "кроме 14.10", "кроме 08.10 и 15.10", "кроме 21.09, 19.10, 16.11, 21.12"
    let excludedDates = [];
    const exceptRx = /кроме\s*((?:\d{1,2}\.\d{2}(?:\.\d{2,4})?(?:\s*(?:,|и|;)\s*)?)+)/gi;
    tail = tail.replace(exceptRx, (_, grp) => {
      excludedDates.push(...extractDatesFromFragment(grp, ctx.baseYear, ctx.startMonth));
      return " ";
    });
    excludedDates = [...new Set(excludedDates)].sort();

    // 2. Диапазон: "по DD.MM" и "с DD.MM"
    let dateTo = "";
    let dateFrom = "";
    tail = tail.replace(/(?:^|\s)по\s*(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?/gi, (_, d, m, y) => {
      dateTo = y
        ? `${y.length === 2 ? 2000 + Number(y) : Number(y)}-${m}-${d.padStart(2, "0")}`
        : dmToIso(d, m, ctx.baseYear, ctx.startMonth);
      return " ";
    });
    tail = tail.replace(/(?:^|\s)с\s+(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?/gi, (_, d, m, y) => {
      dateFrom = y
        ? `${y.length === 2 ? 2000 + Number(y) : Number(y)}-${m}-${d.padStart(2, "0")}`
        : dmToIso(d, m, ctx.baseYear, ctx.startMonth);
      return " ";
    });

    // 3. Чётность: "ч.нн.н" (обе!), "ч.н.", "н.н."
    let hasEven = /ч[./]н\.?/i.test(tail);
    let hasOdd = /н[./]н\.?/i.test(tail);
    tail = tail.replace(/ч[./]н\.?/gi, " ").replace(/н[./]н\.?/gi, " ");

    let parity = "both";
    if (hasEven && !hasOdd) parity = "even";
    else if (hasOdd && !hasEven) parity = "odd";

    // 4. Оставшиеся конкретные даты в хвосте (например "21.09, 19.10, 16.11, 21.12" или "14.10")
    const standaloneDates = extractDatesFromFragment(tail, ctx.baseYear, ctx.startMonth);
    let specificDate = "";
    let onlyDates = [];

    if (standaloneDates.length > 0 && !hasEven && !hasOdd) {
      if (standaloneDates.length === 1) {
        parity = "once";
        specificDate = standaloneDates[0];
      } else {
        parity = "dates";
        onlyDates = standaloneDates;
      }
      tail = tail.replace(/\d{1,2}\.\d{2}(?:\.\d{2,4})?(?:\s*[,;и]\s*)?/g, " ");
    }

    // 5. Оставшаяся часть хвоста — аудитория
    let room = tail
      .replace(/^[\s,.;:/\-–—]+/, "")
      .replace(/[\s,.;:/\-–—]+$/, "")
      .replace(/\s*,\s*/g, ", ")
      .replace(/\s+/g, " ")
      .trim();

    if (!room && hadAsterisk) {
      room = "уточн.";
    }

    const catMatch = matchCatalogSubject(subject);

    return {
      dayOfWeek: ctx.dayOfWeek,
      startTime: ctx.time.startTime,
      endTime: ctx.time.endTime,
      slotId: ctx.time.slotId,
      type,
      subject,
      teacher,
      room,
      parity,
      specificDate,
      onlyDates,
      dateFrom,
      dateTo,
      excludedDates,
      deptId: catMatch ? catMatch.deptId : "",
      emoji: catMatch ? catMatch.emoji : ""
    };
  }

  // ====== 4. РАЗБОР ВСЕГО DOCUMENT.XML ======
  function parseDocxScheduleXml(xmlString, fileName = "") {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlString, "application/xml");
    if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
      throw new Error("Не удалось разобрать XML документа");
    }

    const body = getFirstDescendant(xmlDoc, "body");
    if (!body) throw new Error("Пустое содержимое документа");

    // Извлекаем год и дату старта семестра из параграфов документа / имени файла
    let detectedStartDate = "";
    let baseYear = new Date().getFullYear();
    let startMonth = 9;

    const bodyParas = getDirectChildren(body, "p");
    const headerTextAll = bodyParas
      .map((p) => {
        const ts = p.getElementsByTagNameNS(W_NS, "t");
        let s = "";
        for (let i = 0; i < ts.length; i++) s += ts[i].textContent || "";
        return s;
      })
      .join(" ") + " " + fileName;

    const startMatch = headerTextAll.match(/с\s*(\d{1,2})[._](\d{2})[._](\d{4})/i);
    if (startMatch) {
      const d = startMatch[1].padStart(2, "0");
      const m = startMatch[2].padStart(2, "0");
      const y = Number(startMatch[3]);
      if (y >= 2020 && y <= 2040) {
        baseYear = y;
        startMonth = Number(m);
        detectedStartDate = `${y}-${m}-${d}`;
      }
    } else {
      const yMatch = headerTextAll.match(/\b(202\d)\b/);
      if (yMatch) baseYear = Number(yMatch[1]);
    }

    const groupsMap = new Map(); // groupName -> Array<parsedLesson>
    const tables = xmlDoc.getElementsByTagNameNS(W_NS, "tbl");

    for (let ti = 0; ti < tables.length; ti++) {
      const tbl = tables[ti];
      const rows = getDirectChildren(tbl, "tr");
      if (rows.length < 4) continue;

      // Ищем строку с группами (где в 1-й ячейке "группа" или минимум 2 названия групп и далее есть дни недели)
      let groupRowIdx = -1;
      let groups = [];
      let hasWeekdays = false;

      for (let ri = 0; ri < rows.length; ri++) {
        const cells = getDirectChildren(rows[ri], "tc");
        const rowFlat = cells.map((c) => getCellParagraphLines(c).join(" ")).join(" ");
        if (DAY_PATTERNS.some((dp) => dp.rx.test(rowFlat))) {
          hasWeekdays = true;
        }
        if (groupRowIdx < 0 && ri <= 3 && cells.length >= 2) {
          const c0 = getCellParagraphLines(cells[0]).join(" ").toLowerCase();
          if (c0.includes("групп")) {
            groupRowIdx = ri;
            let colCursor = 0;
            cells.forEach((c, idx) => {
              const { gridSpan } = getCellProps(c);
              if (idx > 0) {
                const name = getCellParagraphLines(c).join(" ").trim();
                if (name) {
                  groups.push({
                    name,
                    groupIdx: groups.length,
                    colStart: colCursor,
                    colEnd: colCursor + gridSpan - 1
                  });
                }
              }
              colCursor += gridSpan;
            });
          }
        }
      }

      if (!hasWeekdays || groups.length === 0) continue;

      for (const g of groups) {
        if (!groupsMap.has(g.name)) groupsMap.set(g.name, []);
      }

      let currentDay = 0;
      let currentTime = null;
      // Храним текст предыдущей ячейки для vMerge="cont" по индексу группы
      let prevCellLinesByGroup = new Array(groups.length).fill(null);

      for (let ri = groupRowIdx + 1; ri < rows.length; ri++) {
        const cells = getDirectChildren(rows[ri], "tc");
        if (cells.length === 0) continue;

        // Проверка строки-разделителя дня недели
        if (cells.length === 1) {
          const fullTxt = getCellParagraphLines(cells[0]).join(" ");
          const dp = DAY_PATTERNS.find((d) => d.rx.test(fullTxt));
          if (dp) {
            currentDay = dp.num;
            currentTime = null;
            prevCellLinesByGroup = new Array(groups.length).fill(null);
            continue;
          }
        }

        if (!currentDay) continue;

        // Читаем первую ячейку (время)
        const timeCell = cells[0];
        const timeProps = getCellProps(timeCell);
        const timeText = getCellParagraphLines(timeCell).join(" ");
        const parsedTime = parseTimeSlotFromText(timeText);
        const isSameTimeRow = !parsedTime && (timeProps.vMerge === "cont" || !timeText);

        if (parsedTime) {
          currentTime = parsedTime;
        }
        if (!currentTime) continue;

        const dataCells = cells.slice(1);
        if (dataCells.length === 0) continue;

        // Вычисляем colStart/colEnd для dataCells
        let colCursor = timeProps.gridSpan;
        const mappedCells = dataCells.map((tc) => {
          const props = getCellProps(tc);
          const lines = getCellParagraphLines(tc);
          const item = {
            lines,
            vMerge: props.vMerge,
            colStart: colCursor,
            colEnd: colCursor + props.gridSpan - 1
          };
          colCursor += props.gridSpan;
          return item;
        });

        // Случай А: объединённая потоковая ячейка на все группы
        if (mappedCells.length === 1) {
          const cell = mappedCells[0];
          const entries = splitParagraphsIntoEntries(cell.lines);
          for (const entryRaw of entries) {
            const parsed = parseSingleEntry(entryRaw, {
              dayOfWeek: currentDay,
              time: currentTime,
              baseYear,
              startMonth
            });
            if (!parsed) continue;
            for (const g of groups) {
              groupsMap.get(g.name).push({ ...parsed });
            }
          }
          continue;
        }

        // Случай Б: 1-к-1 по группам (наиболее частый, обходит ручные сдвиги gridSpan в Word!)
        const isOneToOne = mappedCells.length === groups.length;

        groups.forEach((g, gIdx) => {
          let matchedCell = null;
          if (isOneToOne) {
            matchedCell = mappedCells[gIdx];
          } else {
            // Сопоставляем по пересечению диапазонов колонок
            matchedCell =
              mappedCells.find((mc) => mc.colStart <= g.colEnd && mc.colEnd >= g.colStart) || null;
          }

          if (!matchedCell) return;

          let activeLines = matchedCell.lines;
          if (matchedCell.vMerge === "cont" && activeLines.length === 0) {
            // Если это новый временной слот (сдвоенная пара) — наследуем текст сверху
            if (!isSameTimeRow && prevCellLinesByGroup[gIdx]) {
              activeLines = prevCellLinesByGroup[gIdx];
            } else {
              return;
            }
          } else if (matchedCell.vMerge === "restart" || activeLines.length > 0) {
            prevCellLinesByGroup[gIdx] = activeLines.length > 0 ? activeLines : null;
          } else if (!isSameTimeRow) {
            prevCellLinesByGroup[gIdx] = null;
          }

          if (!activeLines || activeLines.length === 0) return;

          const entries = splitParagraphsIntoEntries(activeLines);
          for (const entryRaw of entries) {
            const parsed = parseSingleEntry(entryRaw, {
              dayOfWeek: currentDay,
              time: currentTime,
              baseYear,
              startMonth
            });
            if (parsed) {
              groupsMap.get(g.name).push(parsed);
            }
          }
        });
      }
    }

    const groupsList = [...groupsMap.entries()].map(([name, lessons]) => ({
      name,
      lessons: lessons.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
    }));

    return {
      fileName,
      detectedStartDate,
      baseYear,
      groups: groupsList
    };
  }

  // ====== 5. UI ИМПОРТА ВО ВКЛАДКЕ «РАСПИСАНИЕ» ======
  let parsedDocxResult = null;

  function formatParityHint(l) {
    const parts = [];
    if (l.parity === "odd") parts.push("н.н.");
    else if (l.parity === "even") parts.push("ч.н.");
    else if (l.parity === "once" && l.specificDate) parts.push(l.specificDate.split("-").reverse().slice(0, 2).join("."));
    else if (l.parity === "dates" && l.onlyDates.length > 0) {
      parts.push(l.onlyDates.map((d) => d.split("-").reverse().slice(0, 2).join(".")).join(", "));
    } else {
      parts.push("кажд. нед.");
    }
    if (l.dateFrom) parts.push("с " + l.dateFrom.split("-").reverse().slice(0, 2).join("."));
    if (l.dateTo) parts.push("по " + l.dateTo.split("-").reverse().slice(0, 2).join("."));
    if (l.excludedDates && l.excludedDates.length > 0) {
      parts.push("кроме " + l.excludedDates.map((d) => d.split("-").reverse().slice(0, 2).join(".")).join(", "));
    }
    return parts.join(" • ");
  }

  function renderDocxGroupPreview() {
    if (!parsedDocxResult) return;
    const sel = document.getElementById("docxGroupSelect");
    const wrap = document.getElementById("docxPreviewWrap");
    const metaEl = document.getElementById("docxImportMeta");
    const commitBtn = document.getElementById("docxCommitImportBtn");
    if (!sel || !wrap) return;

    const grp = parsedDocxResult.groups.find((g) => g.name === sel.value) || parsedDocxResult.groups[0];
    if (!grp) return;

    const lessons = grp.lessons || [];
    const pairsLabel = typeof formatPairsRu === "function" ? formatPairsRu(lessons.length) : `${lessons.length} пар`;
    metaEl.textContent = `Найдено: ${pairsLabel}`;

    const dayShort = (n) => (DAY_PATTERNS.find((d) => d.num === n)?.short || "Пн");

    if (lessons.length === 0) {
      wrap.innerHTML = `<div class="hw-empty">Для этой группы пары не найдены</div>`;
      if (commitBtn) commitBtn.disabled = true;
      return;
    }

    wrap.innerHTML = `
      <table class="docx-preview-table">
        <thead>
          <tr>
            <th style="width:28px"><input type="checkbox" id="docxCheckAll" checked title="Выбрать все" /></th>
            <th>День / Время</th>
            <th>Вид</th>
            <th>Дисциплина, преподаватель, аудитория и даты</th>
            <th>Лек. / П.з.</th>
          </tr>
        </thead>
        <tbody>
          ${lessons.map((l, idx) => `
            <tr data-docx-idx="${idx}">
              <td><input type="checkbox" class="docx-row-check" checked /></td>
              <td class="docx-col-time">
                <strong>${dayShort(l.dayOfWeek)}</strong>
                <span>${esc(l.startTime)}–${esc(l.endTime)}</span>
              </td>
              <td><span class="type-pill ${typeClass(l.type)}">${esc(l.type)}</span></td>
              <td class="docx-col-info">
                <div class="docx-subj-name">${esc(l.subject)}</div>
                <div class="docx-subj-meta">
                  ${l.teacher ? `<span>👤 ${esc(l.teacher)}</span>` : ""}
                  ${l.room ? `<span>📍 ${esc(l.room)}</span>` : ""}
                  <span class="docx-parity-tag">${esc(formatParityHint(l))}</span>
                </div>
              </td>
              <td class="b-needs-cell">
                <label class="b-need-chk"><input type="checkbox" class="docx-need-lec" /> Лек.</label>
                <label class="b-need-chk"><input type="checkbox" class="docx-need-prac" /> П.з.</label>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    const updateCommitCount = () => {
      const checkedCount = wrap.querySelectorAll(".docx-row-check:checked").length;
      if (commitBtn) {
        commitBtn.disabled = checkedCount === 0;
        const pTxt = typeof formatPairsRu === "function" ? formatPairsRu(checkedCount) : `${checkedCount}`;
        commitBtn.textContent = `Импортировать (${pTxt})`;
      }
    };

    const checkAll = document.getElementById("docxCheckAll");
    if (checkAll) {
      checkAll.addEventListener("change", () => {
        wrap.querySelectorAll(".docx-row-check").forEach((cb) => { cb.checked = checkAll.checked; });
        updateCommitCount();
      });
    }
    wrap.querySelectorAll(".docx-row-check").forEach((cb) => {
      cb.addEventListener("change", updateCommitCount);
    });

    updateCommitCount();
  }

  function initDocxImporter() {
    const pickBtn = document.getElementById("docxPickFileBtn");
    const fileInput = document.getElementById("docxFileInput");
    const panel = document.getElementById("docxImportPanel");
    const groupSel = document.getElementById("docxGroupSelect");
    const startDateWrap = document.getElementById("docxStartDateWrap");
    const startDateLabel = document.getElementById("docxStartDateLabel");
    const applyStartChk = document.getElementById("docxApplyStartDate");
    const replaceChk = document.getElementById("docxReplaceExisting");
    const clearBtn = document.getElementById("docxClearImportBtn");
    const commitBtn = document.getElementById("docxCommitImportBtn");

    if (!pickBtn || !fileInput) return;

    const origStatus = document.getElementById("docxImportStatus");
    const setStatus = (msg, isError = false) => {
      if (!origStatus) return;
      if (!msg) {
        origStatus.textContent = "";
        origStatus.classList.add("hidden");
        origStatus.classList.remove("is-error");
        return;
      }
      origStatus.textContent = msg;
      origStatus.classList.remove("hidden");
      origStatus.classList.toggle("is-error", isError);
    };

    pickBtn.addEventListener("click", () => {
      fileInput.value = "";
      fileInput.click();
    });

    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;

      const origText = pickBtn.textContent;
      pickBtn.disabled = true;
      pickBtn.textContent = "Читаю файл...";
      setStatus("Разбираю таблицу расписания...");

      try {
        const lowerName = (file.name || "").toLowerCase();
        const buf = await file.arrayBuffer();
        let result = null;

        if (lowerName.endsWith(".ics")) {
          const icsText = new TextDecoder("utf-8").decode(buf);
          const cal = parseIcsCalendarText(icsText, file.name);
          result = {
            fileName: file.name,
            detectedStartDate: cal.earliestStart || "",
            baseYear: cal.baseYear,
            groups: cal.lessons.length > 0 ? [{ name: cal.name, lessons: cal.lessons }] : []
          };
        } else if (lowerName.endsWith(".zip")) {
          const icsFiles = await extractZipEntries(buf, (n) => n.toLowerCase().endsWith(".ics"));
          if (icsFiles.length === 0) {
            setStatus("Внутри .zip не найдено ни одного .ics файла календаря", true);
            showViewToast("В .zip нет .ics файлов");
            return;
          }
          const groups = [];
          let detectedStartDate = "";
          let baseYear = new Date().getFullYear();
          for (const f of icsFiles) {
            const cal = parseIcsCalendarText(f.text, f.name);
            if (cal.lessons.length > 0) {
              groups.push({ name: cal.name, lessons: cal.lessons });
              if (!detectedStartDate || (cal.earliestStart && cal.earliestStart < detectedStartDate)) {
                detectedStartDate = cal.earliestStart;
                baseYear = cal.baseYear;
              }
            }
          }
          result = { fileName: file.name, detectedStartDate, baseYear, groups };
        } else {
          const xmlStr = await extractDocxDocumentXml(buf);
          result = parseDocxScheduleXml(xmlStr, file.name);
        }

        if (!result || !result.groups || result.groups.length === 0) {
          setStatus("Не удалось найти пары или события в этом файле", true);
          showViewToast("Пары не найдены в файле");
          return;
        }

        setStatus("");
        parsedDocxResult = result;
        groupSel.innerHTML = result.groups
          .map((g) => `<option value="${esc(g.name)}">${esc(g.name)} (${g.lessons.length})</option>`)
          .join("");

        if (result.detectedStartDate && startDateWrap && startDateLabel) {
          const ruDate = result.detectedStartDate.split("-").reverse().join(".");
          startDateLabel.textContent = `Старт семестра: ${ruDate}`;
          startDateWrap.classList.remove("hidden");
          if (applyStartChk) applyStartChk.checked = true;
          const bStart = document.getElementById("batchSemesterStart");
          if (bStart && !bStart.value) bStart.value = result.detectedStartDate;
        } else if (startDateWrap) {
          startDateWrap.classList.add("hidden");
        }

        // Если дата конца семестра ещё не задана — подставляем точную дату из учебного графика РТА
        const bEnd = document.getElementById("batchSemesterEnd");
        if (bEnd && !bEnd.value && result.baseYear) {
          const startM = result.detectedStartDate ? Number(result.detectedStartDate.slice(5, 7)) : 9;
          const term = startM >= 8 ? "autumn" : "spring";
          let suggestedEnd = "";
          if (window.AcademicCalendar) {
            const prof = window.AcademicCalendar.getSelectedProfile();
            const sum = window.AcademicCalendar.computeSemesterSummary(prof, term, result.baseYear, false);
            suggestedEnd = sum.studyEndISO || "";
          }
          bEnd.value = suggestedEnd || (startM >= 8 ? `${result.baseYear}-12-31` : `${result.baseYear}-06-30`);
        }

        panel.classList.remove("hidden");
        renderDocxGroupPreview();
      } catch (err) {
        console.error("DOCX import error:", err);
        setStatus(`Ошибка чтения .docx: ${err.message || err}`, true);
        showViewToast(`Ошибка чтения .docx: ${err.message || err}`);
      } finally {
        pickBtn.disabled = false;
        pickBtn.textContent = origText;
      }
    });

    groupSel?.addEventListener("change", renderDocxGroupPreview);

    clearBtn?.addEventListener("click", () => {
      panel.classList.add("hidden");
      parsedDocxResult = null;
    });

    commitBtn?.addEventListener("click", async () => {
      if (!parsedDocxResult) return;
      const grp = parsedDocxResult.groups.find((g) => g.name === groupSel.value) || parsedDocxResult.groups[0];
      if (!grp) return;

      const rows = document.querySelectorAll("#docxPreviewWrap tbody tr[data-docx-idx]");
      const selected = [];
      rows.forEach((tr) => {
        const cb = tr.querySelector(".docx-row-check");
        if (!cb || !cb.checked) return;
        const idx = Number(tr.dataset.docxIdx);
        const item = grp.lessons[idx];
        if (!item) return;
        selected.push({
          ...item,
          needLectures: Boolean(tr.querySelector(".docx-need-lec")?.checked),
          needPracticals: Boolean(tr.querySelector(".docx-need-prac")?.checked)
        });
      });

      if (selected.length === 0) return;

      if (typeof window.pushUndoSnapshot === "function") {
        window.pushUndoSnapshot(`Импорт из Word (${grp.name})`);
      }

      if (replaceChk && replaceChk.checked) {
        state.lessons = [];
      }

      const bStartVal = document.getElementById("batchSemesterStart")?.value || "";
      const bEndVal = document.getElementById("batchSemesterEnd")?.value || "";
      if (parsedDocxResult.detectedStartDate && applyStartChk && applyStartChk.checked) {
        state.semesterStartDate = bStartVal || parsedDocxResult.detectedStartDate;
      } else if (bStartVal) {
        state.semesterStartDate = bStartVal;
      }
      if (bEndVal) {
        state.semesterEndDate = bEndVal;
      }

      for (const item of selected) {
        const subj = getOrCreateSubject(item.subject, 3, item.deptId || "", item.emoji || "");
        if (item.deptId && !subj.departmentId) subj.departmentId = item.deptId;

        state.lessons.push({
          id: uid(),
          subjectId: subj.id,
          dayOfWeek: item.dayOfWeek,
          startTime: item.startTime,
          endTime: item.endTime,
          type: item.type,
          room: item.room,
          needLectures: item.needLectures,
          needPracticals: item.needPracticals,
          teacher: item.teacher,
          parity: item.parity,
          specificDate: item.specificDate || "",
          onlyDates: Array.isArray(item.onlyDates) ? item.onlyDates : [],
          dateFrom: item.dateFrom || "",
          dateTo: item.dateTo || "",
          excludedDates: Array.isArray(item.excludedDates) ? item.excludedDates : []
        });

        rememberCatalogEntries(subj.departmentId || "", subj.name, subj.emoji, item.teacher);
      }

      await saveState();
      if (typeof window.renderSemesterSettingsUI === "function") {
        window.renderSemesterSettingsUI();
      }
      panel.classList.add("hidden");
      parsedDocxResult = null;
      document.getElementById("addModalBackdrop").classList.add("hidden");
      renderSchedule({ animate: true });
      const pTxt = typeof formatPairsRu === "function" ? formatPairsRu(selected.length) : `${selected.length}`;
      showViewToast(`Импортировано ${pTxt} (${grp.name})`);
    });
  }

  window.initDocxImporter = initDocxImporter;
  window._parseDocxScheduleXmlForTest = parseDocxScheduleXml;
})();
