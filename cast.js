/* Ciak si gira — CAST
   Scheda personaggio: più foto (volto, profilo, figura intera), foto principale, ritocco, voce (AI o registrata).
   Personaggi di fantasia: breve intervista → scheda fissa (aspetto in inglese per i modelli) → ritratto → voce. */
'use strict';

/* POSE: le 13 posizioni che descrivono davvero una persona. Più pose vere = personaggio sempre uguale nei video. */
const POSES = [
  ['v_front', 'Volto frontale', 'face', 'head-and-shoulders portrait looking straight into the camera, neutral relaxed expression'],
  ['v_34l', 'Volto 3/4 a sinistra', 'face', 'head-and-shoulders portrait, head turned about 45 degrees towards the left side of the image (three-quarter view)'],
  ['v_34r', 'Volto 3/4 a destra', 'face', 'head-and-shoulders portrait, head turned about 45 degrees towards the right side of the image (three-quarter view)'],
  ['v_profl', 'Profilo verso sinistra', 'face', 'head-and-shoulders exact side profile, the face pointing to the left side of the image (90 degrees)'],
  ['v_profr', 'Profilo verso destra', 'face', 'head-and-shoulders exact side profile, the face pointing to the right side of the image (90 degrees)'],
  ['v_expr', 'Sorriso', 'face', 'head-and-shoulders portrait looking at the camera with a natural open smile'],
  ['b_front', 'Figura intera davanti', 'body', 'full body from head to feet, standing, facing the camera, arms relaxed along the body'],
  ['b_back', 'Figura intera di spalle', 'body', 'full body from head to feet, standing, seen from behind (back view), arms relaxed'],
  ['b_left', 'Di lato verso sinistra', 'body', 'full body from head to feet, standing, side view with the body facing the left side of the image'],
  ['b_right', 'Di lato verso destra', 'body', 'full body from head to feet, standing, side view with the body facing the right side of the image'],
  ['b_sit', 'Seduto', 'body', 'full body sitting on a simple wooden chair, three-quarter view, hands resting on the thighs, feet on the floor'],
  ['b_bend', 'Piegato in avanti', 'body', 'full body bending forward at the waist to pick something up from the floor, side three-quarter view'],
  ['hands', 'Mani', 'body', 'close-up of both hands held in front of the body, backs of the hands visible, natural skin and nails']
];
const POSE = Object.fromEntries(POSES.map(p => [p[0], { label: p[1], group: p[2], en: p[3] }]));
const PHOTO_KINDS = [...POSES.map(p => [p[0], p[1]]), ['profilo', 'Profilo (lato?)'], ['altro', 'Altro']];
const KIND_LABEL = Object.fromEntries(PHOTO_KINDS);
const OLD_KIND = { volto: 'v_front', figura: 'b_front' };
function charPhotos(c) {
  if (!c.photos || !c.photos.length) c.photos = [{ id: uid(), img: c.img, kind: 'v_front' }];
  c.photos.forEach(p => { if (OLD_KIND[p.kind]) p.kind = OLD_KIND[p.kind]; if (!KIND_LABEL[p.kind]) p.kind = 'altro'; });
  return c.photos;
}
/* pose coperte: una foto vera vale più di una creata dall'AI */
function poseCover(c) {
  const ph = charPhotos(c), have = {};
  ph.forEach(p => { if (POSE[p.kind]) { const cur = have[p.kind]; if (!cur || (cur.ai && !p.ai)) have[p.kind] = p; } });
  const real = Object.values(have).filter(p => !p.ai).length;
  return { have, n: Object.keys(have).length, real, tot: POSES.length };
}
/* link di una foto del Cast per i modelli (copia in R2 se c'è) */
async function photoModelUrl(c, p) {
  if (p.key && r2On()) { try { return await libUrl(p.key); } catch (e) { } }
  return r2On() ? await toModelUrl(p.img, 'cast-' + c.id + '-' + p.id) : p.img;
}
/* le foto più adatte a una scena: prima la posa giusta (seduto, di spalle, di lato…), poi le altre; le vere prima delle AI */
function posePick(c, ctx = '', n = 3) {
  const t = String(ctx || '').toLowerCase();
  const close = /primo piano|primissimo|dettaglio|close|portrait|ritratto/.test(t);
  const wide = /campo|figura intera|totale|wide|full shot|full body|long shot|establishing|in piedi|walk|cammin/.test(t);
  let order = close ? ['v_front', 'v_34l', 'v_34r', 'v_expr', 'v_profl', 'v_profr', 'profilo', 'b_front']
    : wide ? ['b_front', 'v_front', 'b_left', 'b_right', 'b_back', 'v_34l', 'v_34r', 'b_sit']
      : ['v_front', 'b_front', 'v_34l', 'v_34r', 'b_left', 'b_right', 'v_profl', 'v_profr', 'profilo'];
  const lead = [];
  if (/sedut|sits|sitting|seated|divano|sofa|sedia|chair/.test(t)) lead.push('b_sit');
  if (/di spalle|from behind|back view|rear|si allontana|walks away|turns away/.test(t)) lead.push('b_back');
  if (/chin|piega|bend|crouch|kneel|inginocch|raccoglie|picks up/.test(t)) lead.push('b_bend');
  if (/profilo|profile|side view|di lato|sideways/.test(t)) lead.push('v_profl', 'v_profr', 'b_left', 'b_right');
  if (/sorrid|smil|ride|laugh/.test(t)) lead.push('v_expr');
  if (/mani|hands|hand |tiene|holds|scrive|writes/.test(t)) lead.push('hands');
  /* le pose "di situazione" (mani, seduto, di spalle, piegato, sorriso) solo se la scena le chiede */
  const situ = ['hands', 'b_sit', 'b_back', 'b_bend', 'v_expr'];
  order = [...new Set([...lead.slice(0, 2), ...order, ...POSES.map(p => p[0]).filter(k => !situ.includes(k)), 'profilo', 'altro'])].filter(k => !situ.includes(k) || lead.includes(k));
  const sorted = [...charPhotos(c)].filter(p => order.includes(p.kind)).sort((a, b) => (order.indexOf(a.kind) - order.indexOf(b.kind)) || ((a.ai ? 1 : 0) - (b.ai ? 1 : 0)));
  /* prima una foto per ogni posa diversa, poi eventuali doppioni */
  const seen = new Set(), first = [], rest = [];
  sorted.forEach(p => (seen.has(p.kind) ? rest : (seen.add(p.kind), first)).push(p));
  const out = [...first, ...rest].slice(0, n);
  return out.length ? out : charPhotos(c).slice(0, n);
}
async function saveChar(c) {
  charPhotos(c);
  c.img = c.photos[0].img;                       // la prima foto è la principale
  const sig = c.img.length + ':' + c.img.slice(-32);
  if (c.imgSig !== sig) { delete c.r2key; c.imgSig = sig; }
  await dbPut('chars', c);
  const i = S.chars.findIndex(x => x.id === c.id); if (i < 0) S.chars.push(c); else S.chars[i] = c;
  renderChars(); renderRefChars();
  if (window.regiaRefresh) regiaRefresh();
  if (window.syncCastToR2) setTimeout(syncCastToR2, 500);
}

/* aspetto in inglese da mettere nei prompt: descrizione letta dalle foto, oppure la scheda del personaggio di fantasia */
/* IDENTITÀ (volto e corpo: non cambiano mai) separata dal LOOK (capelli, barba, vestiti, accessori: possono cambiare) */
function charLookEn(c) { return (c && ((c.look && c.look.en) || c.look_en)) || ''; }
function charLooks(c) { return c.looks || (c.looks = []); }
function activeLook(c, lookId) { const id = lookId !== undefined ? lookId : c.lookId; return id ? charLooks(c).find(l => l.id === id) || null : null; }
function charStyleEn(c, lookId) { const L = activeLook(c, lookId); if (L) return L.en; const b = c.look || {}; return [b.hair_en, b.outfit_en].filter(Boolean).join('; '); }
function charPromptText(c, lookId) {
  if (!c) return '';
  const st = charStyleEn(c, lookId);
  return [charLookEn(c) || c.desc || '', c.height ? `about ${c.height} cm tall` : '', st ? 'current look: ' + st : ''].filter(Boolean).join(', ');
}
/* testo per i modelli quando c'è un look diverso dalle foto */
function lookLockText(c, lookId, n) {
  const L = activeLook(c, lookId); if (!L) return '';
  return ` ${c.name} now has a NEW LOOK${n ? ` shown in image ${n}` : ''}: ${L.en}. Take hair, facial hair and clothes ONLY from the new look; take face and body ONLY from the identity references, which must not change.`;
}
async function lookModelUrl(c, L) {
  if (L.key && r2On()) { try { return await libUrl(L.key); } catch (e) { } }
  return r2On() ? await toModelUrl(L.img, 'look-' + c.id + '-' + L.id) : L.img;
}

/* =================== scheda personaggio =================== */
const CS = { id: null };
function csChar() { return S.chars.find(x => x.id === CS.id); }
function openCharSheet(id) {
  const c = S.chars.find(x => x.id === id); if (!c) return;
  CS.id = id; charPhotos(c);
  $('#csTitle').textContent = c.name;
  $('#csName').value = c.name; $('#csDesc').value = c.desc || ''; $('#csHeight').value = c.height || '';
  renderCsMaster(); renderCsPhotos(); renderCsVoice(); renderCsLook(); renderCsLooks(); csTab('pose');
  openM('mCharSheet');
}
function renderCsPhotos() {
  const c = csChar(); if (!c) return;
  const ph = charPhotos(c), cov = poseCover(c);
  $('#csPoseN').textContent = `${cov.n}/${cov.tot}`;
  const pct = Math.round(cov.n / cov.tot * 100);
  $('#csPoseMeter').innerHTML = `<div class="pm-bar"><i style="width:${pct}%"></i></div><span><b>${cov.n}/${cov.tot}</b> pose · ${cov.real} vere${cov.n - cov.real ? ` · ${cov.n - cov.real} AI` : ''}${cov.n < 7 ? ' · <em>carica almeno volto frontale, 3/4, figura intera davanti, di lato e di spalle</em>' : ''}</span>`;
  const slot = k => {
    const p = cov.have[k], P = POSE[k];
    return p ? `<div class="pose ${p.ai ? 'ai' : ''} ${ph[0] === p ? 'main' : ''}"><div class="im"><img src="${p.img}" alt="" loading="lazy">${p.ai ? '<i class="tg">AI</i>' : ''}${ph[0] === p ? '<i class="st">⭐</i>' : ''}</div>
        <small>${P.label}</small><div class="ph-act">${ph[0] !== p ? `<button class="ic sm" data-main="${p.id}" title="Foto principale">⭐</button>` : ''}<button class="ic sm" data-ped="${p.id}" title="Ritocca">✏️</button><button class="ic sm" data-pdel="${p.id}" title="Togli">🗑</button></div></div>`
      : `<div class="pose is-empty"><button class="im" data-slot="${k}" title="Carica la foto"><span>📷</span></button><small>${P.label}</small>
        <div class="ph-act"><button class="ic sm" data-gen="${k}" title="Creala con l'AI (≈ 0,14 $)">✨</button></div></div>`;
  };
  const extra = ph.filter(p => !POSE[p.kind] || cov.have[p.kind] !== p);
  $('#csPoses').innerHTML = `<b class="pg">Volto</b><div class="pose-grid">${POSES.filter(p => p[2] === 'face').map(p => slot(p[0])).join('')}</div>
    <b class="pg">Corpo</b><div class="pose-grid">${POSES.filter(p => p[2] === 'body').map(p => slot(p[0])).join('')}</div>
    ${extra.length ? `<b class="pg">Altre foto</b><div class="pose-grid">${extra.map(p => `<div class="pose ${p.ai ? 'ai' : ''}"><div class="im"><img src="${p.img}" alt="" loading="lazy">${p.ai ? '<i class="tg">AI</i>' : ''}</div>
      <select data-kind="${p.id}" aria-label="Posa">${PHOTO_KINDS.map(([v, t]) => `<option value="${v}" ${p.kind === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="ph-act"><button class="ic sm" data-ped="${p.id}" title="Ritocca">✏️</button><button class="ic sm" data-pdel="${p.id}" title="Togli">🗑</button></div></div>`).join('')}</div>` : ''}`;
  const miss = POSES.filter(p => !cov.have[p[0]]).length;
  const b = $('#csPoseAI'); b.classList.toggle('hidden', !miss);
  b.textContent = `✨ Crea le ${miss} pose mancanti (≈ ${money(miss * 0.14)})`;
  $$('#csPoses [data-kind]').forEach(s => s.onchange = async () => { const p = ph.find(x => x.id === s.dataset.kind); p.kind = s.value; await saveChar(c); renderCsPhotos(); });
  $$('#csPoses [data-main]').forEach(btn => btn.onclick = async () => { const i = ph.findIndex(x => x.id === btn.dataset.main); const [p] = ph.splice(i, 1); ph.unshift(p); await saveChar(c); renderCsPhotos(); });
  $$('#csPoses [data-ped]').forEach(btn => btn.onclick = () => openPhotoEdit(c.id, btn.dataset.ped));
  $$('#csPoses [data-pdel]').forEach(btn => btn.onclick = async () => {
    if (ph.length < 2) return toast('Serve almeno una foto');
    if (!confirm('Togliere questa foto?')) return; c.photos = ph.filter(x => x.id !== btn.dataset.pdel); await saveChar(c); renderCsPhotos();
  });
  $$('#csPoses [data-slot]').forEach(btn => btn.onclick = () => { CS.slot = btn.dataset.slot; $('#csSlotFile').click(); });
  $$('#csPoses [data-gen]').forEach(btn => btn.onclick = () => genPoses(c, [btn.dataset.gen]));
}
/* schede interne della scheda personaggio */
function csTab(t) {
  $$('#csTabs [data-cst]').forEach(b => b.classList.toggle('active', b.dataset.cst === t));
  $$('#mCharSheet .cs-pane').forEach(s => s.classList.toggle('hidden', s.dataset.pane !== t));
}
$$('#csTabs [data-cst]').forEach(b => b.onclick = () => csTab(b.dataset.cst));
$('#csHeight').onchange = async () => { const c = csChar(); if (!c) return; const v = Math.round(+$('#csHeight').value || 0); c.height = v >= 50 && v <= 230 ? v : null; $('#csHeight').value = c.height || ''; await saveChar(c); };
$('#csSlotFile').onchange = async e => {
  const c = csChar(), f = e.target.files[0]; e.target.value = ''; if (!c || !f || !CS.slot) return;
  try { charPhotos(c).push({ id: uid(), img: await fileToJpeg(f, 1600), kind: CS.slot }); await saveChar(c); renderCsPhotos(); } catch (err) { toast(err.message); }
};
$('#csName').onchange = async () => { const c = csChar(); const v = $('#csName').value.trim(); if (!c || !v) return; c.name = v; $('#csTitle').textContent = v; await saveChar(c); };
$('#csDesc').onchange = async () => { const c = csChar(); if (!c) return; c.desc = $('#csDesc').value.trim(); await saveChar(c); };
$('#csFile').onchange = async e => {
  const c = csChar(); const fs = [...e.target.files]; e.target.value = ''; if (!c || !fs.length) return;
  const ph = charPhotos(c), added = [];
  for (const f of fs.slice(0, 20)) {
    try { const p = { id: uid(), img: await fileToJpeg(f, 1600), kind: 'altro' }; ph.push(p); added.push(p); } catch (err) { toast(err.message); }
  }
  await saveChar(c); renderCsPhotos();
  if (!added.length) return;
  if (!key()) return toast('Foto aggiunte: scegli la posa sotto ognuna');
  await recognizePoses(c, added);
};
/* Kimi guarda le foto appena caricate e dice che posa è ognuna (≈ 0,01 $) */
async function recognizePoses(c, list) {
  const st = $('#csPoseSt'); st.className = 'status'; st.textContent = `🔍 Riconosco la posa di ${list.length} foto…`;
  try {
    const urls = []; for (const p of list) urls.push(await fileToJpeg(await (await fetch(p.img)).blob(), 640));
    const kinds = POSES.map(p => `${p[0]} = ${p[3]}`).join('\n');
    const txt = await visionChat(`You classify reference photos of ONE person by pose. Allowed kinds:\n${kinds}\nprofilo = side profile when you cannot tell the direction\naltro = anything else (other people in frame, unclear, cropped).\nLeft/right always refer to the IMAGE as seen by the viewer. Reply ONLY with JSON: {"poses":[{"i":1,"kind":"v_front","ok":true}]} where "ok" is false if the photo shows more than one person or the face is hidden.`, `${list.length} photos follow, numbered from 1 in order.`, urls, 1500);
    const j = parseJSON(txt), out = (j && j.poses) || [];
    let n = 0, warn = 0;
    out.forEach(r => { const p = list[(+r.i || 0) - 1]; if (p && KIND_LABEL[r.kind]) { p.kind = r.kind; n++; } if (p && r.ok === false) { p.warn = true; warn++; } });
    await saveChar(c); renderCsPhotos();
    st.className = 'status ok'; st.textContent = `Pose riconosciute: ${n}/${list.length}.${warn ? ` ${warn} foto con altre persone o volto coperto: meglio ritoccarle o toglierle.` : ''} Controlla e correggi se serve.`;
  } catch (err) { st.className = 'status ko'; st.textContent = 'Riconoscimento non riuscito (' + err.message.slice(0, 80) + '): scegli tu la posa sotto le foto in "Altre foto".'; }
}
/* pose mancanti create con Nano Banana Pro dalle foto VERE: stesso volto e corpo */
async function genPoses(c, kinds) {
  if (!key()) { toast('Collega prima RunPod'); return openSettings(); }
  let real = charPhotos(c).filter(p => !p.ai);
  if (!real.length) real = charPhotos(c);  // personaggio di fantasia: si parte dal ritratto AI
  const st = $('#csPoseSt'), b = $('#csPoseAI'); b.disabled = true;
  try {
    const refs = posePick({ photos: real }, '', 6);
    const imgs = []; for (const p of refs) imgs.push(await photoModelUrl(c, p));
    const id = [charLookEn(c), c.height ? `about ${c.height} cm tall` : ''].filter(Boolean).join(', ');
    let k = 0;
    for (const kind of kinds) {
      st.className = 'status'; st.textContent = `✨ Creo "${POSE[kind].label}" (${++k}/${kinds.length})…`;
      const body = POSE[kind].group === 'body';
      const url = await rpJob('nano-banana-pro-edit', {
        prompt: `Photograph of the SAME single person shown in all the reference images: ${POSE[kind].en}. IDENTITY LOCK: exactly the same face, facial features, eyes, nose, mouth, skin, age, hair and facial hair, and exactly the same body: height, build, proportions, shoulders, hands. Same clothing as in the reference photos. ${id ? 'The person: ' + id + '. ' : ''}Plain light-grey studio background, soft even light, photorealistic, natural skin texture, correct anatomy, only one person, no text.`,
        images: imgs, resolution: body ? '2k' : '1k', aspect_ratio: body ? '2:3' : '4:5', output_format: 'jpeg'
      });
      const s = await storeImage(url, 'vista', c.name + '-' + kind, 1600);
      charPhotos(c).push({ id: uid(), img: s.img, key: s.key, kind, ai: true });
      await saveChar(c); renderCsPhotos();
    }
    st.className = 'status ok'; st.textContent = 'Pose create ✓ Guardale bene: se una non somiglia, ritoccala o toglila.';
  } catch (e) { st.className = 'status ko'; st.textContent = 'Non riuscito: ' + e.message; }
  b.disabled = false; renderCsPhotos();
}
$('#csPoseAI').onclick = () => {
  const c = csChar(); if (!c) return;
  const miss = POSES.filter(p => !poseCover(c).have[p[0]]).map(p => p[0]);
  if (!miss.length) return;
  if (!confirm(`Creare ${miss.length} pose con l'AI (≈ ${money(miss.length * 0.14)})? Una foto vera resta sempre più fedele: se puoi, scattale.`)) return;
  genPoses(c, miss);
};
$('#csDel').onclick = async () => {
  const c = csChar(); if (!c || !confirm(`Eliminare ${c.name} dal Cast?`)) return;
  await dbDel('chars', c.id); S.chars = S.chars.filter(x => x.id !== c.id); S.selChars.delete(c.id);
  renderChars(); renderRefChars(); closeM($('#mCharSheet'));
};

/* vista "figura intera" per i personaggi di fantasia (dal ritratto) */
async function createViews(c, kinds) {
  await genPoses(c, kinds.map(k => k === 'figura' ? 'b_front' : k === 'profilo' ? 'v_34l' : k));
}

/* voce del personaggio */
function renderCsVoice() {
  const c = csChar(); if (!c) return;
  $('#csVoice').innerHTML = `<option value="">Automatica (scelta dal Regista)</option>` + voiceOptions(c.voiceId || '');
  const note = $('#csVoiceNote');
  if (c.voiceId && c.voiceId.startsWith('clone:')) note.textContent = voceId() ? 'Voce registrata: il Regista la userà per le sue battute.' : 'Voce registrata. Per usarla collega l\'endpoint "voce clonata" in ⚙︎ Impostazioni.';
  else note.textContent = 'Puoi registrare la sua voce mentre legge un breve testo (10–20 secondi): le sue battute avranno quella voce. Registra solo voci di chi ti ha dato il consenso.';
}
$('#csVoice').onchange = async () => { const c = csChar(); if (!c) return; c.voiceId = $('#csVoice').value || null; await saveChar(c); renderCsVoice(); };
$('#csVoiceTest').onclick = async () => {
  const c = csChar(); if (!c) return;
  const vid = c.voiceId || autoVoice(c, 0);
  const b = $('#csVoiceTest'); b.disabled = true; b.textContent = '🔊 …';
  try { const v = await ttsVoice(vid, `Ciao, sono ${c.name}. Questa è la mia voce.`, 'neutral', 'prova-' + safeFile(c.name)); new Audio(v.url).play().catch(() => { }); }
  catch (e) { toast('Voce non riuscita: ' + e.message, 6000); }
  b.disabled = false; b.textContent = '🔊 Prova';
};
$('#csVoiceRec').onclick = () => {
  const c = csChar(); if (!c) return;
  openVoceNew({ name: c.name, onSaved: async pid => { c.voiceId = 'clone:' + pid; await saveChar(c); renderCsVoice(); toast(`La voce di ${c.name} è pronta ✓`); } });
};

/* =================== personaggio di fantasia: intervista =================== */
const CA = { step: 1, name: '', idea: '', context: '', questions: [], answers: {}, sheet: null, img: null, onSaved: null, views: false };
function openCharAI(opts = {}) {
  Object.assign(CA, { step: 1, name: opts.name || '', idea: opts.idea || '', context: opts.context || '', questions: [], answers: {}, sheet: null, img: null, onSaved: opts.onSaved || null, views: false });
  renderCharAI(); openM('mCharAI');
}
$('#charFantasy').onclick = () => { const n = $('#charName').value.trim(), d = $('#charDesc').value.trim(); closeM($('#mChar')); openCharAI({ name: n, idea: d }); };
function caSteps() {
  return `<ol class="ca-steps">${['Idea', 'Domande', 'Personaggio'].map((t, i) => `<li class="${CA.step === i + 1 ? 'on' : CA.step > i + 1 ? 'done' : ''}"><b>${CA.step > i + 1 ? '✓' : i + 1}</b>${t}</li>`).join('')}</ol>`;
}
function renderCharAI() {
  const box = $('#caBody');
  if (CA.step === 1) {
    box.innerHTML = `${caSteps()}
      <label>Nome<input id="caName" type="text" value="${esc(CA.name)}" placeholder="Es. Nonna Peppa"></label>
      <label>Chi è? Scrivilo come ti viene<textarea id="caIdea" rows="3" placeholder="Es. una vecchia pescatrice sarda burbera ma dal cuore d'oro">${esc(CA.idea)}</textarea></label>
      <button class="btn primary big" id="caAsk">💬 Fammi le domande <small>≈ 0,01 $</small></button>`;
    $('#caAsk').onclick = caAsk;
  } else if (CA.step === 2) {
    box.innerHTML = `${caSteps()}<p class="muted small">Tocca una risposta o scrivi la tua. Le domande lasciate vuote le decido io.</p>
      ${CA.questions.map((q, i) => `<div class="ca-q"><b>${esc(q.q)}</b>
        <div class="chipset">${(q.options || []).map(o => `<button class="chip ${CA.answers[i] === o ? 'on' : ''}" data-qa="${i}">${esc(o)}</button>`).join('')}</div>
        <input type="text" data-qt="${i}" placeholder="oppure scrivi…" value="${esc(q.options && q.options.includes(CA.answers[i]) ? '' : (CA.answers[i] || ''))}"></div>`).join('')}
      <div class="actions"><button class="btn" id="caBack">← Idea</button><button class="btn primary" id="caMake">✨ Crea il personaggio <small>≈ 0,03 $</small></button></div>`;
    $$('#caBody [data-qa]').forEach(b => b.onclick = () => { const i = +b.dataset.qa; CA.answers[i] = CA.answers[i] === b.textContent ? '' : b.textContent; renderCharAI(); });
    $$('#caBody [data-qt]').forEach(t => t.oninput = () => { CA.answers[+t.dataset.qt] = t.value; $$(`#caBody [data-qa="${t.dataset.qt}"]`).forEach(b => b.classList.remove('on')); });
    $('#caBack').onclick = () => { CA.step = 1; renderCharAI(); };
    $('#caMake').onclick = caMake;
  } else {
    const s = CA.sheet || {};
    const vlabel = (VOICES.find(v => v[0] === s.voice) || [0, 'automatica'])[1];
    box.innerHTML = `${caSteps()}
      <div class="ca-res">
        <div class="ca-img">${CA.img ? `<img src="${CA.img}" alt="">` : '<span>RunPod disegna…</span>'}</div>
        <div class="ca-info"><b class="chalk">${esc(s.name || CA.name)}</b><p>${esc(s.desc || '')}</p>
          <details class="adv"><summary>Aspetto fisso (per i modelli video)</summary><p class="muted small">${esc(s.look_en || '')}</p></details>
          <p class="muted small">🗣 Voce: ${esc(vlabel)} — puoi cambiarla o registrarla dopo, nella sua scheda.</p></div>
      </div>
      <label class="check"><input type="checkbox" id="caViews" ${CA.views ? 'checked' : ''}> Crea anche profilo e figura intera, con lo stesso volto (≈ 0,06 $)</label>
      <div class="actions">
        <button class="btn" id="caRedo" ${CA.img ? '' : 'disabled'}>↻ Altro volto (≈ 0,02 $)</button>
        <button class="btn" id="caBack2">← Cambia le risposte</button>
        <button class="btn primary" id="caSave" ${CA.img ? '' : 'disabled'}>✓ Salva nel Cast</button>
      </div>`;
    $('#caViews').onchange = () => { CA.views = $('#caViews').checked; };
    $('#caRedo').onclick = caPortrait;
    $('#caBack2').onclick = () => { CA.step = 2; renderCharAI(); };
    $('#caSave').onclick = caSave;
  }
}
async function caAsk() {
  CA.name = $('#caName').value.trim(); CA.idea = $('#caIdea').value.trim();
  if (!CA.idea) { toast('Scrivi almeno due parole su chi è'); return $('#caIdea').focus(); }
  if (!key()) return toast('Collega prima RunPod');
  const b = $('#caAsk'); b.disabled = true; b.textContent = '💬 Penso alle domande…';
  try {
    const r = await llmJSON(
      'You are a casting director and character designer for photorealistic AI films. Ask the user, in Italian, the 5-7 most useful questions to define a FIXED visual look and a voice for this character: apparent age, build and height, face and distinctive features, hair, skin and complexion, typical outfit and colours, temperament and voice. Skip anything already clear from the description. Each question has 3-5 short suggested answers (max 4 words each). Reply ONLY with JSON {"questions":[{"q":"","options":["",""]}]}.',
      `Character name: ${CA.name || '(not decided)'}\nDescription: ${CA.idea}${CA.context ? '\nStory context: ' + CA.context.slice(0, 1200) : ''}`, 1200);
    CA.questions = (r.questions || []).filter(q => q && q.q).slice(0, 8);
    if (!CA.questions.length) throw new Error('nessuna domanda ricevuta');
    CA.answers = {}; CA.step = 2; renderCharAI();
  } catch (e) { toast('Non riuscito: ' + e.message, 7000); b.disabled = false; b.textContent = '💬 Fammi le domande'; }
}
async function caMake() {
  const b = $('#caMake'); b.disabled = true; b.textContent = '✨ Creo…';
  try {
    const qa = CA.questions.map((q, i) => `- ${q.q} → ${(CA.answers[i] || '').trim() || '(decide you, coherent with the rest)'}`).join('\n');
    const s = await llmJSON(
      `You design a character for photorealistic AI video. Build a FIXED character sheet. look_en must be a precise English description (45-80 words) usable in every prompt: apparent age, build, face shape and features, eyes, hair (colour, length, style), skin and complexion, distinctive marks, one typical outfit with colours. No celebrities. Choose the best voice id from this list: ${VOICES.map(v => v[0] + ' (' + v[1] + ')').join(', ')}. Reply ONLY with JSON {"name":"","desc":"Italian, max 15 words","look_en":"","gender":"m|f","age":40,"voice":"id"}.`,
      `Name: ${CA.name || '(invent a fitting Italian name)'}\nDescription: ${CA.idea}\nAnswers:\n${qa}${CA.context ? '\nStory context: ' + CA.context.slice(0, 1200) : ''}`, 1200);
    if (!s.look_en) throw new Error('scheda incompleta');
    CA.sheet = s; CA.name = s.name || CA.name; CA.img = null; CA.step = 3; renderCharAI();
    await caPortrait();
  } catch (e) { toast('Non riuscito: ' + e.message, 7000); if ($('#caMake')) { $('#caMake').disabled = false; $('#caMake').textContent = '✨ Crea il personaggio'; } }
}
async function caPortrait() {
  const b = $('#caRedo'); if (b) { b.disabled = true; b.textContent = '↻ Disegno…'; }
  try { CA.img = await aiPortrait(CA.sheet.name || CA.name, CA.sheet.look_en); }
  catch (e) { toast('Ritratto non riuscito: ' + e.message, 7000); }
  renderCharAI();
}
async function caSave() {
  const s = CA.sheet || {}; if (!CA.img) return;
  const b = $('#caSave'); b.disabled = true; b.textContent = 'Salvo…';
  const c = { id: uid(), name: s.name || CA.name || 'Personaggio', desc: s.desc || CA.idea, img: CA.img, created: Date.now(), ai: true,
    look_en: s.look_en, gender: s.gender, age: s.age, voiceId: VOICES.some(v => v[0] === s.voice) ? 'mm:' + s.voice : null,
    photos: [{ id: uid(), img: CA.img, kind: 'v_front', ai: true }] };
  await saveChar(c);
  if (CA.views) { b.textContent = 'Creo le viste…'; try { await createViews(c, ['profilo', 'figura']); } catch (e) { toast('Viste non riuscite: ' + e.message, 6000); } }
  closeM($('#mCharAI')); toast(`${c.name} è nel Cast ✓`);
  if (CA.onSaved) await CA.onSaved(c);
}

/* =================== MASTER del personaggio: tavola di riferimento bloccata =================== */
const MASTER_PROMPT = 'Identity reference sheet (character turnaround) of the SAME single person shown in all the reference photos, photographed in a studio on a plain light-grey background. Top row, three head-and-shoulders portraits: front view, three-quarter view, exact side profile. Bottom row, three full-body views from head to feet, standing with arms relaxed: front, side, back. IDENTITY LOCK: exactly the same face, facial features, eyes, nose, mouth, ears, skin, age, and exactly the same body: height, build, proportions, shoulders, hands, in every view. Same hair, facial hair and everyday outfit as in the reference photos. Soft even light, photorealistic, natural skin texture, correct anatomy, no text, no labels, no other people.';
function renderCsMaster() {
  const c = csChar(); if (!c) return;
  const box = $('#csMaster'), m = c.master, d = c.masterDraft;
  if (m) {
    box.innerHTML = `<div class="ms-img"><img src="${m.img}" alt=""><i class="lock">🔒 bloccato</i></div>
      ${m.traits ? `<p class="small">Tratti fissi: <b>${esc(m.traits)}</b></p>` : ''}
      <p class="muted small">Usato come primo riferimento in ogni fotogramma del Regista. Le foto qui sotto non lo cambiano.</p>
      <button class="linkbtn" id="msRedo">Rifai il master</button>`;
    $('#msRedo').onclick = () => { if (confirm(`Rifare il master di ${c.name}? I fotogrammi già fatti con lui andranno rifatti.`)) { c.master = null; c.masterDraft = null; saveChar(c); renderCsMaster(); } };
    return;
  }
  box.innerHTML = `${d ? `<div class="ms-img"><img src="${d.img}" alt=""><i class="lock off">da approvare</i></div>` : ''}
    <label>Tratti che non devono mai cambiare (facoltativo)<input id="msTraits" type="text" value="${esc(c.traitsIt || '')}" placeholder="Es. capelli neri lisci corti, occhi castani, nessun occhiale"></label>
    <div class="actions">
      <button class="btn ${d ? '' : 'primary'}" id="msMake">${d ? '↻ Rifai (≈ 0,14 $)' : c.masterPending ? '⬇ Scarica il master già creato (gratis)' : '🎨 Crea il master da tutte le pose (≈ 0,14 $)'}</button>
      ${d ? '<button class="btn primary" id="msLock">🔒 Blocca come master</button>' : ''}
    </div>
    <p class="muted small" id="msStatus">${poseCover(c).real < 5 ? `Hai ${poseCover(c).real} pose vere: per un master fedele carica prima almeno volto frontale, 3/4, figura intera davanti, di lato e di spalle (scheda 📐 Pose).` : 'Usa fino a 10 pose vere (Nano Banana Pro, il modello più fedele).'}</p>`;
  $('#msTraits').onchange = async () => { c.traitsIt = $('#msTraits').value.trim(); await saveChar(c); };
  $('#msMake').onclick = async () => {
    if (!key()) return toast('Collega prima RunPod');
    c.traitsIt = $('#msTraits').value.trim();
    const b = $('#msMake'); b.disabled = true; b.textContent = '🎨 RunPod crea il master…';
    try {
      const order = ['v_front', 'v_34l', 'v_34r', 'v_profl', 'v_profr', 'b_front', 'b_left', 'b_right', 'b_back', 'b_sit', 'v_expr', 'b_bend', 'hands', 'profilo', 'altro'];
      const ph = [...charPhotos(c)].sort((a, b2) => ((a.ai ? 1 : 0) - (b2.ai ? 1 : 0)) || (order.indexOf(a.kind) - order.indexOf(b2.kind))).slice(0, 10);
      const imgs = []; for (const p of ph) imgs.push(await photoModelUrl(c, p));
      const traits = c.traitsIt ? await toEnglish(c.traitsIt) : '';
      // se un master è già stato creato ma non scaricato, si riprova solo a scaricarlo (gratis)
      let url = !c.masterDraft && c.masterPending && Date.now() - c.masterPending.t < 6 * 864e5 ? c.masterPending.url : null;
      if (url) b.textContent = '⬇ Scarico il master già creato…';
      else {
        const idTxt = [charLookEn(c), c.height ? `about ${c.height} cm tall` : ''].filter(Boolean).join(', ');
        url = await rpJob('nano-banana-pro-edit', { prompt: MASTER_PROMPT + (idTxt ? ' The person: ' + idTxt + '.' : '') + (traits ? ' These traits must be exactly respected: ' + traits + '.' : ''), images: imgs, resolution: '2k', aspect_ratio: '16:9', output_format: 'jpeg' });
        c.masterPending = { url, t: Date.now() }; await saveChar(c);
      }
      const s = await storeImage(url, 'master', c.name, 1664);
      c.masterDraft = { img: s.img, key: s.key, traits_en: traits, traits: c.traitsIt || '' };
      c.masterPending = null;
      await saveChar(c);
    } catch (e) { toast('Master non riuscito: ' + e.message, 7000); }
    renderCsMaster();
  };
  const lk = $('#msLock'); if (lk) lk.onclick = async () => {
    c.master = { ...c.masterDraft, t: Date.now() }; c.masterDraft = null;
    await saveChar(c); renderCsMaster(); renderChars();
    toast(`Master di ${c.name} bloccato 🔒 Da ora è il riferimento in ogni scena`);
  };
}

/* =================== 🧬 ASPETTO DALLE FOTO =================== 
   Kimi K2.6 su RunPod (modello che vede le immagini) guarda le foto reali del personaggio e scrive
   una descrizione italiana (da leggere e correggere) e una inglese per i prompt. Circa 0,01–0,02 $. */
const VISION_EP = 'moonshot-kimi', VISION_MODEL = 'kimi-k2.6';
const LOOK_SYS = `You are a casting director and portrait photographer. You describe a REAL person from reference photos so that an image/video AI can recreate exactly the same person. All photos show the same person.
Describe ONLY what is visible and stable across the photos, with concrete, precise details: shapes, proportions, colours with nuances (e.g. "salt-and-pepper, about 40% grey"). Never mention ethnicity, race, nationality, religion, health, weight judgements or attractiveness: describe skin tone and complexion instead. Give the apparent age; if the user's note states an age, use it. If photos disagree (beard, glasses, hair length) say what is most frequent and mention the variant.
Reply ONLY with JSON:
{"genere":"uomo|donna","eta":40,
"it":"Italian, one line per label, exactly these labels: Volto: (forma, fronte, zigomi, mascella, mento, orecchie)\\nOcchi e sopracciglia: \\nNaso e bocca: \\nPelle: (carnagione, rughe, nei, segni)\\nFisico: (altezza apparente, corporatura, spalle, braccia, mani, gambe, postura)\\nSegni particolari: (cicatrici, tatuaggi visibili; 'nessuno' se non ce ne sono)\\n— Look attuale —\\nCapelli: (colore e quanto grigio, lunghezza, consistenza, taglio, attaccatura)\\nBarba: \\nOcchiali e accessori: \\nAbiti nelle foto: ",
"en":"English, 70-110 words, comma-separated concrete visual traits of the IDENTITY only, for prompts: gender and apparent age first, then face shape, forehead, cheekbones, jaw and chin, ears, eyes (colour, shape), eyebrows, nose, lips, skin tone and texture, wrinkles and marks, body (height impression, build, shoulders, arms, hands, legs, posture). NO hair, NO facial hair, NO glasses, NO clothing, no name.",
"en_hair":"English, 15-35 words: hair (colour incl. amount of grey, length, texture, style, hairline) and facial hair",
"en_outfit":"English, 10-25 words: glasses/accessories and the clothing seen in the photos"}`;
function lookPhotos(c) {
  const real = charPhotos(c).filter(p => !p.ai);
  const pick = posePick({ photos: real.length ? real : charPhotos(c) }, '', 6).map(p => ({ img: p.img, key: p.key, id: p.id, kind: p.kind }));
  if (pick.length < 2 && c.master) pick.push({ img: c.master.img, key: c.master.key, id: 'master', kind: 'master' });
  return pick;
}
/* Kimi accetta solo immagini dentro la richiesta (base64), non link: le mando in jpeg da 1024 px */
async function lookImgUrl(c, p) {
  const s = String(p.img || '');
  if (s.startsWith('data:')) return await fileToJpeg(await (await fetch(s)).blob(), 1024);
  if (p.key && r2On()) { try { return await urlToJpeg(await libUrl(p.key), 1024); } catch (e) { } }
  return await urlToJpeg(s, 1024);
}
async function visionChat(system, text, urls, maxTokens = 4000) {
  const content = [{ type: 'text', text }, ...urls.map(url => ({ type: 'image_url', image_url: { url } }))];
  const messages = [{ role: 'system', content: system }, { role: 'user', content }];
  const tries = [
    () => rp(`/${VISION_EP}/openai/v1/chat/completions`, { method: 'POST', retry: 1, body: JSON.stringify({ model: VISION_MODEL, messages, max_tokens: maxTokens, temperature: 0.6, chat_template_kwargs: { thinking: false } }) }),
    () => rp(`/${VISION_EP}/openai/v1/chat/completions`, { method: 'POST', retry: 1, body: JSON.stringify({ model: VISION_MODEL, messages, max_tokens: maxTokens, temperature: 0.6 }) }),
    async () => {
      let r = await rp(`/${VISION_EP}/runsync`, { method: 'POST', retry: 1, body: JSON.stringify({ input: { model: VISION_MODEL, messages, sampling_params: { max_tokens: maxTokens, temperature: 0.6 } } }) });
      for (let n = 0; r && r.id && !['COMPLETED', ...BAD].includes(r.status) && n < 60; n++) { await wait(3000); r = await rp(`/${VISION_EP}/status/${r.id}`); }
      if (r && BAD.includes(r.status)) throw new Error(r.error || r.status);
      return r && r.output !== undefined ? (Array.isArray(r.output) ? r.output[0] : r.output) : r;
    }
  ];
  let last;
  for (const t of tries) {
    try {
      const r = await t();
      const ch = r && r.choices && r.choices[0];
      const txt = (ch && ((ch.message && ch.message.content) || ch.text)) || deepText(r);
      const u = r && r.usage;
      addSpend(u ? ((u.prompt_tokens || u.input || 0) * 0.95 + (u.completion_tokens || u.output || 0) * 4) / 1e6 : 0.02);
      if (txt && String(txt).trim()) return cleanLLM(txt);
      last = new Error('risposta vuota');
    } catch (e) { last = e; if (/non valida|401|image|immagin/i.test(e.message)) break; }
  }
  throw last || new Error('nessuna risposta');
}
function renderCsLook() {
  const c = csChar(); if (!c) return;
  const L = c.look || {};
  $('#csLook').value = L.it || '';
  $('#csLookAI').textContent = L.it ? '↻ Rifai dalle foto (≈ 0,02 $)' : '🔍 Descrivi dalle foto (≈ 0,02 $)';
  const en = charPromptText(c);
  $('#csLookEnBox').classList.toggle('hidden', !charLookEn(c)); $('#csLookEn').textContent = en;
  const st = $('#csLookSt');
  st.className = 'status' + (L.it ? ' ok' : '');
  st.textContent = L.it ? `Scritta ${L.edited ? 'e corretta da te' : 'dalle foto'} il ${new Date(L.t).toLocaleDateString('it-IT')}${L.n ? ` (${L.n} foto)` : ''}${charPhotos(c).length !== (L.n || 0) && !L.edited ? ' · hai cambiato le foto: puoi rifarla' : ''}.${!L.edited && L.v !== 2 ? ' Rifalla una volta: ora capelli e vestiti vengono tenuti separati dal volto e dal corpo.' : ''}`
    : c.look_en ? 'Personaggio di fantasia: per i prompt uso la sua scheda (vedi sotto).' : 'Ancora nessuna descrizione: nel prompt finirebbe solo "' + (c.desc || c.name) + '".';
}
$('#csLookAI').onclick = async () => {
  const c = csChar(); if (!c) return;
  if (!key()) { toast('Collega prima RunPod'); return openSettings(); }
  if (c.look && c.look.edited && !confirm('Hai corretto tu la descrizione. Rifarla dalle foto la sostituisce. Continuare?')) return;
  const b = $('#csLookAI'), st = $('#csLookSt'); b.disabled = true; b.textContent = '🔍 Guardo le foto…'; st.className = 'status'; st.textContent = 'Kimi K2.6 su RunPod sta studiando le foto (di solito 20–60 secondi)…';
  try {
    const ph = lookPhotos(c);
    const urls = []; for (const p of ph) urls.push(await lookImgUrl(c, p));
    const txt = await visionChat(LOOK_SYS, `Person: ${c.name}. User's note: ${c.desc || '(none)'}. ${ph.length} photo(s) follow, kinds: ${ph.map(p => p.kind).join(', ')}.`, urls);
    const j = parseJSON(txt);
    if (!j || !j.it || !j.en) throw new Error('il modello non ha descritto le foto (risposta: ' + String(txt).slice(0, 80) + '…)');
    c.look = { it: String(j.it).replace(/\\n/g, '\n').trim(), en: String(j.en).trim(), hair_en: j.en_hair || '', outfit_en: j.en_outfit || '', gender: j.genere || '', age: j.eta || null, t: Date.now(), n: charPhotos(c).length, edited: false, v: 2 };
    if (!c.desc && (j.genere || j.eta)) c.desc = [j.genere, j.eta ? j.eta + ' anni' : ''].filter(Boolean).join(' ');
    await saveChar(c); $('#csDesc').value = c.desc || '';
    toast('Aspetto descritto ✓ Controllalo e correggi se serve');
  } catch (e) {
    st.className = 'status ko';
    const msg = (String(e.message).match(/"message":"([^"]{1,160})/) || [])[1] || String(e.message).split(' traceback')[0].slice(0, 200);
    st.textContent = 'Non riuscito: ' + msg + '. Puoi scrivere tu l\'aspetto nel riquadro: lo traduco io per i modelli.';
    b.disabled = false; b.textContent = '🔍 Riprova (≈ 0,02 $)'; return;
  }
  b.disabled = false; renderCsLook();
};
$('#csLook').onchange = async () => {
  const c = csChar(); if (!c) return;
  const it = $('#csLook').value.trim();
  if (!it) { delete c.look; await saveChar(c); return renderCsLook(); }
  c.look = { ...(c.look || {}), it, edited: true, t: Date.now() };
  await saveChar(c);
  const st = $('#csLookSt'); st.className = 'status'; st.textContent = 'Preparo il testo inglese per i prompt…';
  try {
    const j = await llmJSON('You convert an Italian physical description of a real person into English for image/video prompts. Reply ONLY with JSON {"en":"70-110 words, comma-separated concrete traits of the IDENTITY only (gender and apparent age first, face, eyes, eyebrows, nose, lips, skin, body); no hair, no facial hair, no glasses, no clothing, no name","en_hair":"hair and facial hair, 15-35 words","en_outfit":"glasses, accessories and clothing, 10-25 words"}', it, 900);
    c.look.en = String(j.en || '').trim(); c.look.hair_en = j.en_hair || ''; c.look.outfit_en = j.en_outfit || '';
    if (c.look.en.length < 20) throw new Error('traduzione non valida');
  } catch (e) { c.look.en = it.replace(/\n/g, ', '); }
  await saveChar(c); renderCsLook();
};

/* =================== 👔 LOOK: cambiano capelli e vestiti, MAI volto e corpo =================== */
const LOOK_PROMPT = 'Look reference of the SAME single person shown in the reference images, on a plain light-grey studio background. Two views side by side: left, full body from head to feet, standing, front view, arms relaxed; right, head-and-shoulders portrait, front view. IDENTITY LOCK: the face (shape, features, eyes, nose, mouth, ears, skin, age) and the body (height, build, proportions, hands) must stay EXACTLY identical to the reference images. CHANGE ONLY hair, facial hair, make-up, clothing and accessories, as follows: ';
function renderCsLooks() {
  const c = csChar(); if (!c) return;
  const L = charLooks(c), base = c.look || {};
  $('#csLookN').textContent = L.length ? String(L.length + 1) : '';
  const card = (id, img, name, desc, on) => `<div class="lk ${on ? 'on' : ''}"><div class="im"><img src="${img}" alt="" loading="lazy">${on ? '<i class="tg">attivo</i>' : ''}</div>
    <b>${esc(name)}</b><small>${esc(desc || '')}</small>
    <div class="ph-act">${on ? '' : `<button class="btn small" data-luse="${id}">Usa questo</button>`}${id ? `<button class="ic sm" data-ldel="${id}" title="Elimina">🗑</button>` : ''}</div></div>`;
  $('#csLooks').innerHTML = `<div class="lk-grid">${card('', c.img, 'Come nelle foto', [base.hair_en ? 'capelli e vestiti delle foto' : ''].join(''), !c.lookId)}${L.map(l => card(l.id, l.img, l.name, l.desc, c.lookId === l.id)).join('')}</div>
    <div class="lk-new">
      <b>Nuovo look</b>
      <div class="row2"><label>Nome<input id="lkName" type="text" placeholder="Es. Elegante, Rasato, Inverno"></label></div>
      <label>Cosa cambia: capelli, barba, trucco, vestiti, accessori<textarea id="lkDesc" rows="3" placeholder="Es. capelli rasati a zero, barba lunga curata, giacca di pelle nera, jeans scuri, stivali"></textarea></label>
      <div class="actions"><button class="btn primary" id="lkMake">👔 Crea il look (≈ 0,14 $)</button></div>
      <p class="status" id="lkSt">${poseCover(c).real < 3 ? 'Consiglio: prima carica almeno 3 pose vere (scheda 📐 Pose): più pose = volto e corpo più fedeli.' : ''}</p>
    </div>`;
  $$('#csLooks [data-luse]').forEach(b => b.onclick = async () => { c.lookId = b.dataset.luse || null; await saveChar(c); renderCsLooks(); toast(c.lookId ? 'Look attivo: vale in Crea, Componi e Regista' : 'Look delle foto'); });
  $$('#csLooks [data-ldel]').forEach(b => b.onclick = async () => {
    if (!confirm('Eliminare questo look?')) return;
    c.looks = L.filter(x => x.id !== b.dataset.ldel); if (c.lookId === b.dataset.ldel) c.lookId = null; await saveChar(c); renderCsLooks();
  });
  $('#lkMake').onclick = () => makeLook(c);
}
async function makeLook(c) {
  if (!key()) { toast('Collega prima RunPod'); return openSettings(); }
  const desc = $('#lkDesc').value.trim(), name = $('#lkName').value.trim() || desc.split(/[,.]/)[0].slice(0, 28) || 'Look';
  if (desc.length < 6) { toast('Descrivi cosa cambia'); return $('#lkDesc').focus(); }
  const b = $('#lkMake'), st = $('#lkSt'); b.disabled = true; b.textContent = '👔 RunPod crea il look…'; st.className = 'status'; st.textContent = '';
  try {
    const en = await toEnglishKeep(desc);
    const real = charPhotos(c).filter(p => !p.ai);
    const refs = posePick({ photos: real.length ? real : charPhotos(c) }, 'full body', 6);
    const imgs = []; if (c.master) imgs.push(c.master.key && r2On() ? await libUrl(c.master.key) : await toModelUrl(c.master.img, 'master-' + c.id));
    for (const p of refs) imgs.push(await photoModelUrl(c, p));
    const id = [charLookEn(c), c.height ? `about ${c.height} cm tall` : ''].filter(Boolean).join(', ');
    const url = await rpJob('nano-banana-pro-edit', { prompt: LOOK_PROMPT + en + '. Everything not mentioned stays as in the references.' + (id ? ' The person: ' + id + '.' : '') + ' Photorealistic, soft even light, natural skin texture, correct anatomy, only one person, no text.', images: imgs.slice(0, 8), resolution: '2k', aspect_ratio: '16:9', output_format: 'jpeg' });
    const s = await storeImage(url, 'look', c.name + '-' + name, 1664);
    const L = { id: uid(), name, desc, en, img: s.img, key: s.key, t: Date.now() };
    charLooks(c).push(L); c.lookId = L.id;
    await saveChar(c); renderCsLooks();
    toast(`Look "${name}" pronto e attivo ✓ Controlla che volto e corpo siano identici`);
  } catch (e) { st.className = 'status ko'; st.textContent = 'Look non riuscito: ' + e.message; b.disabled = false; b.textContent = '👔 Crea il look (≈ 0,14 $)'; }
}

/* pacchetto di immagini di un personaggio per i modelli multi-riferimento (Kling O1) */
async function charPackUrls(c, n, ctx = '') {
  const L = activeLook(c), ph = posePick(c, ctx, Math.max(1, n - (L ? 1 : 0))), urls = [];
  if (c.master && n > 2) urls.push(c.master.key && r2On() ? await libUrl(c.master.key) : await toModelUrl(c.master.img, 'master-' + c.id));
  for (const p of ph) { if (urls.length >= n - (L ? 1 : 0)) break; urls.push(await photoModelUrl(c, p)); }
  if (L) urls.push(await lookModelUrl(c, L));
  return urls;
}
