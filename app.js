// app.js — Fixed-canvas + drag-to-dustbin delete + existing features preserved

const KEY = 'notes_mobile_canvas_v2';

const notesGrid = document.getElementById('notesGrid');
const emptyState = document.getElementById('emptyState');
const btnAdd = document.getElementById('btnAdd');
const modal = document.getElementById('modal');
const btnClose = document.getElementById('btnClose');
const modalTitle = document.getElementById('modalTitle');
const noteTitle = document.getElementById('noteTitle');
const noteBody = document.getElementById('noteBody');
const noteTag = document.getElementById('noteTag');
const noteColor = document.getElementById('noteColor');
const btnSave = document.getElementById('btnSave');
const btnDelete = document.getElementById('btnDelete');
const searchRow = document.getElementById('searchRow');
const searchInput = document.getElementById('searchInput');
const btnSearchToggle = document.getElementById('btnSearchToggle');
const canvas = document.getElementById('canvas');
const btnToggleGrid = document.getElementById('btnToggleGrid');
const btnResetPositions = document.getElementById('btnResetPositions');
const dustbin = document.getElementById('dustbin');

let notes = [];
let editingId = null;
let snapToGrid = true;
const GRID = 20;

/* helpers */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function timeNow(){ return new Date().toLocaleString(); }

function load(){
  try { notes = JSON.parse(localStorage.getItem(KEY)) || []; } catch(e){ notes = []; }
  notes = notes.map((n, idx) => {
    if (typeof n.x !== 'number' || typeof n.y !== 'number') {
      // spread within canvas bounds
      n.x = 30 + (idx % 4) * 300;
      n.y = 30 + Math.floor(idx / 4) * 180;
    }
    n.important = !!n.important;
    n.timer = n.timer || null;
    n.createdAt = n.createdAt || Date.now();
    n.updatedAt = n.updatedAt || Date.now();
    n.displayTime = n.displayTime || timeNow();
    return n;
  });
}

function save(){ localStorage.setItem(KEY, JSON.stringify(notes)); }

/* timers */
function msToHuman(ms){
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms/1000);
  const hh = Math.floor(s/3600);
  const mm = Math.floor((s%3600)/60);
  const ss = s % 60;
  return [hh,mm,ss].map(v => String(v).padStart(2,'0')).join(':');
}

function updateTimersNow(){
  const now = Date.now();
  let changed = false;
  notes.forEach(n=>{
    if (n.timer && n.timer.running){
      const remaining = n.timer.deadline - now;
      n.timer.remaining = Math.max(0, remaining);
      if (remaining <= 0 && !n.timer.finished){
        n.timer.finished = true;
        n.timer.running = false;
        n.important = true;
        changed = true;
      }
    }
  });
  if (changed) save();
  document.querySelectorAll('.note-card').forEach(el=>{
    const id = el.dataset.id;
    const n = notes.find(x=>x.id === id);
    if (!n) return;
    const badge = el.querySelector('.note-timer');
    if (n.timer){
      const text = n.timer.running ? msToHuman(n.timer.remaining || 0) : (n.timer.finished ? 'Done' : msToHuman(n.timer.remaining || 0));
      if (badge) badge.textContent = text;
      else {
        const meta = el.querySelector('.meta div');
        if (meta) meta.insertAdjacentHTML('beforeend', `<span class="note-timer">${text}</span>`);
      }
    } else if (badge) badge.remove();
    el.classList.toggle('due', n.timer && n.timer.finished);
    el.classList.toggle('important', !!n.important);
  });
}
setInterval(updateTimersNow, 1000);

/* helper: rect intersection */
function rectsIntersect(a, b){
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

/* draggable with dustbin detection */
function makeDraggable(el, note){
  let startX=0, startY=0, origX=0, origY=0, pointerId=null;
  let overDustbin = false;

  function onPointerDown(e){
    if (e.target.closest('.no-drag')) return;
    pointerId = e.pointerId;
    el.setPointerCapture(pointerId);
    el.classList.add('dragging');
    startX = e.clientX; startY = e.clientY;
    origX = note.x; origY = note.y;
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  function onPointerMove(e){
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    let nx = origX + dx, ny = origY + dy;
    // clamp to canvas bounding box
    const canvasRect = canvas.getBoundingClientRect();
    nx = Math.max(0, Math.min(nx, canvas.clientWidth - el.offsetWidth));
    ny = Math.max(0, Math.min(ny, canvas.clientHeight - el.offsetHeight));
    if (snapToGrid){
      nx = Math.round(nx/GRID)*GRID;
      ny = Math.round(ny/GRID)*GRID;
    }
    note.x = nx; note.y = ny;
    el.style.left = nx + 'px'; el.style.top = ny + 'px';

    // detect overlap with dustbin
    const noteRect = el.getBoundingClientRect();
    const binRect = dustbin.getBoundingClientRect();
    const intersect = rectsIntersect(noteRect, binRect);
    if (intersect !== overDustbin){
      overDustbin = intersect;
      dustbin.classList.toggle('active', overDustbin);
    }
  }

  function onPointerUp(e){
    if (e.pointerId !== pointerId) return;
    el.releasePointerCapture(pointerId);
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    el.classList.remove('dragging');

    // final dustbin check
    const noteRect = el.getBoundingClientRect();
    const binRect = dustbin.getBoundingClientRect();
    const droppedInBin = rectsIntersect(noteRect, binRect);
    dustbin.classList.remove('active');

    if (droppedInBin) {
  // simple animation into the dustbin
  el.style.transition = 'transform .25s ease, opacity .25s ease';
  el.style.transform = 'scale(0.2)';
  el.style.opacity = '0';

  setTimeout(() => {
    notes = notes.filter(x => x.id !== note.id);
    save();
    render(searchInput.value);
  }, 200);

  return; // stop here
}


    // normal drop: save position
    note.updatedAt = Date.now();
    save();
  }

  el.addEventListener('pointerdown', onPointerDown);
}

/* render */
function escapeHtml(s=''){ return String(s).replace(/[&<>"']/g, m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

function render(filter=''){
  notesGrid.innerHTML = '';
  const q = (filter||'').trim().toLowerCase();
  const filtered = notes.filter(n=>{
    if(!q) return true;
    return ((n.title||'') + ' ' + (n.body||'') + ' ' + (n.tag||'')).toLowerCase().includes(q);
  }).sort((a,b)=> b.updatedAt - a.updatedAt);

  emptyState.classList.toggle('hidden', filtered.length !== 0);

  filtered.forEach(n=>{
    const card = document.createElement('article');
    card.className = 'note-card';
    card.dataset.id = n.id;
    card.style.left = (n.x||0) + 'px';
    card.style.top = (n.y||0) + 'px';
    card.style.width = (n.width ? n.width + 'px' : '260px');
    if (n.color) card.style.background = n.color;

    card.innerHTML = `
      <div class="title" style="font-weight:700">${escapeHtml(n.title || 'Untitled')}</div>
      <div class="meta" style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <span class="pill">${escapeHtml(n.tag || 'note')}</span>
          ${n.timer ? `<span class="note-timer">${msToHuman(n.timer.remaining || n.timer.origDurationMs || 0)}</span>` : ''}
        </div>
        <div style="font-size:12px; color:rgba(0,0,0,0.6)">${n.displayTime || ''}</div>
      </div>
      <div class="body" style="white-space:pre-wrap">${escapeHtml(n.body || '')}</div>
      <div class="card-controls">
        <button class="btn-small no-drag edit">✏️ Edit</button>
        <button class="btn-small no-drag toggle-important">${n.important ? '⭐ Unmark' : '☆ Important'}</button>
        ${n.timer ? `<button class="btn-small no-drag toggle-timer">${n.timer.running ? '⏸ Pause' : (n.timer.finished ? '↺ Reset' : '▶️ Start')}</button>` : ''}
        <button class="btn-small no-drag delete">🗑</button>
      </div>
    `;

    card.classList.toggle('important', !!n.important);
    card.classList.toggle('due', n.timer && n.timer.finished);

    makeDraggable(card, n);

    // actions
    card.querySelector('.edit').addEventListener('click', ev=>{ ev.stopPropagation(); openEdit(n.id); });
    card.querySelector('.toggle-important').addEventListener('click', ev=>{ ev.stopPropagation(); n.important = !n.important; n.updatedAt = Date.now(); save(); render(searchInput.value); });
    if (n.timer){
      card.querySelector('.toggle-timer').addEventListener('click', ev=>{ ev.stopPropagation();
        if (n.timer.finished){
          const orig = n.timer.origDurationMs || 0;
          n.timer.deadline = Date.now() + orig;
          n.timer.remaining = orig;
          n.timer.finished = false;
          n.timer.running = true;
        } else {
          n.timer.running = !n.timer.running;
          if (n.timer.running && !n.timer.deadline) n.timer.deadline = Date.now() + (n.timer.remaining || 0);
        }
        n.updatedAt = Date.now(); save(); render(searchInput.value);
      });
    }
    card.querySelector('.delete').addEventListener('click', ev=>{ ev.stopPropagation(); if(!confirm('Delete this note?')) return; notes = notes.filter(x=>x.id !== n.id); save(); render(searchInput.value); });

    notesGrid.appendChild(card);
  });

  updateTimersNow();
}

/* modal create/edit */
function openNewAt(x=60,y=60){ editingId = null; modalTitle.textContent='New Note'; noteTitle.value=''; noteBody.value=''; noteTag.value=''; noteColor.value=''; document.getElementById('noteImportant').checked=false; document.getElementById('noteTimerMinutes').value=0; btnDelete.classList.add('hidden'); showModal(); modal.dataset.cx = x; modal.dataset.cy = y; }
function openNew(){ openNewAt(60,60); }
function openEdit(id){ const n = notes.find(x=>x.id===id); if(!n) return; editingId = id; modalTitle.textContent='Edit Note'; noteTitle.value = n.title; noteBody.value = n.body; noteTag.value = n.tag || ''; noteColor.value = n.color || ''; document.getElementById('noteImportant').checked = !!n.important; document.getElementById('noteTimerMinutes').value = (n.timer && n.timer.origDurationMs) ? Math.round(n.timer.origDurationMs/60000) : 0; btnDelete.classList.remove('hidden'); showModal(); modal.dataset.cx = n.x || 60; modal.dataset.cy = n.y || 60; }
function showModal(){ modal.classList.remove('hidden'); modal.setAttribute('aria-hidden','false'); setTimeout(()=> noteTitle.focus(),120); }
function closeModal(){ modal.classList.add('hidden'); modal.setAttribute('aria-hidden','true'); editingId = null; }

/* save modal */
btnSave.addEventListener('click', ()=>{
  const title = noteTitle.value.trim(), body = noteBody.value.trim();
  if (!title && !body) return alert('Type something for the note.');
  const tag = noteTag.value.trim(), color = noteColor.value;
  const important = document.getElementById('noteImportant').checked;
  const minutes = Number(document.getElementById('noteTimerMinutes').value || 0);
  let x = Number(modal.dataset.cx) || 60, y = Number(modal.dataset.cy) || 60;
  // clamp to canvas dimensions
  x = Math.max(0, Math.min(x, canvas.clientWidth - 160));
  y = Math.max(0, Math.min(y, canvas.clientHeight - 80));

  if (editingId){
    const idx = notes.findIndex(n=>n.id===editingId);
    if (idx >= 0){
      const n = notes[idx];
      n.title = title; n.body = body; n.tag = tag; n.color = color; n.important = important;
      n.updatedAt = Date.now(); n.displayTime = timeNow();
      if (minutes > 0){
        const orig = minutes * 60000;
        n.timer = { origDurationMs: orig, deadline: Date.now()+orig, running:true, remaining:orig, finished:false };
      } else {
        n.timer = null;
      }
    }
  } else {
    const newNote = { id: uid(), title, body, tag, color, x, y, width:260, important, createdAt:Date.now(), updatedAt:Date.now(), displayTime:timeNow(), timer:null };
    if (minutes > 0){
      const orig = minutes * 60000;
      newNote.timer = { origDurationMs: orig, deadline: Date.now()+orig, running:true, remaining: orig, finished:false };
    }
    notes.push(newNote);
  }
  save(); render(searchInput.value); closeModal();
});

/* delete from modal */
btnDelete.addEventListener('click', ()=>{ if(!editingId) return; if(!confirm('Delete this note?')) return; notes = notes.filter(n=>n.id !== editingId); save(); render(searchInput.value); closeModal(); });

/* events */
btnAdd.addEventListener('click', ()=> openNewAt(80,80));
btnClose.addEventListener('click', closeModal);
modal.addEventListener('click', e=>{ if (e.target === modal) closeModal(); });

btnSearchToggle.addEventListener('click', ()=> { searchRow.classList.toggle('hidden'); if (!searchRow.classList.contains('hidden')) searchInput.focus(); });
searchInput.addEventListener('input', e=> render(e.target.value));

canvas.addEventListener('dblclick', (e)=>{
  const rect = canvas.getBoundingClientRect();
  const x = Math.round((e.clientX - rect.left));
  const y = Math.round((e.clientY - rect.top));
  openNewAt(x, y);
});

btnToggleGrid.addEventListener('click', ()=> { snapToGrid = !snapToGrid; canvas.classList.toggle('no-grid', !snapToGrid); btnToggleGrid.textContent = snapToGrid ? '🔲' : '🔲'; });

btnResetPositions.addEventListener('click', ()=>{
  if (!confirm('Reset all note positions to default layout?')) return;
  notes.forEach((n, idx)=>{
    n.x = 30 + (idx % 4) * 300;
    n.y = 30 + Math.floor(idx/4) * 180;
  });
  save(); render(searchInput.value);
});

document.addEventListener('keydown', e=>{
  const active = document.activeElement;
  const inText = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
  if (!inText && (e.key === 'n' || e.key === 'N')) openNewAt(80,80);
  if (!inText && e.key === '/') { e.preventDefault(); searchRow.classList.remove('hidden'); searchInput.focus(); }
});

/* dustbin click: optionally purge finished timers or confirm mass delete later (not implemented). */
dustbin.addEventListener('click', ()=> {
  // small affordance: show a help message
  alert('Drag a note onto the dustbin to delete it.');
});

/* init */
document.addEventListener('DOMContentLoaded', ()=>{
  load(); render(); updateTimersNow();
});
