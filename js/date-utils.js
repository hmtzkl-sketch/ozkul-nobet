// DateUtils.kt birebir JavaScript uyarlaması
window.DateUtils = (function () {
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function parseYMD(dateStr) {
    const s = String(dateStr || '').trim();
    if (!s) return null;

    // yyyy-MM-dd
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (isValidCalendarDate(y, mo, d)) return { y, mo, d };
      return null;
    }

    // dd.MM.yyyy, dd-MM-yyyy, dd/MM/yyyy
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
    if (m) {
      const d = Number(m[1]);
      const mo = Number(m[2]);
      const y = Number(m[3]);
      if (isValidCalendarDate(y, mo, d)) return { y, mo, d };
      return null;
    }
    return null;
  }

  function isValidCalendarDate(y, mo, d) {
    if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
  }

  function parseDateKey(dateStr) {
    const p = parseYMD(dateStr);
    if (!p) return null;
    return p.y * 10000 + p.mo * 100 + p.d;
  }

  function parseDateNoon(dateStr) {
    const p = parseYMD(dateStr);
    if (!p) return null;
    return new Date(p.y, p.mo - 1, p.d, 12, 0, 0, 0);
  }

  function normalizeToIso(dateStr) {
    const p = parseYMD(dateStr);
    if (!p) return null;
    return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`;
  }

  function formatTrDate(dateStr) {
    const p = parseYMD(dateStr);
    if (!p) return String(dateStr || '');
    return `${pad2(p.d)}.${pad2(p.mo)}.${p.y}`;
  }

  function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function isValidDate(dateStr) {
    return parseDateKey(dateStr) !== null;
  }

  function isDateInRange(targetDate, startDate, endDate) {
    const tKey = parseDateKey(targetDate);
    const sKey = parseDateKey(startDate);
    const eKey = parseDateKey(endDate);
    if (tKey === null || sKey === null || eKey === null) return false;
    return tKey >= sKey && tKey <= eKey;
  }

  function getReturnDateString(endDateStr) {
    const d = parseDateNoon(endDateStr);
    if (!d) return endDateStr;
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function calculateRemainingDays(endDateStr, todayDate) {
    const endDate = parseDateNoon(endDateStr);
    if (!endDate) return 0;
    const now = todayDate ? new Date(todayDate) : new Date();
    const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
    const returnNoon = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1, 12, 0, 0, 0);
    const diffDays = Math.round((returnNoon.getTime() - todayNoon.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays < 0 ? 0 : diffDays;
  }

  function sortSchedulesDescending(schedules) {
    return [...(schedules || [])].sort((a, b) => (parseDateKey(b.date) || 0) - (parseDateKey(a.date) || 0));
  }

  function filterPastSchedulesBefore(schedules, targetDate) {
    const targetKey = parseDateKey(targetDate);
    const filtered = targetKey !== null
      ? (schedules || []).filter((sched) => {
          const sKey = parseDateKey(sched.date);
          return sKey !== null && sKey < targetKey;
        })
      : (schedules || []);
    return sortSchedulesDescending(filtered);
  }

  function sanitizeFileName(raw) {
    const cleaned = String(raw || '').trim().replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned || 'Nobet';
  }

  return {
    parseDateKey,
    parseDateNoon,
    normalizeToIso,
    formatTrDate,
    todayIso,
    isValidDate,
    isDateInRange,
    getReturnDateString,
    calculateRemainingDays,
    sortSchedulesDescending,
    filterPastSchedulesBefore,
    sanitizeFileName
  };
})();
