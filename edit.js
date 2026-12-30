// 앱 안에서 게임 정보를 고치는 기능. index.html 의 코드 뒤에 붙어서 동작해요. (EDIT_API = 저장하는 곳 주소)
(() => {
  const STORE = "bg-edit-key";
  let memKey = ""; // 저장소를 못 쓰는 브라우저에서는 열려 있는 동안만 기억
  const getKey = () => { try { return localStorage.getItem(STORE) || memKey; } catch { return memKey; } };
  const setKey = v => { memKey = v; try { v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); } catch {} };
  const MSG = {
    link: "수정용 링크가 바뀌었어요. 새 수정용 링크로 열어주세요.",
    busy: "다른 사람이 저장하는 중이에요. 잠시 뒤 다시 눌러주세요.",
    changed: "그사이 다른 사람이 이 게임을 고쳤어요. 닫고 다시 열어주세요.",
    invalid: "저장할 수 없는 값이 있어요. 위치와 베스트 인원을 확인해주세요.",
  };
  const FAIL = "저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.";

  document.head.insertAdjacentHTML("beforeend", `<style>
    .ed label, .ed .lb { display:block; font-size:13px; color:var(--muted); margin:14px 0 6px; }
    .ed .chips { flex-wrap:wrap; }
    .ed textarea { width:100%; font:inherit; font-size:16px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:var(--bg); color:var(--text); }
    .ed .btn, #sheet .edit-btn { width:100%; cursor:pointer; font-family:inherit; }
    .ed .btn.primary { margin-top:16px; }
    .ed .btn:disabled { opacity:.5; }
    .ed .del { background:none; border:none; color:#c0392b; }
    .ed .del.sure { background:#c0392b; color:#fff; }
    .ed .err { color:#c0392b; font-size:14px; min-height:20px; margin-top:10px; }
    .ed .shelf { margin:10px auto 0; }
    .ed .shelf-top, .ed .cell { cursor:pointer; }
    .ed .cell.old { box-shadow:0 0 0 2px var(--loc) inset; }
    .ed .now { color:var(--loc); font-weight:700; }
    .loc.tap { display:inline-block; border:1px solid var(--line); border-radius:10px; padding:7px 12px; background:var(--bg); cursor:pointer; }
    #ed-busy { position:fixed; bottom:calc(14px + env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); z-index:30; background:#f4b740; color:#3a2a00; padding:8px 16px; border-radius:999px; font-size:13px; font-weight:700; white-space:nowrap; }
    #ed-toast button { margin-left:12px; border:1px solid currentColor; background:none; color:inherit; border-radius:8px; padding:5px 10px; font:inherit; cursor:pointer; }
    #ed-toast { position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:30; background:var(--accent); color:var(--accent-text); padding:11px 18px; border-radius:12px; font-size:14px; font-weight:600; white-space:nowrap; }
  </style>`);

  function toast(t, undo) {
    document.getElementById("ed-toast")?.remove();
    const d = document.createElement("div"); d.id = "ed-toast"; d.setAttribute("role", "status"); d.textContent = t;
    if (undo) {
      const b = document.createElement("button"); b.textContent = "되돌리기";
      b.onclick = () => { d.remove(); undo(); }; d.appendChild(b);
    }
    document.body.appendChild(d); setTimeout(() => d.remove(), undo ? 6000 : 2500);
  }
  const keyOf = x => ({ name: x.name, loc: x.loc, blId: x.blId, best: x.best, owner: x.owner, exp: x.exp });
  const same = (a, b) => JSON.stringify(keyOf(a)) === JSON.stringify(keyOf(b));
  let moving = [];  // 화면에는 이미 옮겼지만 시트에는 아직 저장 중인 이동들
  let writes = 0;   // 저장을 한 번이라도 했는지 (처음 불러오던 옛 목록이 늦게 와서 덮는 것 막기)
  let queue = Promise.resolve();
  function applyRows(rows) {
    games = toGames(rows);
    moving.forEach(m => { const g = games.find(g => same(g, m.from)); if (g) g.loc = m.loc; });
    update();
  }
  async function request(body) {
    // text/plain 으로 보내야 구글 쪽에서 막히지 않아요. keepalive = 화면을 닫아도 보내던 건 마저 보내기
    const r = await fetch(EDIT_API, { method: "POST", keepalive: true, headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ editKey: getKey(), ...body }) });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  // 저장은 누른 순서대로 하나씩 보내요
  function call(body) {
    if (body.action !== "check") writes++;
    const p = queue.then(() => request(body));
    queue = p.catch(() => {});
    return p;
  }
  function busy() {
    let d = document.getElementById("ed-busy");
    if (!moving.length) { d?.remove(); return; }
    if (!d) { d = document.createElement("div"); d.id = "ed-busy"; document.body.appendChild(d); }
    d.textContent = `저장 중 ${moving.length}개… 닫지 마세요`;
  }
  window.addEventListener("beforeunload", e => { if (moving.length) e.preventDefault(); });

  // 화면에서는 바로 옮기고, 저장은 뒤에서 해요. 실패하면 원래 자리로 돌려놓고 알려줘요
  async function move(x, loc, isUndo) {
    const from = keyOf(x), m = { from, loc };
    if (loc === from.loc) return;
    const now = games.find(g => same(g, from));
    if (!now) { toast(MSG.changed); return; }
    moving.push(m); now.loc = loc; update(); busy();
    const to = { ...from, loc };
    toast(isUndo ? `${loc}(으)로 되돌렸어요` : `${loc}(으)로 옮겼어요`, isUndo || !from.loc ? null : () => move(to, from.loc, true));
    let r = null;
    try { r = await call({ action: "save", key: from, changes: { loc } }); } catch {}
    moving.splice(moving.indexOf(m), 1); busy();
    if (r && r.rows) applyRows(r.rows);
    if (r && r.ok) return;
    if (r && r.error === "link") setKey("");
    if (!r || !r.rows) {
      // 저장됐는지 알 수 없으니 시트를 다시 읽고, 그것도 안 되면 화면만 원래대로
      const again = await fetch(EDIT_API).then(v => v.json()).catch(() => null);
      if (again && again.ok) applyRows(again.rows);
      else { const g = games.find(g => same(g, to)); if (g) g.loc = from.loc; update(); }
      if (games.some(g => same(g, to))) return;
    }
    toast(`${from.name}: ${(r && MSG[r.error]) || "못 옮겼어요. 다시 해주세요."}`);
  }

  // 목록의 📍 위치를 누르면 바로 옮기기
  const baseCard = makeCard;
  makeCard = (x, showBest) => {
    const el = baseCard(x, showBest);
    if (getKey()) {
      const l = el.querySelector(".loc");
      l.classList.add("tap"); l.setAttribute("role", "button"); l.tabIndex = 0; l.append(" ▾");
      l.onclick = e => { e.stopPropagation(); quickMove(x); };
      l.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); l.click(); } };
    }
    return el;
  };
  let recent = []; // 최근에 옮긴 곳 (같은 칸으로 여러 개 옮길 때 한 번에 누르기)
  function quickMove(x) {
    const at = parseLoc(x.loc), here = at ? at.room + " " + (at.top ? "위" : cellKey(at)) : "";
    let room = at ? at.room : Object.keys(SHELVES)[0];
    const $ = frame(x.name, `<div class="lb">지금 <span class="now" id="ed-now"></span> · 옮길 칸을 누르세요</div>
      <div class="chips" id="ed-recent"></div><div class="lb">방</div><div class="chips" id="ed-room"></div><div id="ed-shelf"></div>`);
    $("#ed-now").textContent = x.loc || "위치 미등록";
    const go = loc => {
      recent = [loc, ...recent.filter(v => v !== loc)].slice(0, 3);
      closeSheet(); move(x, loc);
    };
    recent.filter(v => v !== here).forEach(v => $("#ed-recent").appendChild(chip("↪ " + v, false, () => go(v))));
    const draw = () => {
      $("#ed-room").innerHTML = "";
      Object.keys(SHELVES).forEach(r => $("#ed-room").appendChild(chip(r, r === room, () => { room = r; draw(); })));
      drawShelf($("#ed-shelf"), room, "", here, cell => go(room + " " + cell));
    };
    draw();
    if (location.hash !== "#game") location.hash = "game"; // 뒤로가기로 닫히게 (openSheet 와 같은 방식)
    sheetBg.classList.add("open"); document.body.style.overflow = "hidden";
  }

  // 상세 화면에 수정 버튼 달기
  const baseOpen = openSheet;
  openSheet = (x, picked) => {
    baseOpen(x, picked);
    if (!getKey()) return; // 보기용 링크로 연 사람에게는 수정 버튼이 없어요
    const b = document.createElement("button");
    b.className = "btn edit-btn"; b.textContent = "✏️ 수정";
    b.onclick = () => editForm(x);
    sheet.querySelector(".links").appendChild(b);
  };

  function frame(title, html) {
    sheet.innerHTML = `<button class="close" aria-label="닫기">×</button><h2 style="text-align:left"></h2><div class="ed">${html}</div>`;
    sheet.querySelector("h2").textContent = title;
    sheet.querySelector(".close").onclick = closeSheet;
    sheet.scrollTop = 0;
    return s => sheet.querySelector(s);
  }

  // 누를 수 있는 책장 그림. chosen = 고른 칸, old = 지금 위치("안방 D3")
  function drawShelf(slot, room, chosen, old, onPick) {
    slot.innerHTML = "";
    if (!room) return;
    const map = shelfMap(room + " A1");
    map.querySelector(".here")?.classList.remove("here");
    const pick = (el, key) => {
      if (chosen === key) el.classList.add("here");
      else if (old === room + " " + key) el.classList.add("old");
      el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-label", room + " " + key);
      el.onclick = () => onPick(key);
      el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } };
    };
    pick(map.querySelector(".shelf-top"), "위");
    // shelfMap 은 칸을 A열 위→아래, B열 위→아래 … 순서로 만들어요
    const cells = [...map.querySelectorAll(".cell")]; let i = 0;
    for (let c = 0; c < SHELVES[room].cols; c++)
      for (let r = 0; r < rowsOf(SHELVES[room], c); r++) pick(cells[i++], String.fromCharCode(65 + c) + (r + 1));
    slot.appendChild(map);
  }

  function editForm(x) {
    const start = parseLoc(x.loc);
    const st = { room: start ? start.room : "", cell: start ? (start.top ? "위" : cellKey(start)) : "", owner: x.owner, best: x.best };
    const $ = frame(x.name + " 수정", `
      <div class="lb">방</div><div class="chips" id="ed-room"></div>
      <div class="lb">칸 <span class="now" id="ed-now"></span></div><div id="ed-shelf"></div>
      <div class="lb">주인</div><div class="chips" id="ed-owner"></div>
      <div class="lb">베스트 인원</div><div class="chips" id="ed-best"></div>
      <label for="ed-exp">확장 (여러 개면 / 로 나눠 적기)</label><textarea id="ed-exp" rows="2" maxlength="300"></textarea>
      <div class="err" role="alert"></div>
      <button class="btn primary" id="ed-save">저장</button>
      <button class="btn" id="ed-cancel">취소</button>
      <button class="btn del" id="ed-del">이 게임 삭제</button>`);
    $("#ed-exp").value = x.exp;
    const newLoc = () => st.room && st.cell ? st.room + " " + st.cell : "";
    const oldLoc = start ? start.room + " " + (start.top ? "위" : cellKey(start)) : "";
    const fill = (id, list, key, text = v => v) => {
      const box = $(id); box.innerHTML = "";
      list.forEach(v => box.appendChild(chip(text(v), st[key] === v, () => {
        if (key === "room" && st.room !== v) st.cell = "";
        st[key] = v; draw();
      })));
    };
    function draw() {
      fill("#ed-room", Object.keys(SHELVES), "room");
      fill("#ed-owner", uniq([...games.map(g => g.owner), x.owner]), "owner");
      const nums = x.noPlayers ? [] : Array.from({ length: Math.min(x.max, 12) - x.min + 1 }, (_, i) => String(x.min + i));
      fill("#ed-best", [...new Set([...nums, x.best].filter(Boolean)), ""], "best", v => v ? v + "인" : "모름");
      const now = newLoc();
      $("#ed-now").textContent = !st.room ? "방을 먼저 골라주세요" : !st.cell ? "칸을 눌러주세요" : now === oldLoc ? now : (oldLoc ? oldLoc + " → " : "") + now;
      drawShelf($("#ed-shelf"), st.room, st.cell, oldLoc, cell => { st.cell = cell; draw(); });
    }
    draw();

    const buttons = () => [...sheet.querySelectorAll(".ed .btn")];
    async function send(body, done) {
      const mine = $(".ed"), err = $(".err");
      buttons().forEach(b => b.disabled = true); err.textContent = "";
      try {
        const r = await call({ key: keyOf(x), ...body });
        if (r.rows) applyRows(r.rows);
        if (r.ok) return done(mine.isConnected && sheetBg.classList.contains("open"));
        if (r.error === "link") setKey("");
        err.textContent = MSG[r.error] || FAIL;
      } catch { err.textContent = FAIL; }
      buttons().forEach(b => b.disabled = false);
    }
    $("#ed-cancel").onclick = () => openSheet(x);
    $("#ed-save").onclick = () => {
      if (st.room && !st.cell) { $(".err").textContent = "책장 그림에서 칸을 눌러주세요."; return; }
      const next = { loc: newLoc(), owner: st.owner, best: st.best, exp: $("#ed-exp").value.replace(/[\r\n]+/g, " ").replace(/\s*,\s*/g, " / ").trim() };
      const old = { loc: oldLoc, owner: x.owner, best: x.best, exp: x.exp }, changes = {};
      Object.keys(next).forEach(k => { if (next[k] !== old[k]) changes[k] = next[k]; });
      if (!Object.keys(changes).length) { openSheet(x); return; }
      send({ action: "save", changes }, open => {
        const want = { ...x, ...changes };
        if (open) openSheet(games.find(g => same(g, want)) || want);
        toast("저장됐어요");
      });
    };
    $("#ed-del").onclick = e => {
      const b = e.currentTarget;
      if (!b.classList.contains("sure")) {
        b.classList.add("sure"); b.textContent = "정말 삭제할까요? 한 번 더 누르면 삭제돼요"; return;
      }
      send({ action: "delete" }, open => { if (open) closeSheet(); toast("삭제했어요"); });
    };
  }

  // 수정용 링크(#edit=…)로 열면 그 열쇠를 기억하고, 주소에서는 지워요 (화면 주소를 복사해 보내도 열쇠가 안 새게)
  async function takeKey() {
    const m = location.hash.match(/^#edit=([\w-]+)$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    const old = getKey(); // 잘못된 링크를 열어도 전에 쓰던 열쇠는 지우지 않게
    setKey(m[1]);
    try {
      const r = await call({ action: "check" });
      if (r.error === "link") { setKey(old === m[1] ? "" : old); toast("이 링크는 잘렸거나 예전 수정용 링크예요"); }
      else if (r.ok) toast("✏️ 수정할 수 있어요");
      update(); // 목록의 위치 버튼 다시 그리기
    } catch {} // 연결이 안 되면 저장할 때 다시 확인해요
  }
  window.addEventListener("hashchange", takeKey);
  takeKey();

  // 먼저 data.csv 목록을 보여주고, 시트의 최신 목록이 오면 바꿔 끼워요
  (async () => {
    const latest = fetch(EDIT_API).then(r => r.json()).catch(() => null);
    for (let i = 0; i < 50 && !games.length; i++) await new Promise(r => setTimeout(r, 100));
    const r = await latest;
    if (r && r.ok && r.rows.length > 1 && !writes) applyRows(r.rows); // 시트를 못 읽으면 data.csv 목록 그대로
  })();
})();
