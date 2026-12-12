/* Ciak si gira — 🖼 FOTO: modifica immagini con i modelli migliori di RunPod
   Nano Banana Pro (Gemini 3 Pro Image), Nano Banana 2, Qwen Image Edit 2511, Seedream 4, Flux Kontext, P-Image Edit.
   Una foto principale (+ fino a 13 foto di riferimento), un'azione guidata o libera, confronto prima/dopo,
   cronologia delle versioni. Ogni risultato pagato viene salvato subito (R2 + "Ultime modifiche"). */
'use strict';

const FX_MODELS = {
  pro: { name: 'Nano Banana Pro', sub: 'Gemini 3 Pro Image · il più preciso, fino a 4K', ep: 'nano-banana-pro-edit', max: 14, res: ['1k', '2k', '4k'], price: r => r === '4k' ? 0.24 : 0.14, nano: true },
  nb2: { name: 'Nano Banana 2', sub: 'Gemini 3.1 Flash Image · veloce e fedele', ep: 'google-nano-banana-2-edit', max: 14, res: ['1k', '2k', '4k'], price: r => r === '4k' ? 0.175 : r === '2k' ? 0.13 : 0.0875, nano: true },
  qwen: { name: 'Qwen Edit 2511', sub: 'ritocchi precisi, volti stabili', ep: 'qwen-image-edit-2511', max: 1, price: () => 0.02 },
  seed: { name: 'Seedream 4', sub: 'buono per unire più foto', ep: 'seedream-v4-edit', max: 10, price: () => 0.027 },
  kontext: { name: 'Flux Kontext', sub: 'modifiche a parole, stile pulito', ep: 'black-forest-labs-flux-1-kontext-dev', max: 1, price: () => 0.025 },
  pimg: { name: 'P-Image Edit', sub: 'il più economico', ep: 'p-image-edit', max: 5, price: () => 0.01 }
};
const NANO_RATIOS = ['1:1', '3:2', '2:3', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
const PIMG_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'];
/* azioni guidate: [chiave, etichetta, segnaposto, testo obbligatorio?, come diventa istruzione inglese] */
const FX_MODES = [
  ['libera', '✏️ Libera', 'Descrivi la modifica, es. "togli il bicchiere dal tavolo e metti un mazzo di fiori"', true, x => x],
  ['rimuovi', '🧹 Togli', 'Cosa togliere? es. la persona a destra, i cavi, la scritta sul muro', true, x => `Remove ${x} completely and rebuild the background naturally where it was, with matching texture, light and perspective.`],
  ['sfondo', '🏞 Sfondo', 'Nuovo sfondo, es. spiaggia di Badesi al tramonto, studio bianco', true, x => `Replace the background with ${x}. Keep the subject, its edges, pose and proportions; match light direction, colour and depth of field so it looks photographed there.`],
  ['vestiti', '👕 Vestiti', 'Cosa indossa, es. abito blu elegante (o "come nella foto 2")', true, x => `Change only the clothing to ${x}. Keep face, hair, body shape and pose identical; realistic fabric, fit and folds.`],
  ['luce', '💡 Luce', 'Luce e colore, es. luce calda del tramonto, più contrasto, notte con lampioni', true, x => `Relight and colour-grade the photo: ${x}. Keep composition, people and objects identical; physically plausible shadows.`],
  ['migliora', '🔍 Migliora', 'Facoltativo: cosa curare di più, es. il volto, i capelli', false, x => `Restore and enhance this photo: sharper fine details, natural skin texture, remove noise, blur and compression artifacts, correct white balance${x ? ', with special care for ' + x : ''}. Keep everything identical: faces, composition, colours.`],
  ['allarga', '↔️ Allarga', 'Facoltativo: cosa mettere nello spazio nuovo', false, x => `Extend the picture to fill the new frame, outpainting the missing areas seamlessly in the same style, light and perspective${x ? ' (' + x + ')' : ''}. Keep the original content unchanged.`],
  ['testo', '🔤 Scritte', 'es. aggiungi in alto la scritta "SALDI −30%" in bianco', true, x => `${x}. Any text must be spelled exactly as written in quotes, crisp and legible, integrated with the image.`],
  ['stile', '🎭 Stile', 'es. acquerello, fumetto, foto anni \'70, dipinto a olio', true, x => `Restyle the whole image as ${x}. Keep the composition, poses and the identity of every person.`],
  ['unisci', '🧩 Unisci', 'es. metti la persona della foto 2 accanto a quella della foto 1, sul divano', true, x => `${x}. Combine the images into one coherent photograph with consistent light, scale and perspective.`]
];
const FX = { base: null, refs: [], hist: [], cur: -1, mode: 'libera', instr: '', keep: true, model: 'pro', res: '2k', ratio: 'auto', n: 1, busy: false, cmp: 50, pick: null };

/* ---------- immagini ---------- */
async function fxModelUrl(x) {
  if (x.key && r2On()) { try { return await libUrl(x.key); } catch (e) { } }
  return r2On() ? await toModelUrl(x.img, 'fx-' + (x.id || uid())) : x.img;
}
async function fxFromFile(f) { return { id: uid(), img: await fileToJpeg(f, 2048), key: null, name: (f.name || 'foto').replace(/\.[a-z0-9]+$/i, '') }; }
function fxSetBase(x, keepRefs) {
  FX.base = x; FX.hist = [{ ...x, label: 'Originale' }]; FX.cur = 0; if (!keepRefs) FX.refs = [];
  imgDims(x.img).then(d => { if (FX.base === x) { x.w = d && d.w; x.h = d && d.h; renderFoto(); } });
  renderFoto();
}
const fxShown = () => FX.hist[FX.cur] || FX.base;
function fxNearest(list, w, h) {
  if (!w || !h) return '1:1';
  const r = w / h; return list.reduce((b, x) => { const [a, c] = x.split(':').map(Number); const [a2, c2] = b.split(':').map(Number); return Math.abs(a / c - r) < Math.abs(a2 / c2 - r) ? x : b; });
}
function fxRatio(M) {
  const b = FX.base || {};
  const list = M.nano ? NANO_RATIOS : PIMG_RATIOS;
  return FX.ratio === 'auto' ? fxNearest(list, b.w, b.h) : (list.includes(FX.ratio) ? FX.ratio : fxNearest(list, ...FX.ratio.split(':').map(Number)));
}
function fxSize(maxSide = 2048) {
  const b = FX.base || {};
  let w = b.w || 1024, h = b.h || 1024;
  if (FX.ratio !== 'auto') { const [a, c] = FX.ratio.split(':').map(Number); h = Math.round(w * c / a); }
  const k = maxSide / Math.max(w, h); w = Math.round(w * k / 16) * 16; h = Math.round(h * k / 16) * 16;
  return `${w}*${h}`;
}
function fxPrice() { const M = FX_MODELS[FX.model]; return M.price(FX.res) * FX.n; }

/* ---------- interfaccia ---------- */
function renderFoto() {
  const box = $('#fxBody'); if (!box) return;
  const ta = $('#fxInstr'); if (ta) FX.instr = ta.value;
  const M = FX_MODELS[FX.model], mode = FX_MODES.find(m => m[0] === FX.mode);
  const shown = fxShown(), isRes = FX.cur > 0;
  const imgs = FX.base ? 1 + FX.refs.length : 0;
  const tooMany = imgs > M.max;
  const recent = S.elems.filter(e => e.type === 'modifica').slice(0, 12);
  const stage = !FX.base
    ? `<label class="fx-drop" for="fxFile"><span>🖼</span><b>Scegli una foto da modificare</b><small>dal telefono o dal PC · puoi sceglierne più di una: la prima si modifica, le altre servono da riferimento</small></label>
       <div class="actions"><button class="btn" id="fxPickBtn">📂 Dal Cast o dall'archivio</button></div>`
    : `<div class="fx-stage ${isRes ? 'cmp' : ''}" style="--cmp:${FX.cmp}%">
        <img class="fx-a" src="${FX.base.img}" alt="Prima">
        ${isRes ? `<img class="fx-b" src="${shown.img}" alt="Dopo"><i class="fx-line"></i><span class="fx-tag l">Prima</span><span class="fx-tag r">Dopo</span>
          <input type="range" id="fxCmp" min="0" max="100" value="${FX.cmp}" aria-label="Confronta prima e dopo">` : ''}
        ${FX.busy ? '<div class="pe-busy"><span>RunPod modifica…</span></div>' : ''}
      </div>
      <div class="fx-hist">${FX.hist.map((h, i) => `<button class="${i === FX.cur ? 'on' : ''}" data-fh="${i}"><img src="${h.img}" alt=""><small>${esc(h.label || 'V' + i)}</small></button>`).join('')}</div>
      ${isRes ? `<div class="actions fx-acts">
        <button class="btn primary" id="fxCont">➡️ Continua da questa</button>
        <a class="btn" id="fxDl" target="_blank" rel="noopener" href="${shown.img}" download="${safeFile(FX.base.name || 'foto')}-modificata.jpg">⬇ Scarica</a>
        <button class="btn" id="fxKeep">💾 Salva nel Cast</button>
        <button class="btn" id="fxStart">🎬 Foto di partenza in Crea</button></div>
        <p class="muted small">${esc(shown.model || '')}${shown.prompt ? ' · "' + esc(shown.prompt.slice(0, 120)) + (shown.prompt.length > 120 ? '…' : '') + '"' : ''}</p>` : ''}`;
  box.innerHTML = `<div class="fx-grid">
    <div class="fx-main">${stage}
      ${recent.length ? `<div class="fx-recent"><b class="pg">Ultime modifiche</b><div class="fx-hist">${recent.map(e => `<button data-fr="${e.id}"><img src="${e.img}" alt="" loading="lazy"><small>${esc(e.name)}</small></button>`).join('')}</div></div>` : ''}
    </div>
    <div class="fx-side">
      ${FX.base ? `<div class="rg-card"><div class="rg-step"><b>1</b><span>Foto</span></div>
        <div class="fx-refs"><div class="fx-ref main"><img src="${FX.base.img}" alt=""><small>da modificare</small></div>
          ${FX.refs.map((r, i) => `<div class="fx-ref"><img src="${r.img}" alt=""><small>foto ${i + 2}</small><button class="cp-x" data-frm="${i}" aria-label="Togli">✕</button></div>`).join('')}
          ${FX.refs.length < 13 ? '<label class="fx-ref add" for="fxRefFile"><span>＋</span><small>riferimento</small></label>' : ''}</div>
        <small class="muted">Le foto in più servono da riferimento: "metti la giacca della foto 2", "aggiungi la persona della foto 3".</small>
        <div class="actions"><label class="btn small" for="fxFile">🔄 Cambia foto</label><button class="btn small" id="fxPickBtn">📂 Dal Cast o dall'archivio</button></div></div>` : ''}
      <div class="rg-card"><div class="rg-step"><b>${FX.base ? 2 : 1}</b><span>Cosa fare</span></div>
        <div class="chipset">${FX_MODES.map(m => `<button class="chip ${FX.mode === m[0] ? 'on' : ''}" data-fm="${m[0]}">${m[1]}</button>`).join('')}</div>
        <textarea id="fxInstr" rows="3" placeholder="${esc(mode[2])}">${esc(FX.instr)}</textarea>
        <label class="check"><input type="checkbox" id="fxKeepFaces" ${FX.keep ? 'checked' : ''}> Mantieni identici volti e corpi delle persone</label>
      </div>
      <div class="rg-card"><div class="rg-step"><b>${FX.base ? 3 : 2}</b><span>Modello e formato</span></div>
        <div class="fx-models">${Object.entries(FX_MODELS).map(([k, m]) => `<button class="fx-mod ${FX.model === k ? 'on' : ''}" data-fmo="${k}"><b>${m.name}</b><small>${m.sub}</small><i>${m.res ? money(m.price('1k')) + '–' + money(m.price('4k')) : money(m.price())}${m.max > 1 ? ` · ${m.max} foto` : ' · 1 foto'}</i></button>`).join('')}</div>
        ${M.res ? `<div class="chipset"><span class="muted small">Risoluzione</span>${M.res.map(r => `<button class="chip ${FX.res === r ? 'on' : ''}" data-fres="${r}">${r.toUpperCase()} · ${money(M.price(r))}</button>`).join('')}</div>` : ''}
        ${FX.model !== 'qwen' ? `<div class="chipset"><span class="muted small">Formato</span>${['auto', '1:1', '4:5', '3:2', '16:9', '9:16'].map(r => `<button class="chip ${FX.ratio === r ? 'on' : ''}" data-frat="${r}">${r === 'auto' ? 'Come l\'originale' : r}</button>`).join('')}</div>` : '<small class="muted">Qwen tiene il formato dell\'originale.</small>'}
        <div class="chipset"><span class="muted small">Versioni</span>${[1, 2].map(n => `<button class="chip ${FX.n === n ? 'on' : ''}" data-fn="${n}">${n}</button>`).join('')}</div>
        ${tooMany ? `<p class="status ko">${M.name} usa solo ${M.max} foto: le altre verranno ignorate. Per unire più foto scegli Nano Banana Pro.</p>` : ''}
      </div>
      <div class="cp-go"><div class="cost"><span>Costo stimato</span><b>${money(fxPrice())}</b></div>
        <button class="btn primary big" id="fxGo" ${FX.busy || !FX.base ? 'disabled' : ''}>${FX.busy ? '🖼 RunPod modifica…' : isRes ? '🖼 Modifica ancora' : '🖼 Modifica'}</button></div>
      <p class="status" id="fxSt"></p>
    </div></div>`;
  fxWire();
}
function fxWire() {
  const on = (q, ev, fn) => { const e = $(q); if (e) e[ev] = fn; };
  $$('#fxBody [data-fm]').forEach(b => b.onclick = () => { FX.mode = b.dataset.fm; if (FX.mode === 'migliora' && FX_MODELS[FX.model].res) FX.res = '4k'; if (FX.mode === 'allarga' && FX.ratio === 'auto') FX.ratio = '16:9'; renderFoto(); });
  $$('#fxBody [data-fmo]').forEach(b => b.onclick = () => { FX.model = b.dataset.fmo; const M = FX_MODELS[FX.model]; if (M.res && !M.res.includes(FX.res)) FX.res = '2k'; renderFoto(); });
  $$('#fxBody [data-fres]').forEach(b => b.onclick = () => { FX.res = b.dataset.fres; renderFoto(); });
  $$('#fxBody [data-frat]').forEach(b => b.onclick = () => { FX.ratio = b.dataset.frat; renderFoto(); });
  $$('#fxBody [data-fn]').forEach(b => b.onclick = () => { FX.n = +b.dataset.fn; renderFoto(); });
  $$('#fxBody [data-fh]').forEach(b => b.onclick = () => { FX.cur = +b.dataset.fh; renderFoto(); });
  $$('#fxBody [data-frm]').forEach(b => b.onclick = () => { FX.refs.splice(+b.dataset.frm, 1); renderFoto(); });
  $$('#fxBody [data-fr]').forEach(b => b.onclick = () => { const e = S.elems.find(x => x.id === b.dataset.fr); if (e) fxSetBase({ id: e.id, img: e.img, key: e.key, name: e.name }); });
  on('#fxKeepFaces', 'onchange', () => { FX.keep = $('#fxKeepFaces').checked; });
  on('#fxInstr', 'oninput', () => { FX.instr = $('#fxInstr').value; });
  on('#fxCmp', 'oninput', () => { FX.cmp = +$('#fxCmp').value; $('.fx-stage').style.setProperty('--cmp', FX.cmp + '%'); });
  on('#fxGo', 'onclick', fxRun);
  on('#fxPickBtn', 'onclick', fxOpenPicker);
  on('#fxCont', 'onclick', () => { const s = fxShown(); FX.base = { ...s, label: undefined }; FX.hist = [{ ...s, label: 'Base' }]; FX.cur = 0; FX.instr = ''; imgDims(s.img).then(d => { FX.base.w = d && d.w; FX.base.h = d && d.h; }); renderFoto(); toast('Ora modifichi questa versione'); });
  on('#fxKeep', 'onclick', async () => {
    const s = fxShown(), e = S.elems.find(x => x.id === s.eid); if (!e) return;
    e.type = 'composizione'; await saveElem(e); toast('Salvata in Cast → 🖼 Composizioni'); openElemSheet(e.id);
  });
  on('#fxStart', 'onclick', async () => { const s = fxShown(); S.startImg = s.key && r2On() ? await libUrl(s.key) : s.img; showStart(); go('crea'); toast('Foto di partenza impostata: descrivi il movimento'); });
  const dl = $('#fxDl'); if (dl) { const s = fxShown(); if (s.key && r2On()) libUrl(s.key).then(u => { const a = $('#fxDl'); if (a) a.href = u; }).catch(() => { }); }
}
$('#fxFile').onchange = async e => {
  const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
  try {
    const list = []; for (const f of fs.slice(0, 14)) list.push(await fxFromFile(f));
    fxSetBase(list[0]); FX.refs = list.slice(1); renderFoto();
  } catch (err) { toast(err.message); }
};
$('#fxRefFile').onchange = async e => {
  const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
  try { for (const f of fs.slice(0, 13 - FX.refs.length)) FX.refs.push(await fxFromFile(f)); renderFoto(); } catch (err) { toast(err.message); }
};
$('#fxNew').onclick = () => { FX.base = null; FX.refs = []; FX.hist = []; FX.cur = -1; FX.instr = ''; renderFoto(); };

/* ---------- scegli dal Cast / dagli elementi / dall'archivio ---------- */
async function fxOpenPicker(asRef) {
  FX.pick = { tab: S.chars.length ? 'cast' : 'elem', asRef: asRef === true };
  renderFxPicker(); openM('mFxPick');
}
async function renderFxPicker() {
  const P = FX.pick; let items = [];
  if (P.tab === 'cast') S.chars.forEach(c => charPhotos(c).forEach(p => items.push({ id: c.id + '-' + p.id, img: p.img, key: p.key, name: `${c.name} · ${(KIND_LABEL && KIND_LABEL[p.kind]) || ''}` })));
  if (P.tab === 'elem') S.elems.forEach(e => items.push({ id: e.id, img: e.img, key: e.key, name: e.name }));
  if (P.tab === 'arch') {
    if (!r2On()) items = null;
    else { if (!ARCH.loaded) { $('#fpGrid').innerHTML = '<p class="muted">Leggo l\'archivio…</p>'; await archLoad(); } items = ARCH.items.filter(i => i.kind === 'image' && i.src === 'immagini/' || (i.kind === 'image' && i.src === 'libreria/')).slice(0, 120).map(i => ({ id: i.key, key: i.key, img: null, name: i.name })); await libUrls(items.map(i => i.key)); items.forEach(i => i.img = LIB.urls[i.key]); }
  }
  $('#fpTabs').innerHTML = [['cast', '👤 Cast'], ['elem', '🖼 Oggetti, gruppi, composizioni'], ['arch', '☁︎ Archivio R2']].map(([k, t]) => `<button class="chip ${P.tab === k ? 'on' : ''}" data-fpt="${k}">${t}</button>`).join('');
  $$('#fpTabs [data-fpt]').forEach(b => b.onclick = () => { FX.pick.tab = b.dataset.fpt; renderFxPicker(); });
  $('#fpGrid').innerHTML = items === null ? '<p class="muted">L\'archivio R2 non è attivo (⚙︎ → Archivio file).</p>' : items.length ? `<div class="cp-grid">${items.map((x, i) => `<button class="cp-pi" data-fpi="${i}"><img src="${x.img}" alt="" loading="lazy"><small>${esc(x.name)}</small></button>`).join('')}</div>` : '<p class="muted">Niente qui.</p>';
  $$('#fpGrid [data-fpi]').forEach(b => b.onclick = async () => {
    const x = items[+b.dataset.fpi];
    let img = x.img; if (!String(img).startsWith('data:')) { try { img = await urlToJpeg(img, 2048); } catch (e) { } }
    const it = { id: uid(), img, key: x.key || null, name: x.name };
    closeM($('#mFxPick'));
    if (FX.base && FX.pick.asRef) { FX.refs.push(it); renderFoto(); } else if (FX.base && confirm('Usarla come foto da modificare? (Annulla = aggiungila come riferimento)')) fxSetBase(it, true); else if (FX.base) { FX.refs.push(it); renderFoto(); } else fxSetBase(it);
  });
}
/* da altre schede: apri un'immagine nella scheda Foto */
function openInFoto(x) { go('foto'); fxSetBase({ id: uid(), img: x.img, key: x.key || null, name: x.name || 'foto' }); }

/* ---------- la modifica ---------- */
async function fxRun() {
  if (FX.busy || !FX.base) return;
  if (!key()) { toast('Collega prima RunPod'); return openSettings(); }
  const ta = $('#fxInstr'); if (ta) FX.instr = ta.value.trim();
  const mode = FX_MODES.find(m => m[0] === FX.mode), M = FX_MODELS[FX.model];
  if (mode[3] && FX.instr.length < 3) { toast('Scrivi cosa vuoi ottenere'); return $('#fxInstr').focus(); }
  if (FX.mode === 'unisci' && !FX.refs.length) return toast('Per unire servono almeno 2 foto: aggiungi un riferimento');
  if (FX.mode === 'unisci' && M.max < 2) return toast(`${M.name} usa una sola foto: per unire scegli Nano Banana Pro`);
  if (FX.mode === 'allarga' && FX.ratio === 'auto') return toast('Scegli il formato nuovo (es. 16:9)');
  FX.busy = true; renderFoto();
  const st = $('#fxSt');
  try {
    const en = FX.instr ? await toEnglishKeep(FX.instr) : '';
    const keepTxt = FX.keep && !['stile'].includes(FX.mode) ? ' Keep every person\'s face, identity, hair, body shape and proportions exactly the same as in the original.' : '';
    const refTxt = FX.refs.length && M.max > 1 ? ` Image 1 is the photo to edit; images 2-${Math.min(1 + FX.refs.length, M.max)} are references to take elements from as described.` : '';
    const prompt = (mode[4](en) + refTxt + keepTxt + ' Photorealistic unless a style is requested, correct anatomy, no added text unless requested, no watermark.').replace(/\s+/g, ' ').trim();
    const base = fxShown();  // si modifica la versione che stai guardando: le modifiche si sommano
    const urls = [await fxModelUrl(base)];
    if (M.max > 1) for (const r of FX.refs.slice(0, M.max - 1)) urls.push(await fxModelUrl(r));
    const one = async () => {
      if (M.nano) return await rpJob(M.ep, { prompt, images: urls, resolution: FX.res, aspect_ratio: fxRatio(M), output_format: 'jpeg', enable_safety_checker: true }, 400);
      if (FX.model === 'qwen') return await qwenEdit(prompt, urls[0]);
      if (FX.model === 'seed') return await rpJob(M.ep, { prompt, images: urls, size: fxSize(2048), enable_safety_checker: true });
      if (FX.model === 'kontext') return await rpJob(M.ep, { prompt, image: urls[0], size: fxSize(1024), output_format: 'jpeg', enable_safety_checker: true });
      return await rpJob(M.ep, { prompt, images: urls, aspect_ratio: FX.ratio === 'auto' ? 'match_input_image' : fxRatio(M), seed: -1 });
    };
    const outs = await Promise.allSettled(Array.from({ length: FX.n }, one));
    const ok = outs.filter(o => o.status === 'fulfilled').map(o => o.value);
    if (!ok.length) throw outs[0].reason;
    for (const url of ok) {
      const name = `${FX.base.name || 'foto'} · ${mode[1].replace(/^\S+\s/, '')}`;
      const s = await storeImage(url, 'modifica', name, 2048);
      const e = { id: uid(), type: 'modifica', name, desc: FX.instr, en, img: s.img, key: s.key, ai: true, created: Date.now(), comp: { model: M.name, prompt } };
      await saveElem(e);
      FX.hist.push({ id: e.id, eid: e.id, img: s.img, key: s.key, name, label: 'V' + FX.hist.length, model: `${M.name}${M.res ? ' ' + FX.res.toUpperCase() : ''}`, prompt: FX.instr || mode[1] });
    }
    FX.cur = FX.hist.length - 1; FX.cmp = 50;
    if (ok.length < FX.n) toast('Una versione non è riuscita: l\'altra è pronta', 6000); else toast('Modifica pronta ✓ Trascina il cursore per confrontare');
  } catch (err) { if (st) { st.className = 'status ko'; st.textContent = 'Non riuscita: ' + err.message; } toast('Modifica non riuscita: ' + err.message, 8000); }
  FX.busy = false; renderFoto();
}
renderFoto();
