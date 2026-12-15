/* =====================================================================
   СВОДНЫЙ КАЛЕНДАРНЫЙ УЧЕБНЫЙ ГРАФИК РТА (г. Люберцы)
   Приказ № 410 от 29.07.2025 — полная база факультетов, форм обучения,
   направлений, курсов, условных обозначений и авто-расчёт границ семестра
   ===================================================================== */

(function () {
  // ====== 1. УСЛОВНЫЕ ОБОЗНАЧЕНИЯ ======
  const LEGEND = {
    "": { code: "Т", short: "Учёба", label: "Теоретическое обучение", category: "study" },
    "ЗаО": { code: "ЗаО", short: "Зачёты", label: "Время, отводимое для проведения дифференцированных зачётов", category: "credit" },
    "ЗаО/+": { code: "ЗаО/+", short: "Зачёты / Экз.", label: "Часть недели — дифференцированные зачёты, часть — экзамены", category: "exam" },
    "+": { code: "+", short: "Экзамены", label: "Промежуточная аттестация (экзамены)", category: "exam" },
    "+/ПТ": { code: "+/ПТ", short: "Экз. / ПТ", label: "Половина недели — экзамены, половина — производственная (технологическая) практика", category: "practice" },
    "Р": { code: "Р", short: "Рождеств. нед.", label: "Рождественская неделя", category: "christmas" },
    "Р/К": { code: "Р/К", short: "Рожд. / Каник.", label: "Рождественская неделя / каникулы (дни СРС)", category: "christmas" },
    "К": { code: "К", short: "Каникулы", label: "Каникулы", category: "holiday" },
    "Г": { code: "Г", short: "ГИА", label: "Государственная итоговая аттестация", category: "gia" },
    "УЛ": { code: "УЛ", short: "Уст. лекции", label: "Установочные лекции", category: "intro" },
    "-": { code: "—", short: "Нет недели", label: "Неделя (или военная подготовка) отсутствует", category: "none" },
    "УП": { code: "УП", short: "Практика УП", label: "Учебная практика (получение первичных проф. умений и навыков)", category: "practice" },
    "УН": { code: "УН", short: "Практика УН", label: "Учебная практика (навыки научно-исследовательской деятельности)", category: "practice" },
    "УНИ": { code: "УНИ", short: "Практика УНИ", label: "Учебная практика (научные исследования)", category: "practice" },
    "УПП": { code: "УПП", short: "Практика УПП", label: "Учебная педагогическая / правоприменительная практика", category: "practice" },
    "УО": { code: "УО", short: "Практика УО", label: "Учебно-ознакомительная практика", category: "practice" },
    "УА": { code: "УА", short: "Практика УА", label: "Учебная аналитическая практика", category: "practice" },
    "УТ": { code: "УТ", short: "Практика УТ", label: "Учебная технологическая практика", category: "practice" },
    "УС": { code: "УС", short: "Учебный сбор", label: "Учебный сбор (программа военной подготовки)", category: "practice" },
    "ППД": { code: "ППД", short: "Практика ППД", label: "Производственная практика (проф. умения и опыт проф. деятельности)", category: "practice" },
    "НИП": { code: "НИП", short: "Практика НИП", label: "Научно-исследовательская практика", category: "practice" },
    "ПОУ": { code: "ПОУ", short: "Практика ПОУ", label: "Производственная (организационно-управленческая) практика", category: "practice" },
    "ПТ": { code: "ПТ", short: "Практика ПТ", label: "Производственная (технологическая) практика", category: "practice" },
    "ПП": { code: "ПП", short: "Практика ПП", label: "Производственная (педагогическая) практика", category: "practice" },
    "НИР": { code: "НИР", short: "НИР", label: "Научно-исследовательская работа", category: "practice" },
    "НИС": { code: "НИС", short: "НИС", label: "Научно-исследовательский семинар", category: "practice" },
    "ПД": { code: "ПД", short: "Преддипломная", label: "Производственная (преддипломная) практика", category: "practice" },
    "ПИА": { code: "ПИА", short: "Практика ПИА", label: "Производственная (инновационно-аналитическая / информ.-аналитическая)", category: "practice" },
    "ППЭ": { code: "ППЭ", short: "Практика ППЭ", label: "Производственная (проектно-экономическая)", category: "practice" },
    "ЮК": { code: "ЮК", short: "Практика ЮК", label: "Производственная практика (юридическое консультирование)", category: "practice" },
    "ПЭ": { code: "ПЭ", short: "Практика ПЭ", label: "Производственная (эксплуатационная) практика", category: "practice" },
    "ППр": { code: "ППр", short: "Практика ППр", label: "Производственная (проектная) практика", category: "practice" }
  };

  function getCodeMeta(rawCode) {
    const code = String(rawCode || "").trim();
    if (LEGEND[code]) return LEGEND[code];
    if (/^\d{2}\.\d{2}/.test(code) || code.startsWith("С:")) {
      const clean = code.replace(/^С:/, "");
      return {
        code: clean,
        short: "Сессия",
        label: `Обучение по периодам освоения модулей / сессия (${clean})`,
        category: "exam"
      };
    }
    if (code.includes("УЛ")) return LEGEND["УЛ"];
    return { code: code || "Т", short: code || "Учёба", label: code || "Теоретическое обучение", category: "study" };
  }

  // Построение массива из 52 недель (1..52) по диапазонам [[startWeek, endWeek, code], ...]
  function buildWeeks(ranges, defaultCode = "") {
    const arr = new Array(52).fill(defaultCode);
    for (const [s, e, code] of ranges) {
      for (let w = Math.max(1, s); w <= Math.min(52, e); w++) {
        arr[w - 1] = code;
      }
    }
    return arr;
  }

  // ====== 2. ПОЛНАЯ БАЗА ПРОГРАММ ИЗ СВОДНОГО ГРАФИКА РТА ======
  const PROFILES = [
    // --- ОЧНАЯ ФОРМА: СПЕЦИАЛИТЕТ (Факультет таможенного дела) ---
    {
      id: "och_ftd_spec_1",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[20,20,"ЗаО"],[21,22,"+"],[23,23,"К"],[41,41,"ЗаО"],[42,42,"ЗаО/+"],[43,44,"+"],[45,52,"К"]])
    },
    {
      id: "och_ftd_spec_2",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 2,
      weeks: buildWeeks([[18,19,"Р"],[20,20,"ЗаО"],[21,22,"+"],[23,23,"К"],[39,39,"ЗаО"],[40,42,"+"],[43,44,"УП"],[45,52,"К"]])
    },
    {
      id: "och_ftd_spec_3",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 3,
      weeks: buildWeeks([[16,16,"ЗаО"],[17,17,"+"],[18,19,"Р/К"],[20,21,"ППД"],[22,23,"+"],[41,41,"ЗаО"],[42,42,"ЗаО/+"],[43,44,"+"],[45,52,"К"]])
    },
    {
      id: "och_ftd_spec_4",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 4,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[38,38,"ЗаО"],[39,40,"+"],[41,41,"+/ПТ"],[42,44,"ПТ"],[45,52,"К"]])
    },
    {
      id: "och_ftd_spec_5",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 5,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[24,29,"ПД"],[30,35,"НИР"],[39,44,"Г"],[45,52,"К"]])
    },

    // --- ОЧНАЯ ФОРМА: БАКАЛАВРИАТ (Экономический факультет) ---
    {
      id: "och_ek_epio_1",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО, МЭ)",
      course: 1,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УО"],[45,52,"К"]])
    },
    {
      id: "och_ek_men_1",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Менеджмент",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[21,21,"ЗаО"],[22,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УО"],[45,52,"К"]])
    },
    {
      id: "och_ek_pi_1",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Прикладная информатика",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[20,20,"ЗаО"],[21,22,"+"],[23,23,"К"],[39,39,"ЗаО"],[40,40,"+"],[41,44,"УО"],[45,52,"К"]])
    },
    {
      id: "och_ek_epio_2",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 2,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УП"],[45,52,"К"]])
    },
    {
      id: "och_ek_me_2",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (МЭ)",
      course: 2,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УП"],[45,52,"К"]])
    },
    {
      id: "och_ek_men_2",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Менеджмент",
      course: 2,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УП"],[45,52,"К"]])
    },
    {
      id: "och_ek_pi_2",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Прикладная информатика",
      course: 2,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[40,40,"ЗаО"],[41,42,"+"],[43,44,"УТ"],[45,52,"К"]])
    },
    {
      id: "och_ek_epio_3",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 3,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[37,37,"ЗаО"],[38,40,"+"],[41,44,"ПТ"],[45,52,"К"]])
    },
    {
      id: "och_ek_me_3",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (МЭ)",
      course: 3,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[39,39,"ЗаО"],[40,42,"+"],[43,44,"ПТ"],[45,52,"К"]])
    },
    {
      id: "och_ek_men_3",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Менеджмент",
      course: 3,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[37,37,"ЗаО"],[38,40,"+"],[41,44,"ПТ"],[45,52,"К"]])
    },
    {
      id: "och_ek_pi_3",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Прикладная информатика",
      course: 3,
      weeks: buildWeeks([[15,15,"ЗаО"],[16,17,"УТ"],[18,19,"Р/К"],[20,21,"УТ"],[22,23,"+"],[37,37,"ЗаО"],[38,40,"+"],[41,44,"ПЭ"],[45,52,"К"]])
    },
    {
      id: "och_ek_epio_4",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 4,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[31,32,"+"],[33,36,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },
    {
      id: "och_ek_me_4",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (МЭ)",
      course: 4,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[31,32,"+"],[33,36,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },
    {
      id: "och_ek_men_4",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Менеджмент",
      course: 4,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[31,32,"+"],[33,36,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },
    {
      id: "och_ftd_tov_4",
      form: "Очная",
      faculty: "Факультет таможенного дела",
      level: "Бакалавриат",
      program: "Товароведение",
      course: 4,
      weeks: buildWeeks([[16,17,"НИР"],[18,19,"Р/К"],[20,21,"НИР"],[22,23,"+"],[29,36,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },
    {
      id: "och_ek_pi_4",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Прикладная информатика",
      course: 4,
      weeks: buildWeeks([[15,15,"ЗаО"],[16,17,"НИР"],[18,19,"Р/К"],[20,21,"НИР"],[22,23,"+"],[31,32,"+"],[33,36,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },

    // --- ОЧНАЯ ФОРМА: БАКАЛАВРИАТ (Юридический факультет) ---
    {
      id: "och_jur_bak_1",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[20,20,"ЗаО"],[21,22,"+"],[23,23,"К"],[41,41,"ЗаО"],[42,44,"+"],[45,52,"К"]])
    },
    {
      id: "och_jur_bak_2",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 2,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[41,41,"ЗаО"],[42,42,"+"],[43,44,"УПП"],[45,52,"К"]])
    },
    {
      id: "och_jur_bak_3",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 3,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[37,37,"ЗаО"],[38,40,"+"],[41,44,"ППр"],[45,52,"К"]])
    },
    {
      id: "och_jur_bak_4",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 4,
      weeks: buildWeeks([[17,17,"ЗаО"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[32,32,"ЗаО"],[33,34,"+"],[35,38,"ПД"],[41,44,"Г"],[45,52,"К"]])
    },

    // --- ВОЕННЫЙ УЧЕБНЫЙ ЦЕНТР ---
    {
      id: "och_vuc_1",
      form: "Очная",
      faculty: "Военный учебный центр",
      level: "Военная подготовка",
      program: "Программа военной подготовки",
      course: 1,
      weeks: buildWeeks([[1,2,"-"],[18,19,"Р"],[20,22,"-"],[39,52,"-"]])
    },
    {
      id: "och_vuc_2",
      form: "Очная",
      faculty: "Военный учебный центр",
      level: "Военная подготовка",
      program: "Программа военной подготовки",
      course: 2,
      weeks: buildWeeks([[1,2,"-"],[18,19,"Р"],[20,22,"-"],[39,44,"-"],[45,49,"УС"],[50,52,"-"]])
    },

    // --- ОЧНАЯ ФОРМА: МАГИСТРАТУРА ---
    {
      id: "och_ek_mag_1",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ЭИПВЭД)",
      course: 1,
      weeks: buildWeeks([[14,17,"УН"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[38,41,"УА"],[42,44,"+"],[45,52,"К"]])
    },
    {
      id: "och_jur_mag_1",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Магистратура",
      program: "Юриспруденция (ППСВЭД)",
      course: 1,
      weeks: buildWeeks([[12,17,"УН"],[18,19,"Р"],[21,22,"+"],[23,23,"К"],[38,40,"+"],[41,44,"ЮК"],[45,52,"К"]])
    },
    {
      id: "och_ek_mag_2",
      form: "Очная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ВЭДиМБ)",
      course: 2,
      weeks: buildWeeks([[16,17,"ПОУ"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[24,29,"ППД"],[30,37,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },
    {
      id: "och_jur_mag_2",
      form: "Очная",
      faculty: "Юридический факультет",
      level: "Магистратура",
      program: "Юриспруденция (ППСВЭД)",
      course: 2,
      weeks: buildWeeks([[16,17,"ЮК"],[18,19,"Р"],[20,22,"+"],[23,23,"К"],[24,29,"НИР"],[30,37,"ПД"],[39,44,"Г"],[45,52,"К"]])
    },

    // --- ОЧНО-ЗАОЧНАЯ ФОРМА: БАКАЛАВРИАТ ---
    {
      id: "oz_jur_1",
      form: "Очно-заочная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[21,22,"+"],[23,23,"К"],[43,44,"+"],[45,52,"К"]])
    },
    {
      id: "oz_ek_1",
      form: "Очно-заочная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 1,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[43,44,"+"],[45,52,"К"]])
    },
    {
      id: "oz_jur_2",
      form: "Очно-заочная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 2,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[43,44,"+"],[45,52,"К"]])
    },
    {
      id: "oz_jur_3",
      form: "Очно-заочная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 3,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[41,42,"+"],[43,44,"УПП"],[45,52,"К"]])
    },
    {
      id: "oz_jur_4",
      form: "Очно-заочная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 4,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[39,40,"+"],[41,44,"ППр"],[45,52,"К"]])
    },
    {
      id: "oz_ek_4",
      form: "Очно-заочная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 4,
      weeks: buildWeeks([[18,19,"Р"],[20,22,"+"],[23,23,"К"],[24,27,"ПТ"],[42,44,"+"],[45,52,"К"]])
    },
    {
      id: "oz_jur_5",
      form: "Очно-заочная",
      faculty: "Юридический факультет",
      level: "Бакалавриат",
      program: "Юриспруденция",
      course: 5,
      weeks: buildWeeks([[11,11,"+"],[12,15,"ПД"],[18,19,"Р"],[20,23,"Г"],[24,26,"К"],[27,52,"-"]])
    },
    {
      id: "oz_ek_5",
      form: "Очно-заочная",
      faculty: "Экономический факультет",
      level: "Бакалавриат",
      program: "Экономика (ЭПиО)",
      course: 5,
      weeks: buildWeeks([[9,10,"+"],[11,14,"ПД"],[16,17,"К"],[18,19,"Р"],[20,25,"Г"],[26,26,"К"],[27,52,"-"]])
    },

    // --- ЗАОЧНАЯ ФОРМА: СПЕЦИАЛИТЕТ (Факультет таможенного дела) ---
    {
      id: "zaoch_ftd_1",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 1,
      weeks: buildWeeks([[9,9,"УЛ"],[14,16,"03.12-20.12"],[18,19,"Р"],[38,40,"18.05-06.06"],[45,52,"К"]])
    },
    {
      id: "zaoch_ftd_2",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 2,
      weeks: buildWeeks([[13,15,"24.11-13.12"],[18,19,"Р"],[37,39,"12.05-31.05"],[45,52,"К"]])
    },
    {
      id: "zaoch_ftd_3",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 3,
      weeks: buildWeeks([[1,2,"К"],[11,14,"11.11-05.12"],[18,19,"Р"],[31,34,"01.04-25.04"],[38,39,"УП"],[45,52,"К"]])
    },
    {
      id: "zaoch_ftd_4",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело",
      course: 4,
      weeks: buildWeeks([[1,2,"К"],[10,13,"05.11-29.11"],[14,15,"ППД"],[18,19,"Р"],[28,31,"11.03-04.04"],[45,52,"К"]])
    },
    {
      id: "zaoch_ftd_5",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело (ТП, ОТК)",
      course: 5,
      weeks: buildWeeks([[1,2,"К"],[7,10,"08.10-01.11"],[18,19,"Р"],[22,25,"28.01-21.02"],[28,31,"ППД"],[45,52,"К"]])
    },
    {
      id: "zaoch_ftd_6",
      form: "Заочная",
      faculty: "Факультет таможенного дела",
      level: "Специалитет",
      program: "Таможенное дело (ТП, ОТК)",
      course: 6,
      weeks: buildWeeks([[1,2,"К"],[5,8,"01.10-25.10"],[11,13,"ПТ"],[18,19,"Р"],[21,26,"ПД"],[28,31,"11.03-04.04"],[32,37,"НИР"],[40,45,"Г"],[46,52,"К"]])
    },

    // --- ЗАОЧНАЯ ФОРМА: МАГИСТРАТУРА ---
    {
      id: "zaoch_ek_mag_ved_1",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ВЭДиМБ)",
      course: 1,
      weeks: buildWeeks([[5,5,"УЛ"],[14,16,"03.12-20.12"],[18,19,"Р"],[23,23,"К"],[32,34,"06.04-25.04"],[39,40,"УН"],[41,44,"УА"],[45,52,"К"]])
    },
    {
      id: "zaoch_ek_mag_eip_1",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ЭИПВЭД)",
      course: 1,
      weeks: buildWeeks([[5,5,"УЛ"],[14,16,"03.12-20.12"],[18,19,"Р"],[23,23,"К"],[32,34,"06.04-25.04"],[37,38,"УН"],[39,44,"УА"],[45,52,"К"]])
    },
    {
      id: "zaoch_ek_mag_men_1",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Менеджмент (ФЭБ)",
      course: 1,
      weeks: buildWeeks([[5,5,"УЛ"],[13,15,"26.11-13.12"],[18,19,"Р"],[23,23,"К"],[31,33,"30.03-18.04"],[39,42,"УО"],[43,44,"НИР"],[45,52,"К"]])
    },
    {
      id: "zaoch_jur_mag_1",
      form: "Заочная",
      faculty: "Юридический факультет",
      level: "Магистратура",
      program: "Юриспруденция (ЮФиТС, АД, ПрПД)",
      course: 1,
      weeks: buildWeeks([[5,5,"УЛ"],[11,13,"12.11-29.11"],[18,19,"Р"],[23,23,"К"],[32,37,"УН"],[38,40,"18.05-06.06"],[45,52,"К"]])
    },
    {
      id: "zaoch_ek_mag_ved_2",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ВЭДиМБ)",
      course: 2,
      weeks: buildWeeks([[3,6,"УН"],[7,9,"13.10-01.11"],[18,19,"Р"],[23,23,"К"],[27,29,"12.03-31.03"],[37,38,"ПОУ"],[39,42,"ППД"],[43,44,"ПД"],[45,52,"К"]])
    },
    {
      id: "zaoch_ek_mag_men_2",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Менеджмент (ФЭБ, ИТУТД)",
      course: 2,
      weeks: buildWeeks([[10,13,"06.11-25.11"],[14,17,"НИР"],[18,19,"Р"],[23,23,"К"],[29,31,"23.03-11.04"],[37,42,"ППД"],[45,52,"К"]])
    },
    {
      id: "zaoch_jur_mag_2",
      form: "Заочная",
      faculty: "Юридический факультет",
      level: "Магистратура",
      program: "Юриспруденция (ППСВЭД, АД, ПрПД)",
      course: 2,
      weeks: buildWeeks([[5,10,"ЮК"],[11,13,"10.11-29.11"],[18,19,"Р"],[23,23,"К"],[32,34,"06.04-25.04"],[39,44,"НИР"],[45,52,"К"]])
    },
    {
      id: "zaoch_ek_mag_3",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Экономика (ЭИПВЭД)",
      course: 3,
      weeks: buildWeeks([[1,8,"ПД"],[12,17,"Г"],[18,19,"Р/К"],[20,22,"К"],[23,52,"-"]])
    },
    {
      id: "zaoch_ek_mag_men_3",
      form: "Заочная",
      faculty: "Экономический факультет",
      level: "Магистратура",
      program: "Менеджмент (ФЭБ, ИТУТД)",
      course: 3,
      weeks: buildWeeks([[1,8,"ПД"],[12,17,"Г"],[18,19,"Р/К"],[20,22,"К"],[23,52,"-"]])
    },
    {
      id: "zaoch_jur_mag_3",
      form: "Заочная",
      faculty: "Юридический факультет",
      level: "Магистратура",
      program: "Юриспруденция (ППСВЭД, АД, ПрПД)",
      course: 3,
      weeks: buildWeeks([[1,8,"ПД"],[12,17,"Г"],[18,19,"Р/К"],[20,22,"К"],[23,52,"-"]])
    }
  ];

  // ====== 3. РАСЧЁТ ДАТ 52 НЕДЕЛЬ ДЛЯ ЛЮБОГО УЧЕБНОГО ГОДА ======
  function fmtIsoLocal(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function fmtRuShort(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}.${m}`;
  }

  function fmtRuFull(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}.${m}.${y}`;
  }

  function getAcademicYearWeeks(startYear) {
    // 1-я учебная неделя — неделя, содержащая 1 сентября
    const sep1 = new Date(startYear, 8, 1);
    const dow = sep1.getDay(); // 0=вс, 1=пн...
    const shiftToMon = dow === 0 ? -6 : 1 - dow;
    const week1Mon = new Date(startYear, 8, 1 + shiftToMon);

    const aug31Next = new Date(startYear + 1, 7, 31);
    const weeks = [];
    for (let i = 0; i < 52; i++) {
      const mon = new Date(week1Mon.getFullYear(), week1Mon.getMonth(), week1Mon.getDate() + i * 7);
      const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      // Для 1-й недели старт не раньше 1 сентября; для 52-й недели покрываем хвост до 31 августа
      const start = i === 0 && mon < sep1 ? sep1 : mon;
      const end = i === 51 && sun < aug31Next ? aug31Next : sun;
      // Месяц определяем по четвергу недели (ISO), но 1-я неделя всегда относится к сентябрю (8)
      const thu = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
      weeks.push({
        num: i + 1,
        startDate: start,
        endDate: end,
        startISO: fmtIsoLocal(start),
        endISO: fmtIsoLocal(end),
        monthIdx: i === 0 ? 8 : thu.getMonth()
      });
    }
    return weeks;
  }

  function getAcademicStartYearForDate(date) {
    const y = date.getFullYear();
    const m = date.getMonth(); // 0..11; с сентября (8) начинается новый уч. год
    return m >= 8 ? y : y - 1;
  }

  function inferAcademicYearFromSemester(sem) {
    if (sem && sem.startDate && /^\d{4}-\d{2}-\d{2}$/.test(sem.startDate)) {
      const d = new Date(sem.startDate + "T12:00:00");
      if (!Number.isNaN(d.getTime())) return getAcademicStartYearForDate(d);
    }
    const mYear = String(sem?.name || "").match(/\b(20\d{2})\b/);
    if (mYear) {
      const y = Number(mYear[1]);
      const term = typeof inferSemesterTerm === "function" ? inferSemesterTerm(sem) : "autumn";
      return term === "spring" ? y - 1 : y;
    }
    return getAcademicStartYearForDate(new Date());
  }

  function getSelectedProfile() {
    const id = state?.settings?.academicProfileId || "och_ftd_spec_3";
    return PROFILES.find((p) => p.id === id) || PROFILES.find((p) => p.id === "och_ftd_spec_3") || PROFILES[0];
  }

  function getSelectedAcademicYear() {
    const saved = Number(state?.settings?.academicYear);
    if (saved >= 2023 && saved <= 2035) return saved;
    const sem = typeof getActiveSemester === "function" ? getActiveSemester() : null;
    return inferAcademicYearFromSemester(sem);
  }

  // Возвращает учебный период для конкретной даты (для баннеров в расписании и месячном виде)
  function getAcademicPeriodForDate(date) {
    if (!state?.settings?.academicCalendarEnabled && state?.settings?.academicCalendarEnabled !== undefined) {
      return null;
    }
    const profile = getSelectedProfile();
    if (!profile) return null;

    const acYear = getAcademicStartYearForDate(date);
    const weeks = getAcademicYearWeeks(acYear);
    const dISO = fmtIsoLocal(date);
    const w = weeks.find((wk) => dISO >= wk.startISO && dISO <= wk.endISO);
    if (!w) return null;

    const code = profile.weeks[w.num - 1] || "";
    const meta = getCodeMeta(code);
    return {
      weekNum: w.num,
      startISO: w.startISO,
      endISO: w.endISO,
      code,
      ...meta,
      isSpecial: meta.category !== "study",
      profile
    };
  }

  // Расчёт границ теоретического обучения, зачётов, сессии, практик и каникул для полугодия
  function computeSemesterSummary(profile, term, academicYear, includeCreditWeek = false) {
    const weeks = getAcademicYearWeeks(academicYear);
    const isSpring = term === "spring";
    const rangeStart = isSpring ? 24 : 1;
    const rangeEnd = isSpring ? 52 : 23;

    const studyWeeks = [];
    const creditWeeks = [];
    const examWeeks = [];
    const practiceWeeks = [];
    const holidayWeeks = [];
    const giaWeeks = [];

    for (let wn = rangeStart; wn <= rangeEnd; wn++) {
      const code = profile.weeks[wn - 1] || "";
      const meta = getCodeMeta(code);
      const wk = weeks[wn - 1];
      if (!wk) continue;

      if (meta.category === "study") studyWeeks.push({ wn, code, wk });
      else if (meta.category === "credit") creditWeeks.push({ wn, code, wk });
      else if (meta.category === "exam") examWeeks.push({ wn, code, wk });
      else if (meta.category === "practice") practiceWeeks.push({ wn, code, wk });
      else if (meta.category === "holiday" || meta.category === "christmas") holidayWeeks.push({ wn, code, wk });
      else if (meta.category === "gia") giaWeeks.push({ wn, code, wk });
    }

    // Определяем основной блок теоретического обучения (для ЗаО по желанию включаем неделю ЗаО)
    const activeStudy = includeCreditWeek
      ? [...studyWeeks, ...creditWeeks].sort((a, b) => a.wn - b.wn)
      : studyWeeks;

    let studyStartISO = activeStudy.length > 0 ? activeStudy[0].wk.startISO : "";
    let studyEndISO = activeStudy.length > 0 ? activeStudy[activeStudy.length - 1].wk.endISO : "";

    // Особый случай: в 5 курсе / 4 курсе весной может быть 2 недели учёбы перед ГИА, а если учёбы нет (сплошная практика/ГИА)
    if (!studyStartISO && practiceWeeks.length > 0) {
      studyStartISO = practiceWeeks[0].wk.startISO;
      studyEndISO = practiceWeeks[practiceWeeks.length - 1].wk.endISO;
    }

    const formatRanges = (arr) => {
      if (arr.length === 0) return "—";
      const groups = [];
      for (const item of arr) {
        const prev = groups[groups.length - 1];
        if (prev && item.wn === prev.lastWn + 1 && item.code === prev.code) {
          prev.lastWn = item.wn;
          prev.endISO = item.wk.endISO;
        } else {
          groups.push({ startISO: item.wk.startISO, endISO: item.wk.endISO, lastWn: item.wn, code: item.code });
        }
      }
      return groups
        .map((g) => `${fmtRuShort(g.startISO)}–${fmtRuShort(g.endISO)}${g.code && g.code !== "+" && g.code !== "К" && g.code !== "ЗаО" && !/^\d/.test(g.code) ? ` (${g.code})` : ""}`)
        .join(", ");
    };

    return {
      studyStartISO,
      studyEndISO,
      studyWeeksCount: studyWeeks.length,
      creditText: formatRanges(creditWeeks),
      examText: formatRanges(examWeeks),
      practiceText: formatRanges(practiceWeeks),
      holidayText: formatRanges(holidayWeeks),
      giaText: formatRanges(giaWeeks)
    };
  }

  // ====== 4. UI МОДАЛКИ «УЧЕБНЫЙ ГРАФИК РТА» И СИНХРОНИЗАЦИЯ ======
  const MONTH_NAMES_SHORT = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];
  const MONTH_NAMES_FULL = [
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
  ];

  function romanCourse(n) {
    return ["I", "II", "III", "IV", "V", "VI"][Number(n) - 1] || String(n);
  }

  function openAcademicCalendarModal() {
    if (typeof closeKebabMenu === "function") closeKebabMenu();
    syncCalendarSelectorsFromState();
    renderAcademicCalendarBody();
    document.getElementById("academicCalBackdrop")?.classList.remove("hidden");
  }

  function closeAcademicCalendarModal() {
    document.getElementById("academicCalBackdrop")?.classList.add("hidden");
  }

  function populateCascadingSelectors(selectedProfile) {
    const formSel = document.getElementById("acFormSelect");
    const facSel = document.getElementById("acFacultySelect");
    const progSel = document.getElementById("acProgramSelect");
    const courseSel = document.getElementById("acCourseSelect");
    const yearSel = document.getElementById("acYearSelect");
    if (!formSel || !facSel || !progSel || !courseSel) return;

    const forms = [...new Set(PROFILES.map((p) => p.form))];
    formSel.innerHTML = forms.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("");
    formSel.value = selectedProfile.form;

    const byForm = PROFILES.filter((p) => p.form === selectedProfile.form);
    const faculties = [...new Set(byForm.map((p) => p.faculty))];
    facSel.innerHTML = faculties.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("");
    facSel.value = faculties.includes(selectedProfile.faculty) ? selectedProfile.faculty : faculties[0];

    const byFac = byForm.filter((p) => p.faculty === facSel.value);
    const progKey = (p) => `${p.level}::${p.program}`;
    const uniqProgs = [];
    const seen = new Set();
    for (const p of byFac) {
      const k = progKey(p);
      if (!seen.has(k)) {
        seen.add(k);
        uniqProgs.push({ key: k, level: p.level, program: p.program });
      }
    }
    progSel.innerHTML = uniqProgs
      .map((u) => `<option value="${esc(u.key)}">${esc(u.level)}: ${esc(u.program)}</option>`)
      .join("");
    const curProgKey = progKey(selectedProfile);
    progSel.value = seen.has(curProgKey) ? curProgKey : uniqProgs[0].key;

    const byProg = byFac.filter((p) => progKey(p) === progSel.value).sort((a, b) => a.course - b.course);
    courseSel.innerHTML = byProg
      .map((p) => `<option value="${esc(p.id)}">${romanCourse(p.course)} курс (${p.course})</option>`)
      .join("");
    const matched = byProg.find((p) => p.id === selectedProfile.id) || byProg.find((p) => p.course === selectedProfile.course) || byProg[0];
    courseSel.value = matched.id;

    if (yearSel) {
      const curYear = getSelectedAcademicYear();
      const years = [2025, 2026, 2027, 2028];
      if (!years.includes(curYear) && curYear >= 2023 && curYear <= 2035) {
        years.push(curYear);
        years.sort((a, b) => a - b);
      }
      yearSel.innerHTML = years.map((y) => `<option value="${y}">${y}/${y + 1}</option>`).join("");
      yearSel.value = String(years.includes(curYear) ? curYear : 2026);
    }

    return matched;
  }

  function syncCalendarSelectorsFromState() {
    const profile = getSelectedProfile();
    populateCascadingSelectors(profile);
    updateProfileSummaryBadges();
  }

  function updateProfileSummaryBadges() {
    const profile = getSelectedProfile();
    const year = getSelectedAcademicYear();
    const text = `${profile.faculty} • ${profile.form}, ${profile.level}: ${profile.program}, ${romanCourse(profile.course)} курс (${year}/${year + 1})`;
    const settingsSummary = document.getElementById("settingsAcProfileLabel");
    if (settingsSummary) settingsSummary.textContent = text;
    const batchSummary = document.getElementById("batchAcProfileHint");
    if (batchSummary) batchSummary.textContent = `${profile.program} (${romanCourse(profile.course)} курс, ${profile.form})`;
  }

  function renderAcademicCalendarBody() {
    const body = document.getElementById("academicCalBody");
    const subtitle = document.getElementById("academicCalSubtitle");
    if (!body) return;

    const profile = getSelectedProfile();
    const acYear = getSelectedAcademicYear();
    const weeks = getAcademicYearWeeks(acYear);
    const includeCredit = Boolean(document.getElementById("acIncludeCreditWeek")?.checked);
    const showAllTable = Boolean(document.getElementById("acShowAllPrograms")?.checked);

    const activeSem = typeof getActiveSemester === "function" ? getActiveSemester() : null;
    const activeTerm = activeSem && typeof inferSemesterTerm === "function" ? inferSemesterTerm(activeSem) : "autumn";

    const autumnSum = computeSemesterSummary(profile, "autumn", acYear, includeCredit);
    const springSum = computeSemesterSummary(profile, "spring", acYear, includeCredit);
    const activeSum = activeTerm === "spring" ? springSum : autumnSum;

    if (subtitle) {
      subtitle.textContent = `${profile.faculty} • ${profile.form} • ${profile.level}: ${profile.program}, ${romanCourse(profile.course)} курс (${acYear}/${acYear + 1})`;
    }

    const todayISO = fmtIsoLocal(new Date());

    // Группируем 52 недели по месяцам (Сен..Авг) для наглядной сетки
    const monthOrder = [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7];
    const weeksByMonth = monthOrder.map((mIdx) => ({
      mIdx,
      name: MONTH_NAMES_FULL[mIdx],
      short: MONTH_NAMES_SHORT[mIdx],
      items: weeks.filter((w) => w.monthIdx === mIdx)
    }));

    const timelineHtml = `
      <div class="ac-timeline-scroll">
        <div class="ac-timeline-grid">
          ${weeksByMonth.map((mg) => `
            <div class="ac-month-group">
              <div class="ac-month-head">${mg.name}</div>
              <div class="ac-month-weeks">
                ${mg.items.map((w) => {
                  const rawCode = profile.weeks[w.num - 1] || "";
                  const meta = getCodeMeta(rawCode);
                  const isCurrent = todayISO >= w.startISO && todayISO <= w.endISO;
                  const displayCode = rawCode || "Т";
                  return `
                    <div class="ac-week-cell cat-${meta.category}${isCurrent ? " is-current-week" : ""}"
                         title="Неделя ${w.num} (${fmtRuFull(w.startISO)} — ${fmtRuFull(w.endISO)}): ${esc(meta.label)}">
                      <span class="ac-wk-num">Н${w.num}</span>
                      <span class="ac-wk-code">${esc(displayCode.length > 7 ? meta.short : displayCode)}</span>
                      <span class="ac-wk-dates">${fmtRuShort(w.startISO)}</span>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    // Сводная таблица всех направлений (по желанию)
    let allTableHtml = "";
    if (showAllTable) {
      const sameForm = PROFILES.filter((p) => p.form === profile.form);
      allTableHtml = `
        <section class="inset-panel ac-all-panel">
          <div class="panel-label mb-6">Сводный график — ${esc(profile.form)} форма (${acYear}/${acYear + 1})</div>
          <div class="ac-matrix-wrap">
            <table class="ac-matrix-table">
              <thead>
                <tr>
                  <th class="ac-sticky-col">Курс / Направление</th>
                  ${weeks.map((w) => `<th title="${fmtRuFull(w.startISO)}–${fmtRuFull(w.endISO)}">${w.num}</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${sameForm.map((p) => `
                  <tr class="${p.id === profile.id ? "is-selected-row" : ""}" data-pick-profile="${esc(p.id)}">
                    <td class="ac-sticky-col" title="${esc(p.faculty)} • ${esc(p.level)}">
                      <strong>${romanCourse(p.course)}</strong> ${esc(p.program)}
                    </td>
                    ${p.weeks.map((c, idx) => {
                      const m = getCodeMeta(c);
                      return `<td class="ac-mcell cat-${m.category}" title="Нед. ${idx + 1} (${fmtRuShort(weeks[idx].startISO)}): ${esc(m.label)}">${esc(c.length > 5 ? "•" : c)}</td>`;
                    }).join("")}
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </section>
      `;
    }

    // Ключевые условные обозначения
    const legendOrder = ["", "ЗаО", "+", "Р", "К", "Г", "УП", "УО", "УН", "УТ", "УПП", "УА", "УС", "ППД", "ПТ", "ПД", "НИР", "ПОУ", "ЮК", "ППр", "ПЭ", "УЛ", "-"];
    const legendHtml = legendOrder
      .map((k) => {
        const m = LEGEND[k];
        if (!m) return "";
        return `
          <div class="ac-legend-item">
            <span class="ac-legend-swatch cat-${m.category}">${esc(k || "Т")}</span>
            <span>${esc(m.label)}</span>
          </div>
        `;
      })
      .join("");

    body.innerHTML = `
      <div class="ac-semesters-grid">
        <section class="inset-panel ac-sem-card${activeTerm === "autumn" ? " is-active-term" : ""}">
          <div class="panel-row-between">
            <span class="panel-label">🍂 Осенний семестр (${acYear})</span>
            ${activeTerm === "autumn" ? `<span class="settings-current-pill">Текущий</span>` : ""}
          </div>
          <div class="ac-sem-lines">
            <div><span>Теорет. обучение:</span> <strong>${autumnSum.studyStartISO ? `${fmtRuFull(autumnSum.studyStartISO)} — ${fmtRuFull(autumnSum.studyEndISO)}` : "—"}</strong></div>
            <div><span>Диф. зачёты (ЗаО):</span> <strong>${esc(autumnSum.creditText)}</strong></div>
            <div><span>Экзамены (+):</span> <strong>${esc(autumnSum.examText)}</strong></div>
            ${autumnSum.practiceText !== "—" ? `<div><span>Практика:</span> <strong>${esc(autumnSum.practiceText)}</strong></div>` : ""}
            <div><span>Каникулы / Рожд.:</span> <strong>${esc(autumnSum.holidayText)}</strong></div>
            ${autumnSum.giaText !== "—" ? `<div><span>ГИА (Г):</span> <strong>${esc(autumnSum.giaText)}</strong></div>` : ""}
          </div>
        </section>

        <section class="inset-panel ac-sem-card${activeTerm === "spring" ? " is-active-term" : ""}">
          <div class="panel-row-between">
            <span class="panel-label">🌿 Весенний семестр (${acYear + 1})</span>
            ${activeTerm === "spring" ? `<span class="settings-current-pill">Текущий</span>` : ""}
          </div>
          <div class="ac-sem-lines">
            <div><span>Теорет. обучение:</span> <strong>${springSum.studyStartISO ? `${fmtRuFull(springSum.studyStartISO)} — ${fmtRuFull(springSum.studyEndISO)}` : "—"}</strong></div>
            <div><span>Диф. зачёты (ЗаО):</span> <strong>${esc(springSum.creditText)}</strong></div>
            <div><span>Экзамены (+):</span> <strong>${esc(springSum.examText)}</strong></div>
            ${springSum.practiceText !== "—" ? `<div><span>Практика:</span> <strong>${esc(springSum.practiceText)}</strong></div>` : ""}
            <div><span>Каникулы:</span> <strong>${esc(springSum.holidayText)}</strong></div>
            ${springSum.giaText !== "—" ? `<div><span>ГИА (Г):</span> <strong>${esc(springSum.giaText)}</strong></div>` : ""}
          </div>
        </section>
      </div>

      <section class="inset-panel">
        <div class="panel-row-between">
          <span class="panel-label">График по неделям (${acYear}/${acYear + 1})</span>
          <span class="ac-note-inline">Наведи на неделю, чтобы увидеть точные даты и расшифровку</span>
        </div>
        ${timelineHtml}
        <div class="ac-apply-bar">
          <label class="inline-check-sm">
            <input type="checkbox" id="acIncludeCreditWeek" ${includeCredit ? "checked" : ""} />
            <span>Включать неделю диф. зачётов (ЗаО) в срок показа пар</span>
          </label>
          <button type="button" class="aqua-btn small-btn" id="acApplyBoundsBtn">
            ✓ Применить даты (${activeTerm === "spring" ? "Весна" : "Осень"}: по ${fmtRuFull(activeSum.studyEndISO) || "—"})
          </button>
        </div>
      </section>

      ${allTableHtml}

      <details class="editor-accordion">
        <summary class="accordion-summary">📖 Условные обозначения календарного графика РТА</summary>
        <div class="ac-legend-grid">${legendHtml}</div>
      </details>
    `;

    // Привязываем события внутри перерисованного тела
    document.getElementById("acIncludeCreditWeek")?.addEventListener("change", renderAcademicCalendarBody);
    document.getElementById("acApplyBoundsBtn")?.addEventListener("click", () => {
      applyCalendarBoundsToActiveSemester({ includeCredit: Boolean(document.getElementById("acIncludeCreditWeek")?.checked), keepCustomStart: false });
    });
    body.querySelectorAll("tr[data-pick-profile]").forEach((tr) => {
      tr.addEventListener("click", async () => {
        await selectAcademicProfileById(tr.dataset.pickProfile, { autoApplyBounds: false });
      });
    });
  }

  async function applyCalendarBoundsToActiveSemester({ includeCredit = false, keepCustomStart = true } = {}) {
    const profile = getSelectedProfile();
    const sem = typeof getActiveSemester === "function" ? getActiveSemester() : null;
    if (!profile || !sem) return;

    const acYear = keepCustomStart ? inferAcademicYearFromSemester(sem) : getSelectedAcademicYear();
    const term = typeof inferSemesterTerm === "function" ? inferSemesterTerm(sem) : "autumn";
    const sum = computeSemesterSummary(profile, term, acYear, includeCredit);

    if (typeof window.pushUndoSnapshot === "function") {
      window.pushUndoSnapshot("Изменение границ семестра");
    }

    sem.course = profile.course;
    if (sum.studyStartISO && (!keepCustomStart || !state.semesterStartDate || (sum.studyEndISO && sum.studyEndISO < state.semesterStartDate))) {
      state.semesterStartDate = sum.studyStartISO;
    }
    if (sum.studyEndISO) {
      state.semesterEndDate = sum.studyEndISO;
    }
    syncActiveSemesterFromState();
    bindActiveSemesterToState();
    await saveState();
    if (typeof window.renderSemesterSettingsUI === "function") window.renderSemesterSettingsUI();
    updateProfileSummaryBadges();
    renderSchedule({ animate: false });
    showViewToast(`Границы семестра обновлены: ${fmtRuFull(state.semesterStartDate)} — ${fmtRuFull(state.semesterEndDate)}`);
  }

  async function selectAcademicProfileById(profileId, { autoApplyBounds = false } = {}) {
    const profile = PROFILES.find((p) => p.id === profileId);
    if (!profile) return;
    if (!state.settings) state.settings = {};
    state.settings.academicProfileId = profile.id;

    // Синхронизируем курс активного семестра с выбранным в графике
    const sem = typeof getActiveSemester === "function" ? getActiveSemester() : null;
    if (sem && profile.course >= 1 && profile.course <= 6) {
      sem.course = profile.course;
      bindActiveSemesterToState();
    }

    populateCascadingSelectors(profile);
    updateProfileSummaryBadges();

    if (autoApplyBounds) {
      await applyCalendarBoundsToActiveSemester({
        includeCredit: Boolean(document.getElementById("acIncludeCreditWeek")?.checked),
        keepCustomStart: true
      });
    } else {
      await saveState();
      if (typeof window.renderSemesterSettingsUI === "function") window.renderSemesterSettingsUI();
      renderSchedule({ animate: false });
    }
    renderAcademicCalendarBody();
  }

  function initAcademicCalendar() {
    const iconEl = document.getElementById("academicCalHeaderEmoji");
    if (iconEl && typeof renderIosEmoji === "function") {
      iconEl.innerHTML = renderIosEmoji("🗓️", 20);
    }
    const menuIconEl = document.getElementById("menuIconAcCal");
    if (menuIconEl && typeof renderIosEmoji === "function") {
      menuIconEl.innerHTML = renderIosEmoji("🗓️", 16);
    }

    document.getElementById("menuAcademicCalBtn")?.addEventListener("click", openAcademicCalendarModal);
    document.getElementById("settingsOpenAcCalBtn")?.addEventListener("click", () => {
      if (typeof closeSettingsModal === "function") closeSettingsModal();
      openAcademicCalendarModal();
    });
    document.getElementById("batchOpenAcCalBtn")?.addEventListener("click", openAcademicCalendarModal);
    document.getElementById("batchAutoBoundsBtn")?.addEventListener("click", () => {
      applyCalendarBoundsToActiveSemester({ includeCredit: false, keepCustomStart: true });
    });

    document.getElementById("closeAcademicCalBtn")?.addEventListener("click", closeAcademicCalendarModal);
    document.getElementById("academicCalBackdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "academicCalBackdrop") closeAcademicCalendarModal();
    });

    const onCascadeChange = async () => {
      const form = document.getElementById("acFormSelect")?.value;
      const faculty = document.getElementById("acFacultySelect")?.value;
      const progVal = document.getElementById("acProgramSelect")?.value || "";
      const [level, program] = progVal.split("::");
      const curProfile = getSelectedProfile();

      const candidate =
        PROFILES.find((p) => p.form === form && p.faculty === faculty && p.level === level && p.program === program && p.course === curProfile.course) ||
        PROFILES.find((p) => p.form === form && p.faculty === faculty && p.level === level && p.program === program) ||
        PROFILES.find((p) => p.form === form && p.faculty === faculty) ||
        PROFILES.find((p) => p.form === form) ||
        PROFILES[0];

      const resolved = populateCascadingSelectors(candidate);
      if (resolved) {
        await selectAcademicProfileById(resolved.id, { autoApplyBounds: false });
      }
    };

    document.getElementById("acFormSelect")?.addEventListener("change", onCascadeChange);
    document.getElementById("acFacultySelect")?.addEventListener("change", onCascadeChange);
    document.getElementById("acProgramSelect")?.addEventListener("change", onCascadeChange);
    document.getElementById("acCourseSelect")?.addEventListener("change", async (e) => {
      await selectAcademicProfileById(e.target.value, { autoApplyBounds: false });
    });
    document.getElementById("acYearSelect")?.addEventListener("change", async (e) => {
      if (!state.settings) state.settings = {};
      state.settings.academicYear = Number(e.target.value) || 2026;
      await saveState();
      updateProfileSummaryBadges();
      renderAcademicCalendarBody();
      renderSchedule({ animate: false });
    });
    document.getElementById("acShowAllPrograms")?.addEventListener("change", renderAcademicCalendarBody);

    syncCalendarSelectorsFromState();
  }

  window.AcademicCalendar = {
    LEGEND,
    PROFILES,
    getCodeMeta,
    getAcademicYearWeeks,
    getSelectedProfile,
    getSelectedAcademicYear,
    getAcademicPeriodForDate,
    computeSemesterSummary,
    applyCalendarBoundsToActiveSemester,
    openModal: openAcademicCalendarModal,
    closeModal: closeAcademicCalendarModal,
    updateProfileSummaryBadges,
    init: initAcademicCalendar
  };
})();
