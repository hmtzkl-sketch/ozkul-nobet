(function () {
  const { DateUtils, DutyStorage, SchedulerAlgorithm, ExcelExporter } = window;

  const COURSE_OPTIONS = ['', 'Zırhlı', 'Keskin', 'Harita', 'Bina', 'Bomba'];

  const state = {
    route: 'home',
    createTab: 'staff', // 'staff' | 'points' | 'generate'
    historyTab: 'list',    // 'list' | 'audit'
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(), // 0-11
    staffSearch: '',
    scheduleForm: {
      date: DateUtils.todayIso(),
      name: 'Günlük Nöbet',
      startTime: '08:00',
      endTime: '18:00',
      mode: 'auto', // 'auto' | 'manual'
      durationMinutes: 60
    },
    previewSchedule: null
  };

  const els = {
    splash: document.getElementById('splash-screen'),
    shell: document.getElementById('app-shell'),
    pageTitle: document.getElementById('page-title'),
    main: document.getElementById('main-content'),
    iosBanner: document.getElementById('ios-install-banner'),
    btnDismissIos: document.getElementById('btn-dismiss-ios'),
    btnInfo: document.getElementById('btn-info'),
    btnBackup: document.getElementById('btn-backup'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalFooter: document.getElementById('modal-footer'),
    modalClose: document.getElementById('modal-close'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openModal(title, bodyHtml, footerButtons) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = bodyHtml;
    els.modalFooter.innerHTML = '';
    (footerButtons || []).forEach((btn) => {
      const b = document.createElement('button');
      b.className = `btn btn-sm ${btn.cls || 'btn-secondary'}`;
      b.textContent = btn.label;
      b.addEventListener('click', () => btn.onClick && btn.onClick());
      els.modalFooter.appendChild(b);
    });
    els.modalBackdrop.classList.remove('hidden');
  }

  function closeModal() {
    els.modalBackdrop.classList.add('hidden');
  }

  function confirmAction(title, message, onConfirm) {
    openModal(
      title,
      `<p style="margin:0">${esc(message)}</p>`,
      [
        { label: 'Vazgeç', cls: 'btn-secondary', onClick: closeModal },
        {
          label: 'Sil',
          cls: 'btn-danger',
          onClick: () => {
            closeModal();
            onConfirm();
          }
        }
      ]
    );
  }

  function findActiveLeaveForStaff(staff, leaves, scheduleDate) {
    if (!DateUtils.isValidDate(scheduleDate)) return null;
    const targetName = String(staff.name || '').trim().toLocaleLowerCase('tr-TR');
    const targetReg = String(staff.registrationNumber || '').trim();
    return (leaves || []).find((lv) => {
      const nameMatch = String(lv.staffName || '').trim().toLocaleLowerCase('tr-TR') === targetName;
      const regMatch = targetReg && String(lv.registrationNumber || '').trim() === targetReg;
      return (nameMatch || regMatch) && DateUtils.isDateInRange(scheduleDate, lv.startDate, lv.endDate);
    }) || null;
  }

  function computeEffectiveStaff(staffList, leaves, scheduleDate) {
    if (!DateUtils.isValidDate(scheduleDate)) return staffList;
    return staffList.map((staff) => {
      const lv = findActiveLeaveForStaff(staff, leaves, scheduleDate);
      if (!lv) return staff;
      let leaveType = 'İzinli';
      if (lv.eventType === 'Rapor') leaveType = 'Raporlu';
      else if (lv.eventType === 'Dış Görev') leaveType = 'Dış Görev';
      else if (lv.eventType === 'Kurs') leaveType = 'Kurs';
      return { ...staff, isAvailable: false, leaveType };
    });
  }

  function computeRotationAudit(staffList, schedules) {
    const pointSet = new Set();
    const slotSet = new Set();
    for (const s of schedules) {
      for (const a of (s.nonDutyAssignments || [])) {
        if (a.pointName) pointSet.add(a.pointName);
      }
      for (const a of (s.assignments || [])) {
        if (a.pointName) pointSet.add(a.pointName);
        if (a.startTime && a.endTime) slotSet.add(`${a.startTime} - ${a.endTime}`);
      }
    }
    const pointNames = Array.from(pointSet).sort((a, b) => a.localeCompare(b, 'tr'));
    const timeSlots = Array.from(slotSet).sort();

    const sortedStaff = [...staffList].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    const rows = sortedStaff.map((st) => {
      let subeCount = 0;
      let fixedCount = 0;
      let leaderCount = 0;
      let deputyCount = 0;
      const pointCounts = {};
      const slotCounts = {};

      for (const s of schedules) {
        if (s.teamLeaderName && SchedulerAlgorithm.samePerson(s.teamLeaderName, st.name)) leaderCount++;
        if (s.teamLeaderDeputyName && SchedulerAlgorithm.samePerson(s.teamLeaderDeputyName, st.name)) deputyCount++;

        let hadFixed = false;
        for (const a of (s.nonDutyAssignments || [])) {
          if ((a.staffNames || []).some((n) => SchedulerAlgorithm.samePerson(n, st.name))) {
            hadFixed = true;
            pointCounts[a.pointName] = (pointCounts[a.pointName] || 0) + 1;
          }
        }
        if (hadFixed) fixedCount++;

        let hadSube = false;
        for (const a of (s.assignments || [])) {
          if ((a.staffNames || []).some((n) => SchedulerAlgorithm.samePerson(n, st.name))) {
            pointCounts[a.pointName] = (pointCounts[a.pointName] || 0) + 1;
            if (a.startTime && a.endTime) {
              const key = `${a.startTime} - ${a.endTime}`;
              slotCounts[key] = (slotCounts[key] || 0) + 1;
            }
            if (!hadFixed && SchedulerAlgorithm.samePerson(a.pointName, 'Şubede Nöbetçi')) {
              hadSube = true;
            }
          }
        }
        if (hadSube) subeCount++;
      }

      return {
        name: st.name,
        reg: st.registrationNumber || '-',
        course: st.course || 'Yok',
        totalDuty: subeCount + fixedCount,
        subeCount,
        fixedCount,
        leaderCount,
        deputyCount,
        pointCounts,
        slotCounts
      };
    });

    return { pointNames, timeSlots, rows, totalSchedules: schedules.length };
  }

  function renderScheduleDetailHtml(sched) {
    const fixedHtml = (sched.nonDutyAssignments || []).length
      ? `<div style="margin-bottom:10px">
           <strong>Sabit Noktalar</strong>
           ${sched.nonDutyAssignments.map((a) => `
             <div class="list-item" style="margin-top:6px">
               <div class="item-main">
                 <div class="item-title">${esc(a.pointName)}</div>
                 <div class="item-sub">${esc((a.staffNames || []).join(', '))}</div>
               </div>
             </div>`).join('')}
         </div>`
      : '';

    const assignHtml = (sched.assignments || []).length
      ? `<div style="margin-bottom:10px">
           <strong>Saatli / Şube Nöbetleri</strong>
           ${sched.assignments.map((a) => `
             <div class="list-item" style="margin-top:6px">
               <div class="item-main">
                 <div class="item-title">${esc(a.startTime)} - ${esc(a.endTime)} · ${esc(a.pointName)}</div>
                 <div class="item-sub">${esc((a.staffNames || []).join(', '))}</div>
               </div>
             </div>`).join('')}
         </div>`
      : '';

    return `
      <div class="item-sub" style="margin-bottom:10px">
        <span class="badge">Tarih: ${esc(DateUtils.formatTrDate(sched.date))}</span>
        ${sched.teamLeaderName ? `<span class="badge badge-success">Tim Amiri: ${esc(sched.teamLeaderName)}</span>` : ''}
        ${sched.teamLeaderDeputyName ? `<span class="badge badge-warn">Amir Yrd: ${esc(sched.teamLeaderDeputyName)}</span>` : ''}
      </div>
      ${fixedHtml}
      ${assignHtml}
      ${(sched.inactiveStaffNames || []).length ? `<p class="item-sub"><strong>İzinli/Dış:</strong> ${esc(sched.inactiveStaffNames.join(', '))}</p>` : ''}
      ${(sched.reportedStaffNames || []).length ? `<p class="item-sub"><strong>Raporlu:</strong> ${esc(sched.reportedStaffNames.join(', '))}</p>` : ''}
    `;
  }

  function openScheduleModal(sched) {
    openModal(
      sched.name || 'Nöbet Çizelgesi',
      renderScheduleDetailHtml(sched),
      [
        {
          label: 'Excel İndir (.xls)',
          cls: 'btn-success',
          onClick: () => ExcelExporter.exportScheduleExcel(sched, DutyStorage.loadStaff())
        },
        { label: 'Kapat', cls: 'btn-secondary', onClick: closeModal }
      ]
    );
  }

  // ---- RENDER: ANA SAYFA ----
  function renderHome() {
    const staff = DutyStorage.loadStaff();
    const points = DutyStorage.loadPoints();
    const schedules = DutyStorage.loadSchedules();

    const monthNames = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    const firstDay = new Date(state.calYear, state.calMonth, 1);
    const daysInMonth = new Date(state.calYear, state.calMonth + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7; // Pazartesi=0

    const schedByDate = new Map();
    for (const s of schedules) {
      const iso = DateUtils.normalizeToIso(s.date);
      if (iso) {
        if (!schedByDate.has(iso)) schedByDate.set(iso, []);
        schedByDate.get(iso).push(s);
      }
    }

    const todayIso = DateUtils.todayIso();
    let calCells = '';
    for (let i = 0; i < startOffset; i++) calCells += `<div class="cal-day empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const hasDuty = schedByDate.has(iso);
      const isToday = iso === todayIso;
      calCells += `<button type="button" class="cal-day ${hasDuty ? 'has-duty' : ''} ${isToday ? 'today' : ''}" data-cal-iso="${iso}">${d}</button>`;
    }

    els.main.innerHTML = `
      <div class="stats-grid">
        <div class="stat-box">
          <div class="stat-value">${staff.length}</div>
          <div class="stat-label">Personel</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${points.length}</div>
          <div class="stat-label">Nöbet Noktası</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${schedules.length}</div>
          <div class="stat-label">Kayıtlı Çizelge</div>
        </div>
      </div>

      <div class="action-grid">
        <button class="action-card" data-go="create">
          <strong>⚡ Nöbet Oluştur</strong>
          <span>Otomatik adaletli dağıtım, personel ve nokta yönetimi</span>
        </button>
        <button class="action-card" data-go="history">
          <strong>📋 Geçmiş & Denetim</strong>
          <span>Çizelgeler, Excel indirme ve rotasyon denetim raporu</span>
        </button>
        <button class="action-card" data-go="leaves">
          <strong>🗓️ İzin / Rapor</strong>
          <span>İzin, rapor, kurs ve dış görev takibi</span>
        </button>
      </div>

      <div class="card">
        <div class="cal-header">
          <button id="cal-prev" class="btn btn-sm btn-secondary">◀</button>
          <strong>${monthNames[state.calMonth]} ${state.calYear} Nöbet Takvimi</strong>
          <button id="cal-next" class="btn btn-sm btn-secondary">▶</button>
        </div>
        <div class="cal-grid">
          <div class="cal-dow">Pzt</div><div class="cal-dow">Sal</div><div class="cal-dow">Çar</div>
          <div class="cal-dow">Per</div><div class="cal-dow">Cum</div><div class="cal-dow">Cmt</div><div class="cal-dow">Paz</div>
          ${calCells}
        </div>
      </div>
    `;

    els.main.querySelectorAll('[data-go]').forEach((btn) => {
      btn.addEventListener('click', () => setRoute(btn.dataset.go));
    });
    document.getElementById('cal-prev').addEventListener('click', () => {
      state.calMonth--;
      if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
      render();
    });
    document.getElementById('cal-next').addEventListener('click', () => {
      state.calMonth++;
      if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
      render();
    });
    els.main.querySelectorAll('[data-cal-iso]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = schedByDate.get(btn.dataset.calIso);
        if (list && list.length) {
          openScheduleModal(list[0]);
        } else {
          state.scheduleForm.date = btn.dataset.calIso;
          setRoute('create');
        }
      });
    });
  }

  // ---- RENDER: NÖBET OLUŞTUR ----
  function renderCreate() {
    const tabsHtml = `
      <div class="tabs">
        <button class="tab-btn ${state.createTab === 'staff' ? 'active' : ''}" data-ctab="staff">👥 Personeller</button>
        <button class="tab-btn ${state.createTab === 'points' ? 'active' : ''}" data-ctab="points">📍 Noktalar</button>
        <button class="tab-btn ${state.createTab === 'generate' ? 'active' : ''}" data-ctab="generate">⚡ Dağıtım</button>
      </div>
    `;

    let bodyHtml = '';
    if (state.createTab === 'generate') bodyHtml = buildGenerateTabHtml();
    else if (state.createTab === 'staff') bodyHtml = buildStaffTabHtml();
    else bodyHtml = buildPointsTabHtml();

    els.main.innerHTML = tabsHtml + bodyHtml;

    els.main.querySelectorAll('[data-ctab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.createTab = b.dataset.ctab;
        render();
      });
    });

    if (state.createTab === 'generate') bindGenerateEvents();
    else if (state.createTab === 'staff') bindStaffEvents();
    else bindPointsEvents();
  }

  function buildGenerateTabHtml() {
    const f = state.scheduleForm;
    const preview = state.previewSchedule;
    return `
      <div class="card">
        <div class="card-title">Çizelge Ayarları</div>
        <div class="form-grid">
          <div class="field">
            <label>Tarih</label>
            <input type="date" id="sched-date" value="${esc(f.date)}" />
          </div>
          <div class="field">
            <label>Çizelge Adı</label>
            <input type="text" id="sched-name" value="${esc(f.name)}" placeholder="Günlük Nöbet" />
          </div>
          <div class="field">
            <label>Başlangıç Saati</label>
            <input type="time" id="sched-start" value="${esc(f.startTime)}" />
          </div>
          <div class="field">
            <label>Bitiş Saati</label>
            <input type="time" id="sched-end" value="${esc(f.endTime)}" />
          </div>
          <div class="field">
            <label>Dağıtım Modu</label>
            <select id="sched-mode">
              <option value="auto" ${f.mode === 'auto' ? 'selected' : ''}>Otomatik (Adaletli Rotasyon)</option>
              <option value="manual" ${f.mode === 'manual' ? 'selected' : ''}>Manuel Saatli Nöbet</option>
            </select>
          </div>
          ${f.mode === 'manual' ? `
          <div class="field">
            <label>Nöbet Süresi (dk)</label>
            <input type="number" id="sched-dur" min="15" step="15" value="${esc(f.durationMinutes)}" />
          </div>` : ''}
        </div>
        <button id="btn-run-dist" class="btn btn-primary btn-block">⚡ Nöbeti Dağıt ve Önizle</button>
      </div>

      ${preview ? `
      <div class="card">
        <div class="card-title">
          <span>Önizleme</span>
          <div class="btn-row">
            <button id="btn-save-sched" class="btn btn-sm btn-success">💾 Kaydet</button>
            <button id="btn-xls-preview" class="btn btn-sm btn-secondary">📊 Excel</button>
          </div>
        </div>
        ${renderScheduleDetailHtml(preview)}
      </div>` : ''}
    `;
  }

  function bindGenerateEvents() {
    document.getElementById('sched-date').addEventListener('change', (e) => { state.scheduleForm.date = e.target.value; });
    document.getElementById('sched-name').addEventListener('input', (e) => { state.scheduleForm.name = e.target.value; });
    document.getElementById('sched-start').addEventListener('change', (e) => { state.scheduleForm.startTime = e.target.value; });
    document.getElementById('sched-end').addEventListener('change', (e) => { state.scheduleForm.endTime = e.target.value; });
    document.getElementById('sched-mode').addEventListener('change', (e) => {
      state.scheduleForm.mode = e.target.value;
      render();
    });
    const durEl = document.getElementById('sched-dur');
    if (durEl) durEl.addEventListener('change', (e) => { state.scheduleForm.durationMinutes = Number(e.target.value) || 60; });

    document.getElementById('btn-run-dist').addEventListener('click', () => {
      const staff = DutyStorage.loadStaff();
      const points = DutyStorage.loadPoints();
      const schedules = DutyStorage.loadSchedules();
      const leaves = DutyStorage.loadLeaves();

      if (staff.length < 2) {
        showToast('En az 2 personel eklemelisiniz.');
        return;
      }
      if (!points.some((p) => p.isActive)) {
        showToast('En az 1 aktif nöbet noktası ekleyin.');
        return;
      }

      const effectiveStaff = computeEffectiveStaff(staff, leaves, state.scheduleForm.date);
      let result;
      if (state.scheduleForm.mode === 'auto') {
        result = SchedulerAlgorithm.distributeDutiesAutomatic(
          effectiveStaff,
          points,
          state.scheduleForm.startTime,
          state.scheduleForm.endTime,
          schedules,
          state.scheduleForm.date
        );
      } else {
        const assigns = SchedulerAlgorithm.distributeDuties(
          effectiveStaff,
          points,
          state.scheduleForm.startTime,
          state.scheduleForm.endTime,
          state.scheduleForm.durationMinutes,
          schedules,
          state.scheduleForm.date
        );
        result = {
          date: state.scheduleForm.date,
          name: state.scheduleForm.name,
          assignments: assigns,
          nonDutyAssignments: []
        };
      }

      result.id = DutyStorage.uid();
      result.date = state.scheduleForm.date;
      result.name = state.scheduleForm.name.trim() || 'Nöbet Çizelgesi';
      state.previewSchedule = result;
      render();
      showToast('Dağıtım oluşturuldu. Kontrol edip kaydedebilirsiniz.');
    });

    const saveBtn = document.getElementById('btn-save-sched');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        if (!state.previewSchedule) return;
        const list = DutyStorage.loadSchedules();
        list.unshift(state.previewSchedule);
        DutyStorage.saveSchedules(list);
        showToast('Çizelge geçmişe kaydedildi.');
        state.previewSchedule = null;
        render();
      });
    }

    const xlsBtn = document.getElementById('btn-xls-preview');
    if (xlsBtn) {
      xlsBtn.addEventListener('click', () => {
        if (state.previewSchedule) {
          ExcelExporter.exportScheduleExcel(state.previewSchedule, DutyStorage.loadStaff());
        }
      });
    }
  }

  function buildStaffTabHtml() {
    const staff = DutyStorage.loadStaff();
    const q = state.staffSearch.trim().toLocaleLowerCase('tr-TR');
    const filtered = staff
      .filter((s) => !q || s.name.toLocaleLowerCase('tr-TR').includes(q) || String(s.registrationNumber || '').includes(q))
      .sort((a, b) => (parseInt(a.registrationNumber, 10) || 999999) - (parseInt(b.registrationNumber, 10) || 999999));

    return `
      <div class="card">
        <div class="card-title">
          <span>Kayıtlı Personeller (${staff.length})</span>
          <button id="btn-add-staff" class="btn btn-sm btn-primary">+ Personel Ekle</button>
        </div>
        <div class="field">
          <input type="search" id="staff-search" value="${esc(state.staffSearch)}" placeholder="İsim veya sicil ara..." />
        </div>
        <div class="item-list">
          ${filtered.length ? filtered.map((s) => `
            <div class="list-item">
              <div class="item-main">
                <div class="item-title">${esc(s.name)}</div>
                <div class="item-sub">
                  Sicil: ${esc(s.registrationNumber || '-')}
                  ${s.course ? ` · <span class="badge">${esc(s.course)}</span>` : ''}
                  ${!s.includeInDuty ? `<span class="badge badge-warn">Nöbet Dışı</span>` : ''}
                </div>
              </div>
              <div class="btn-row">
                <button class="btn btn-sm btn-secondary" data-edit-staff="${esc(s.id)}">✏️</button>
                <button class="btn btn-sm btn-danger" data-del-staff="${esc(s.id)}">🗑️</button>
              </div>
            </div>
          `).join('') : '<p class="item-sub">Henüz personel eklenmedi.</p>'}
        </div>
      </div>
    `;
  }

  function getAllCourseOptions() {
    const set = new Set(COURSE_OPTIONS.filter(Boolean));
    for (const s of DutyStorage.loadStaff()) {
      if (s.course) {
        String(s.course).split(',').map((x) => x.trim()).filter(Boolean).forEach((c) => set.add(c));
      }
    }
    for (const p of DutyStorage.loadPoints()) {
      (p.requiredCourses || []).filter(Boolean).forEach((c) => set.add(String(c).trim()));
    }
    return Array.from(set);
  }

  function openStaffModal(existing) {
    const isEdit = Boolean(existing);
    const st = existing || { name: '', registrationNumber: '', course: '', includeInDuty: true, isAvailable: true };
    const existingCourses = String(st.course || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const existingLower = new Set(existingCourses.map((x) => x.toLocaleLowerCase('tr-TR')));
    const allOptions = getAllCourseOptions();

    openModal(
      isEdit ? 'Personel Düzenle' : 'Yeni Personel',
      `
        <div class="field"><label>Ad Soyad</label><input id="m-st-name" value="${esc(st.name)}" placeholder="Ad Soyad" /></div>
        <div class="field"><label>Sicil No</label><input id="m-st-reg" value="${esc(st.registrationNumber)}" placeholder="Örn: 123456" inputmode="numeric" /></div>
        <div class="field">
          <label>Kurs / Uzmanlık Seçimi</label>
          <div class="chip-group" id="m-st-course-chips">
            ${allOptions.map((opt) => {
              const checked = existingLower.has(opt.toLocaleLowerCase('tr-TR'));
              return `<label class="chip-toggle ${checked ? 'selected' : ''}"><input type="checkbox" value="${esc(opt)}" ${checked ? 'checked' : ''} />${esc(opt)}</label>`;
            }).join('')}
          </div>
          <input id="m-st-course-custom" value="" placeholder="Farklı kurs ekle (opsiyonel, virgülle)" />
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-top:6px">
          <input type="checkbox" id="m-st-duty" style="width:auto" ${st.includeInDuty !== false ? 'checked' : ''} /> Nöbete dahil edilsin
        </label>
      `,
      [
        { label: 'İptal', cls: 'btn-secondary', onClick: closeModal },
        {
          label: 'Kaydet',
          cls: 'btn-primary',
          onClick: () => {
            const name = document.getElementById('m-st-name').value.trim();
            if (!name) { showToast('Ad Soyad boş olamaz.'); return; }
            const reg = document.getElementById('m-st-reg').value.trim();
            const picked = Array.from(document.querySelectorAll('#m-st-course-chips input:checked')).map((el) => el.value.trim());
            const custom = document.getElementById('m-st-course-custom').value
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean);
            const merged = Array.from(new Set([...picked, ...custom]));
            const course = merged.length ? merged.join(', ') : null;
            const includeInDuty = document.getElementById('m-st-duty').checked;

            const list = DutyStorage.loadStaff();
            if (isEdit) {
              const idx = list.findIndex((x) => x.id === st.id);
              if (idx !== -1) list[idx] = { ...list[idx], name, registrationNumber: reg, course, includeInDuty };
            } else {
              list.push({ id: DutyStorage.uid(), name, registrationNumber: reg, course, includeInDuty, isAvailable: true });
            }
            DutyStorage.saveStaff(list);
            closeModal();
            render();
            showToast(isEdit ? 'Personel güncellendi.' : 'Personel eklendi.');
          }
        }
      ]
    );

    document.querySelectorAll('#m-st-course-chips .chip-toggle input').forEach((cb) => {
      cb.addEventListener('change', () => {
        cb.closest('.chip-toggle').classList.toggle('selected', cb.checked);
      });
    });
  }

  function bindStaffEvents() {
    document.getElementById('btn-add-staff').addEventListener('click', () => openStaffModal(null));
    document.getElementById('staff-search').addEventListener('input', (e) => {
      state.staffSearch = e.target.value;
      render();
      const inp = document.getElementById('staff-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    els.main.querySelectorAll('[data-edit-staff]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = DutyStorage.loadStaff().find((x) => x.id === b.dataset.editStaff);
        if (item) openStaffModal(item);
      });
    });
    els.main.querySelectorAll('[data-del-staff]').forEach((b) => {
      b.addEventListener('click', () => {
        const list = DutyStorage.loadStaff();
        const item = list.find((x) => x.id === b.dataset.delStaff);
        if (!item) return;
        confirmAction('Personeli Sil', `${item.name} silinsin mi?`, () => {
          DutyStorage.saveStaff(list.filter((x) => x.id !== item.id));
          render();
          showToast('Personel silindi.');
        });
      });
    });
  }

  function buildPointsTabHtml() {
    const points = DutyStorage.loadPoints();
    return `
      <div class="card">
        <div class="card-title">
          <span>Nöbet / Görev Noktaları (${points.length})</span>
          <button id="btn-add-point" class="btn btn-sm btn-primary">+ Nokta Ekle</button>
        </div>
        <div class="item-list">
          ${points.length ? points.map((p) => {
            const reqCourses = (p.requiredCourses || []).slice(0, p.requiredStaffCount).filter(Boolean);
            return `
            <div class="list-item">
              <div class="item-main">
                <div class="item-title">${esc(p.name)}</div>
                <div class="item-sub">
                  ${p.hasDuty ? '<span class="badge">Saatli</span>' : '<span class="badge badge-success">Sabit Nokta</span>'}
                  Kişi: ${p.requiredStaffCount}
                  ${reqCourses.length ? ` · Kurs: ${esc(reqCourses.join(', '))}` : ''}
                  ${!p.isActive ? ' · <span class="badge badge-danger">Pasif</span>' : ''}
                </div>
              </div>
              <div class="btn-row">
                <button class="btn btn-sm btn-secondary" data-edit-pt="${esc(p.id)}">✏️</button>
                <button class="btn btn-sm btn-danger" data-del-pt="${esc(p.id)}">🗑️</button>
              </div>
            </div>`;
          }).join('') : '<p class="item-sub">Henüz nokta eklenmedi.</p>'}
        </div>
      </div>
    `;
  }

  function openPointModal(existing) {
    const isEdit = Boolean(existing);
    const pt = existing || { name: '', requiredStaffCount: 1, hasDuty: false, isActive: true, requiredCourses: [null] };
    let count = Math.max(1, Number(pt.requiredStaffCount) || 1);
    const courses = Array.from({ length: count }, (_, i) => (pt.requiredCourses && pt.requiredCourses[i]) || '');

    const slotCourseOptions = ['', ...getAllCourseOptions()];
    function renderSlotCourseInputs(n, currentCourses) {
      let html = '';
      for (let i = 0; i < n; i++) {
        const val = currentCourses[i] || '';
        html += `
          <div class="field" style="margin-bottom:6px">
            <label>${i + 1}. Slot Zorunlu Kursu (opsiyonel)</label>
            <select class="m-pt-course" data-slot="${i}">
              ${slotCourseOptions.map((opt) => `<option value="${esc(opt)}" ${opt === val ? 'selected' : ''}>${opt || 'Kurs Şartı Yok'}</option>`).join('')}
              ${val && !slotCourseOptions.includes(val) ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : ''}
            </select>
          </div>`;
      }
      return html;
    }

    openModal(
      isEdit ? 'Nokta Düzenle' : 'Yeni Görev Noktası',
      `
        <div class="field"><label>Nokta Adı</label><input id="m-pt-name" value="${esc(pt.name)}" placeholder="Örn: Ana Giriş / Nizamiye" /></div>
        <div class="form-grid">
          <div class="field">
            <label>Nokta Tipi</label>
            <select id="m-pt-type">
              <option value="fixed" ${!pt.hasDuty ? 'selected' : ''}>Sabit Nokta (Otomatik Dağıtım)</option>
              <option value="hourly" ${pt.hasDuty ? 'selected' : ''}>Saatli Nöbet (Manuel Mod)</option>
            </select>
          </div>
          <div class="field">
            <label>Personel Sayısı</label>
            <input type="number" id="m-pt-count" min="1" max="12" value="${count}" />
          </div>
        </div>
        <div id="m-pt-slots">${renderSlotCourseInputs(count, courses)}</div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-top:6px">
          <input type="checkbox" id="m-pt-active" style="width:auto" ${pt.isActive !== false ? 'checked' : ''} /> Aktif nokta
        </label>
      `,
      [
        { label: 'İptal', cls: 'btn-secondary', onClick: closeModal },
        {
          label: 'Kaydet',
          cls: 'btn-primary',
          onClick: () => {
            const name = document.getElementById('m-pt-name').value.trim();
            if (!name) { showToast('Nokta adı boş olamaz.'); return; }
            const hasDuty = document.getElementById('m-pt-type').value === 'hourly';
            const cnt = Math.max(1, Number(document.getElementById('m-pt-count').value) || 1);
            const isActive = document.getElementById('m-pt-active').checked;
            const reqCourses = Array.from(document.querySelectorAll('.m-pt-course')).map((el) => el.value.trim() || null);

            const list = DutyStorage.loadPoints();
            if (isEdit) {
              const idx = list.findIndex((x) => x.id === pt.id);
              if (idx !== -1) list[idx] = { ...list[idx], name, hasDuty, requiredStaffCount: cnt, isActive, requiredCourses: reqCourses };
            } else {
              list.push({ id: DutyStorage.uid(), name, hasDuty, requiredStaffCount: cnt, isActive, requiredCourses: reqCourses });
            }
            DutyStorage.savePoints(list);
            closeModal();
            render();
            showToast(isEdit ? 'Nokta güncellendi.' : 'Nokta eklendi.');
          }
        }
      ]
    );

    document.getElementById('m-pt-count').addEventListener('change', (e) => {
      const n = Math.max(1, Math.min(12, Number(e.target.value) || 1));
      const cur = Array.from(document.querySelectorAll('.m-pt-course')).map((el) => el.value);
      document.getElementById('m-pt-slots').innerHTML = renderSlotCourseInputs(n, cur);
    });
  }

  function bindPointsEvents() {
    document.getElementById('btn-add-point').addEventListener('click', () => openPointModal(null));
    els.main.querySelectorAll('[data-edit-pt]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = DutyStorage.loadPoints().find((x) => x.id === b.dataset.editPt);
        if (item) openPointModal(item);
      });
    });
    els.main.querySelectorAll('[data-del-pt]').forEach((b) => {
      b.addEventListener('click', () => {
        const list = DutyStorage.loadPoints();
        const item = list.find((x) => x.id === b.dataset.delPt);
        if (!item) return;
        confirmAction('Noktayı Sil', `${item.name} noktası silinsin mi?`, () => {
          DutyStorage.savePoints(list.filter((x) => x.id !== item.id));
          render();
          showToast('Nokta silindi.');
        });
      });
    });
  }

  // ---- RENDER: GEÇMİŞ & DENETİM ----
  function renderHistory() {
    const schedules = DutyStorage.loadSchedules();
    const staff = DutyStorage.loadStaff();
    const audit = computeRotationAudit(staff, schedules);

    const tabsHtml = `
      <div class="tabs">
        <button class="tab-btn ${state.historyTab === 'list' ? 'active' : ''}" data-htab="list">📋 Çizelgeler (${schedules.length})</button>
        <button class="tab-btn ${state.historyTab === 'audit' ? 'active' : ''}" data-htab="audit">📊 Rotasyon Denetim Raporu</button>
      </div>
    `;

    let bodyHtml = '';
    if (state.historyTab === 'list') {
      bodyHtml = `
        <div class="card">
          <div class="card-title">Geçmiş Nöbet Çizelgeleri</div>
          <div class="item-list">
            ${schedules.length ? schedules.map((s) => `
              <div class="list-item">
                <div class="item-main">
                  <div class="item-title">${esc(s.name || 'Çizelge')}</div>
                  <div class="item-sub">${esc(DateUtils.formatTrDate(s.date))} · ${(s.nonDutyAssignments || []).length} Sabit · ${(s.assignments || []).length} Saatli</div>
                </div>
                <div class="btn-row">
                  <button class="btn btn-sm btn-secondary" data-view-sched="${esc(s.id)}">👁️</button>
                  <button class="btn btn-sm btn-success" data-xls-sched="${esc(s.id)}">📊</button>
                  <button class="btn btn-sm btn-danger" data-del-sched="${esc(s.id)}">🗑️</button>
                </div>
              </div>
            `).join('') : '<p class="item-sub">Henüz kaydedilmiş çizelge yok.</p>'}
          </div>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="card">
          <div class="card-title">
            <span>Rotasyon Denetimi (${audit.totalSchedules} Çizelge)</span>
            <button id="btn-export-audit" class="btn btn-sm btn-success">📥 CSV / Excel İndir</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ad Soyad</th><th>Sicil</th><th>Kurs</th><th>Toplam</th><th>Şube</th><th>Sabit</th><th>T.Amiri</th><th>A.Yrd</th>
                  ${audit.pointNames.map((p) => `<th>${esc(p)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${audit.rows.length ? audit.rows.map((r) => `
                  <tr>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td>${esc(r.reg)}</td>
                    <td>${esc(r.course)}</td>
                    <td>${r.totalDuty}</td>
                    <td>${r.subeCount}</td>
                    <td>${r.fixedCount}</td>
                    <td>${r.leaderCount}</td>
                    <td>${r.deputyCount}</td>
                    ${audit.pointNames.map((p) => `<td>${r.pointCounts[p] || 0}</td>`).join('')}
                  </tr>
                `).join('') : '<tr><td colspan="8">Kayıtlı personel yok.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    els.main.innerHTML = tabsHtml + bodyHtml;

    els.main.querySelectorAll('[data-htab]').forEach((b) => {
      b.addEventListener('click', () => { state.historyTab = b.dataset.htab; render(); });
    });

    if (state.historyTab === 'list') {
      els.main.querySelectorAll('[data-view-sched]').forEach((b) => {
        b.addEventListener('click', () => {
          const s = schedules.find((x) => x.id === b.dataset.viewSched);
          if (s) openScheduleModal(s);
        });
      });
      els.main.querySelectorAll('[data-xls-sched]').forEach((b) => {
        b.addEventListener('click', () => {
          const s = schedules.find((x) => x.id === b.dataset.xlsSched);
          if (s) ExcelExporter.exportScheduleExcel(s, staff);
        });
      });
      els.main.querySelectorAll('[data-del-sched]').forEach((b) => {
        b.addEventListener('click', () => {
          const s = schedules.find((x) => x.id === b.dataset.delSched);
          if (!s) return;
          confirmAction('Çizelgeyi Sil', `${s.name} (${DateUtils.formatTrDate(s.date)}) silinsin mi?`, () => {
            DutyStorage.saveSchedules(schedules.filter((x) => x.id !== s.id));
            render();
            showToast('Çizelge silindi.');
          });
        });
      });
    } else {
      document.getElementById('btn-export-audit').addEventListener('click', () => {
        ExcelExporter.exportRotationAuditCsv(audit);
      });
    }
  }

  // ---- RENDER: İZİN / RAPOR ----
  function renderLeaves() {
    const leaves = DutyStorage.loadLeaves();
    els.main.innerHTML = `
      <div class="card">
        <div class="card-title">
          <span>İzin, Rapor ve Dış Görevler (${leaves.length})</span>
          <button id="btn-add-leave" class="btn btn-sm btn-primary">+ Kayıt Ekle</button>
        </div>
        <div class="item-list">
          ${leaves.length ? leaves.map((lv) => {
            const rem = DateUtils.calculateRemainingDays(lv.endDate);
            return `
            <div class="list-item">
              <div class="item-main">
                <div class="item-title">${esc(lv.staffName)} <span class="badge badge-warn">${esc(lv.eventType)}</span></div>
                <div class="item-sub">
                  ${esc(DateUtils.formatTrDate(lv.startDate))} – ${esc(DateUtils.formatTrDate(lv.endDate))} · Dönüş: ${esc(DateUtils.formatTrDate(DateUtils.getReturnDateString(lv.endDate)))}
                  ${rem > 0 ? ` · <strong>${rem} gün kaldı</strong>` : ' · Tamamlandı'}
                </div>
              </div>
              <div class="btn-row">
                <button class="btn btn-sm btn-secondary" data-edit-lv="${esc(lv.id)}">✏️</button>
                <button class="btn btn-sm btn-danger" data-del-lv="${esc(lv.id)}">🗑️</button>
              </div>
            </div>`;
          }).join('') : '<p class="item-sub">Henüz izin/rapor kaydı yok.</p>'}
        </div>
      </div>
    `;

    document.getElementById('btn-add-leave').addEventListener('click', () => openLeaveModal(null));
    els.main.querySelectorAll('[data-edit-lv]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = leaves.find((x) => x.id === b.dataset.editLv);
        if (item) openLeaveModal(item);
      });
    });
    els.main.querySelectorAll('[data-del-lv]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = leaves.find((x) => x.id === b.dataset.delLv);
        if (!item) return;
        confirmAction('Kaydı Sil', `${item.staffName} izin/rapor kaydı silinsin mi?`, () => {
          DutyStorage.saveLeaves(leaves.filter((x) => x.id !== item.id));
          render();
          showToast('Kayıt silindi.');
        });
      });
    });
  }

  function openLeaveModal(existing) {
    const isEdit = Boolean(existing);
    const staffList = DutyStorage.loadStaff().sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    const lv = existing || {
      staffName: '',
      registrationNumber: '',
      eventType: 'İzin',
      startDate: DateUtils.todayIso(),
      endDate: DateUtils.todayIso(),
      reason: ''
    };

    openModal(
      isEdit ? 'İzin / Rapor Düzenle' : 'Yeni İzin / Rapor',
      `
        ${staffList.length ? `
        <div class="field">
          <label>Kayıtlı Personelden Hızlı Seç</label>
          <select id="m-lv-pick">
            <option value="">-- Personel seçin --</option>
            ${staffList.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.registrationNumber || '-')})</option>`).join('')}
          </select>
        </div>` : ''}
        <div class="form-grid">
          <div class="field"><label>Personel Adı</label><input id="m-lv-name" value="${esc(lv.staffName)}" /></div>
          <div class="field"><label>Sicil</label><input id="m-lv-reg" value="${esc(lv.registrationNumber)}" /></div>
        </div>
        <div class="field">
          <label>Durum Türü</label>
          <select id="m-lv-type">
            ${['İzin', 'Rapor', 'Dış Görev', 'Kurs'].map((t) => `<option value="${t}" ${lv.eventType === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="field"><label>Başlangıç</label><input type="date" id="m-lv-start" value="${esc(lv.startDate)}" /></div>
          <div class="field"><label>Bitiş</label><input type="date" id="m-lv-end" value="${esc(lv.endDate)}" /></div>
        </div>
        <div class="field"><label>Açıklama</label><input id="m-lv-reason" value="${esc(lv.reason || '')}" placeholder="İsteğe bağlı" /></div>
      `,
      [
        { label: 'İptal', cls: 'btn-secondary', onClick: closeModal },
        {
          label: 'Kaydet',
          cls: 'btn-primary',
          onClick: () => {
            const staffName = document.getElementById('m-lv-name').value.trim();
            if (!staffName) { showToast('Personel adı gerekli.'); return; }
            const registrationNumber = document.getElementById('m-lv-reg').value.trim();
            const eventType = document.getElementById('m-lv-type').value;
            const startDate = document.getElementById('m-lv-start').value;
            const endDate = document.getElementById('m-lv-end').value;
            const reason = document.getElementById('m-lv-reason').value.trim();

            const list = DutyStorage.loadLeaves();
            if (isEdit) {
              const idx = list.findIndex((x) => x.id === lv.id);
              if (idx !== -1) list[idx] = { ...list[idx], staffName, registrationNumber, eventType, startDate, endDate, reason };
            } else {
              list.unshift({ id: DutyStorage.uid(), staffName, registrationNumber, eventType, startDate, endDate, reason });
            }
            DutyStorage.saveLeaves(list);
            closeModal();
            render();
            showToast(isEdit ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
          }
        }
      ]
    );

    const pick = document.getElementById('m-lv-pick');
    if (pick) {
      pick.addEventListener('change', (e) => {
        const chosen = staffList.find((s) => s.id === e.target.value);
        if (chosen) {
          document.getElementById('m-lv-name').value = chosen.name;
          document.getElementById('m-lv-reg').value = chosen.registrationNumber || '';
        }
      });
    }
  }

  // ---- TOP ACTIONS: INFO & BACKUP ----
  els.btnInfo.addEventListener('click', () => {
    openModal(
      'Görev ve Adalet İlkesi',
      `
        <p style="margin-top:0"><strong>ÖZKUL Nöbet ve Görev Dağıtım Sistemi</strong>, verilerinizi yalnızca kendi cihazınızda (çevrimdışı) saklar:</p>
        <ul style="padding-left:18px;margin-bottom:0">
          <li>Şube nöbetleri ve sabit nokta sayıları dengeli dağıtılır.</li>
          <li>Kimse art arda aynı noktaya gönderilmez.</li>
          <li>Zırhlı, Keskin gibi uzmanlık kursları ilgili noktalara önceliklendirilir.</li>
          <li>Aktif izin/rapor tarihlerindeki personele nöbet yazılmaz.</li>
        </ul>
      `,
      [{ label: 'Anladım', cls: 'btn-primary', onClick: closeModal }]
    );
  });

  els.btnBackup.addEventListener('click', () => {
    openModal(
      'Veri Yedekle / Geri Yükle',
      `
        <p style="margin-top:0">Telefon değiştirirken veya verilerinizi saklamak için tüm personel, nokta, izin ve geçmiş çizelgeleri JSON olarak yedekleyebilirsiniz.</p>
        <button id="m-btn-export-json" class="btn btn-primary btn-block" style="margin-bottom:10px">⬇️ Yedeği İndir (.json)</button>
        <div class="field">
          <label>Yedekten Geri Yükle (.json seçin)</label>
          <input type="file" id="m-inp-import-json" accept="application/json,.json" />
        </div>
      `,
      [{ label: 'Kapat', cls: 'btn-secondary', onClick: closeModal }]
    );

    document.getElementById('m-btn-export-json').addEventListener('click', () => {
      const data = JSON.stringify(DutyStorage.exportAllBackup(), null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `OZKUL_Yedek_${DateUtils.todayIso()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
      showToast('Yedek indirildi.');
    });

    document.getElementById('m-inp-import-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          DutyStorage.importAllBackup(JSON.parse(String(reader.result || '{}')));
          closeModal();
          render();
          showToast('Yedek başarıyla yüklendi.');
        } catch (_err) {
          showToast('Geçersiz yedek dosyası.');
        }
      };
      reader.readAsText(file);
    });
  });

  els.modalClose.addEventListener('click', closeModal);
  els.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.modalBackdrop) closeModal();
  });

  function setRoute(route) {
    state.route = route;
    document.querySelectorAll('.nav-item').forEach((n) => {
      n.classList.toggle('active', n.dataset.route === route);
    });
    const titles = {
      home: 'ÖZKUL Nöbet',
      create: 'Nöbet Oluştur',
      history: 'Geçmiş & Denetim',
      leaves: 'İzin / Rapor'
    };
    els.pageTitle.textContent = titles[route] || 'ÖZKUL Nöbet';
    render();
  }

  function render() {
    if (state.route === 'home') renderHome();
    else if (state.route === 'create') renderCreate();
    else if (state.route === 'history') renderHistory();
    else if (state.route === 'leaves') renderLeaves();
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setRoute(btn.dataset.route));
  });

  // iOS Safari kurulum rehberi (yalnızca standalone modda değilse göster)
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isIos && !isStandalone && !DutyStorage.isIosBannerDismissed()) {
    els.iosBanner.classList.remove('hidden');
  }
  els.btnDismissIos.addEventListener('click', () => {
    els.iosBanner.classList.add('hidden');
    DutyStorage.dismissIosBanner();
  });

  // Service Worker Kaydı (çevrimdışı çalışma + güncellemede otomatik yenileme)
  if ('serviceWorker' in navigator) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  // Splash ekranı (1.3 sn)
  setTimeout(() => {
    els.splash.classList.add('hidden');
    els.shell.classList.remove('hidden');
    render();
  }, 1300);
})();
