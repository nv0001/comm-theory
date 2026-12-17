/* wb.js — рабочая тетрадь студента: выбор маршрута, заполнение, JSON, печать */
(function(){
  "use strict";
  var S = window.WB_SCHEMA;
  var LS_KEY = "comm_theory_workbook_draft_v1";
  var state = {
    submissionId: null,
    student: { name: "", group: "" },
    route: null,
    answers: {},
    revision: 0
  };
  var saveTimer = null;

  var $ = function(id){ return document.getElementById(id); };
  var app = $("app");
  var screenStart = $("screenStart");
  var screenWork = $("screenWork");
  var routeCards = $("routeCards");
  var toastEl = $("toast");

  function uid(){
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "wb-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function toast(msg, isErr){
    toastEl.textContent = msg;
    toastEl.classList.toggle("err", !!isErr);
    toastEl.classList.add("on");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function(){ toastEl.classList.remove("on"); }, 3200);
  }
  function safeLocalGet(key){
    try { return localStorage.getItem(key); } catch(e){ return null; }
  }
  function safeLocalSet(key, val){
    try { localStorage.setItem(key, val); return true; } catch(e){ return false; }
  }
  function safeLocalRemove(key){
    try { localStorage.removeItem(key); } catch(e){}
  }
  function fieldIdsForRoute(route){
    var ids = [];
    S.commonStart.fields.forEach(function(f){ ids.push(f); });
    if (route && S.routes[route]) {
      S.routes[route].sections.forEach(function(sec){ sec.fields.forEach(function(f){ ids.push(f); }); });
    }
    S.commonEnd.fields.forEach(function(f){ ids.push(f); });
    return ids;
  }
  function allFieldsForRoute(route){
    var list = [];
    S.commonStart.fields.forEach(function(f){ list.push(f); });
    if (route && S.routes[route]) {
      S.routes[route].sections.forEach(function(sec){ sec.fields.forEach(function(f){ list.push(f); }); });
    }
    S.commonEnd.fields.forEach(function(f){ list.push(f); });
    return list;
  }

  /* ---------- черновик ---------- */
  function loadDraft(){
    var raw = safeLocalGet(LS_KEY);
    if (!raw) return false;
    try {
      var d = JSON.parse(raw);
      if (!d || typeof d !== "object") return false;
      state.submissionId = d.submissionId || null;
      state.student = { name: (d.student && d.student.name) || "", group: (d.student && d.student.group) || "" };
      state.route = (d.route && S.routes[d.route]) ? d.route : null;
      state.answers = (d.answers && typeof d.answers === "object") ? d.answers : {};
      state.revision = d.revision || 0;
      return true;
    } catch(e){ return false; }
  }
  function saveDraft(immediate){
    clearTimeout(saveTimer);
    var doSave = function(){
      var payload = {
        submissionId: state.submissionId,
        student: state.student,
        route: state.route,
        answers: state.answers,
        revision: state.revision,
        updatedAt: new Date().toISOString()
      };
      var ok = safeLocalSet(LS_KEY, JSON.stringify(payload));
      var el = $("savedIndicator");
      if (el) {
        el.classList.toggle("err", !ok);
        if (!ok) el.textContent = "черновик не сохранён";
        else el.textContent = "черновик сохранён " + new Date().toLocaleTimeString("ru-RU", {hour:"2-digit", minute:"2-digit"});
      }
    };
    if (immediate) doSave(); else saveTimer = setTimeout(doSave, 280);
  }

  /* ---------- старт ---------- */
  function renderRouteCards(){
    routeCards.innerHTML = "";
    Object.keys(S.routes).forEach(function(code){
      var r = S.routes[code];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "route-card" + (state.route === code ? " selected" : "");
      b.dataset.route = code;
      b.setAttribute("aria-pressed", state.route === code ? "true" : "false");
      b.innerHTML =
        '<span class="rc-code">' + code + '</span>' +
        '<span class="rc-tag">' + escapeHtml(r.tag) + '</span>' +
        '<h3>' + escapeHtml(r.name) + '</h3>' +
        '<p>' + escapeHtml(r.summary) + '</p>' +
        '<span class="rc-meta">' + escapeHtml(r.time) + ' · ' + escapeHtml(r.exam) + '</span>';
      b.addEventListener("click", function(){
        state.route = code;
        document.querySelectorAll(".route-card").forEach(function(x){
          x.classList.toggle("selected", x.dataset.route === code);
          x.setAttribute("aria-pressed", x.dataset.route === code ? "true" : "false");
        });
        refreshStartState();
        saveDraft();
      });
      routeCards.appendChild(b);
    });
  }
  function refreshStartState(){
    var name = $("studentName").value.trim();
    var group = $("studentGroup").value.trim();
    state.student.name = name; state.student.group = group;
    var ready = !!(name && group && state.route);
    $("btnStart").disabled = !ready;
    $("startHint").textContent = ready
      ? ("Выбран маршрут " + state.route + ". Можно открывать тетрадь.")
      : (!name || !group ? "Укажите фамилию, имя и группу." : "Выберите один из четырёх маршрутов.");
  }
  function refreshDraftNote(){
    var d = null;
    try { d = JSON.parse(safeLocalGet(LS_KEY) || "null"); } catch(e){}
    var note = $("draftNote");
    if (d && d.route && S.routes[d.route]) {
      var filled = Object.keys(d.answers || {}).filter(function(k){ return hasValue((d.answers || {})[k]); }).length;
      note.textContent = "Найден черновик: маршрут " + d.route + (filled ? " · заполнено полей: " + filled : "") + ". Его можно продолжить или начать заново, выбрав другой маршрут.";
      note.classList.add("on");
    } else {
      note.textContent = ""; note.classList.remove("on");
    }
  }

  /* ---------- поля ---------- */
  function hasValue(v){
    if (v === true) return true;
    return typeof v === "string" && v.trim().length > 0;
  }
  function escapeHtml(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
    });
  }
  function wirePlaceholder(input){
    if (!input.placeholder) return;
    var ph = input.placeholder;
    input.addEventListener("focus", function(){ input.placeholder = ""; });
    input.addEventListener("blur", function(){ if (!input.value) input.placeholder = ph; });
  }
  function buildField(f){
    var v = state.answers[f.id];
    if (f.type === "checkbox") {
      var lab = document.createElement("label");
      lab.className = "check-field" + (v === true ? " checked" : "");
      lab.dataset.fieldId = f.id;
      var cb = document.createElement("input");
      cb.type = "checkbox"; cb.checked = (v === true); cb.dataset.fieldId = f.id;
      cb.addEventListener("change", function(){
        state.answers[f.id] = cb.checked;
        lab.classList.toggle("checked", cb.checked);
        updateProgress(); saveDraft();
      });
      lab.appendChild(cb);
      var tx = document.createElement("span"); tx.textContent = f.label;
      lab.appendChild(tx);
      return lab;
    }
    var wrap = document.createElement("div");
    wrap.className = "field" + ((f.type === "textarea" || f.type === "select") ? " wide" : "");
    wrap.dataset.fieldId = f.id;
    var label = document.createElement("label");
    label.textContent = f.label;
    label.setAttribute("for", "f-" + f.id);
    wrap.appendChild(label);
    if (f.hint) {
      var hint = document.createElement("p");
      hint.className = "hint"; hint.textContent = f.hint;
      wrap.appendChild(hint);
    }
    var mark = document.createElement("span");
    mark.className = "empty-mark"; mark.textContent = "обязательное поле";
    wrap.appendChild(mark);
    var input;
    if (f.type === "textarea") {
      input = document.createElement("textarea");
      input.rows = f.rows || 3;
      input.value = (typeof v === "string") ? v : "";
      if (f.placeholder) { input.placeholder = f.placeholder; wirePlaceholder(input); }
      input.addEventListener("input", function(){
        state.answers[f.id] = input.value;
        autoResize(input);
        wrap.classList.remove("missing");
        updateProgress(); saveDraft();
      });
      input.addEventListener("paste", function(){ setTimeout(function(){ autoResize(input); }, 0); });
    } else if (f.type === "select") {
      input = document.createElement("select");
      var opt0 = document.createElement("option"); opt0.value = ""; opt0.textContent = "Выберите…";
      input.appendChild(opt0);
      (f.options || []).forEach(function(o){
        var opt = document.createElement("option"); opt.value = o; opt.textContent = o;
        input.appendChild(opt);
      });
      input.value = (typeof v === "string") ? v : "";
      input.addEventListener("change", function(){
        state.answers[f.id] = input.value;
        wrap.classList.remove("missing");
        updateProgress(); saveDraft();
      });
    } else {
      input = document.createElement("input");
      input.type = "text";
      input.value = (typeof v === "string") ? v : "";
      if (f.placeholder) { input.placeholder = f.placeholder; wirePlaceholder(input); }
      input.addEventListener("input", function(){
        state.answers[f.id] = input.value;
        wrap.classList.remove("missing");
        updateProgress(); saveDraft();
      });
    }
    input.id = "f-" + f.id;
    input.dataset.fieldId = f.id;
    wrap.appendChild(input);
    return wrap;
  }
  function autoResize(ta){
    ta.style.height = "auto";
    ta.style.height = Math.max(ta.scrollHeight + 2, 62) + "px";
  }
  function resizeAllTextareas(root){
    (root || document).querySelectorAll("textarea").forEach(autoResize);
  }
  function renderSection(sec, kicker, extraClass){
    var section = document.createElement("section");
    section.className = "sheet" + (extraClass ? " " + extraClass : "");
    section.id = "sec-" + sec.id;
    if (kicker) {
      var k = document.createElement("div"); k.className = "sheet-kicker"; k.textContent = kicker;
      section.appendChild(k);
    }
    var h = document.createElement("h3"); h.textContent = sec.title; section.appendChild(h);
    if (sec.intro) {
      var p = document.createElement("p"); p.className = "sheet-intro"; p.textContent = sec.intro; section.appendChild(p);
    }
    var fields = document.createElement("div");
    fields.className = "fields";
    sec.fields.forEach(function(f){ fields.appendChild(buildField(f)); });
    section.appendChild(fields);
    return section;
  }
  function renderWorkbook(){
    if (!state.route) return;
    var r = S.routes[state.route];
    $("routeCodeLabel").textContent = state.route;
    $("routeNameLabel").textContent = r.name;
    $("routeSummaryLabel").textContent = r.summary + " · " + r.time + " · " + r.exam;
    $("routePill").hidden = false;
    $("routePill").textContent = "Маршрут " + state.route + " · " + r.tag;
    var box = $("wbContent");
    box.innerHTML = "";
    box.appendChild(renderSection(S.commonStart, "Общая рамка · раздел 0"));
    r.sections.forEach(function(sec, i){
      box.appendChild(renderSection(sec, "Маршрут " + state.route + " · раздел " + (i + 1)));
    });
    box.appendChild(renderSection(S.commonEnd, "Финал · общий для всех маршрутов"));
    resizeAllTextareas(box);
    updateProgress();
  }
  function updateProgress(){
    if (!state.route) return;
    var fs = allFieldsForRoute(state.route);
    var req = fs.filter(function(f){ return f.required; });
    var done = req.filter(function(f){ return hasValue(state.answers[f.id]); }).length;
    $("progressText").textContent = done + " из " + req.length;
    $("progressFill").style.width = req.length ? Math.round(done / req.length * 100) + "%" : "0%";
  }

  function showWork(){
    screenStart.classList.add("hidden");
    screenWork.classList.remove("hidden");
    $("btnLoad").hidden = false;
    $("btnExport").hidden = false;
    $("btnPrint").hidden = false;
    $("btnChange").hidden = false;
    $("routePill").hidden = false;
    renderWorkbook();
    window.scrollTo({top: 0, behavior: "instant"});
  }
  function showStart(){
    screenWork.classList.add("hidden");
    screenStart.classList.remove("hidden");
    $("btnLoad").hidden = true;
    $("btnExport").hidden = true;
    $("btnPrint").hidden = true;
    $("btnChange").hidden = true;
    $("routePill").hidden = true;
    $("studentName").value = state.student.name || "";
    $("studentGroup").value = state.student.group || "";
    renderRouteCards();
    refreshStartState();
    refreshDraftNote();
    window.scrollTo({top: 0, behavior: "instant"});
  }

  /* ---------- экспорт / импорт ---------- */
  function translit(s){
    var map = {а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"c",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya"};
    return String(s || "").toLowerCase().split("").map(function(ch){ return map[ch] != null ? map[ch] : ch; }).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "student";
  }
  function buildSubmission(){
    if (!state.submissionId) state.submissionId = uid();
    var visible = fieldIdsForRoute(state.route);
    var answers = {};
    var missing = [];
    visible.forEach(function(f){
      if (f.type === "checkbox") {
        if (state.answers[f.id] === true) answers[f.id] = true;
      } else {
        var v = state.answers[f.id];
        var val = (typeof v === "string") ? v.trim() : "";
        if (val) answers[f.id] = val;
        if (f.required && !val) missing.push(f.id);
      }
    });
    return {
      format: "comm-theory-workbook",
      version: 1,
      submissionId: state.submissionId,
      exportedAt: new Date().toISOString(),
      student: { name: (state.student.name || "").trim(), group: (state.student.group || "").trim() },
      route: state.route,
      routeName: S.routes[state.route].name,
      course: S.course,
      complete: missing.length === 0,
      missing: missing,
      answers: answers
    };
  }
  function markMissing(){
    var missing = 0;
    document.querySelectorAll("#wbContent .field").forEach(function(w){
      var id = w.dataset.fieldId;
      var f = allFieldsForRoute(state.route).filter(function(x){ return x.id === id; })[0];
      if (!f || !f.required) return;
      var bad = !hasValue(state.answers[id]);
      w.classList.toggle("missing", bad);
      if (bad) missing++;
    });
    return missing;
  }
  function exportJson(){
    if (!state.route) return;
    var missing = markMissing();
    var data = buildSubmission();
    state.revision = (state.revision || 0) + 1;
    data.revision = state.revision;
    saveDraft(true);
    var blob = new Blob([JSON.stringify(data, null, 2)], {type: "application/json;charset=utf-8"});
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    a.href = url;
    a.download = "workbook_" + state.route + "_" + translit(state.student.name) + "_" + stamp + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
    if (missing) toast("Не заполнено обязательных полей: " + missing + ". Файл сохранён с пометкой о неполных полях.", true);
    else toast("JSON сохранён. Передайте файл преподавателю.");
  }
  function importJsonFile(file){
    var reader = new FileReader();
    reader.onload = function(){
      try {
        var d = JSON.parse(String(reader.result || ""));
        if (!d || d.format !== "comm-theory-workbook" || !d.route || !S.routes[d.route] || !d.answers || typeof d.answers !== "object") {
          throw new Error("Это не JSON рабочей тетради");
        }
        state.submissionId = d.submissionId || uid();
        state.student = { name: (d.student && d.student.name) || "", group: (d.student && d.student.group) || "" };
        state.route = d.route;
        state.answers = d.answers;
        state.revision = d.revision || 0;
        $("studentName").value = state.student.name;
        $("studentGroup").value = state.student.group;
        saveDraft(true);
        showWork();
        toast("Тетрадь загружена из JSON.");
      } catch(err) {
        toast("Не удалось открыть файл: " + (err && err.message ? err.message : "ошибка JSON"), true);
      }
    };
    reader.readAsText(file, "utf-8");
  }

  /* ---------- печать ---------- */
  function buildPrintView(){
    var pv = $("printView");
    if (!pv) return;
    pv.innerHTML = "";
    var route = state.route;
    var head = document.createElement("div");
    head.className = "pr-head";
    var r = route ? S.routes[route] : null;
    head.innerHTML =
      '<p class="pr-kicker">' + escapeHtml(S.course) + ' · рабочая тетрадь</p>' +
      '<h1>' + escapeHtml(S.title) + '</h1>' +
      '<p class="pr-meta">' +
        'Студент: <b>' + escapeHtml(state.student.name || "—") + '</b> · Группа: <b>' + escapeHtml(state.student.group || "—") + '</b><br>' +
        'Маршрут: <b>' + escapeHtml(route || "—") + (r ? " · " + escapeHtml(r.name) : "") + '</b> · Дата печати: ' + escapeHtml(new Date().toLocaleString("ru-RU")) +
      '</p>';
    pv.appendChild(head);
    function addSection(sec){
      var s = document.createElement("section"); s.className = "pr-sec";
      var h = document.createElement("h2"); h.textContent = sec.title; s.appendChild(h);
      sec.fields.forEach(function(f){
        if (f.type === "checkbox") {
          var c = document.createElement("p"); c.className = "pr-check";
          c.textContent = (state.answers[f.id] === true ? "☑ " : "☐ ") + f.label;
          s.appendChild(c);
        } else {
          var wrap = document.createElement("div"); wrap.className = "pr-field";
          var l = document.createElement("p"); l.className = "pr-l"; l.textContent = f.label;
          var v = document.createElement("p"); v.className = "pr-v";
          var raw = state.answers[f.id];
          v.textContent = hasValue(raw) ? String(raw).trim() : "—";
          wrap.appendChild(l); wrap.appendChild(v); s.appendChild(wrap);
        }
      });
      pv.appendChild(s);
    }
    addSection(S.commonStart);
    if (route && S.routes[route]) S.routes[route].sections.forEach(addSection);
    addSection(S.commonEnd);
    var foot = document.createElement("p"); foot.className = "pr-foot";
    foot.textContent = "Общая теория коммуникации · Коммуникационный практикум · маршрут " + (route || "—");
    pv.appendChild(foot);
  }
  function doPrint(){
    buildPrintView();
    setTimeout(function(){ window.print(); }, 30);
  }

  /* ---------- инициализация ---------- */
  var hadDraft = loadDraft();
  $("studentName").value = state.student.name || "";
  $("studentGroup").value = state.student.group || "";
  renderRouteCards();
  if (hadDraft) refreshDraftNote();
  refreshStartState();
  ["studentName","studentGroup"].forEach(function(id){
    $(id).addEventListener("input", function(){
      state.student.name = $("studentName").value.trim();
      state.student.group = $("studentGroup").value.trim();
      refreshStartState(); saveDraft();
    });
  });
  $("btnStart").addEventListener("click", function(){
    if (!state.route) { toast("Выберите маршрут.", true); return; }
    if (!state.student.name || !state.student.group) { toast("Укажите имя и группу.", true); return; }
    if (!state.submissionId) state.submissionId = uid();
    saveDraft(true);
    showWork();
  });
  $("btnChange").addEventListener("click", function(){
    showStart();
    toast("Черновик сохранён. Можно выбрать другой маршрут.");
  });
  $("btnExport").addEventListener("click", exportJson);
  $("btnExportBottom").addEventListener("click", exportJson);
  $("btnPrint").addEventListener("click", doPrint);
  $("btnPrintBottom").addEventListener("click", doPrint);
  $("btnLoad").addEventListener("click", function(){ $("fileLoad").click(); });
  $("fileLoad").addEventListener("change", function(e){
    var f = e.target.files && e.target.files[0];
    if (f) importJsonFile(f);
    e.target.value = "";
  });
  window.addEventListener("beforeprint", buildPrintView);
  window.addEventListener("beforeunload", function(){ saveDraft(true); });
  window.addEventListener("load", function(){ resizeAllTextareas(document); });
  window.addEventListener("resize", function(){ resizeAllTextareas(document); });
  if (state.route && hadDraft) {
    // остаёмся на стартовом экране: студент может проверить выбор и нажать «Открыть тетрадь»
  }
})();
