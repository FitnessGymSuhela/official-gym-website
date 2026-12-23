const ADMIN_CREDS = { id: 'fitnessgymyashu', pass: 'fitnessgymyashu123' };
const GYM_QR_SECRET = 'FITNESS_GYM_SUHELA_ATTENDANCE_QR_2026';
const GYM_BACKUP_PIN = '2026';
const MAX_PHOTO_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_FIRESTORE_DATAURL_LEN = 750000; // Safe under Firestore 1 MB document limit
const AUTO_CHECKOUT_MS = 3 * 60 * 60 * 1000;
const SESSION_KEY = 'fitness_gym_persistent_session';

// ==================== FIREBASE CONFIGURATION ====================
const firebaseConfig = {
  apiKey: "AIzaSyAIVxlexREjTYyUpjmjvJmrzmoIlrmCBQg",
  authDomain: "fitness-gym-suhela.firebaseapp.com",
  projectId: "fitness-gym-suhela",
  storageBucket: "fitness-gym-suhela.firebasestorage.app",
  messagingSenderId: "875174593102",
  appId: "1:875174593102:web:f4175f8f482d9fd061f91f"
};

let firestoreDb = null;

function getFirestoreDB() {
  if (firestoreDb) return firestoreDb;
  if (!window.firebase) {
    throw new Error('Firebase SDK load nahi hua. Internet check karke page refresh karein.');
  }
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  firestoreDb = firebase.firestore();
  return firestoreDb;
}

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().split('T')[0];
}

function addDaysISO(baseDateStr, days) {
  const d = new Date(baseDateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function getDefaultAvatar(name = 'Member') {
  const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <rect width="120" height="120" fill="#0f172a"/>
    <circle cx="60" cy="60" r="56" fill="none" stroke="#10b981" stroke-width="4"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#10b981" font-family="Arial, sans-serif" font-size="40" font-weight="bold">${initials || 'FG'}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// Accepts up to 15 MB image and auto-compresses to fit safely inside Firestore 1 MB document limit
function processPhotoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) { resolve(''); return; }
    const fileName = (file.name || '').toLowerCase();
    if ((file.type && file.type.startsWith('video/')) || /\.(mp4|mov|avi|mkv|webm|3gp)$/.test(fileName)) {
      reject(new Error('Video file allowed nahi hai! Sirf photo (JPG, PNG, WEBP) upload karein.'));
      return;
    }
    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      reject(new Error('Photo size 15MB se zyada hai.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        try {
          const attempts = [
            { maxDim: 1100, quality: 0.78 },
            { maxDim: 900, quality: 0.70 },
            { maxDim: 720, quality: 0.62 },
            { maxDim: 560, quality: 0.55 }
          ];
          let dataUrl = '';
          for (const { maxDim, quality } of attempts) {
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              if (width >= height) { height = Math.round((height * maxDim) / width); width = maxDim; }
              else { width = Math.round((width * maxDim) / height); height = maxDim; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').drawImage(img, 0, 0, width, height);
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            if (dataUrl.length <= MAX_FIRESTORE_DATAURL_LEN) break;
          }
          if (dataUrl.length > 900000) {
            reject(new Error('Photo compress hone ke baad bhi bahut badi hai. Koi chhoti photo try karein.'));
            return;
          }
          resolve(dataUrl);
        } catch (err) {
          reject(new Error('Photo compress karne me dikkat aayi.'));
        }
      };
      img.onerror = () => reject(new Error('Invalid image file!'));
      img.src = event.target.result;
    };
    reader.onerror = () => reject(new Error('File read nahi ho payi.'));
    reader.readAsDataURL(file);
  });
}

// ==================== FIRESTORE CRUD HELPERS ====================
async function enforceAutoCheckout(logs = null) {
  try {
    const db = getFirestoreDB();
    let allLogs = logs;
    if (!allLogs) {
      const snap = await db.collection('attendance').get();
      allLogs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }
    const now = Date.now();
    const todayStr = getTodayISO();
    for (const log of allLogs) {
      if (!log.outTime && log.inTimestamp) {
        if ((now - log.inTimestamp) >= AUTO_CHECKOUT_MS || log.date !== todayStr) {
          const autoOutTs = log.inTimestamp + AUTO_CHECKOUT_MS;
          log.outTimestamp = autoOutTs;
          log.outTime = new Date(autoOutTs).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' (Auto 3h)';
          await db.collection('attendance').doc(String(log.id)).set(log, { merge: true });
        }
      }
    }
  } catch (err) {
    console.warn('Auto check-out skipped:', err.message);
  }
}

async function dbGetAll(storeName) {
  const db = getFirestoreDB();
  const snap = await db.collection(storeName).get();
  const items = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  if (storeName === 'attendance') {
    await enforceAutoCheckout(items);
  }
  return items;
}

async function dbPut(storeName, item) {
  const db = getFirestoreDB();
  const docId = String(item.id || Date.now());
  await db.collection(storeName).doc(docId).set({ ...item, id: docId });
  return true;
}

async function dbDelete(storeName, key) {
  const db = getFirestoreDB();
  await db.collection(storeName).doc(String(key)).delete();
  return true;
}

// ==================== SESSION & UI HELPERS ====================
function getSession() {
  try {
    const s = localStorage.getItem(SESSION_KEY);
    return s ? JSON.parse(s) : null;
  } catch (err) { return null; }
}

function setSession(sessionObj) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ ...sessionObj, loggedInAt: Date.now() }));
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.replace('index.html');
}

function requireAuth(expectedRole) {
  const session = getSession();
  if (!session || session.role !== expectedRole) {
    window.location.replace('index.html');
    return null;
  }
  return session;
}

function goBackSmart() {
  if (window.history.length > 1 && document.referrer && document.referrer.includes(window.location.host)) {
    window.history.back();
  } else {
    window.location.href = 'index.html?view=home';
  }
}

function playScanBeep(isSuccess = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSuccess ? 'sine' : 'sawtooth';
    osc.frequency.value = isSuccess ? 880 : 240;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, isSuccess ? 180 : 350);
  } catch (e) {}
}

function calcDuration(inTs, outTs) {
  if (!inTs || !outTs) return '--';
  const diffMins = Math.max(1, Math.round((outTs - inTs) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins} mins`;
}

function startLiveClock(elementId = 'liveClock', onRefreshCallback = null) {
  const el = document.getElementById(elementId);
  let lastDateStr = getTodayISO();
  const updateClockText = () => {
    if (!el) return;
    el.textContent = new Date().toLocaleString('en-IN', {
      weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  };
  updateClockText();
  setInterval(async () => {
    updateClockText();
    const currentDateStr = getTodayISO();
    if (currentDateStr !== lastDateStr) {
      lastDateStr = currentDateStr;
      await enforceAutoCheckout();
      if (typeof onRefreshCallback === 'function') onRefreshCallback();
    }
  }, 1000);
  setInterval(async () => {
    await enforceAutoCheckout();
    if (typeof onRefreshCallback === 'function') onRefreshCallback();
  }, 30000);
}

// ==================== WHATSAPP, RECEIPT & BMI ====================
function sendWhatsAppFeeReminder(member) {
  const phone = String(member.phone || '').replace(/\D/g, '');
  if (phone.length < 10) {
    alert('Member ka valid mobile number nahi hai.');
    return;
  }
  const fullPhone = phone.length === 10 ? '91' + phone : phone;
  const msg = `Namaste ${member.name},\n\nYeh Fitness Gym Suhela ki taraf se aapki membership fee ka reminder hai.\n• Member ID: ${member.id}\n• Plan: ${member.planMonths || 1} Month(s)\n• Amount: ₹${member.feeAmount}\n• Due Date: ${member.dueDate}\n\nKripya samay par fees jama karwayein. Dhanyawad!`;
  window.open(`https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`, '_blank');
}

function downloadFeeReceipt(member) {
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 460;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 600, 460);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 568, 428);

  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 28px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('FITNESS GYM SUHELA', 300, 68);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px Arial';
  ctx.fillText('OFFICIAL FEE RECEIPT', 300, 96);

  ctx.textAlign = 'left';
  ctx.font = '18px Arial';
  const rows = [
    ['Receipt Date', getTodayISO()],
    ['Member Name', member.name],
    ['Member ID', member.id],
    ['Plan Duration', `${member.planMonths || 1} Month(s)`],
    ['Amount Paid', `₹${member.feeAmount}`],
    ['Next Due Date', member.dueDate]
  ];
  rows.forEach(([label, val], i) => {
    const y = 152 + i * 42;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(label + ':', 58, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(val), 260, y);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 14px Arial';
  ctx.fillText('Thank you for training with us! • Keep Pushing', 300, 418);

  const link = document.createElement('a');
  link.download = `Receipt_${member.id}_${getTodayISO()}.png`;
  link.href = c.toDataURL('image/png');
  link.click();
}

function getBmiDetails(weightKg, heightCm) {
  const hM = Number(heightCm) / 100;
  const w = Number(weightKg);
  if (!hM || !w) return { bmi: '--', label: 'Invalid', color: 'text-slate-400' };
  const bmi = Number((w / (hM * hM)).toFixed(1));
  if (bmi < 18.5) return { bmi, label: 'Underweight', color: 'text-sky-400' };
  if (bmi < 25) return { bmi, label: 'Normal', color: 'text-emerald-400' };
  if (bmi < 30) return { bmi, label: 'Overweight', color: 'text-amber-400' };
  return { bmi, label: 'Obese', color: 'text-rose-400' };
}
