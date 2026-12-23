const session = requireAuth('admin');
let targetMemberIdForPhoto = null;
let activeCalMemberId = null;

(async function initAdminPage() {
  if (!session) return;
  startLiveClock('liveClock', () => renderAdminDashboard());
  renderGymReceptionQr();
  await renderAdminDashboard();
  if (window.lucide) lucide.createIcons();
})();

function renderGymReceptionQr() {
  const box = document.getElementById('gymQrBox');
  if (!box) return;
  box.innerHTML = '';
  if (window.QRCode) {
    new QRCode(box, { text: GYM_QR_SECRET, width: 170, height: 170, colorDark: '#020617', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.H });
  } else {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(GYM_QR_SECRET)}`;
    img.alt = 'Gym QR Code';
    img.className = 'w-[170px] h-[170px]';
    box.appendChild(img);
  }
}

function downloadGymQrPoster() {
  const qrImg = document.querySelector('#gymQrBox img') || document.querySelector('#gymQrBox canvas');
  if (!qrImg) return alert('QR Code load ho raha hai, 2 second baad try karein.');
  const poster = document.createElement('canvas');
  poster.width = 500; poster.height = 620;
  const ctx = poster.getContext('2d');
  ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, 500, 620);
  ctx.fillStyle = '#10b981'; ctx.font = 'bold 30px Arial'; ctx.textAlign = 'center'; ctx.fillText('FITNESS GYM SUHELA', 250, 65);
  ctx.fillStyle = '#e2e8f0'; ctx.font = '18px Arial'; ctx.fillText('SCAN QR FOR IN-TIME & OUT-TIME', 250, 102);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(90, 135, 320, 320);
  ctx.drawImage(qrImg, 105, 150, 290, 290);
  ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 18px Arial'; ctx.fillText('1st Scan = Mark In  |  2nd Scan = Mark Out', 250, 505);
  ctx.fillStyle = '#94a3b8'; ctx.font = '15px Arial'; ctx.fillText('Backup Gym PIN: 2026', 250, 545);
  try {
    const link = document.createElement('a');
    link.download = 'Fitness_Gym_Suhela_QR_Poster.png';
    link.href = poster.toDataURL('image/png');
    link.click();
  } catch (err) {
    alert('QR image download block hua. Please QR box ka screenshot le lein ya page reload karein.');
  }
}

function getDaysUntilDue(dueDateStr) {
  return Math.ceil((new Date(dueDateStr) - new Date(getTodayISO())) / (1000 * 60 * 60 * 24));
}

function onPlanChange() {
  const months = Number(document.getElementById('newMemberPlan')?.value || 1);
  const dueInput = document.getElementById('newMemberDueDate');
  if (dueInput) dueInput.value = addDaysISO(getTodayISO(), months * 30);
}

async function renderAdminDashboard() {
  const today = getTodayISO();
  const curMonth = today.slice(0, 7);
  const members = await dbGetAll('members');
  const attendanceLogs = await dbGetAll('attendance');

  const dayInput = document.getElementById('exportDayInput');
  const monthInput = document.getElementById('exportMonthInput');
  const logFilterInput = document.getElementById('adminLogDateFilter');
  const newDueInput = document.getElementById('newMemberDueDate');
  if (dayInput && !dayInput.value) dayInput.value = today;
  if (monthInput && !monthInput.value) monthInput.value = curMonth;
  if (logFilterInput && !logFilterInput.value) logFilterInput.value = today;
  if (newDueInput && !newDueInput.value) newDueInput.value = addDaysISO(today, 30);

  const sortedMembers = [...members].sort((a, b) => getDaysUntilDue(a.dueDate) - getDaysUntilDue(b.dueDate));
  const dueOrUpcoming = sortedMembers.filter(m => getDaysUntilDue(m.dueDate) <= 5);

  if (document.getElementById('statTotalMembers')) document.getElementById('statTotalMembers').textContent = members.length;
  if (document.getElementById('statPresentToday')) document.getElementById('statPresentToday').textContent = attendanceLogs.filter(a => a.date === today).length;
  if (document.getElementById('statDueCount')) document.getElementById('statDueCount').textContent = dueOrUpcoming.length;

  const dueGrid = document.getElementById('dueAlertsGrid');
  if (dueGrid) {
    dueGrid.innerHTML = dueOrUpcoming.length === 0
      ? `<p class="text-sm text-emerald-300 col-span-full">Abhi kisi member ki fees due nahi hai.</p>`
      : dueOrUpcoming.map(m => {
        const days = getDaysUntilDue(m.dueDate);
        const badge = days < 0 ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Overdue (${Math.abs(days)}d)</span>`
          : days === 0 ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Due Today</span>`
          : `<span class="text-[11px] font-bold bg-amber-500 text-slate-950 px-2 py-0.5 rounded">Due in ${days}d</span>`;
        return `
          <div class="bg-slate-950/90 border border-rose-500/40 rounded-xl p-4 space-y-3">
            <div class="flex items-center gap-3">
              <img src="${m.photo || getDefaultAvatar(m.name)}" class="w-12 h-12 rounded-xl object-cover border border-rose-500/40 shrink-0" />
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap"><span class="font-bold text-white text-sm truncate">${m.name}</span> ${badge}</div>
                <p class="text-xs text-slate-400">ID: ${m.id} • ₹${m.feeAmount} (${m.planMonths || 1}m)</p>
                <p class="text-[11px] text-rose-300">Due: ${m.dueDate}</p>
              </div>
            </div>
            <div class="flex gap-2">
              <button onclick="sendWhatsAppById('${m.id}')" class="flex-1 bg-green-600 hover:bg-green-500 text-white font-bold text-xs py-2 rounded-lg">WhatsApp</button>
              <button onclick="toggleMemberHold('${m.id}')" class="flex-1 ${m.isOnHold ? 'bg-slate-700 text-amber-300' : 'bg-rose-600 hover:bg-rose-500 text-white'} font-bold text-xs py-2 rounded-lg">${m.isOnHold ? 'On Hold' : 'Hold'}</button>
              <button onclick="renewMemberFee('${m.id}')" class="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs py-2 rounded-lg">Mark Paid</button>
            </div>
          </div>`;
      }).join('');
  }

  const planSelect = document.getElementById('planMemberSelect');
  if (planSelect) {
    const prevVal = planSelect.value;
    planSelect.innerHTML = `<option value="">-- Member Select Karein --</option>` + sortedMembers.map(m => `<option value="${m.id}">${m.name} (${m.id})</option>`).join('');
    if (prevVal) planSelect.value = prevVal;
  }

  const searchQ = (document.getElementById('memberSearchInput')?.value || '').toLowerCase();
  const filtered = sortedMembers.filter(m => m.name.toLowerCase().includes(searchQ) || m.id.toLowerCase().includes(searchQ));
  const tbody = document.getElementById('adminMembersTable');
  if (tbody) {
    tbody.innerHTML = filtered.length === 0
      ? `<tr><td colspan="7" class="px-6 py-8 text-center text-slate-500">Abhi koi member add nahi kiya gaya hai.</td></tr>`
      : filtered.map(m => {
        const days = getDaysUntilDue(m.dueDate);
        const mPresentCount = attendanceLogs.filter(a => a.memberId === m.id && a.date.startsWith(curMonth)).length;
        let statusHtml = `<span class="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded-full">Active (${days}d)</span>`;
        if (m.isOnHold) statusHtml = `<span class="text-xs bg-slate-800 text-rose-400 border border-rose-500/50 px-2.5 py-1 rounded-full font-bold">HOLD (Blocked)</span>`;
        else if (days < 0) statusHtml = `<span class="text-xs bg-rose-500/20 text-rose-300 px-2.5 py-1 rounded-full font-semibold">Overdue (${Math.abs(days)}d)</span>`;
        else if (days <= 5) statusHtml = `<span class="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-full font-semibold">Due Soon (${days}d)</span>`;
        return `
          <tr class="hover:bg-slate-800/40">
            <td class="px-5 py-3.5"><div class="flex items-center gap-3"><img src="${m.photo || getDefaultAvatar(m.name)}" class="w-11 h-11 rounded-xl object-cover border border-slate-700" /><div><p class="font-bold text-white">${m.name}</p><p class="text-xs text-slate-400">${m.phone}</p></div></div></td>
            <td class="px-5 py-3.5 font-mono text-xs"><span class="text-emerald-400 font-bold">${m.id}</span> / ${m.pass}</td>
            <td class="px-5 py-3.5 text-xs"><span class="font-semibold text-white">₹${m.feeAmount}</span><br/><span class="text-slate-400">${m.planMonths || 1} Month(s)</span></td>
            <td class="px-5 py-3.5 font-mono text-xs text-slate-300">${m.dueDate}</td>
            <td class="px-5 py-3.5">${statusHtml}</td>
            <td class="px-5 py-3.5">
              <button onclick="openAttCalendar('${m.id}')" class="bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap">
                ${mPresentCount} Days 📅
              </button>
            </td>
            <td class="px-5 py-3.5 text-right space-x-1 whitespace-nowrap">
              <button onclick="sendWhatsAppById('${m.id}')" class="bg-green-600/20 text-green-400 border border-green-500/30 px-2 py-1 rounded-lg text-xs font-semibold">WA</button>
              <button onclick="downloadReceiptById('${m.id}')" class="bg-amber-500/15 text-amber-400 border border-amber-500/30 px-2 py-1 rounded-lg text-xs font-semibold">Receipt</button>
              <button onclick="triggerMemberPhotoChange('${m.id}')" class="bg-sky-500/15 text-sky-400 border border-sky-500/30 px-2 py-1 rounded-lg text-xs font-semibold">Photo</button>
              <button onclick="toggleMemberHold('${m.id}')" class="${m.isOnHold ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-rose-500/15 text-rose-300 border-rose-500/30'} border px-2 py-1 rounded-lg text-xs font-semibold">${m.isOnHold ? 'Unhold' : 'Hold'}</button>
              <button onclick="renewMemberFee('${m.id}')" class="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-1 rounded-lg text-xs font-semibold">Renew</button>
              <button onclick="deleteMember('${m.id}')" class="bg-rose-500/15 text-rose-400 border border-rose-500/30 px-2 py-1 rounded-lg text-xs font-semibold">Delete</button>
            </td>
          </tr>`;
      }).join('');
  }

  await renderAdminNotices();
  await renderAdminEquipmentList();
  await renderAdminGalleryList();
  await renderAdminAttendanceTable();
  if (window.lucide) lucide.createIcons();
}

// ==================== MEMBER ATTENDANCE CALENDAR ====================
async function openAttCalendar(memberId) {
  activeCalMemberId = memberId;
  const members = await dbGetAll('members');
  const m = members.find(item => item.id === memberId);
  if (!m) return;

  document.getElementById('calMemberTitle').textContent = `${m.name} (${m.id})`;
  document.getElementById('calMonthPicker').value = getTodayISO().slice(0, 7);
  await renderMemberCalendarGrid();
  document.getElementById('attCalendarModal').classList.remove('hidden');
}

function closeAttCalendar() {
  document.getElementById('attCalendarModal').classList.add('hidden');
}

async function renderMemberCalendarGrid() {
  if (!activeCalMemberId) return;
  const ym = document.getElementById('calMonthPicker').value || getTodayISO().slice(0, 7);
  const [year, month] = ym.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayWeekday = new Date(year, month - 1, 1).getDay();
  const todayStr = getTodayISO();

  const logs = await dbGetAll('attendance');
  const presentDates = new Set(
    logs.filter(a => a.memberId === activeCalMemberId && a.date.startsWith(ym)).map(a => a.date)
  );

  let html = '';
  for (let b = 0; b < firstDayWeekday; b++) html += `<div></div>`;

  let presentCount = 0;
  let absentCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${ym}-${String(day).padStart(2, '0')}`;
    const isSunday = new Date(year, month - 1, day).getDay() === 0;
    const isPresent = presentDates.has(dateStr);
    const isFuture = dateStr > todayStr;

    let cls = 'py-2 rounded-lg border ';
    let sub = '';

    if (isPresent) {
      presentCount++;
      cls += 'bg-emerald-500/25 border-emerald-500 text-emerald-300';
      sub = '<div class="text-[8px] font-normal">P</div>';
    } else if (isSunday) {
      cls += 'bg-slate-800 border-slate-700 text-amber-400';
      sub = '<div class="text-[8px] font-normal">OFF</div>';
    } else if (isFuture) {
      cls += 'bg-slate-950 border-slate-800 text-slate-600';
    } else {
      absentCount++;
      cls += 'bg-rose-500/25 border-rose-500/70 text-rose-300';
      sub = '<div class="text-[8px] font-normal">A</div>';
    }

    html += `<div class="${cls}">${day}${sub}</div>`;
  }

  document.getElementById('calDaysGrid').innerHTML = html;
  document.getElementById('calSummaryText').textContent = `Present: ${presentCount} Days • Absent: ${absentCount} Days (Sundays OFF)`;
}

async function sendWhatsAppById(id) {
  const m = (await dbGetAll('members')).find(item => item.id === id);
  if (m) sendWhatsAppFeeReminder(m);
}

async function downloadReceiptById(id) {
  const m = (await dbGetAll('members')).find(item => item.id === id);
  if (m) downloadFeeReceipt(m);
}

async function saveGymNotice(e) {
  e.preventDefault();
  const title = document.getElementById('noticeTitle').value.trim();
  const body = document.getElementById('noticeBody').value.trim();
  await dbPut('notices', { id: 'NOT' + Date.now(), title, body, date: getTodayISO() });
  e.target.reset();
  await renderAdminNotices();
}

async function renderAdminNotices() {
  const list = document.getElementById('adminNoticesList');
  if (!list) return;
  const notices = (await dbGetAll('notices')).sort((a, b) => b.id.localeCompare(a.id));
  list.innerHTML = notices.length === 0
    ? `<p class="text-xs text-slate-500">Abhi koi notice post nahi kiya gaya hai.</p>`
    : notices.map(n => `
      <div class="bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
        <div><p class="text-sm font-bold text-amber-400">${n.title} <span class="text-[10px] text-slate-500 font-normal">(${n.date})</span></p><p class="text-xs text-slate-300">${n.body}</p></div>
        <button onclick="deleteGymNotice('${n.id}')" class="bg-rose-500/15 text-rose-400 border border-rose-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0">Delete</button>
      </div>`).join('');
}

async function deleteGymNotice(id) {
  await dbDelete('notices', id);
  await renderAdminNotices();
}

async function loadSelectedMemberPlan() {
  const id = document.getElementById('planMemberSelect')?.value;
  if (!id) return;
  const m = (await dbGetAll('members')).find(item => item.id === id);
  document.getElementById('planWorkoutInput').value = m?.workoutPlan || '';
  document.getElementById('planDietInput').value = m?.dietPlan || '';
}

async function saveMemberPlan(e) {
  e.preventDefault();
  const id = document.getElementById('planMemberSelect').value;
  if (!id) return alert('Pehle member select karein.');
  const members = await dbGetAll('members');
  const m = members.find(item => item.id === id);
  if (!m) return;
  m.workoutPlan = document.getElementById('planWorkoutInput').value.trim();
  m.dietPlan = document.getElementById('planDietInput').value.trim();
  await dbPut('members', m);
  alert(`${m.name} ka Workout & Diet plan save ho gaya!`);
}

async function renderAdminAttendanceTable() {
  const filterDate = document.getElementById('adminLogDateFilter')?.value || getTodayISO();
  const members = await dbGetAll('members');
  const logs = (await dbGetAll('attendance')).filter(a => a.date === filterDate);
  const tbody = document.getElementById('adminAttendanceTable');
  if (!tbody) return;
  tbody.innerHTML = logs.length === 0
    ? `<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Is date (${filterDate}) ka koi record nahi mila.</td></tr>`
    : logs.map(log => {
      const mInfo = members.find(m => m.id === log.memberId);
      return `<tr class="hover:bg-slate-800/40">
        <td class="px-6 py-3.5 text-slate-300">${log.date}</td>
        <td class="px-6 py-3.5"><div class="flex items-center gap-3"><img src="${mInfo?.photo || getDefaultAvatar(log.memberName)}" class="w-9 h-9 rounded-lg object-cover border border-slate-700" /><div><p class="font-medium text-white">${log.memberName}</p><p class="text-xs font-mono text-emerald-400">${log.memberId}</p></div></div></td>
        <td class="px-6 py-3.5 font-mono text-emerald-400">${log.inTime}</td>
        <td class="px-6 py-3.5 font-mono text-amber-400">${log.outTime || '<span class="bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded text-xs">Still in Gym</span>'}</td>
        <td class="px-6 py-3.5 text-slate-300">${calcDuration(log.inTimestamp, log.outTimestamp)}</td>
      </tr>`;
    }).join('');
}

function previewEquipmentPhoto(e) {
  const file = e.target.files[0];
  const thumb = document.getElementById('eqPreviewThumb');
  const icon = document.getElementById('eqPreviewIcon');
  const label = document.getElementById('eqFileNameLabel');
  if (!file) { thumb.classList.add('hidden'); icon.classList.remove('hidden'); label.textContent = 'JPG, PNG ya WEBP photo chunein'; return; }
  label.textContent = `Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
  const reader = new FileReader();
  reader.onload = (ev) => { thumb.src = ev.target.result; thumb.classList.remove('hidden'); icon.classList.add('hidden'); };
  reader.readAsDataURL(file);
}

async function addGymEquipment(e) {
  e.preventDefault();
  const banner = document.getElementById('eqStatusBanner');
  const btn = document.getElementById('addEqBtn');
  try {
    const fileInput = document.getElementById('eqPhotoInput');
    const file = fileInput && fileInput.files ? fileInput.files[0] : null;
    if (!file) throw new Error('Machine ka photo select karein.');

    const name = document.getElementById('eqName').value.trim();
    if (!name) throw new Error('Machine ka naam likhein.');

    if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
    if (banner) {
      banner.textContent = 'Photo compress aur save ho rahi hai...';
      banner.className = 'text-xs font-semibold px-4 py-3 rounded-xl border bg-sky-500/15 text-sky-300 border-sky-500/40';
      banner.classList.remove('hidden');
    }

    const imageData = await processPhotoFile(file);
    await dbPut('equipment', {
      id: 'EQ' + Date.now(),
      name,
      category: document.getElementById('eqCategory').value.trim(),
      description: document.getElementById('eqDesc').value.trim(),
      image: imageData
    });

    e.target.reset();
    document.getElementById('eqPreviewThumb').classList.add('hidden');
    document.getElementById('eqPreviewIcon').classList.remove('hidden');
    document.getElementById('eqFileNameLabel').textContent = 'JPG, PNG ya WEBP photo chunein';
    await renderAdminEquipmentList();

    if (banner) {
      banner.textContent = `SUCCESS: "${name}" save ho gayi!`;
      banner.className = 'text-xs font-semibold px-4 py-3 rounded-xl border bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
      banner.classList.remove('hidden');
    }
  } catch (err) {
    console.error('Equipment upload error:', err);
    if (banner) {
      banner.textContent = `FAIL: ${err.message || err}`;
      banner.className = 'text-xs font-semibold px-4 py-3 rounded-xl border bg-rose-500/15 text-rose-300 border-rose-500/40';
      banner.classList.remove('hidden');
    }
    alert('Machine photo upload error: ' + (err.message || err));
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '+ Machine Save'; }
  }
}

async function renderAdminEquipmentList() {
  const container = document.getElementById('adminEquipmentList');
  if (!container) return;
  const items = await dbGetAll('equipment');
  container.innerHTML = items.length === 0 ? `<p class="text-xs text-slate-500 col-span-full">Abhi koi machine add nahi ki gayi hai.</p>`
    : [...items].reverse().map(eq => `<div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col"><img src="${eq.image}" class="w-full h-36 object-cover" /><div class="p-3 flex-1 flex flex-col justify-between gap-2"><div><span class="text-[10px] font-bold text-sky-400 uppercase">${eq.category}</span><p class="font-bold text-white text-xs truncate">${eq.name}</p></div><button onclick="deleteEquipmentItem('${eq.id}')" class="w-full bg-rose-500/15 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold">Remove</button></div></div>`).join('');
}

async function deleteEquipmentItem(id) {
  if (!confirm('Is machine ko permanently hatayein?')) return;
  await dbDelete('equipment', id);
  await renderAdminEquipmentList();
}

async function addNewMember(e) {
  e.preventDefault();
  try {
    const members = await dbGetAll('members');
    const id = document.getElementById('newMemberId').value.trim().toUpperCase();
    if (members.some(m => m.id.toUpperCase() === id)) return alert('Yeh Member ID pehle se maujood hai!');
    const planMonths = Number(document.getElementById('newMemberPlan')?.value || 1);
    const photoDataUrl = await processPhotoFile(document.getElementById('newMemberPhoto').files[0]);
    const name = document.getElementById('newMemberName').value.trim();
    await dbPut('members', {
      id, pass: document.getElementById('newMemberPass').value.trim(), name,
      phone: document.getElementById('newMemberPhone').value.trim(), planMonths,
      feeAmount: Number(document.getElementById('newMemberFee').value),
      dueDate: document.getElementById('newMemberDueDate').value,
      photo: photoDataUrl, workoutPlan: '', dietPlan: '', isOnHold: false
    });
    e.target.reset();
    document.getElementById('newMemberFee').value = 1200;
    document.getElementById('newMemberDueDate').value = addDaysISO(getTodayISO(), 30);
    await renderAdminDashboard();
    alert(`Member ${name} (${id}) create ho gaya!`);
  } catch (err) { alert(err.message); }
}

function triggerMemberPhotoChange(memberId) {
  targetMemberIdForPhoto = memberId;
  const input = document.getElementById('hiddenMemberPhotoInput');
  input.value = ''; input.click();
}

async function handleMemberPhotoUpdate(e) {
  const file = e.target.files[0];
  if (!file || !targetMemberIdForPhoto) return;
  try {
    const photoDataUrl = await processPhotoFile(file);
    const member = (await dbGetAll('members')).find(m => m.id === targetMemberIdForPhoto);
    if (member) { member.photo = photoDataUrl; await dbPut('members', member); await renderAdminDashboard(); alert('Photo update ho gaya!'); }
  } catch (err) { alert(err.message); }
  finally { targetMemberIdForPhoto = null; }
}

async function renewMemberFee(memberId) {
  const m = (await dbGetAll('members')).find(item => item.id === memberId);
  if (!m) return;

  const input = prompt(
    `${m.name} (${m.id}) ka plan kitne MAHINE ya DIN ke liye renew/paid karna hai?\n\n` +
    `• Mahine ke liye number dalein (jaise: 1, 3, 6, 12)\n` +
    `• Din ke liye aage 'd' likhein (jaise: 15d, 45d)`,
    String(m.planMonths || 1)
  );
  if (input === null) return; // User clicked Cancel

  const raw = input.trim().toLowerCase();
  let daysToAdd = 0;
  let durationLabel = '';

  if (raw.endsWith('d')) {
    const dVal = parseInt(raw.slice(0, -1), 10);
    if (!dVal || dVal <= 0) return alert('Sahi din dalein (jaise 15d ya 45d).');
    daysToAdd = dVal;
    durationLabel = `${dVal} Day(s)`;
    m.planMonths = Number((dVal / 30).toFixed(1));
  } else {
    const mVal = parseInt(raw, 10);
    if (!mVal || mVal <= 0) return alert('Sahi mahine dalein (jaise 1, 3, 6, 12).');
    daysToAdd = mVal * 30;
    durationLabel = `${mVal} Month(s)`;
    m.planMonths = mVal;
  }

  const base = getDaysUntilDue(m.dueDate) > 0 ? m.dueDate : getTodayISO();
  m.dueDate = addDaysISO(base, daysToAdd);
  m.isOnHold = false; // Auto-unhold on renewal!
  await dbPut('members', m);
  await renderAdminDashboard();
  if (confirm(`${m.name} ka plan ${durationLabel} ke liye renew/paid ho gaya!\nNew Due Date: ${m.dueDate}\n\nKya Digital Receipt download karna chahte hain?`)) {
    downloadFeeReceipt(m);
  }
}

async function deleteMember(memberId) {
  if (!confirm(`Member ${memberId} ko permanently delete karein?`)) return;
  await dbDelete('members', memberId);
  const logs = await dbGetAll('attendance');
  for (const log of logs) if (log.memberId === memberId) await dbDelete('attendance', log.id);
  const progs = await dbGetAll('progress');
  for (const p of progs) if (p.memberId === memberId) await dbDelete('progress', p.id);
  await renderAdminDashboard();
}

// ==================== WALL OF FAME INTERACTIVE CROP & ZOOM ====================
let cropImg = null;
let cropZoom = 1;
let cropOffsetX = 0;
let cropOffsetY = 0;
let cropBaseScale = 1;
let cropInitialized = false;
let isCropDragging = false;
let lastDragX = 0;
let lastDragY = 0;
let lastPinchDist = null;

function openGalleryCropper(e) {
  const file = e.target.files[0];
  const wrap = document.getElementById('galleryCropperWrap');
  if (!file) { if (wrap) wrap.classList.add('hidden'); cropImg = null; return; }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      cropImg = img;
      const canvas = document.getElementById('galleryCropCanvas');
      if (!canvas) return;
      cropBaseScale = Math.max(canvas.width / img.width, canvas.height / img.height);
      cropZoom = 1;
      cropOffsetX = 0;
      cropOffsetY = 0;
      const slider = document.getElementById('galleryZoomSlider');
      if (slider) slider.value = '1';
      wrap.classList.remove('hidden');
      initCropCanvasEvents();
      drawGalleryCropCanvas();
    };
    img.onerror = () => alert('Invalid image file!');
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function clampCropOffsets() {
  if (!cropImg) return;
  const canvas = document.getElementById('galleryCropCanvas');
  if (!canvas) return;
  const drawW = cropImg.width * cropBaseScale * cropZoom;
  const drawH = cropImg.height * cropBaseScale * cropZoom;
  const maxX = Math.max(0, (drawW - canvas.width) / 2);
  const maxY = Math.max(0, (drawH - canvas.height) / 2);
  cropOffsetX = Math.max(-maxX, Math.min(maxX, cropOffsetX));
  cropOffsetY = Math.max(-maxY, Math.min(maxY, cropOffsetY));
}

function drawGalleryCropCanvas() {
  if (!cropImg) return;
  const canvas = document.getElementById('galleryCropCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  clampCropOffsets();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const drawW = cropImg.width * cropBaseScale * cropZoom;
  const drawH = cropImg.height * cropBaseScale * cropZoom;
  const x = (canvas.width - drawW) / 2 + cropOffsetX;
  const y = (canvas.height - drawH) / 2 + cropOffsetY;
  ctx.drawImage(cropImg, x, y, drawW, drawH);

  // Subtle rule-of-thirds grid overlay for framing
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 3, 0); ctx.lineTo(canvas.width / 3, canvas.height);
  ctx.moveTo((canvas.width * 2) / 3, 0); ctx.lineTo((canvas.width * 2) / 3, canvas.height);
  ctx.moveTo(0, canvas.height / 3); ctx.lineTo(canvas.width, canvas.height / 3);
  ctx.moveTo(0, (canvas.height * 2) / 3); ctx.lineTo(canvas.width, (canvas.height * 2) / 3);
  ctx.stroke();
  ctx.restore();
}

function getCroppedGalleryDataUrl() {
  if (!cropImg) return '';
  const canvas = document.getElementById('galleryCropCanvas');
  const out = document.createElement('canvas');
  out.width = 800;
  out.height = 600;
  const ctx = out.getContext('2d');
  clampCropOffsets();
  const drawW = cropImg.width * cropBaseScale * cropZoom;
  const drawH = cropImg.height * cropBaseScale * cropZoom;
  const x = (out.width - drawW) / 2 + cropOffsetX;
  const y = (out.height - drawH) / 2 + cropOffsetY;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(cropImg, x, y, drawW, drawH);
  return out.toDataURL('image/jpeg', 0.80);
}

function onGalleryZoomSlider(val) {
  cropZoom = Math.max(1, Math.min(3, Number(val) || 1));
  drawGalleryCropCanvas();
}

function adjustGalleryZoom(delta) {
  cropZoom = Math.max(1, Math.min(3, Number((cropZoom + delta).toFixed(2))));
  const slider = document.getElementById('galleryZoomSlider');
  if (slider) slider.value = String(cropZoom);
  drawGalleryCropCanvas();
}

function resetGalleryCrop() {
  cropZoom = 1;
  cropOffsetX = 0;
  cropOffsetY = 0;
  const slider = document.getElementById('galleryZoomSlider');
  if (slider) slider.value = '1';
  drawGalleryCropCanvas();
}

function initCropCanvasEvents() {
  if (cropInitialized) return;
  const canvas = document.getElementById('galleryCropCanvas');
  if (!canvas) return;
  cropInitialized = true;

  const scaleFactor = () => canvas.width / (canvas.getBoundingClientRect().width || canvas.width);

  // Desktop mouse drag
  canvas.addEventListener('mousedown', (e) => {
    isCropDragging = true;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  });
  window.addEventListener('mousemove', (e) => {
    if (!isCropDragging) return;
    const sf = scaleFactor();
    cropOffsetX += (e.clientX - lastDragX) * sf;
    cropOffsetY += (e.clientY - lastDragY) * sf;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    drawGalleryCropCanvas();
  });
  window.addEventListener('mouseup', () => { isCropDragging = false; });

  // Desktop wheel zoom
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    adjustGalleryZoom(e.deltaY < 0 ? 0.1 : -0.1);
  }, { passive: false });

  // Mobile touch drag & 2-finger pinch zoom
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      isCropDragging = true;
      lastDragX = e.touches[0].clientX;
      lastDragY = e.touches[0].clientY;
      lastPinchDist = null;
    } else if (e.touches.length === 2) {
      isCropDragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist = Math.hypot(dx, dy);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    const sf = scaleFactor();
    if (e.touches.length === 1 && isCropDragging) {
      cropOffsetX += (e.touches[0].clientX - lastDragX) * sf;
      cropOffsetY += (e.touches[0].clientY - lastDragY) * sf;
      lastDragX = e.touches[0].clientX;
      lastDragY = e.touches[0].clientY;
      drawGalleryCropCanvas();
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (lastPinchDist !== null) {
        const diff = (dist - lastPinchDist) * 0.008;
        adjustGalleryZoom(diff);
      }
      lastPinchDist = dist;
    }
  }, { passive: false });

  canvas.addEventListener('touchend', () => {
    isCropDragging = false;
    lastPinchDist = null;
  });
}

async function addHomeGalleryPhoto(e) {
  e.preventDefault();
  const btn = document.getElementById('addGalleryBtn');
  try {
    let imageData = '';
    if (cropImg) {
      imageData = getCroppedGalleryDataUrl();
    } else {
      const file = document.getElementById('galleryPhotoInput').files[0];
      if (!file) throw new Error('Photo select karein.');
      imageData = await processPhotoFile(file);
    }
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    await dbPut('gallery', {
      id: 'GAL' + Date.now(),
      title: document.getElementById('galleryTitle').value.trim(),
      subtitle: document.getElementById('gallerySubtitle').value.trim(),
      image: imageData
    });
    e.target.reset();
    cropImg = null;
    const wrap = document.getElementById('galleryCropperWrap');
    if (wrap) wrap.classList.add('hidden');
    await renderAdminGalleryList();
    alert('Photo Wall of Fame me add ho gaya!');
  } catch (err) {
    alert(err.message || err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '+ Wall of Fame Add'; }
  }
}

async function renderAdminGalleryList() {
  const container = document.getElementById('adminGalleryList');
  if (!container) return;
  const items = await dbGetAll('gallery');
  container.innerHTML = items.length === 0 ? `<p class="text-xs text-slate-500 col-span-full">Wall of Fame me abhi koi photo nahi hai.</p>`
    : [...items].reverse().map(item => `<div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col"><img src="${item.image}" class="w-full h-36 object-cover" /><div class="p-3 flex-1 flex flex-col justify-between gap-2"><div><p class="font-bold text-white text-xs truncate">${item.title}</p><p class="text-[11px] text-slate-400 truncate">${item.subtitle || ''}</p></div><button onclick="deleteGalleryItem('${item.id}')" class="w-full bg-rose-500/15 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold">Remove</button></div></div>`).join('');
}

async function deleteGalleryItem(id) {
  if (!confirm('Is photo ko Wall of Fame se permanently hatayein?')) return;
  await dbDelete('gallery', id);
  await renderAdminGalleryList();
}


async function toggleMemberHold(memberId) {
  const m = (await dbGetAll('members')).find(item => item.id === memberId);
  if (!m) return;
  const nextState = !m.isOnHold;
  const msg = nextState
    ? `${m.name} (${m.id}) ko HOLD par dalein?\nHold karne par wo login aur attendance nahi daal payega.`
    : `${m.name} (${m.id}) ko HOLD se hatayein?`;
  if (!confirm(msg)) return;
  m.isOnHold = nextState;
  await dbPut('members', m);
  await renderAdminDashboard();
}

function buildStyledAttendanceSheet(logs, titleText) {
  const headers = ['S.No', 'Date', 'Member ID', 'Member Name', 'In-Time', 'Out-Time', 'Duration'];
  const rows = logs.map((l, i) => [
    i + 1,
    l.date,
    l.memberId,
    l.memberName,
    l.inTime,
    l.outTime || 'Not Marked',
    calcDuration(l.inTimestamp, l.outTimestamp)
  ]);

  const wsData = [[titleText], headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Merge title row across all 7 columns
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];

  // Generous column widths so nothing is congested
  ws['!cols'] = [
    { wch: 8 },  // S.No
    { wch: 15 }, // Date
    { wch: 15 }, // Member ID
    { wch: 26 }, // Member Name
    { wch: 16 }, // In-Time
    { wch: 18 }, // Out-Time
    { wch: 15 }  // Duration
  ];

  // Generous row heights for breathing room
  ws['!rows'] = [
    { hpt: 30 }, // Title row
    { hpt: 24 }, // Header row
    ...rows.map(() => ({ hpt: 21 }))
  ];

  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'CBD5E1' } },
    bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
    left: { style: 'thin', color: { rgb: 'CBD5E1' } },
    right: { style: 'thin', color: { rgb: 'CBD5E1' } }
  };

  // Style Title Row
  if (ws['A1']) {
    ws['A1'].s = {
      font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '0F172A' } },
      alignment: { horizontal: 'center', vertical: 'center' }
    };
  }

  // Style Header Row
  for (let c = 0; c < headers.length; c++) {
    const addr = XLSX.utils.encode_cell({ r: 1, c });
    if (ws[addr]) {
      ws[addr].s = {
        font: { bold: true, sz: 11, color: { rgb: '020617' } },
        fill: { fgColor: { rgb: '10B981' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: thinBorder
      };
    }
  }

  // Style Data Rows (All centered horizontally & vertically + zebra stripes)
  for (let r = 0; r < rows.length; r++) {
    const bgRgb = r % 2 === 0 ? 'FFFFFF' : 'F1F5F9';
    for (let c = 0; c < headers.length; c++) {
      const addr = XLSX.utils.encode_cell({ r: r + 2, c });
      if (ws[addr]) {
        ws[addr].s = {
          font: { sz: 11, color: { rgb: '0F172A' } },
          fill: { fgColor: { rgb: bgRgb } },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          border: thinBorder
        };
      }
    }
  }

  return ws;
}

async function downloadDailyExcel() {
  const d = document.getElementById('exportDayInput')?.value;
  if (!d) return alert('Date select karein.');
  const logs = (await dbGetAll('attendance')).filter(a => a.date === d);
  if (!logs.length) return alert('Is date ka koi record nahi hai.');
  const wb = XLSX.utils.book_new();
  const ws = buildStyledAttendanceSheet(logs, `FITNESS GYM SUHELA - Daily Attendance (${d})`);
  XLSX.utils.book_append_sheet(wb, ws, 'Daily_Attendance');
  XLSX.writeFile(wb, `Fitness_Gym_Suhela_Attendance_${d}.xlsx`);
}

async function downloadMonthlyExcel() {
  const m = document.getElementById('exportMonthInput')?.value;
  if (!m) return alert('Month select karein.');
  const logs = (await dbGetAll('attendance')).filter(a => a.date.startsWith(m)).sort((a, b) => a.date.localeCompare(b.date));
  if (!logs.length) return alert('Is mahine ka koi record nahi hai.');
  const wb = XLSX.utils.book_new();
  const ws = buildStyledAttendanceSheet(logs, `FITNESS GYM SUHELA - Monthly Attendance (${m})`);
  XLSX.utils.book_append_sheet(wb, ws, `Month_${m}`);
  XLSX.writeFile(wb, `Fitness_Gym_Suhela_Monthly_Attendance_${m}.xlsx`);
}
