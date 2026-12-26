(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('displayCanvas');
  const displayCtx = canvas.getContext('2d', { willReadFrequently: true });
  const canvasMat = $('canvasMat');
  const viewport = $('canvasViewport');
  const app = {
    width: 1920, height: 1080, zoom: 0, activeId: null, layers: [], tool: 'move',
    brushSize: 36, brushOpacity: 100, foreground: '#ffffff', background: '#10172f',
    shapeFill: false, shapeStroke: true, textSize: 112, fontFamily: 'Arial',
    recipe: 'aurora', history: [], future: [], busy: false, drawing: false,
    start: null, last: null, startImage: null, pan: null, grid: false, guides: false,
    cursorX: 0, cursorY: 0, toastTimer: null
  };

  const presets = {
    aurora: ['#10133b', '#4b2c88', '#36d4bd'],
    nebula: ['#0b1129', '#693b98', '#ec72bd'],
    horizon: ['#17133d', '#7b3d91', '#ff9c91'],
    mesh: ['#252a58', '#a56fbd', '#54d7c9'],
    liquid: ['#102a43', '#4a5ca3', '#b5f0ed'],
    mountains: ['#192448', '#9c5e88', '#f9b27b'],
    waves: ['#151b45', '#6257a2', '#e18bc1'],
    grid: ['#101b37', '#374b99', '#4fe0d0']
  };
  const adjustmentsDefault = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };

  function uid() { return 'layer-' + Math.random().toString(36).slice(2, 10); }
  function activeLayer() { return app.layers.find(layer => layer.id === app.activeId) || app.layers[app.layers.length - 1]; }
  function makeLayer(name, width = app.width, height = app.height) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    return { id: uid(), name, canvas: c, ctx: c.getContext('2d', { willReadFrequently: true }), visible: true, opacity: 100, blend: 'source-over', filters: { ...adjustmentsDefault } };
  }
  function cloneCanvas(source) {
    const copy = document.createElement('canvas'); copy.width = source.width; copy.height = source.height;
    copy.getContext('2d').drawImage(source, 0, 0); return copy;
  }
  function toast(message) {
    const el = $('toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(app.toastTimer); app.toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }
  function setStatus(message = 'Changes stored locally') { $('saveStatus').textContent = message; }
  function setModal(id, open) { $(id).classList.toggle('hidden', !open); }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function safeName() {
    return ($('documentName').value.trim() || 'wallpaper-studio-project').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 70);
  }

  function captureState() {
    return {
      width: app.width, height: app.height, activeId: app.activeId,
      layers: app.layers.map(layer => ({ id: layer.id, name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend, filters: { ...layer.filters }, data: layer.canvas.toDataURL('image/png') }))
    };
  }
  function pushHistory() {
    if (app.busy) return;
    app.history.push(captureState());
    if (app.history.length > 10) app.history.shift();
    app.future.length = 0; updateHistoryButtons();
  }
  function updateHistoryButtons() { $('undoBtn').disabled = app.history.length === 0 || app.busy; $('redoBtn').disabled = app.future.length === 0 || app.busy; }
  function imageFromData(data) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = data; });
  }
  async function restoreState(state) {
    app.busy = true; updateHistoryButtons(); app.width = state.width; app.height = state.height;
    const restored = [];
    for (const item of state.layers) {
      const layer = makeLayer(item.name, state.width, state.height); layer.id = item.id; layer.visible = item.visible; layer.opacity = item.opacity; layer.blend = item.blend; layer.filters = { ...adjustmentsDefault, ...(item.filters || {}) };
      const img = await imageFromData(item.data); layer.ctx.drawImage(img, 0, 0, state.width, state.height); restored.push(layer);
    }
    app.layers = restored; app.activeId = restored.some(l => l.id === state.activeId) ? state.activeId : restored[restored.length - 1]?.id;
    updateCanvasSize(); render(); renderLayers(); syncLayerControls();
    app.busy = false; updateHistoryButtons(); setStatus('History restored');
  }
  async function undo() {
    if (!app.history.length || app.busy) return;
    app.future.push(captureState()); const state = app.history.pop(); await restoreState(state); toast('Undo');
  }
  async function redo() {
    if (!app.future.length || app.busy) return;
    app.history.push(captureState()); const state = app.future.pop(); await restoreState(state); toast('Redo');
  }

  function updateCanvasSize() {
    canvas.width = app.width; canvas.height = app.height;
    canvasMat.style.aspectRatio = `${app.width} / ${app.height}`;
    $('dimensionReadout').textContent = `${app.width} × ${app.height} px`;
    const presetValue = `${app.width}x${app.height}`;
    $('sizePreset').value = [...$('sizePreset').options].some(o => o.value === presetValue) ? presetValue : 'custom';
    fitCanvas();
  }
  function fitCanvas() {
    const availableW = Math.max(100, viewport.clientWidth - 76);
    const availableH = Math.max(100, viewport.clientHeight - 76);
    const fit = Math.min(availableW / app.width, availableH / app.height, 1);
    if (!app.zoom || app.zoom === 'fit') app.zoom = fit;
    const width = Math.max(1, Math.round(app.width * app.zoom));
    const height = Math.max(1, Math.round(app.height * app.zoom));
    canvasMat.style.width = `${width}px`; canvasMat.style.height = `${height}px`;
    $('zoomValue').textContent = app.zoom <= fit + .005 ? 'Fit' : `${Math.round(app.zoom * 100)}%`;
  }
  function zoomBy(multiplier) {
    const fit = Math.min((viewport.clientWidth - 76) / app.width, (viewport.clientHeight - 76) / app.height, 1);
    app.zoom = Math.min(3, Math.max(.12, (app.zoom || fit) * multiplier)); fitCanvas();
  }
  function render() {
    displayCtx.save(); displayCtx.clearRect(0, 0, app.width, app.height);
    displayCtx.globalCompositeOperation = 'source-over'; displayCtx.globalAlpha = 1; displayCtx.filter = 'none';
    for (const layer of app.layers) {
      if (!layer.visible) continue;
      const f = layer.filters || adjustmentsDefault;
      displayCtx.save(); displayCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity / 100));
      displayCtx.globalCompositeOperation = layer.blend || 'source-over';
      displayCtx.filter = `brightness(${f.brightness ?? 100}%) contrast(${f.contrast ?? 100}%) saturate(${f.saturation ?? 100}%) blur(${f.blur ?? 0}px)`;
      displayCtx.drawImage(layer.canvas, 0, 0); displayCtx.restore();
    }
    displayCtx.restore();
  }
  function updateUI() {
    render(); renderLayers(); syncLayerControls(); updateHistoryButtons();
  }
  function setActive(id) {
    if (!app.layers.some(l => l.id === id)) return;
    app.activeId = id; renderLayers(); syncLayerControls(); render();
  }
  function renderLayers() {
    const list = $('layerList'); list.innerHTML = '';
    [...app.layers].reverse().forEach(layer => {
      const row = document.createElement('div'); row.className = `layer-item${layer.id === app.activeId ? ' active' : ''}`; row.dataset.id = layer.id;
      const thumb = document.createElement('canvas'); thumb.className = 'layer-thumb'; thumb.width = 84; thumb.height = 58;
      const tc = thumb.getContext('2d'); tc.fillStyle = '#131624'; tc.fillRect(0, 0, thumb.width, thumb.height); tc.drawImage(layer.canvas, 0, 0, thumb.width, thumb.height);
      const meta = document.createElement('div'); meta.className = 'layer-meta';
      const title = document.createElement('strong'); title.textContent = layer.name; const sub = document.createElement('small'); sub.textContent = `${layer.opacity}% · ${layer.blend === 'source-over' ? 'Normal' : layer.blend}`;
      meta.append(title, sub);
      const vis = document.createElement('button'); vis.className = 'layer-vis'; vis.title = layer.visible ? 'Hide layer' : 'Show layer'; vis.textContent = layer.visible ? '◉' : '○';
      vis.addEventListener('click', e => { e.stopPropagation(); pushHistory(); layer.visible = !layer.visible; updateUI(); });
      row.append(thumb, meta, vis); row.addEventListener('click', () => setActive(layer.id));
      title.addEventListener('dblclick', e => { e.stopPropagation(); const name = prompt('Rename layer', layer.name); if (name && name.trim()) { pushHistory(); layer.name = name.trim().slice(0, 60); renderLayers(); syncLayerControls(); } });
      list.appendChild(row);
    });
    $('layerCount').textContent = app.layers.length;
  }
  function syncLayerControls() {
    const layer = activeLayer(); if (!layer) return;
    $('activeLayerTitle').textContent = layer.name;
    $('layerOpacity').value = layer.opacity; $('layerOpacityValue').textContent = `${layer.opacity}%`;
    $('blendMode').value = layer.blend;
    $('brightness').value = layer.filters.brightness; $('brightnessValue').textContent = `${layer.filters.brightness}%`;
    $('contrast').value = layer.filters.contrast; $('contrastValue').textContent = `${layer.filters.contrast}%`;
    $('saturation').value = layer.filters.saturation; $('saturationValue').textContent = `${layer.filters.saturation}%`;
    $('blur').value = layer.filters.blur; $('blurValue').textContent = `${layer.filters.blur} px`;
  }
  function addLayer(name = `Layer ${app.layers.length + 1}`, options = {}) {
    pushHistory(); const layer = makeLayer(name);
    if (Number.isInteger(options.index)) app.layers.splice(options.index, 0, layer); else app.layers.push(layer);
    app.activeId = layer.id; updateUI(); toast('Layer added');
    return layer;
  }
  function duplicateLayer() {
    const src = activeLayer(); if (!src) return; pushHistory();
    const copy = makeLayer(`${src.name} copy`); copy.ctx.drawImage(src.canvas, 0, 0); copy.visible = src.visible; copy.opacity = src.opacity; copy.blend = src.blend; copy.filters = { ...src.filters };
    app.layers.splice(app.layers.indexOf(src) + 1, 0, copy); app.activeId = copy.id; updateUI(); toast('Layer duplicated');
  }
  function deleteLayer() {
    if (app.layers.length <= 1) { toast('Keep at least one layer in the document'); return; }
    const i = app.layers.findIndex(l => l.id === app.activeId); if (i < 0) return;
    pushHistory(); app.layers.splice(i, 1); app.activeId = app.layers[Math.max(0, i - 1)].id; updateUI(); toast('Layer deleted');
  }
  function moveLayer(direction) {
    const i = app.layers.findIndex(l => l.id === app.activeId); const j = i + direction;
    if (i < 0 || j < 0 || j >= app.layers.length) return;
    pushHistory(); [app.layers[i], app.layers[j]] = [app.layers[j], app.layers[i]]; updateUI();
  }

  function setTool(tool) {
    app.tool = tool;
    document.querySelectorAll('.tool-button[data-tool]').forEach(btn => btn.classList.toggle('selected', btn.dataset.tool === tool));
    canvas.className = tool === 'move' ? 'tool-move' : tool === 'text' ? 'tool-text' : tool === 'picker' ? 'tool-picker' : '';
    $('propertiesTitle').textContent = ({ move: 'Move / hand', brush: 'Brush', eraser: 'Eraser', line: 'Line', rect: 'Rectangle', ellipse: 'Ellipse', text: 'Typography', gradient: 'Gradient', picker: 'Colour picker' })[tool] || 'Tool';
    document.querySelectorAll('.right-tab').forEach(b => b.classList.toggle('active', b.dataset.rightTab === 'properties'));
    $('layersSection').classList.add('hidden'); $('propertiesSection').classList.remove('hidden');
  }
  function pointFromEvent(e) {
    const r = canvas.getBoundingClientRect(); return { x: Math.max(0, Math.min(app.width, (e.clientX - r.left) * app.width / r.width)), y: Math.max(0, Math.min(app.height, (e.clientY - r.top) * app.height / r.height)) };
  }
  function drawLine(ctx, a, b, colour, width, opacity, erase = false) {
    ctx.save(); ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; ctx.globalAlpha = opacity / 100; ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
  }
  function drawShape(ctx, tool, a, b) {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.save(); ctx.globalAlpha = app.brushOpacity / 100; ctx.lineWidth = app.brushSize; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = app.foreground; ctx.fillStyle = app.foreground;
    ctx.beginPath();
    if (tool === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    if (tool === 'rect') ctx.rect(x, y, w, h);
    if (tool === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, Math.max(.5, w / 2), Math.max(.5, h / 2), 0, 0, Math.PI * 2);
    if (app.shapeFill && tool !== 'line') ctx.fill();
    if (app.shapeStroke || tool === 'line') ctx.stroke();
    ctx.restore();
  }
  function drawGradient(ctx, a, b) {
    const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    grad.addColorStop(0, app.foreground); grad.addColorStop(1, app.background);
    ctx.save(); ctx.globalAlpha = app.brushOpacity / 100; ctx.fillStyle = grad; ctx.fillRect(0, 0, app.width, app.height); ctx.restore();
  }
  function handleText(point) {
    let value = $('textContent').value.trim(); if (!value) value = prompt('Type the text to place on your wallpaper:') || '';
    if (!value) return; pushHistory(); const layer = activeLayer();
    const size = app.textSize; layer.ctx.save(); layer.ctx.globalAlpha = app.brushOpacity / 100; layer.ctx.fillStyle = app.foreground; layer.ctx.font = `800 ${size}px "${app.fontFamily}"`; layer.ctx.textBaseline = 'top';
    const lines = value.split('\n'); lines.forEach((line, i) => layer.ctx.fillText(line, point.x, point.y + i * size * 1.18, app.width - point.x)); layer.ctx.restore(); render(); setStatus('Text placed');
  }
  function pointerDown(e) {
    if (e.button !== 0) return; const p = pointFromEvent(e); app.cursorX = p.x; app.cursorY = p.y;
    if (app.tool === 'picker') {
      const d = displayCtx.getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
      app.foreground = `#${[d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`; $('foregroundColor').value = app.foreground; toast(`Picked ${app.foreground}`); setTool('brush'); return;
    }
    if (app.tool === 'move') { app.pan = { x: e.clientX, y: e.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }; canvas.setPointerCapture(e.pointerId); return; }
    if (app.tool === 'text') { handleText(p); return; }
    const layer = activeLayer(); if (!layer) return;
    pushHistory(); app.drawing = true; app.start = p; app.last = p; app.startImage = ['line', 'rect', 'ellipse', 'gradient'].includes(app.tool) ? layer.ctx.getImageData(0, 0, app.width, app.height) : null; canvas.setPointerCapture(e.pointerId);
    if (app.tool === 'brush') drawLine(layer.ctx, p, { x: p.x + .01, y: p.y + .01 }, app.foreground, app.brushSize, app.brushOpacity);
    if (app.tool === 'eraser') drawLine(layer.ctx, p, { x: p.x + .01, y: p.y + .01 }, '#000', app.brushSize, app.brushOpacity, true);
    if (app.tool === 'gradient') drawGradient(layer.ctx, p, { x: p.x + 1, y: p.y + 1 });
    render();
  }
  function pointerMove(e) {
    const p = pointFromEvent(e); app.cursorX = p.x; app.cursorY = p.y; $('cursorReadout').textContent = `${Math.round(p.x)} px, ${Math.round(p.y)} px`;
    if (app.pan) { viewport.scrollLeft = app.pan.left - (e.clientX - app.pan.x); viewport.scrollTop = app.pan.top - (e.clientY - app.pan.y); return; }
    if (!app.drawing) return; const layer = activeLayer(); if (!layer) return;
    if (app.tool === 'brush') drawLine(layer.ctx, app.last, p, app.foreground, app.brushSize, app.brushOpacity);
    else if (app.tool === 'eraser') drawLine(layer.ctx, app.last, p, '#000', app.brushSize, app.brushOpacity, true);
    else if (['line', 'rect', 'ellipse', 'gradient'].includes(app.tool)) {
      layer.ctx.putImageData(app.startImage, 0, 0);
      if (app.tool === 'gradient') drawGradient(layer.ctx, app.start, p); else drawShape(layer.ctx, app.tool, app.start, p);
    }
    app.last = p; render();
  }
  function pointerUp() {
    app.pan = null;
    if (!app.drawing) return; app.drawing = false; app.startImage = null; render(); setStatus('Edited locally');
  }

  function seeded(seed) {
    let a = seed >>> 0; return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hexRgb(hex) { const x = hex.replace('#', ''); return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)]; }
  function rgb(hex, alpha = 1) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${alpha})`; }
  function radial(ctx, x, y, radius, colour, opacity = 1) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius); g.addColorStop(0, rgb(colour, opacity)); g.addColorStop(1, rgb(colour, 0)); return g;
  }
  function addStars(ctx, random, count, colour = '#ffffff', alpha = .8) {
    for (let i = 0; i < count; i++) { const x = random() * app.width, y = random() * app.height, r = .5 + random() * 2.1; ctx.globalAlpha = alpha * (.35 + random() * .65); ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); if (r > 1.8) { ctx.globalAlpha *= .35; ctx.fillRect(x - r * 2.5, y - .35, r * 5, .7); ctx.fillRect(x - .35, y - r * 2.5, .7, r * 5); } }
    ctx.globalAlpha = 1;
  }
  function drawRecipe(ctx, name, options = {}) {
    const [a, b, c] = [options.a || $('colorA').value, options.b || $('colorB').value, options.c || $('colorC').value];
    const intensity = (options.intensity ?? Number($('intensity').value)) / 100;
    const detail = (options.detail ?? Number($('detail').value)) / 100;
    const rand = seeded((Date.now() ^ (app.width * 31) ^ (app.height * 17) ^ name.length) >>> 0);
    ctx.clearRect(0, 0, app.width, app.height);
    const base = ctx.createLinearGradient(0, 0, app.width, app.height); base.addColorStop(0, a); base.addColorStop(.58, b); base.addColorStop(1, '#0c1025'); ctx.fillStyle = base; ctx.fillRect(0, 0, app.width, app.height);
    const min = Math.min(app.width, app.height); const count = Math.round(10 + detail * 30);
    if (name === 'aurora') {
      ctx.fillStyle = '#070c24'; ctx.fillRect(0, 0, app.width, app.height);
      for (let i = 0; i < 7; i++) { const x = app.width * (.08 + i * .14), y = app.height * (.25 + rand() * .48), r = app.width * (.16 + rand() * .17); ctx.fillStyle = radial(ctx, x, y, r, i % 2 ? c : b, .75 * intensity); ctx.fillRect(0, 0, app.width, app.height); }
      for (let k = 0; k < 5; k++) {
        const y = app.height * (.36 + k * .075), phase = rand() * 6;
        ctx.beginPath(); ctx.moveTo(-20, y);
        for (let x = 0; x <= app.width + 30; x += app.width / 18) ctx.lineTo(x, y + Math.sin(x / app.width * Math.PI * (1.3 + k * .2) + phase) * app.height * (.07 + k * .005) + Math.cos(x / app.width * 8 + phase) * app.height * .025);
        const grad = ctx.createLinearGradient(0, y - min * .2, 0, y + min * .3); grad.addColorStop(0, rgb(c, 0)); grad.addColorStop(.35, rgb(c, .22 * intensity)); grad.addColorStop(.58, rgb('#b8f5ed', .34 * intensity)); grad.addColorStop(1, rgb(b, 0));
        ctx.strokeStyle = grad; ctx.lineWidth = min * (.1 + k * .009); ctx.lineCap = 'round'; ctx.shadowBlur = min * .16; ctx.shadowColor = c; ctx.stroke(); ctx.shadowBlur = 0;
      }
      addStars(ctx, rand, Math.round(110 * detail), '#e9f9ff', .75);
    } else if (name === 'nebula') {
      ctx.fillStyle = '#070b1b'; ctx.fillRect(0, 0, app.width, app.height);
      for (let i = 0; i < count; i++) { const x = rand() * app.width, y = rand() * app.height, r = min * (.09 + rand() * .28); ctx.save(); ctx.filter = `blur(${Math.max(8, min * .035)}px)`; ctx.fillStyle = radial(ctx, x, y, r, [b, c, '#8b65ff', '#ec6ba8'][i % 4], .5 * intensity); ctx.fillRect(0, 0, app.width, app.height); ctx.restore(); }
      for (let i = 0; i < 5; i++) { const x = app.width * rand(), y = app.height * rand(); ctx.strokeStyle = rgb('#c7c7ff', .07); ctx.lineWidth = min * .002; ctx.beginPath(); ctx.arc(x, y, min * (.08 + rand() * .1), 0, Math.PI * 2); ctx.stroke(); }
      addStars(ctx, rand, Math.round(260 * detail), '#f8f8ff', .9);
    } else if (name === 'horizon') {
      const sky = ctx.createLinearGradient(0, 0, 0, app.height); sky.addColorStop(0, '#111433'); sky.addColorStop(.52, b); sky.addColorStop(.73, '#f07a91'); sky.addColorStop(1, '#13152e'); ctx.fillStyle = sky; ctx.fillRect(0, 0, app.width, app.height);
      const sunX = app.width * .73, sunY = app.height * .48, sunR = min * .18; ctx.fillStyle = radial(ctx, sunX, sunY, sunR * 1.8, c, .7); ctx.fillRect(0, 0, app.width, app.height);
      const sun = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR); sun.addColorStop(0, '#fff5d7'); sun.addColorStop(.55, '#ffb0b0'); sun.addColorStop(1, '#fa6bb0'); ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(sunX, sunY, sunR, Math.PI, 0); ctx.fill();
      for (let i = 0; i < 7; i++) { const y = sunY + sunR * (.16 + i * .18); ctx.fillStyle = '#282044'; ctx.fillRect(sunX - sunR, y, sunR * 2, Math.max(3, min * (.012 + i * .003))); }
      ctx.fillStyle = '#16172f'; ctx.beginPath(); ctx.moveTo(0, app.height * .72); ctx.lineTo(app.width * .18, app.height * .64); ctx.lineTo(app.width * .32, app.height * .74); ctx.lineTo(app.width * .56, app.height * .65); ctx.lineTo(app.width * .77, app.height * .75); ctx.lineTo(app.width, app.height * .65); ctx.lineTo(app.width, app.height); ctx.lineTo(0, app.height); ctx.fill();
      const horizon = app.height * .76; ctx.strokeStyle = rgb(c, .65 * intensity); ctx.shadowColor = c; ctx.shadowBlur = min * .02; ctx.lineWidth = Math.max(1, min * .0015);
      for (let i = 0; i < 16; i++) { const t = i / 16; const y = horizon + Math.pow(t, 1.7) * (app.height - horizon); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(app.width, y); ctx.stroke(); }
      for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(app.width / 2 + i * 2, horizon); ctx.lineTo(app.width / 2 + i * app.width * .11, app.height); ctx.stroke(); }
      ctx.shadowBlur = 0;
    } else if (name === 'mesh') {
      ctx.fillStyle = '#171b3a'; ctx.fillRect(0, 0, app.width, app.height);
      const colours = [a, b, c, '#e88fc7', '#7189ea'];
      for (let i = 0; i < 10; i++) { const x = rand() * app.width, y = rand() * app.height, r = min * (.2 + rand() * .48); ctx.save(); ctx.filter = `blur(${min * .075}px)`; ctx.fillStyle = radial(ctx, x, y, r, colours[i % colours.length], .75 * intensity); ctx.fillRect(0, 0, app.width, app.height); ctx.restore(); }
      const sheen = ctx.createLinearGradient(0, 0, app.width, app.height); sheen.addColorStop(0, 'rgba(255,255,255,.05)'); sheen.addColorStop(.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,.2)'); ctx.fillStyle = sheen; ctx.fillRect(0, 0, app.width, app.height);
    } else if (name === 'liquid') {
      ctx.fillStyle = '#071c35'; ctx.fillRect(0, 0, app.width, app.height);
      const bg = ctx.createLinearGradient(0, 0, app.width, app.height); bg.addColorStop(0, a); bg.addColorStop(.5, b); bg.addColorStop(1, '#10152c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, app.width, app.height);
      for (let i = 0; i < 9; i++) { const x = app.width * (.08 + rand() * .84), y = app.height * (.08 + rand() * .84), r = min * (.045 + rand() * .13); const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(.23, rgb(c, .45)); g.addColorStop(.55, rgb(b, .2)); g.addColorStop(1, 'rgba(10,16,44,.12)'); ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = r * .55; ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * (1.25 + rand() * .5), r * (.68 + rand() * .45), rand() * Math.PI, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.32)'; ctx.lineWidth = min * .002; ctx.stroke(); ctx.restore(); }
      for (let i = 0; i < 20; i++) { const x = rand() * app.width, y = rand() * app.height; ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(x, y, min * (.001 + rand() * .002), 0, 7); ctx.fill(); }
    } else if (name === 'mountains') {
      const sky = ctx.createLinearGradient(0, 0, 0, app.height); sky.addColorStop(0, '#172047'); sky.addColorStop(.52, b); sky.addColorStop(.78, '#ef9c93'); sky.addColorStop(1, '#f9c78b'); ctx.fillStyle = sky; ctx.fillRect(0, 0, app.width, app.height);
      const sx = app.width * .73, sy = app.height * .42, sr = min * .085; ctx.fillStyle = radial(ctx, sx, sy, sr * 2.8, c, .7); ctx.fillRect(0, 0, app.width, app.height); ctx.fillStyle = '#ffd9ae'; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      for (let layer = 0; layer < 5; layer++) { const ybase = app.height * (.68 + layer * .085); const fill = ['#4a4f84', '#373c6d', '#272d58', '#1a2449', '#111b3b'][layer]; ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, app.height); ctx.lineTo(0, ybase); for (let x = 0; x <= app.width + 1; x += app.width / 12) { const peak = ybase - (rand() * .18 + .04) * app.height; ctx.lineTo(x, peak); ctx.lineTo(x + app.width / 24, ybase + rand() * app.height * .03); } ctx.lineTo(app.width, app.height); ctx.closePath(); ctx.fill(); }
      addStars(ctx, rand, Math.round(55 * detail), '#ffffff', .42);
    } else if (name === 'waves') {
      ctx.fillStyle = '#12183b'; ctx.fillRect(0, 0, app.width, app.height);
      for (let i = 0; i < 15; i++) { const y = app.height * (.22 + i * .065), amp = app.height * (.04 + rand() * .06), phase = rand() * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, y); for (let x = 0; x <= app.width + 1; x += app.width / 48) ctx.lineTo(x, y + Math.sin(x / app.width * Math.PI * 2 + phase) * amp + Math.sin(x / app.width * Math.PI * 5 + phase) * amp * .2); ctx.lineTo(app.width, app.height); ctx.lineTo(0, app.height); ctx.closePath(); ctx.fillStyle = i % 2 ? rgb(b, .17 * intensity) : rgb(c, .16 * intensity); ctx.fill(); ctx.strokeStyle = rgb(i % 2 ? c : '#e8a6ef', .4 * intensity); ctx.lineWidth = min * .002; ctx.stroke(); }
      for (let i = 0; i < 5; i++) { ctx.beginPath(); const x = app.width * (.12 + rand() * .76), y = app.height * (.25 + rand() * .45); ctx.ellipse(x, y, min * (.025 + rand() * .05), min * (.008 + rand() * .02), rand(), 0, Math.PI * 2); ctx.strokeStyle = rgb(c, .3); ctx.lineWidth = min * .003; ctx.stroke(); }
    } else if (name === 'grid') {
      const bg = ctx.createLinearGradient(0, 0, app.width, app.height); bg.addColorStop(0, '#0a1734'); bg.addColorStop(.52, a); bg.addColorStop(1, '#281748'); ctx.fillStyle = bg; ctx.fillRect(0, 0, app.width, app.height);
      const glow = radial(ctx, app.width * .5, app.height * .45, app.width * .6, c, .35); ctx.fillStyle = glow; ctx.fillRect(0, 0, app.width, app.height);
      const horizon = app.height * .48; ctx.save(); ctx.strokeStyle = rgb(c, .55 * intensity); ctx.lineWidth = Math.max(1, min * .0014); ctx.shadowColor = c; ctx.shadowBlur = min * .025;
      for (let i = 0; i < 22; i++) { const y = horizon + Math.pow(i / 21, 2) * (app.height - horizon); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(app.width, y); ctx.stroke(); }
      for (let i = -18; i <= 18; i++) { ctx.beginPath(); ctx.moveTo(app.width / 2, horizon); ctx.lineTo(app.width / 2 + i * app.width * .09, app.height); ctx.stroke(); }
      ctx.restore();
      for (let i = 0; i < 8; i++) { const x = rand() * app.width, y = rand() * horizon, r = min * (.012 + rand() * .045); ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI); ctx.strokeStyle = rgb(i % 2 ? b : c, .75); ctx.lineWidth = min * .002; ctx.shadowColor = c; ctx.shadowBlur = r; ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.restore(); }
      addStars(ctx, rand, Math.round(100 * detail), '#e8f9ff', .55);
    }
    ctx.globalAlpha = 1; ctx.filter = 'none';
  }
  function generateRecipe(name = app.recipe, initial = false) {
    app.recipe = name; document.querySelectorAll('.recipe-card').forEach(card => card.classList.toggle('active', card.dataset.recipe === name));
    let layer;
    if (initial) layer = activeLayer();
    else { layer = makeLayer(`${name[0].toUpperCase() + name.slice(1)} backdrop`); app.layers.unshift(layer); app.activeId = layer.id; }
    drawRecipe(layer.ctx, name); updateUI(); setStatus('Backdrop generated'); toast(`${name[0].toUpperCase() + name.slice(1)} backdrop created`);
  }
  function randomPalette() {
    const sets = [
      ['#0b1536', '#59439a', '#49dfd0'], ['#20133d', '#9a427d', '#ffb46f'], ['#061b2a', '#267c86', '#a6f0d8'],
      ['#201a48', '#5946c2', '#f08bb5'], ['#14213d', '#405b90', '#f8bd8f'], ['#211536', '#7c3a79', '#f3a1c5'],
      ['#101d2c', '#345d72', '#b7e3ef'], ['#20113b', '#6539a5', '#ff9cbe']
    ];
    const p = sets[Math.floor(Math.random() * sets.length)]; ['colorA','colorB','colorC'].forEach((id,i)=>$(id).value=p[i]); updateSwatches();
  }
  function updateSwatches() { ['colorA','colorB','colorC'].forEach(id => { const input = $(id); input.closest('.colour-chip').style.setProperty('--swatch', input.value); }); }

  function setRightTab(which) {
    document.querySelectorAll('.right-tab').forEach(b => b.classList.toggle('active', b.dataset.rightTab === which));
    $('layersSection').classList.toggle('hidden', which !== 'layers'); $('propertiesSection').classList.toggle('hidden', which !== 'properties');
  }
  function applyResize(width, height) {
    width = Math.round(width); height = Math.round(height);
    if (width < 64 || height < 64 || width > 6000 || height > 6000) { toast('Canvas dimensions must be between 64 and 6000 px'); return; }
    if (width === app.width && height === app.height) return;
    pushHistory();
    for (const layer of app.layers) { const next = document.createElement('canvas'); next.width = width; next.height = height; next.getContext('2d').drawImage(layer.canvas, 0, 0, width, height); layer.canvas = next; layer.ctx = next.getContext('2d', { willReadFrequently: true }); }
    app.width = width; app.height = height; app.zoom = 0; updateCanvasSize(); updateUI(); setStatus('Canvas resized'); toast(`Canvas set to ${width} × ${height}`);
  }
  function newDocument(width, height, start) {
    app.width = width; app.height = height; app.layers = []; const layer = makeLayer('Background'); app.layers.push(layer); app.activeId = layer.id; app.zoom = 0; updateCanvasSize();
    if (start === 'aurora' || start === 'nebula') generateRecipe(start, true); else updateUI();
    $('documentName').value = 'Untitled wallpaper'; app.history = []; app.future = []; updateHistoryButtons(); setStatus('New document'); toast('New document ready');
  }

  function importImageFile(file) {
    if (!file) return; if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { toast('Please choose a PNG, JPG, WebP or GIF image'); return; }
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      pushHistory(); const layer = makeLayer(file.name.replace(/\.[^.]+$/, '').slice(0, 45) || 'Imported image');
      const scale = Math.min(app.width / img.width, app.height / img.height, 1); const w = img.width * scale, h = img.height * scale;
      layer.ctx.drawImage(img, (app.width - w) / 2, (app.height - h) / 2, w, h); app.layers.push(layer); app.activeId = layer.id; URL.revokeObjectURL(url); updateUI(); toast('Image imported as a new layer');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('That image could not be opened'); }; img.src = url;
  }
  function saveProject() {
    try {
      const project = { format: 'wallpaper-studio-project', version: 1, name: $('documentName').value, width: app.width, height: app.height, activeId: app.activeId, layers: app.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, filters: l.filters, data: l.canvas.toDataURL('image/png') })) };
      const blob = new Blob([JSON.stringify(project)], { type: 'application/json' }); downloadBlob(blob, `${safeName()}.wallpaperstudio`); setStatus('Project downloaded'); toast('Editable project saved');
    } catch (error) { console.error(error); toast('The project is too large to save in this browser'); }
  }
  async function openProject(file) {
    if (!file) return;
    try {
      const project = JSON.parse(await file.text());
      if (project.format !== 'wallpaper-studio-project' || !Array.isArray(project.layers) || !project.layers.length) throw new Error('Not a Wallpaper Studio project file');
      if (project.width < 64 || project.height < 64 || project.width > 6000 || project.height > 6000 || project.layers.length > 40) throw new Error('Project dimensions or layer count are not supported');
      const state = { width: project.width, height: project.height, activeId: project.activeId, layers: project.layers };
      await restoreState(state); $('documentName').value = project.name || 'Imported wallpaper'; app.history = []; app.future = []; updateHistoryButtons(); setStatus('Project opened'); toast('Project opened successfully');
    } catch (error) { console.error(error); toast(error.message || 'Could not open this project'); }
  }
  function renderExportCanvas() {
    const out = document.createElement('canvas'); out.width = app.width; out.height = app.height; const ctx = out.getContext('2d');
    for (const layer of app.layers) {
      if (!layer.visible) continue; const f = layer.filters || adjustmentsDefault;
      ctx.save(); ctx.globalAlpha = layer.opacity / 100; ctx.globalCompositeOperation = layer.blend || 'source-over'; ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturation}%) blur(${f.blur}px)`; ctx.drawImage(layer.canvas, 0, 0); ctx.restore();
    }
    return out;
  }
  function exportWallpaper() {
    const format = $('exportFormat').value, quality = Number($('exportQuality').value);
    try {
      const out = renderExportCanvas(); const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      out.toBlob(blob => { if (!blob) { toast('Export failed — try a smaller canvas'); return; } downloadBlob(blob, `${safeName()}.${format === 'jpeg' ? 'jpg' : format}`); setModal('exportModal', false); toast(`Wallpaper exported as ${format.toUpperCase()}`); }, mime, quality);
    } catch (error) { console.error(error); toast('Export failed — your canvas may be too large'); }
  }

  function wire() {
    document.querySelectorAll('.tool-button[data-tool]').forEach(btn => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
    $('eyedropperBtn').addEventListener('click', () => setTool('picker'));
    canvas.addEventListener('pointerdown', pointerDown); canvas.addEventListener('pointermove', pointerMove); canvas.addEventListener('pointerup', pointerUp); canvas.addEventListener('pointercancel', pointerUp); canvas.addEventListener('lostpointercapture', pointerUp);
    viewport.addEventListener('mousemove', e => { if (e.target !== canvas) $('cursorReadout').textContent = 'Move the pointer over the artwork'; });
    $('undoBtn').addEventListener('click', undo); $('redoBtn').addEventListener('click', redo);
    $('zoomInBtn').addEventListener('click', () => zoomBy(1.2)); $('zoomOutBtn').addEventListener('click', () => zoomBy(1 / 1.2)); $('fitBtn').addEventListener('click', () => { app.zoom = 0; fitCanvas(); });
    $('sizePreset').addEventListener('change', e => { if (e.target.value === 'custom') { $('customWidth').value = app.width; $('customHeight').value = app.height; setModal('customSizeModal', true); } else { const [w,h] = e.target.value.split('x').map(Number); applyResize(w,h); } });
    $('applyCustomSizeBtn').addEventListener('click', () => { applyResize(Number($('customWidth').value), Number($('customHeight').value)); setModal('customSizeModal', false); });
    document.querySelectorAll('[data-close-modal]').forEach(btn => btn.addEventListener('click', () => setModal(btn.dataset.closeModal, false)));
    $('newDocumentBtn').addEventListener('click', () => setModal('newDocModal', true));
    document.querySelectorAll('[data-start]').forEach(btn => btn.addEventListener('click', () => { const [w,h] = $('newDocPreset').value.split('x').map(Number); newDocument(w,h,btn.dataset.start); setModal('newDocModal', false); }));
    $('openProjectBtn').addEventListener('click', () => $('projectInput').click()); $('projectInput').addEventListener('change', e => { openProject(e.target.files[0]); e.target.value = ''; });
    $('importImageBtn').addEventListener('click', () => $('imageInput').click()); $('imageInput').addEventListener('change', e => { importImageFile(e.target.files[0]); e.target.value = ''; });
    $('saveProjectBtn').addEventListener('click', saveProject); $('exportBtn').addEventListener('click', () => setModal('exportModal', true)); $('confirmExportBtn').addEventListener('click', exportWallpaper);
    $('addLayerBtn').addEventListener('click', () => addLayer()); $('duplicateLayerBtn').addEventListener('click', duplicateLayer); $('deleteLayerBtn').addEventListener('click', deleteLayer); $('moveLayerUpBtn').addEventListener('click', () => moveLayer(1)); $('moveLayerDownBtn').addEventListener('click', () => moveLayer(-1));
    $('layerOpacity').addEventListener('pointerdown', () => pushHistory());
    $('layerOpacity').addEventListener('input', e => { const l = activeLayer(); if (!l) return; l.opacity = Number(e.target.value); $('layerOpacityValue').textContent = `${l.opacity}%`; renderLayers(); render(); });
    $('layerOpacity').addEventListener('change', () => { setStatus('Layer opacity adjusted'); });
    $('blendMode').addEventListener('change', e => { const l = activeLayer(); if (!l) return; pushHistory(); l.blend = e.target.value; updateUI(); });
    for (const [id, key] of [['brightness','brightness'],['contrast','contrast'],['saturation','saturation'],['blur','blur']]) {
      $(id).addEventListener('pointerdown', () => pushHistory());
      $(id).addEventListener('input', e => { const l = activeLayer(); if (!l) return; l.filters[key] = Number(e.target.value); $(id+'Value').textContent = key === 'blur' ? `${e.target.value} px` : `${e.target.value}%`; render(); });
      $(id).addEventListener('change', () => setStatus('Layer appearance adjusted'));
    }
    $('resetAdjustmentsBtn').addEventListener('click', () => { const l = activeLayer(); if (!l) return; pushHistory(); l.filters = { ...adjustmentsDefault }; syncLayerControls(); render(); toast('Layer adjustments reset'); });
    $('brushSize').addEventListener('input', e => { app.brushSize = Number(e.target.value); $('brushSizeValue').textContent = `${app.brushSize} px`; });
    $('brushOpacity').addEventListener('input', e => { app.brushOpacity = Number(e.target.value); $('brushOpacityValue').textContent = `${app.brushOpacity}%`; });
    $('textSize').addEventListener('input', e => { app.textSize = Number(e.target.value); $('textSizeValue').textContent = `${app.textSize} px`; });
    $('fontFamily').addEventListener('change', e => app.fontFamily = e.target.value);
    $('foregroundColor').addEventListener('input', e => { app.foreground = e.target.value; }); $('backgroundColor').addEventListener('input', e => { app.background = e.target.value; });
    $('shapeFill').addEventListener('change', e => app.shapeFill = e.target.checked); $('shapeStroke').addEventListener('change', e => app.shapeStroke = e.target.checked);
    $('recipeGrid').addEventListener('click', e => { const card = e.target.closest('[data-recipe]'); if (!card) return; app.recipe = card.dataset.recipe; document.querySelectorAll('.recipe-card').forEach(c => c.classList.toggle('active', c === card)); const p = presets[app.recipe]; ['colorA','colorB','colorC'].forEach((id,i)=>$(id).value=p[i]); updateSwatches(); });
    $('applyRecipeBtn').addEventListener('click', () => { pushHistory(); generateRecipe(app.recipe); });
    $('shuffleRecipeBtn').addEventListener('click', () => { const names = Object.keys(presets); const name = names[Math.floor(Math.random()*names.length)]; app.recipe = name; const card = document.querySelector(`[data-recipe="${name}"]`); card.click(); randomPalette(); pushHistory(); generateRecipe(name); });
    $('randomPaletteBtn').addEventListener('click', randomPalette); ['colorA','colorB','colorC'].forEach(id => $(id).addEventListener('input', updateSwatches));
    $('intensity').addEventListener('input', e => $('intensityValue').textContent = `${e.target.value}%`); $('detail').addEventListener('input', e => $('detailValue').textContent = `${e.target.value}%`);
    document.querySelectorAll('.right-tab').forEach(btn => btn.addEventListener('click', () => setRightTab(btn.dataset.rightTab)));
    $('toggleGridBtn').addEventListener('click', () => { app.grid = !app.grid; $('compositionGrid').classList.toggle('visible', app.grid); $('toggleGridBtn').classList.toggle('active', app.grid); });
    $('toggleGuidesBtn').addEventListener('click', () => { app.guides = !app.guides; $('safeGuides').classList.toggle('visible', app.guides); $('toggleGuidesBtn').classList.toggle('active', app.guides); });
    $('clearLayerBtn').addEventListener('click', () => { const l = activeLayer(); if (!l) return; pushHistory(); l.ctx.clearRect(0,0,app.width,app.height); render(); renderLayers(); toast('Active layer cleared'); });
    window.addEventListener('resize', () => { app.zoom = 0; fitCanvas(); });
    window.addEventListener('keydown', e => {
      if (e.target.matches('input,textarea,select') || e.ctrlKey && e.key.toLowerCase() === 's') { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); } return; }
      if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key.toLowerCase() === 'v') setTool('move'); else if (e.key.toLowerCase() === 'b') setTool('brush'); else if (e.key.toLowerCase() === 'e') setTool('eraser'); else if (e.key.toLowerCase() === 'l') setTool('line'); else if (e.key.toLowerCase() === 'r') setTool('rect'); else if (e.key.toLowerCase() === 'o') setTool('ellipse'); else if (e.key.toLowerCase() === 't') setTool('text'); else if (e.key.toLowerCase() === 'g') setTool('gradient'); else if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.add('hidden'));
    });
  }

  function initialise() {
    const layer = makeLayer('Aurora backdrop'); app.layers.push(layer); app.activeId = layer.id;
    ['colorA','colorB','colorC'].forEach((id,i)=>$(id).value=presets.aurora[i]); updateSwatches();
    drawRecipe(layer.ctx, 'aurora', { intensity: 72, detail: 65 }); updateCanvasSize(); updateUI(); wire(); setTool('move'); setRightTab('layers'); setStatus('Ready · local project');
  }
  initialise();
})();
