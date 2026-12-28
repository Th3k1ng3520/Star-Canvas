const $ = id => document.getElementById(id);
const lobbyScreen = $('lobbyScreen'), studioScreen = $('studioScreen'), roomModal = $('roomModal');
const roomCodeInput = $('roomCodeInput'), errorMsg = $('errorMsg'), randomCodeBtn = $('randomCodeBtn'), confirmRoomBtn = $('confirmRoomBtn');

let modalMode = 'create', peer = null, conns = new Array();

function openModal(mode) {
  modalMode = mode; errorMsg.textContent = ''; roomCodeInput.value = '';
  $('modalTitle').textContent = mode === 'create' ? 'CREATE ROOM' : 'JOIN ROOM';
  $('modalSubtitle').textContent = mode === 'create' ? 'Pick a 4-digit code (e.g. 9332)' : 'Enter the 4-digit room code';
  randomCodeBtn.style.display = mode === 'create' ? 'block' : 'none';
  confirmRoomBtn.textContent = mode === 'create' ? 'CREATE' : 'JOIN';
  roomModal.classList.add('active');
  setTimeout(() => roomCodeInput.focus(), 50);
}
const closeModal = () => roomModal.classList.remove('active');

roomCodeInput.oninput = () => { roomCodeInput.value = roomCodeInput.value.replace(/[^0-9]/g, ''); errorMsg.textContent = ''; };
randomCodeBtn.onclick = () => { roomCodeInput.value = Math.floor(1000 + Math.random() * 9000).toString(); errorMsg.textContent = ''; };

function setupMultiplayer(code, mode) {
  if (peer) { peer.destroy(); peer = null; }
  conns = new Array();
  const roomId = 'starcanvas-room-' + code;
  const badge = $('activeRoomDisplay');

  if (mode === 'create') {
    badge.textContent = 'ROOM: ' + code + ' (WAITING...)';
    peer = new Peer(roomId);
    peer.on('error', err => {
      badge.textContent = err.type === 'unavailable-id' ? 'ROOM: ' + code + ' (CODE IN USE!)' : 'ROOM: ' + code + ' (OFFLINE)';
    });
    peer.on('connection', conn => {
      conns.push(conn);
      badge.textContent = 'ROOM: ' + code + ' (CONNECTED!)';
      conn.on('open', () => {
        conn.send({ type: 'fullSync', img: mainCanvas.toDataURL('image/png') });
      });
      conn.on('data', data => handleRemoteData(data, conn));
      conn.on('close', () => {
        conns = conns.filter(c => c !== conn);
        if (!conns.length) badge.textContent = 'ROOM: ' + code + ' (WAITING...)';
      });
    });
  } else {
    badge.textContent = 'ROOM: ' + code + ' (JOINING...)';
    peer = new Peer();
    peer.on('open', () => {
      const conn = peer.connect(roomId, { reliable: true });
      conn.on('open', () => {
        conns.push(conn);
        badge.textContent = 'ROOM: ' + code + ' (CONNECTED!)';
      });
      conn.on('data', data => handleRemoteData(data, conn));
      conn.on('close', () => { badge.textContent = 'ROOM: ' + code + ' (HOST LEFT)'; });
    });
    peer.on('error', () => { badge.textContent = 'ROOM: ' + code + ' (NOT FOUND)'; });
  }
}

function broadcast(msg, excludeConn) {
  conns.forEach(c => { if (c.open && c !== excludeConn) c.send(msg); });
}

function submitRoomCode() {
  const code = roomCodeInput.value.trim();
  if (code.length !== 4) { errorMsg.textContent = 'Please enter a 4-digit number!'; return; }
  closeModal(); lobbyScreen.classList.add('hidden'); studioScreen.classList.add('active');
  centerCanvas(); setupMultiplayer(code, modalMode);
}
confirmRoomBtn.onclick = submitRoomCode;
roomCodeInput.onkeydown = e => { if (e.key === 'Enter') submitRoomCode(); };
$('openCreateBtn').onclick = () => openModal('create');
$('openJoinBtn').onclick = () => openModal('join');
$('closeModalBtn').onclick = closeModal;
roomModal.onclick = e => { if (e.target === roomModal) closeModal(); };
$('leaveRoomBtn').onclick = () => {
  if (peer) { peer.destroy(); peer = null; }
  conns = new Array(); remoteCursor.style.display = 'none';
  studioScreen.classList.remove('active'); lobbyScreen.classList.remove('hidden');
};

const viewport = $('viewport'), canvasContainer = $('canvasContainer'), mainCanvas = $('mainCanvas'), previewCanvas = $('previewCanvas');
const ctx = mainCanvas.getContext('2d', { willReadFrequently: true }), pCtx = previewCanvas.getContext('2d');
ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 3000, 3000);

const remoteCursor = document.createElement('div');
remoteCursor.style.cssText = 'position:absolute;width:18px;height:18px;border-radius:50%;background:#ff2a85;border:3px solid #fff;box-shadow:0 0 10px #000;pointer-events:none;transform:translate(-50%,-50%);display:none;z-index:15;';
canvasContainer.appendChild(remoteCursor);

let tool = 'draw', color = '#000000', size = 6, drawing = false, sx = 0, sy = 0, lastX = 0, lastY = 0;
let scale = 1, panX = 0, panY = 0, panning = false, psx = 0, psy = 0;
let lassoPts = new Array(), sel = null, movingSel = false, dox = 0, doy = 0;

function updateTransform() {
  canvasContainer.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  $('zoomLabel').textContent = Math.round(scale * 100) + '%';
}
function centerCanvas() {
  scale = 0.85; panX = (viewport.clientWidth - 3000 * scale) / 2; panY = (viewport.clientHeight - 3000 * scale) / 2;
  updateTransform();
}
$('resetViewBtn').onclick = centerCanvas;

viewport.addEventListener('wheel', e => {
  e.preventDefault();
  const r = viewport.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const ns = Math.min(Math.max(0.25, scale * (e.deltaY < 0 ? 1.1 : 0.9)), 4);
  panX = mx - (mx - panX) * (ns / scale); panY = my - (my - panY) * (ns / scale); scale = ns;
  updateTransform();
}, { passive: false });

function coords(e) {
  const r = viewport.getBoundingClientRect();
  const cx = e.touches ? e.touches.item(0).clientX : e.clientX, cy = e.touches ? e.touches.item(0).clientY : e.clientY;
  return { x: (cx - r.left - panX) / scale, y: (cy - r.top - panY) / scale, rx: cx, ry: cy };
}
document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
  btn.onclick = () => {
    commitLasso();
    document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); tool = btn.dataset.tool;
    $('shapeSelectWrap').style.display = tool === 'shape' ? 'inline-block' : 'none';
    viewport.style.cursor = tool === 'pan' ? 'grab' : 'crosshair';
  };
});
$('colorPicker').oninput = e => color = e.target.value;
$('brushSize').oninput = e => size = parseInt(e.target.value, 10);
$('clearCanvasBtn').onclick = () => {
  commitLasso(); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 3000, 3000);
  broadcast({ type: 'clear' });
};
$('saveImgBtn').onclick = () => { commitLasso(); const a = document.createElement('a'); a.download = 'star-canvas.png'; a.href = mainCanvas.toDataURL(); a.click(); };

function drawLineSeg(x1, y1, x2, y2, strokeCol, strokeW) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = strokeW; ctx.strokeStyle = strokeCol; ctx.stroke();
}

function handleRemoteData(data, senderConn) {
  if (modalMode === 'create') broadcast(data, senderConn);
  if (data.type === 'cursor') {
    remoteCursor.style.display = 'block';
    remoteCursor.style.left = data.x + 'px'; remoteCursor.style.top = data.y + 'px';
    remoteCursor.style.background = data.color || '#ff2a85';
  } else if (data.type === 'stroke') {
    drawLineSeg(data.x1, data.y1, data.x2, data.y2, data.color, data.size);
  } else if (data.type === 'shape') {
    drawShape(ctx, data.shape, data.x1, data.y1, data.x2, data.y2, data.color, data.size);
  } else if (data.type === 'bucket') {
    floodFill(data.x, data.y, data.color);
  } else if (data.type === 'clear') {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 3000, 3000);
  } else if (data.type === 'fullSync') {
    const img = new Image();
    img.onload = () => { ctx.clearRect(0, 0, 3000, 3000); ctx.drawImage(img, 0, 0); };
    img.src = data.img;
  }
}

function start(e) {
  const p = coords(e);
  if (tool === 'pan' || e.button === 1) { panning = true; psx = p.rx - panX; psy = p.ry - panY; viewport.style.cursor = 'grabbing'; return; }
  if (tool === 'bucket') {
    const fx = Math.floor(p.x), fy = Math.floor(p.y);
    floodFill(fx, fy, color); broadcast({ type: 'bucket', x: fx, y: fy, color }); return;
  }
  if (tool === 'lasso') {
    if (sel && p.x >= sel.x && p.x <= sel.x + sel.w && p.y >= sel.y && p.y <= sel.y + sel.h) {
      movingSel = true; dox = p.x - sel.x; doy = p.y - sel.y; return;
    }
    commitLasso(); lassoPts = new Array({ x: p.x, y: p.y }); drawing = true; return;
  }
  drawing = true; sx = p.x; sy = p.y; lastX = p.x; lastY = p.y;
  if (tool === 'draw' || tool === 'eraser') {
    const col = tool === 'eraser' ? '#ffffff' : color;
    drawLineSeg(lastX, lastY, p.x, p.y, col, size);
    broadcast({ type: 'stroke', x1: lastX, y1: lastY, x2: p.x, y2: p.y, color: col, size });
  }
}

function move(e) {
  const p = coords(e);
  broadcast({ type: 'cursor', x: p.x, y: p.y, color });
  if (panning) { panX = p.rx - psx; panY = p.ry - psy; updateTransform(); return; }
  if (movingSel && sel) { sel.x = p.x - dox; sel.y = p.y - doy; drawLassoPreview(); return; }
  if (!drawing) return;
  if (tool === 'draw' || tool === 'eraser') {
    const col = tool === 'eraser' ? '#ffffff' : color;
    drawLineSeg(lastX, lastY, p.x, p.y, col, size);
    broadcast({ type: 'stroke', x1: lastX, y1: lastY, x2: p.x, y2: p.y, color: col, size });
    lastX = p.x; lastY = p.y;
  } else if (tool === 'shape') {
    pCtx.clearRect(0, 0, 3000, 3000); drawShape(pCtx, $('shapeType').value, sx, sy, p.x, p.y, color, size);
  } else if (tool === 'lasso') {
    lassoPts.push({ x: p.x, y: p.y }); pCtx.clearRect(0, 0, 3000, 3000);
    pCtx.save(); pCtx.setLineDash([8, 6]); pCtx.strokeStyle = '#000'; pCtx.lineWidth = 2; pCtx.beginPath();
    lassoPts.forEach((pt, i) => i ? pCtx.lineTo(pt.x, pt.y) : pCtx.moveTo(pt.x, pt.y)); pCtx.stroke(); pCtx.restore();
  }
}

function end(e) {
  if (panning) { panning = false; viewport.style.cursor = tool === 'pan' ? 'grab' : 'crosshair'; return; }
  if (movingSel) { movingSel = false; return; }
  if (!drawing) return;
  drawing = false;
  if (tool === 'shape') {
    const p = e.changedTouches ? coords({ touches: e.changedTouches }) : coords(e);
    const sh = $('shapeType').value;
    pCtx.clearRect(0, 0, 3000, 3000); drawShape(ctx, sh, sx, sy, p.x, p.y, color, size);
    broadcast({ type: 'shape', shape: sh, x1: sx, y1: sy, x2: p.x, y2: p.y, color, size });
  } else if (tool === 'lasso' && lassoPts.length > 2) captureLasso();
}

function drawShape(c, type, x1, y1, x2, y2, col, sz) {
  c.save(); c.strokeStyle = col; c.lineWidth = sz; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
  if (type === 'rect') c.strokeRect(x1, y1, x2 - x1, y2 - y1);
  else if (type === 'circle') { const rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2; c.ellipse(Math.min(x1, x2) + rx, Math.min(y1, y2) + ry, rx, ry, 0, 0, Math.PI * 2); c.stroke(); }
  else if (type === 'line') { c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  else if (type === 'star') {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, or = Math.hypot(x2 - x1, y2 - y1) / 2, ir = or * 0.42;
    for (let i = 0; i < 10; i++) { const r = i % 2 ? ir : or, a = (Math.PI / 5) * i - Math.PI / 2; i ? c.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : c.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    c.closePath(); c.stroke();
  }
  c.restore();
}

function captureLasso() {
  let minX = 3000, minY = 3000, maxX = 0, maxY = 0;
  lassoPts.forEach(p => { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
  minX = Math.max(0, Math.floor(minX)); minY = Math.max(0, Math.floor(minY));
  const w = Math.min(3000 - minX, Math.ceil(maxX - minX)), h = Math.min(3000 - minY, Math.ceil(maxY - minY));
  if (w < 5 || h < 5) { pCtx.clearRect(0, 0, 3000, 3000); return; }
  const tc = document.createElement('canvas'); tc.width = w; tc.height = h; const tCtx = tc.getContext('2d');
  tCtx.save(); tCtx.beginPath(); lassoPts.forEach((pt, i) => i ? tCtx.lineTo(pt.x - minX, pt.y - minY) : tCtx.moveTo(pt.x - minX, pt.y - minY));
  tCtx.closePath(); tCtx.clip(); tCtx.drawImage(mainCanvas, minX, minY, w, h, 0, 0, w, h); tCtx.restore();
  ctx.save(); ctx.beginPath(); lassoPts.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
  ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
  sel = { canvas: tc, x: minX, y: minY, w, h }; drawLassoPreview();
}
function drawLassoPreview() {
  if (!sel) return; pCtx.clearRect(0, 0, 3000, 3000); pCtx.drawImage(sel.canvas, sel.x, sel.y);
  pCtx.save(); pCtx.setLineDash([6, 6]); pCtx.strokeStyle = '#000'; pCtx.lineWidth = 2; pCtx.strokeRect(sel.x, sel.y, sel.w, sel.h); pCtx.restore();
}
function commitLasso() {
  if (!sel) return;
  ctx.drawImage(sel.canvas, sel.x, sel.y); sel = null; lassoPts = new Array(); pCtx.clearRect(0, 0, 3000, 3000);
  broadcast({ type: 'fullSync', img: mainCanvas.toDataURL('image/png') });
}

function floodFill(x0, y0, hex) {
  if (x0 < 0 || y0 < 0 || x0 >= 3000 || y0 >= 3000) return;
  const img = ctx.getImageData(0, 0, 3000, 3000), d = img.data, sp = (y0 * 3000 + x0) * 4;
  const rf = parseInt(hex.slice(1, 3), 16), gf = parseInt(hex.slice(3, 5), 16), bf = parseInt(hex.slice(5, 7), 16);
  const rs = d[sp], gs = d[sp + 1], bs = d[sp + 2];
  if (rs === rf && gs === gf && bs === bf) return;
  const stack = new Array({ x: x0, y: y0 }), vis = new Uint8Array(9000000);
  while (stack.length) {
    const pt = stack.pop(), x = pt.x, y = pt.y, idx = y * 3000 + x;
    if (vis[idx]) continue; const pos = idx * 4;
    if (Math.abs(d[pos] - rs) < 30 && Math.abs(d[pos + 1] - gs) < 30 && Math.abs(d[pos + 2] - bs) < 30) {
      vis[idx] = 1; d[pos] = rf; d[pos + 1] = gf; d[pos + 2] = bf; d[pos + 3] = 255;
      if (x > 0) stack.push({ x: x - 1, y }); if (x < 2999) stack.push({ x: x + 1, y });
      if (y > 0) stack.push({ x, y: y - 1 }); if (y < 2999) stack.push({ x, y: y + 1 });
    }
  }
  ctx.putImageData(img, 0, 0);
}

viewport.addEventListener('mousedown', start); window.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
viewport.addEventListener('touchstart', e => { e.preventDefault(); start(e); }, { passive: false });
viewport.addEventListener('touchmove', e => { e.preventDefault(); move(e); }, { passive: false });
viewport.addEventListener('touchend', end);
