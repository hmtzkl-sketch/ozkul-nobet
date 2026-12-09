// Çevrimdışı Excel (.xls SpreadsheetML) ve Rotasyon Denetim CSV Dışa Aktarımı
window.ExcelExporter = (function () {
  function escXml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function downloadBlob(content, mimeType, fileName) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  function findStaff(staffList, name) {
    const target = String(name || '').trim().toLocaleLowerCase('tr-TR');
    return (staffList || []).find((s) => String(s.name || '').trim().toLocaleLowerCase('tr-TR') === target) || null;
  }

  function exportScheduleExcel(schedule, staffList) {
    const dateStr = window.DateUtils.formatTrDate(schedule.date);
    const title = `${schedule.name || 'Nöbet Çizelgesi'} (${dateStr})`;

    const rows = [];
    rows.push(['GÖREV / NÖBET ÇİZELGESİ', title]);
    rows.push(['Tarih', dateStr, 'Tim Amiri', schedule.teamLeaderName || '-', 'Amir Yrd.', schedule.teamLeaderDeputyName || '-']);
    rows.push([]);

    if ((schedule.nonDutyAssignments || []).length) {
      rows.push(['SABİT GÖREV NOKTALARI', 'Personel', 'Sicil', 'Kurs']);
      for (const assign of schedule.nonDutyAssignments) {
        for (const name of assign.staffNames || []) {
          const st = findStaff(staffList, name);
          rows.push([assign.pointName, name, st?.registrationNumber || '', st?.course || '']);
        }
      }
      rows.push([]);
    }

    if ((schedule.assignments || []).length) {
      rows.push(['SAATLİK / ŞUBE NÖBETLERİ', 'Başlangıç', 'Bitiş', 'Personel', 'Sicil']);
      for (const assign of schedule.assignments) {
        for (const name of assign.staffNames || []) {
          const st = findStaff(staffList, name);
          rows.push([assign.pointName, assign.startTime || '', assign.endTime || '', name, st?.registrationNumber || '']);
        }
      }
      rows.push([]);
    }

    if ((schedule.inactiveStaffNames || []).length) {
      rows.push(['İZİNLİ / GÖREV DIŞI', schedule.inactiveStaffNames.join(', ')]);
    }
    if ((schedule.reportedStaffNames || []).length) {
      rows.push(['RAPORLU', schedule.reportedStaffNames.join(', ')]);
    }
    if ((schedule.nonParticipatingStaffNames || []).length) {
      rows.push(['NÖBETE DAHİL EDİLMEYEN', schedule.nonParticipatingStaffNames.join(', ')]);
    }

    const xmlRows = rows
      .map((cols) => {
        const cells = cols
          .map((c) => `<Cell><Data ss:Type="String">${escXml(c)}</Data></Cell>`)
          .join('');
        return `<Row>${cells}</Row>`;
      })
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Nobet Cizelgesi">
  <Table>
   ${xmlRows}
  </Table>
 </Worksheet>
</Workbook>`;

    const safeName = window.DateUtils.sanitizeFileName(`${schedule.name || 'Nobet'}_${schedule.date || ''}`);
    downloadBlob('\uFEFF' + xml, 'application/vnd.ms-excel;charset=utf-8', `${safeName}.xls`);
  }

  function csvCell(val) {
    const s = String(val ?? '');
    if (/[",\n\r;]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportRotationAuditCsv(auditData) {
    const { pointNames, timeSlots, rows, totalSchedules } = auditData;
    const header = [
      'Ad Soyad',
      'Sicil',
      'Kurs',
      'Toplam Görev',
      'Şube Nöbeti',
      'Sabit Görev',
      'Tim Amiri',
      'Amir Yard.',
      ...pointNames,
      ...timeSlots
    ];

    const lines = [
      'GÖREV ROTASYONU VE NÖBET DENETİM RAPORU',
      `Rapor Tarihi: ${new Date().toLocaleString('tr-TR')} | Toplam Görev Çizelgesi Sayısı: ${totalSchedules}`,
      '',
      header.map(csvCell).join(',')
    ];

    for (const r of rows) {
      const line = [
        r.name,
        r.reg,
        r.course || 'Yok',
        r.totalDuty,
        r.subeCount,
        r.fixedCount,
        r.leaderCount,
        r.deputyCount,
        ...pointNames.map((p) => r.pointCounts[p] || 0),
        ...timeSlots.map((t) => r.slotCounts[t] || 0)
      ];
      lines.push(line.map(csvCell).join(','));
    }

    downloadBlob('\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8', 'Nobet_Rotasyon_Denetim_Raporu.csv');
  }

  return {
    exportScheduleExcel,
    exportRotationAuditCsv
  };
})();
