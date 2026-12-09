// Çevrimdışı kalıcı tarayıcı depolaması (localStorage) + JSON Yedekleme
window.DutyStorage = (function () {
  const KEYS = {
    STAFF: 'ozkul_pwa_staff_v1',
    POINTS: 'ozkul_pwa_points_v1',
    SCHEDULES: 'ozkul_pwa_schedules_v1',
    LEAVES: 'ozkul_pwa_leaves_v1',
    IOS_BANNER_DISMISSED: 'ozkul_pwa_ios_banner_dismissed'
  };

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function loadStaff() {
    return readJson(KEYS.STAFF, []);
  }

  function saveStaff(list) {
    writeJson(KEYS.STAFF, list);
  }

  function loadPoints() {
    return readJson(KEYS.POINTS, []);
  }

  function savePoints(list) {
    writeJson(KEYS.POINTS, list);
  }

  function loadSchedules() {
    return window.DateUtils.sortSchedulesDescending(readJson(KEYS.SCHEDULES, []));
  }

  function saveSchedules(list) {
    writeJson(KEYS.SCHEDULES, window.DateUtils.sortSchedulesDescending(list));
  }

  function loadLeaves() {
    return readJson(KEYS.LEAVES, []);
  }

  function saveLeaves(list) {
    writeJson(KEYS.LEAVES, list);
  }

  function exportAllBackup() {
    return {
      app: 'OZKUL-PWA',
      version: 1,
      exportedAt: new Date().toISOString(),
      staff: loadStaff(),
      points: loadPoints(),
      schedules: loadSchedules(),
      leaves: loadLeaves()
    };
  }

  function importAllBackup(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Geçersiz yedek dosyası.');
    }
    if (Array.isArray(payload.staff)) saveStaff(payload.staff);
    if (Array.isArray(payload.points)) savePoints(payload.points);
    if (Array.isArray(payload.schedules)) saveSchedules(payload.schedules);
    if (Array.isArray(payload.leaves)) saveLeaves(payload.leaves);
  }

  function isIosBannerDismissed() {
    return localStorage.getItem(KEYS.IOS_BANNER_DISMISSED) === '1';
  }

  function dismissIosBanner() {
    localStorage.setItem(KEYS.IOS_BANNER_DISMISSED, '1');
  }

  return {
    uid,
    loadStaff,
    saveStaff,
    loadPoints,
    savePoints,
    loadSchedules,
    saveSchedules,
    loadLeaves,
    saveLeaves,
    exportAllBackup,
    importAllBackup,
    isIosBannerDismissed,
    dismissIosBanner
  };
})();
