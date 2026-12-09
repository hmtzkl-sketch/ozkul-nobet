// SchedulerAlgorithm.kt birebir JavaScript uyarlaması
window.SchedulerAlgorithm = (function () {
  function norm(text) {
    return String(text || '').trim().toLocaleLowerCase('tr-TR');
  }

  function samePerson(a, b) {
    return norm(a) === norm(b);
  }

  function containsPerson(list, name) {
    return (list || []).some((x) => samePerson(x, name));
  }

  function parseReg(staff) {
    const n = parseInt(String(staff.registrationNumber || '').trim(), 10);
    return Number.isFinite(n) ? n : 999999;
  }

  function parseTimeToMinutes(timeStr) {
    const cleaned = String(timeStr || '').trim().replace('.', ':');
    const parts = cleaned.split(':');
    if (parts.length !== 2) return null;
    const h = parseInt(parts[0].trim(), 10);
    const m = parseInt(parts[1].trim(), 10);
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  function formatMinutes(totalMinutes) {
    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function calculateShiftTotalMinutes(startTime, endTime) {
    const startMins = parseTimeToMinutes(startTime) ?? 0;
    const endMins = parseTimeToMinutes(endTime) ?? 0;
    let diff = endMins - startMins;
    if (diff <= 0) diff += 1440;
    return diff;
  }

  function generateTimeIntervals(startTime, endTime, durationMinutes) {
    const startMins = parseTimeToMinutes(startTime);
    const endMins = parseTimeToMinutes(endTime);
    if (startMins === null || endMins === null) {
      return [[String(startTime || '').trim(), String(endTime || '').trim()]];
    }
    const step = durationMinutes <= 0 ? 120 : durationMinutes;
    const totalMins = calculateShiftTotalMinutes(startTime, endTime);
    const intervals = [];
    let offset = 0;
    while (offset < totalMins) {
      const nextOffset = Math.min(offset + step, totalMins);
      intervals.push([formatMinutes(startMins + offset), formatMinutes(startMins + nextOffset)]);
      offset = nextOffset;
    }
    return intervals.length ? intervals : [[String(startTime || '').trim(), String(endTime || '').trim()]];
  }

  function generateTimeIntervalsForCount(startTime, endTime, count) {
    if (count <= 0) return [];
    const startMins = parseTimeToMinutes(startTime);
    const endMins = parseTimeToMinutes(endTime);
    if (startMins === null || endMins === null) {
      return Array.from({ length: count }, () => [String(startTime || '').trim(), String(endTime || '').trim()]);
    }
    const totalMins = calculateShiftTotalMinutes(startTime, endTime);
    const intervals = [];
    const totalBlocks = Math.floor(totalMins / 15);

    if (totalBlocks < count) {
      const baseMins = Math.floor(totalMins / count);
      const remMins = totalMins % count;
      let offset = 0;
      for (let i = 0; i < count; i++) {
        const minsForGuard = baseMins + (i < remMins ? 1 : 0);
        const nextOffset = offset + minsForGuard;
        intervals.push([formatMinutes(startMins + offset), formatMinutes(startMins + nextOffset)]);
        offset = nextOffset;
      }
      return intervals;
    }

    const baseBlocks = Math.floor(totalBlocks / count);
    const remainderBlocks = totalBlocks % count;
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const blocks = i < remainderBlocks ? baseBlocks + 1 : baseBlocks;
      const nextOffset = i === count - 1 ? totalMins : offset + blocks * 15;
      intervals.push([formatMinutes(startMins + offset), formatMinutes(startMins + nextOffset)]);
      offset = nextOffset;
    }
    return intervals;
  }

  function getStaffLocationInSchedule(staffName, schedule) {
    const fixedAssign = (schedule.nonDutyAssignments || []).find((a) => containsPerson(a.staffNames, staffName));
    if (fixedAssign) return fixedAssign.pointName;
    const normalAssign = (schedule.assignments || []).find((a) => containsPerson(a.staffNames, staffName));
    if (normalAssign) return normalAssign.pointName;
    return null;
  }

  function isFixedDutyInSchedule(staffName, schedule) {
    return (schedule.nonDutyAssignments || []).some((a) => containsPerson(a.staffNames, staffName));
  }

  function isSubeDutyInSchedule(staffName, schedule) {
    return !isFixedDutyInSchedule(staffName, schedule) &&
      (schedule.assignments || []).some((a) => samePerson(a.pointName, 'Şubede Nöbetçi') && containsPerson(a.staffNames, staffName));
  }

  function getLastDutyCategory(staffName, pastSchedules) {
    for (const schedule of pastSchedules) {
      if (isFixedDutyInSchedule(staffName, schedule)) return -1;
      if (isSubeDutyInSchedule(staffName, schedule)) return 1;
      if ((schedule.assignments || []).some((a) => containsPerson(a.staffNames, staffName))) return -1;
    }
    return 0;
  }

  function wasAtPointOnLastActiveSchedule(staffName, pointName, pastSchedules) {
    for (const schedule of pastSchedules) {
      const fixed = (schedule.nonDutyAssignments || []).find((a) => containsPerson(a.staffNames, staffName));
      if (fixed) return samePerson(fixed.pointName, pointName);
      const normal = (schedule.assignments || []).find((a) => containsPerson(a.staffNames, staffName));
      if (normal) return samePerson(normal.pointName, pointName);
    }
    return false;
  }

  function getConsecutiveSubeDays(staffName, pastSchedules) {
    let streak = 0;
    for (const schedule of pastSchedules) {
      if (isSubeDutyInSchedule(staffName, schedule)) {
        streak++;
      } else if (getStaffLocationInSchedule(staffName, schedule) !== null) {
        break;
      }
    }
    return streak;
  }

  function getConsecutiveFixedDays(staffName, pastSchedules) {
    let streak = 0;
    for (const schedule of pastSchedules) {
      if (isFixedDutyInSchedule(staffName, schedule)) {
        streak++;
      } else if (getStaffLocationInSchedule(staffName, schedule) !== null) {
        break;
      }
    }
    return streak;
  }

  function getTimeSlotDutyCount(staffName, startTime, pastSchedules) {
    const currentMins = parseTimeToMinutes(startTime);
    if (currentMins === null) return 0;
    let count = 0;
    for (const schedule of pastSchedules) {
      for (const assignment of (schedule.assignments || [])) {
        if (containsPerson(assignment.staffNames, staffName)) {
          const pastMins = parseTimeToMinutes(assignment.startTime);
          if (pastMins === null) continue;
          const diff = Math.abs(currentMins - pastMins);
          if (diff <= 60 || diff >= 1440 - 60) count++;
        }
      }
    }
    return count;
  }

  function wasInTimeSlotOnLastSubeShift(staffName, startTime, pastSchedules) {
    const currentMins = parseTimeToMinutes(startTime);
    if (currentMins === null) return false;
    for (const schedule of pastSchedules) {
      const subeAssign = (schedule.assignments || []).find(
        (a) => samePerson(a.pointName, 'Şubede Nöbetçi') && containsPerson(a.staffNames, staffName)
      );
      if (subeAssign) {
        const pastMins = parseTimeToMinutes(subeAssign.startTime);
        if (pastMins === null) return false;
        const diff = Math.abs(currentMins - pastMins);
        return diff <= 60 || diff >= 1440 - 60;
      }
    }
    return false;
  }

  function getDutyCountForPoint(staffName, pointName, pastSchedules) {
    let count = 0;
    for (const schedule of pastSchedules) {
      if ((schedule.assignments || []).some((a) => samePerson(a.pointName, pointName) && containsPerson(a.staffNames, staffName))) {
        count++;
      }
      if ((schedule.nonDutyAssignments || []).some((a) => samePerson(a.pointName, pointName) && containsPerson(a.staffNames, staffName))) {
        count++;
      }
    }
    return count;
  }

  function getTotalFixedDutiesCount(staffName, pastSchedules) {
    let count = 0;
    for (const schedule of pastSchedules) {
      if ((schedule.nonDutyAssignments || []).some((a) => containsPerson(a.staffNames, staffName))) count++;
    }
    return count;
  }

  function getTotalNormalDutiesCount(staffName, pastSchedules) {
    let count = 0;
    for (const schedule of pastSchedules) {
      if (isSubeDutyInSchedule(staffName, schedule)) count++;
    }
    return count;
  }

  function wasAtPointInScheduleIndex(staffName, pointName, pastSchedules, dayIndex) {
    if (dayIndex < 0 || dayIndex >= pastSchedules.length) return false;
    const loc = getStaffLocationInSchedule(staffName, pastSchedules[dayIndex]);
    if (!loc) return false;
    return samePerson(loc, pointName);
  }

  function getStaffCourses(staff) {
    if (!staff.course) return [];
    const seen = new Set();
    const out = [];
    for (const c of String(staff.course).split(',')) {
      const n = norm(c);
      if (n && !seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    }
    return out;
  }

  function hasCourse(staff, requiredCourse) {
    if (!requiredCourse || !String(requiredCourse).trim()) return true;
    const reqNorm = norm(requiredCourse);
    return getStaffCourses(staff).includes(reqNorm);
  }

  function calculateFixedDutyPriorityScore(staff, pastSchedules) {
    let score = 0;
    const lastCat = getLastDutyCategory(staff.name, pastSchedules);
    if (lastCat === 1) score += 1000000;
    else if (lastCat === -1) score -= 1000000;

    score += getConsecutiveSubeDays(staff.name, pastSchedules) * 600000;
    score -= getConsecutiveFixedDays(staff.name, pastSchedules) * 600000;

    const totalFixed = getTotalFixedDutiesCount(staff.name, pastSchedules);
    const totalSube = getTotalNormalDutiesCount(staff.name, pastSchedules);
    score += (totalSube - totalFixed) * 80000;
    score -= totalFixed * 30000;
    return score;
  }

  function selectOptimalCourseStaff(courseSlots, pool, priorityScores, staffRanks, daySeed, pastSchedules) {
    if (!courseSlots.length) return [];

    let bestCount = -1;
    let bestScoreSum = -Infinity;
    let bestSelection = [];

    const usedIds = new Set();
    const currentSelection = [];

    const slotCandidateScores = courseSlots.map((slot) => {
      const pointName = slot.point.name;
      const map = new Map();
      for (const cand of pool) {
        if (!hasCourse(cand, slot.requiredCourse)) continue;
        let score = priorityScores.get(cand.id) ?? 0;
        if (pastSchedules.length && wasAtPointInScheduleIndex(cand.name, pointName, pastSchedules, 0)) {
          score -= 20000000;
        } else if (wasAtPointOnLastActiveSchedule(cand.name, pointName, pastSchedules)) {
          score -= 10000000;
        }
        const pointCount = getDutyCountForPoint(cand.name, pointName, pastSchedules);
        score -= pointCount * 700000;
        map.set(cand.id, score);
      }
      return map;
    });

    const slotCandidates = courseSlots.map((slot, sIdx) => {
      const targetRank = ((sIdx + daySeed) % Math.max(1, courseSlots.length) + 0.5) / Math.max(1, courseSlots.length);
      const scores = slotCandidateScores[sIdx];
      return pool
        .filter((cand) => hasCourse(cand, slot.requiredCourse))
        .sort((a, b) => {
          const sb = scores.get(b.id) ?? 0;
          const sa = scores.get(a.id) ?? 0;
          if (sb !== sa) return sb - sa;
          const pa = getDutyCountForPoint(a.name, slot.point.name, pastSchedules);
          const pb = getDutyCountForPoint(b.name, slot.point.name, pastSchedules);
          if (pa !== pb) return pa - pb;
          const ca = getStaffCourses(a).length;
          const cb = getStaffCourses(b).length;
          if (ca !== cb) return ca - cb;
          const da = Math.abs((staffRanks.get(a.id) ?? 0.5) - targetRank);
          const db = Math.abs((staffRanks.get(b.id) ?? 0.5) - targetRank);
          return da - db;
        });
    });

    let nodesVisited = 0;
    const maxNodes = 8000;

    function dfs(slotIdx, coveredCount, currentScore) {
      if (nodesVisited++ > maxNodes) return;
      const remainingSlots = courseSlots.length - slotIdx;
      if (coveredCount + remainingSlots < bestCount) return;

      if (slotIdx === courseSlots.length) {
        if (coveredCount > bestCount || (coveredCount === bestCount && currentScore > bestScoreSum)) {
          bestCount = coveredCount;
          bestScoreSum = currentScore;
          bestSelection = currentSelection.slice();
        }
        return;
      }

      const candidates = slotCandidates[slotIdx];
      const scores = slotCandidateScores[slotIdx];
      let triedAny = false;
      for (const cand of candidates) {
        if (!usedIds.has(cand.id)) {
          triedAny = true;
          usedIds.add(cand.id);
          currentSelection.push(cand);
          dfs(slotIdx + 1, coveredCount + 1, currentScore + (scores.get(cand.id) ?? 0));
          currentSelection.pop();
          usedIds.delete(cand.id);
        }
      }
      if (!triedAny) {
        dfs(slotIdx + 1, coveredCount, currentScore);
      }
    }

    dfs(0, 0, 0);
    return bestSelection;
  }

  function selectBalancedNonCourseStaff(
    remainingPool,
    alreadyChosen,
    neededCount,
    totalFixedTarget,
    priorityScores,
    staffRanks,
    fixedPoints,
    pastSchedules
  ) {
    if (neededCount <= 0 || !remainingPool.length) return [];

    const result = [];
    const selectedRanks = alreadyChosen.map((s) => staffRanks.get(s.id) ?? 0.5);
    const targetQuantiles = [];
    for (let idx = 0; idx < totalFixedTarget; idx++) {
      targetQuantiles.push((idx + 0.5) / Math.max(1, totalFixedTarget));
    }

    for (const rank of selectedRanks) {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < targetQuantiles.length; i++) {
        const d = Math.abs(targetQuantiles[i] - rank);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx !== -1) targetQuantiles.splice(bestIdx, 1);
    }

    const unvisitedCounts = new Map();
    const pointCountsByStaff = new Map();
    for (const s of remainingPool) {
      let unvisited = 0;
      const ptMap = new Map();
      for (const pt of fixedPoints) {
        const cnt = getDutyCountForPoint(s.name, pt.name, pastSchedules);
        ptMap.set(pt.name, cnt);
        if (cnt === 0) unvisited++;
      }
      unvisitedCounts.set(s.id, unvisited);
      pointCountsByStaff.set(s.id, ptMap);
    }

    const bucketMap = new Map();
    for (const s of remainingPool) {
      const key = priorityScores.get(s.id) ?? 0;
      if (!bucketMap.has(key)) bucketMap.set(key, []);
      bucketMap.get(key).push(s);
    }
    const buckets = Array.from(bucketMap.entries()).sort((a, b) => b[0] - a[0]);

    for (const [, bucket] of buckets) {
      const stillNeeded = neededCount - result.length;
      if (stillNeeded <= 0) break;

      if (bucket.length <= stillNeeded) {
        result.push(...bucket);
        for (const s of bucket) {
          const rank = staffRanks.get(s.id) ?? 0.5;
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let i = 0; i < targetQuantiles.length; i++) {
            const d = Math.abs(targetQuantiles[i] - rank);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx !== -1) targetQuantiles.splice(bestIdx, 1);
        }
      } else {
        const bucketMaxPerPoint = new Map();
        for (const pt of fixedPoints) {
          let maxVal = 0;
          for (const s of bucket) {
            const v = pointCountsByStaff.get(s.id)?.get(pt.name) ?? 0;
            if (v > maxVal) maxVal = v;
          }
          bucketMaxPerPoint.set(pt.name, maxVal);
        }

        const available = bucket.slice();
        for (let step = 0; step < stillNeeded; step++) {
          if (!available.length) break;
          const targetRank = targetQuantiles.length ? targetQuantiles[0] : 0.5;
          let chosen = available[0];
          let chosenScore = Infinity;

          for (const cand of available) {
            const rank = staffRanks.get(cand.id) ?? 0.5;
            const rankDist = Math.abs(rank - targetRank);
            const coursePenalty = getStaffCourses(cand).length * 0.08;
            const unvisitedBonus = (unvisitedCounts.get(cand.id) ?? 0) * 0.25;
            const candPtCounts = pointCountsByStaff.get(cand.id);
            let maxPointDeficit = 0;
            for (const pt of fixedPoints) {
              const def = Math.max(0, (bucketMaxPerPoint.get(pt.name) ?? 0) - (candPtCounts?.get(pt.name) ?? 0));
              if (def > maxPointDeficit) maxPointDeficit = def;
            }
            const deficitBonus = maxPointDeficit * 0.10;
            const total = rankDist + coursePenalty - unvisitedBonus - deficitBonus;
            if (total < chosenScore) {
              chosenScore = total;
              chosen = cand;
            }
          }

          result.push(chosen);
          const idx = available.indexOf(chosen);
          if (idx !== -1) available.splice(idx, 1);

          if (targetQuantiles.length) {
            const chosenRank = staffRanks.get(chosen.id) ?? 0.5;
            let matchedIdx = 0;
            let bestDist = Infinity;
            for (let i = 0; i < targetQuantiles.length; i++) {
              const d = Math.abs(targetQuantiles[i] - chosenRank);
              if (d < bestDist) {
                bestDist = d;
                matchedIdx = i;
              }
            }
            targetQuantiles.splice(matchedIdx, 1);
          }
        }
      }
    }

    return result;
  }

  function calculateIndividualSlotCost(staff, slot, teammatesAtSamePoint, pastSchedules) {
    let cost = 0;

    if (slot.requiredCourse && String(slot.requiredCourse).trim()) {
      if (!hasCourse(staff, slot.requiredCourse)) {
        cost += 1000000000;
      }
    } else {
      const staffCourses = getStaffCourses(staff);
      if (staffCourses.length) {
        const pointRequiredCourses = new Set(
          (slot.point.requiredCourses || []).filter((c) => c && String(c).trim()).map((c) => norm(c))
        );
        const teammatesCourses = new Set();
        for (const tm of teammatesAtSamePoint) {
          for (const c of getStaffCourses(tm)) teammatesCourses.add(c);
        }
        cost += 12000;
        if (staffCourses.some((c) => pointRequiredCourses.has(c) || teammatesCourses.has(c))) {
          cost += 10000;
        }
      }
    }

    if (wasAtPointInScheduleIndex(staff.name, slot.point.name, pastSchedules, 0)) {
      cost += 50000000;
    } else if (wasAtPointOnLastActiveSchedule(staff.name, slot.point.name, pastSchedules)) {
      cost += 20000000;
    }

    const pointCount = getDutyCountForPoint(staff.name, slot.point.name, pastSchedules);
    cost += pointCount * 4000000 + pointCount * pointCount * 2000000;

    if (wasAtPointInScheduleIndex(staff.name, slot.point.name, pastSchedules, 1)) {
      cost += 400000;
    }
    if (wasAtPointInScheduleIndex(staff.name, slot.point.name, pastSchedules, 2)) {
      cost += 150000;
    }

    const regVal = parseInt(String(staff.registrationNumber || '').trim(), 10) || 0;
    for (const other of teammatesAtSamePoint) {
      const otherReg = parseInt(String(other.registrationNumber || '').trim(), 10) || 0;
      const diff = Math.abs(regVal - otherReg);
      if (diff <= 5) {
        cost += (6 - diff) * 50000;
      }
    }

    return cost;
  }

  function totalAssignmentCost(slots, assigned, staffRanks, pastSchedules) {
    let sum = 0;
    const byPoint = new Map();
    for (let idx = 0; idx < slots.length; idx++) {
      const ptName = slots[idx].point.name;
      if (!byPoint.has(ptName)) byPoint.set(ptName, []);
      byPoint.get(ptName).push(assigned[idx]);
    }

    const allAssignedRanks = assigned.map((s) => staffRanks.get(s.id) ?? 0.5);
    const poolHasSenior = allAssignedRanks.some((r) => r < 0.5);
    const poolHasJunior = allAssignedRanks.some((r) => r >= 0.5);
    const poolMeanRank = allAssignedRanks.length
      ? allAssignedRanks.reduce((a, b) => a + b, 0) / allAssignedRanks.length
      : 0.5;

    for (const [, group] of byPoint.entries()) {
      if (group.length >= 2) {
        const ranks = group.map((s) => staffRanks.get(s.id) ?? 0.5).sort((a, b) => a - b);
        const meanRank = ranks.reduce((a, b) => a + b, 0) / ranks.length;
        sum += Math.trunc(Math.abs(meanRank - poolMeanRank) * 400000);

        if (poolHasSenior && poolHasJunior) {
          const hasSenior = ranks.some((r) => r < 0.5);
          const hasJunior = ranks.some((r) => r >= 0.5);
          if (!hasSenior || !hasJunior) sum += 260000;
        }

        const spread = ranks[ranks.length - 1] - ranks[0];
        if (spread < 0.4) {
          sum += Math.trunc((0.4 - spread) * 250000);
        }
      }
    }

    for (let idx = 0; idx < slots.length; idx++) {
      const slot = slots[idx];
      const staff = assigned[idx];
      const group = byPoint.get(slot.point.name) || [];
      const others = group.filter((x) => x.id !== staff.id);
      sum += calculateIndividualSlotCost(staff, slot, others, pastSchedules);
    }
    return sum;
  }

  function initialGreedySlotAssignment(slots, fixedStaff, result, staffRanks, pastSchedules) {
    const remaining = fixedStaff.slice();
    const fillOrder = slots.map((_, i) => i).sort((a, b) => {
      const ac = slots[a].requiredCourse == null ? 1 : 0;
      const bc = slots[b].requiredCourse == null ? 1 : 0;
      if (ac !== bc) return ac - bc;
      const ca = slots[a].requiredCourse ? fixedStaff.filter((s) => hasCourse(s, slots[a].requiredCourse)).length : Number.MAX_SAFE_INTEGER;
      const cb = slots[b].requiredCourse ? fixedStaff.filter((s) => hasCourse(s, slots[b].requiredCourse)).length : Number.MAX_SAFE_INTEGER;
      if (ca !== cb) return ca - cb;
      return slots[b].point.requiredStaffCount - slots[a].point.requiredStaffCount;
    });

    const currentPointStaff = new Map();
    for (const slotIdx of fillOrder) {
      const slot = slots[slotIdx];
      if (!currentPointStaff.has(slot.point.name)) currentPointStaff.set(slot.point.name, []);
      const existingAtPoint = currentPointStaff.get(slot.point.name);

      let chosen = remaining[0];
      let bestCost = Infinity;
      for (const cand of remaining) {
        const indCost = calculateIndividualSlotCost(cand, slot, existingAtPoint, pastSchedules);
        const targetRank = slot.point.requiredStaffCount > 1
          ? slot.slotIndex / (slot.point.requiredStaffCount - 1)
          : 0.5;
        const rankBalanceCost = Math.trunc(Math.abs((staffRanks.get(cand.id) ?? 0.5) - targetRank) * 100000);
        const total = indCost + rankBalanceCost;
        if (total < bestCost) {
          bestCost = total;
          chosen = cand;
        }
      }

      result[slotIdx] = chosen;
      existingAtPoint.push(chosen);
      const rIdx = remaining.indexOf(chosen);
      if (rIdx !== -1) remaining.splice(rIdx, 1);
    }
  }

  function optimizeIntraFixedSwaps(slots, assigned, staffRanks, pastSchedules) {
    if (slots.length < 2) return;
    let improved = true;
    let iterations = 0;
    while (improved && iterations < 80) {
      improved = false;
      iterations++;
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
          if (slots[i].point.name === slots[j].point.name && slots[i].requiredCourse === slots[j].requiredCourse) {
            continue;
          }
          const beforeCost = totalAssignmentCost(slots, assigned, staffRanks, pastSchedules);
          const tmp = assigned[i];
          assigned[i] = assigned[j];
          assigned[j] = tmp;
          const afterCost = totalAssignmentCost(slots, assigned, staffRanks, pastSchedules);
          if (afterCost < beforeCost) {
            improved = true;
          } else {
            assigned[j] = assigned[i];
            assigned[i] = tmp;
          }
        }
      }
    }
  }

  function optimizeFixedVsSubeSwaps(slots, assigned, subeStaff, priorityScores, staffRanks, pastSchedules) {
    if (!subeStaff.length || !slots.length) return;
    let improved = true;
    let iterations = 0;
    while (improved && iterations < 30) {
      improved = false;
      iterations++;
      for (let i = 0; i < slots.length; i++) {
        const curFixed = assigned[i];
        const curSubeScore = priorityScores.get(curFixed.id) ?? 0;
        const curLastCat = getLastDutyCategory(curFixed.name, pastSchedules);
        const curTotalFixed = getTotalFixedDutiesCount(curFixed.name, pastSchedules);
        const curCost = totalAssignmentCost(slots, assigned, staffRanks, pastSchedules);

        let bestSwapSubIdx = -1;
        let bestNewCost = curCost;

        for (let sIdx = 0; sIdx < subeStaff.length; sIdx++) {
          const candSube = subeStaff[sIdx];
          const candPriority = priorityScores.get(candSube.id) ?? 0;
          const candLastCat = getLastDutyCategory(candSube.name, pastSchedules);
          const candTotalFixed = getTotalFixedDutiesCount(candSube.name, pastSchedules);

          const preservesBalance =
            candLastCat >= curLastCat &&
            candTotalFixed <= curTotalFixed + 1 &&
            Math.abs(curSubeScore - candPriority) <= 300000;

          if (!preservesBalance) continue;

          assigned[i] = candSube;
          const candidateTotalCost = totalAssignmentCost(slots, assigned, staffRanks, pastSchedules);
          if (curCost - candidateTotalCost >= 5000000 && candidateTotalCost < bestNewCost) {
            bestNewCost = candidateTotalCost;
            bestSwapSubIdx = sIdx;
          }
          assigned[i] = curFixed;
        }

        if (bestSwapSubIdx !== -1) {
          const swappedIn = subeStaff[bestSwapSubIdx];
          subeStaff[bestSwapSubIdx] = curFixed;
          assigned[i] = swappedIn;
          optimizeIntraFixedSwaps(slots, assigned, staffRanks, pastSchedules);
          improved = true;
          break;
        }
      }
    }
  }

  function assignSubeTimeSlots(subeStaffList, startTime, endTime, pastSchedules) {
    if (!subeStaffList.length) return [];
    const intervals = generateTimeIntervalsForCount(startTime, endTime, subeStaffList.length);
    const interleaved = [];
    let left = 0;
    let right = subeStaffList.length - 1;
    let pickLeft = pastSchedules.length % 2 === 0;
    while (left <= right) {
      interleaved.push(pickLeft ? subeStaffList[left++] : subeStaffList[right--]);
      pickLeft = !pickLeft;
    }
    const assigned = interleaved.slice();

    function timeCost(staff, startHour) {
      const recentMatchPenalty = wasInTimeSlotOnLastSubeShift(staff.name, startHour, pastSchedules) ? 500000 : 0;
      const historicalCount = getTimeSlotDutyCount(staff.name, startHour, pastSchedules);
      return recentMatchPenalty + historicalCount * 20000;
    }

    let improved = true;
    let iter = 0;
    while (improved && iter < 40) {
      improved = false;
      iter++;
      for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
          const before = timeCost(assigned[i], intervals[i][0]) + timeCost(assigned[j], intervals[j][0]);
          const after = timeCost(assigned[j], intervals[i][0]) + timeCost(assigned[i], intervals[j][0]);
          if (after < before) {
            const tmp = assigned[i];
            assigned[i] = assigned[j];
            assigned[j] = tmp;
            improved = true;
          }
        }
      }
    }

    return intervals.map((interval, idx) => ({
      startTime: interval[0],
      endTime: interval[1],
      pointName: 'Şubede Nöbetçi',
      staffNames: [assigned[idx].name]
    }));
  }

  function distributeDutiesAutomatic(allStaff, allPoints, startTime, endTime, pastSchedules, targetDate) {
    const effectivePast = window.DateUtils.filterPastSchedulesBefore(pastSchedules, targetDate);
    const activePoints = (allPoints || []).filter((p) => p.isActive);
    const activePointIds = new Set(activePoints.map((p) => p.id));
    const fixedPoints = activePoints.filter((p) => !p.hasDuty);

    const sortedActive = (allStaff || [])
      .filter((s) => s.isAvailable && s.includeInDuty && (!s.assignedPointId || !activePointIds.has(s.assignedPointId)))
      .sort((a, b) => {
        const ra = parseReg(a);
        const rb = parseReg(b);
        if (ra !== rb) return ra - rb;
        return norm(a.name).localeCompare(norm(b.name), 'tr');
      });

    if (sortedActive.length < 2) {
      return { date: targetDate || '', name: '', assignments: [], nonDutyAssignments: [] };
    }

    const timAmiri = sortedActive[0];
    const deputy = sortedActive[1];
    const pool = sortedActive.slice(2);

    const inactiveStaffNames = allStaff.filter((s) => !s.isAvailable && s.leaveType !== 'Raporlu').map((s) => s.name);
    const reportedStaffNames = allStaff.filter((s) => !s.isAvailable && s.leaveType === 'Raporlu').map((s) => s.name);
    const nonParticipatingStaffNames = allStaff
      .filter((s) => s.isAvailable && !s.includeInDuty && !s.assignedPointId)
      .map((s) => s.name);

    if (!pool.length) {
      return {
        date: targetDate || '',
        name: '',
        assignments: [],
        nonDutyAssignments: [],
        inactiveStaffNames,
        reportedStaffNames,
        nonParticipatingStaffNames,
        teamLeaderName: timAmiri.name,
        teamLeaderDeputyName: deputy.name
      };
    }

    const rawSlots = [];
    for (const point of fixedPoints) {
      const count = Math.max(0, Number(point.requiredStaffCount) || 0);
      for (let s = 0; s < count; s++) {
        const reqRaw = Array.isArray(point.requiredCourses) ? point.requiredCourses[s] : null;
        const reqCourse = reqRaw && String(reqRaw).trim() ? String(reqRaw).trim() : null;
        rawSlots.push({ point, slotIndex: s, requiredCourse: reqCourse });
      }
    }

    const activeSlots = rawSlots
      .sort((a, b) => {
        const ac = a.requiredCourse == null ? 1 : 0;
        const bc = b.requiredCourse == null ? 1 : 0;
        if (ac !== bc) return ac - bc;
        return (b.point.requiredStaffCount || 0) - (a.point.requiredStaffCount || 0);
      })
      .slice(0, pool.length);

    if (!activeSlots.length) {
      return {
        date: targetDate || '',
        name: '',
        assignments: assignSubeTimeSlots(pool, startTime, endTime, effectivePast),
        nonDutyAssignments: [],
        inactiveStaffNames,
        reportedStaffNames,
        nonParticipatingStaffNames,
        teamLeaderName: timAmiri.name,
        teamLeaderDeputyName: deputy.name
      };
    }

    const priorityScores = new Map();
    for (const s of pool) {
      priorityScores.set(s.id, calculateFixedDutyPriorityScore(s, effectivePast));
    }
    const poolDenom = Math.max(1, pool.length - 1);
    const staffRanks = new Map();
    pool.forEach((s, idx) => staffRanks.set(s.id, idx / poolDenom));

    const courseSlots = activeSlots
      .filter((s) => s.requiredCourse != null)
      .sort((a, b) => {
        const ca = pool.filter((p) => hasCourse(p, a.requiredCourse)).length;
        const cb = pool.filter((p) => hasCourse(p, b.requiredCourse)).length;
        return ca - cb;
      });

    const chosenForCourse = selectOptimalCourseStaff(
      courseSlots,
      pool,
      priorityScores,
      staffRanks,
      effectivePast.length,
      effectivePast
    );
    const chosenCourseIds = new Set(chosenForCourse.map((s) => s.id));
    const remainingPool = pool.filter((s) => !chosenCourseIds.has(s.id));
    const nonCourseCountNeeded = Math.max(0, activeSlots.length - chosenForCourse.length);

    const chosenNonCourse = selectBalancedNonCourseStaff(
      remainingPool,
      chosenForCourse,
      nonCourseCountNeeded,
      activeSlots.length,
      priorityScores,
      staffRanks,
      fixedPoints,
      effectivePast
    );

    const fixedStaff = chosenForCourse.concat(chosenNonCourse);
    const fixedIds = new Set(fixedStaff.map((s) => s.id));
    const subeStaff = pool.filter((s) => !fixedIds.has(s.id));

    const slotAssignedStaff = fixedStaff.slice(0, activeSlots.length);
    initialGreedySlotAssignment(activeSlots, fixedStaff, slotAssignedStaff, staffRanks, effectivePast);
    optimizeIntraFixedSwaps(activeSlots, slotAssignedStaff, staffRanks, effectivePast);
    optimizeFixedVsSubeSwaps(activeSlots, slotAssignedStaff, subeStaff, priorityScores, staffRanks, effectivePast);

    const pointAssignmentsMap = new Map();
    for (const pt of fixedPoints) pointAssignmentsMap.set(pt.name, []);
    activeSlots.forEach((slot, idx) => {
      const list = pointAssignmentsMap.get(slot.point.name);
      if (list) list.push(slotAssignedStaff[idx]);
    });

    const orderedNonDutyAssignments = [];
    for (const point of fixedPoints) {
      const assignedStaff = pointAssignmentsMap.get(point.name) || [];
      if (assignedStaff.length) {
        const sortedGroup = assignedStaff.slice().sort((a, b) => {
          const ra = parseReg(a);
          const rb = parseReg(b);
          if (ra !== rb) return ra - rb;
          return norm(a.name).localeCompare(norm(b.name), 'tr');
        });
        orderedNonDutyAssignments.push({
          startTime: 'Sabit',
          endTime: '',
          pointName: point.name,
          staffNames: sortedGroup.map((s) => s.name)
        });
      }
    }

    const normalAssignments = assignSubeTimeSlots(subeStaff, startTime, endTime, effectivePast);

    return {
      date: targetDate || '',
      name: '',
      assignments: normalAssignments,
      nonDutyAssignments: orderedNonDutyAssignments,
      inactiveStaffNames,
      reportedStaffNames,
      nonParticipatingStaffNames,
      teamLeaderName: timAmiri.name,
      teamLeaderDeputyName: deputy.name
    };
  }

  function distributeDuties(allStaff, allPoints, startTime, endTime, durationMinutes, pastSchedules, targetDate) {
    const effectivePast = window.DateUtils.filterPastSchedulesBefore(pastSchedules, targetDate);
    const assignments = [];
    const activePoints = (allPoints || []).filter((p) => p.isActive);
    const activePointIds = new Set(activePoints.map((p) => p.id));
    const dutyPoints = activePoints.filter((p) => p.hasDuty);

    const activeAvailableStaff = (allStaff || [])
      .filter((s) => s.isAvailable && s.includeInDuty && (!s.assignedPointId || !activePointIds.has(s.assignedPointId)))
      .sort((a, b) => {
        const ra = parseReg(a);
        const rb = parseReg(b);
        if (ra !== rb) return ra - rb;
        return norm(a.name).localeCompare(norm(b.name), 'tr');
      });

    const excludedIds = new Set(activeAvailableStaff.slice(0, 2).map((s) => s.id));
    const dutyStaff = activeAvailableStaff.filter((s) => !excludedIds.has(s.id));
    if (!dutyStaff.length || !dutyPoints.length) return [];

    const historicalCounts = new Map();
    const dailyCounts = new Map();
    for (const s of dutyStaff) {
      historicalCounts.set(s.id, getTotalNormalDutiesCount(s.name, effectivePast) + getTotalFixedDutiesCount(s.name, effectivePast));
      dailyCounts.set(s.id, 0);
    }

    const intervals = generateTimeIntervals(startTime, endTime, durationMinutes);
    let previousIntervalStaffIds = new Set();

    for (const [sStart, sEnd] of intervals) {
      const assignedInThisIntervalIds = new Set();

      for (const point of dutyPoints) {
        const neededCount = Math.max(1, Number(point.requiredStaffCount) || 1);
        const slotIndices = Array.from({ length: neededCount }, (_, i) => i).sort((a, b) => {
          const ac = !(point.requiredCourses && point.requiredCourses[a] && String(point.requiredCourses[a]).trim());
          const bc = !(point.requiredCourses && point.requiredCourses[b] && String(point.requiredCourses[b]).trim());
          return (ac ? 1 : 0) - (bc ? 1 : 0);
        });
        const selectedSlots = new Array(neededCount).fill(null);

        for (const slotIdx of slotIndices) {
          const rawReq = point.requiredCourses ? point.requiredCourses[slotIdx] : null;
          const reqCourse = rawReq && String(rawReq).trim() ? String(rawReq).trim() : null;
          const candidates = dutyStaff.filter((s) => !assignedInThisIntervalIds.has(s.id));
          const poolToSearch = candidates.length ? candidates : dutyStaff;

          let chosen = poolToSearch[0];
          let bestCost = Infinity;
          for (const staff of poolToSearch) {
            const histCount = historicalCounts.get(staff.id) ?? 0;
            const dailyCount = dailyCounts.get(staff.id) ?? 0;
            const isBackToBack = previousIntervalStaffIds.has(staff.id);
            const specificPointCount = getDutyCountForPoint(staff.name, point.name, effectivePast);
            const specificTimeSlotCount = getTimeSlotDutyCount(staff.name, sStart, effectivePast);
            const courseMissingPenalty = reqCourse && !hasCourse(staff, reqCourse) ? 50000000 : 0;
            const pointRepeatPenalty = wasAtPointInScheduleIndex(staff.name, point.name, effectivePast, 0) ? 500000 : 0;
            const backToBackPenalty = isBackToBack ? 100000 : 0;

            const cost =
              courseMissingPenalty +
              backToBackPenalty +
              dailyCount * 10000 +
              pointRepeatPenalty +
              specificPointCount * 5000 +
              specificTimeSlotCount * 50 +
              histCount;

            if (cost < bestCost) {
              bestCost = cost;
              chosen = staff;
            }
          }

          if (chosen) {
            selectedSlots[slotIdx] = chosen;
            assignedInThisIntervalIds.add(chosen.id);
            dailyCounts.set(chosen.id, (dailyCounts.get(chosen.id) ?? 0) + 1);
          }
        }

        assignments.push({
          startTime: sStart,
          endTime: sEnd,
          pointName: point.name,
          staffNames: selectedSlots.filter(Boolean).map((s) => s.name)
        });
      }

      previousIntervalStaffIds = assignedInThisIntervalIds;
    }

    return assignments;
  }

  return {
    norm,
    samePerson,
    parseTimeToMinutes,
    calculateShiftTotalMinutes,
    generateTimeIntervals,
    generateTimeIntervalsForCount,
    getDutyCountForPoint,
    getTotalFixedDutiesCount,
    getTotalNormalDutiesCount,
    distributeDutiesAutomatic,
    distributeDuties
  };
})();
