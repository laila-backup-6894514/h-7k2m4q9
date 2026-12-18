/* سوق المحاصيل — واجهة الصفحة */
(function () {
  "use strict";

  var L = window.CropLogic;
  var CFG = window.CROP_CONFIG || {};
  var store = window.CropStore.makeStore(CFG.dbUrl, CFG.dbToken);

  var MINE_KEY = "cropboard_mine_v2";
  var DEVICE_KEY = "cropboard_device_v1";
  var CACHE_KEY = "cropboard_cache_v2";

  var state = {
    posts: [],
    q: "", crop: "", gov: "", sort: "new",
    wantsQ: "", wantsGov: "",
    kind: "offer",
    mine: loadMine(),
    device: deviceId(),
    loaded: false
  };

  /* ---------------- helpers ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 3 | 8);
      return v.toString(16);
    });
  }
  function deviceId() {
    var d = null;
    try { d = localStorage.getItem(DEVICE_KEY); } catch (e) {}
    if (!d) { d = uuid(); try { localStorage.setItem(DEVICE_KEY, d); } catch (e) {} }
    return d;
  }
  function loadMine() {
    try { return JSON.parse(localStorage.getItem(MINE_KEY) || "[]"); } catch (e) { return []; }
  }
  function saveMine(list) {
    state.mine = list;
    try { localStorage.setItem(MINE_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function toast(msg, kind) {
    var t = $("#toast");
    t.textContent = msg;
    t.className = "toast " + (kind || "");
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 4200);
  }
  function setState(box, html, isErr) {
    if (!html) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.className = "state" + (isErr ? " err" : "");
    box.innerHTML = html;
  }

  /* ---------------- nav ---------------- */
  function go(view) {
    ["market", "wants", "prices", "mine", "post"].forEach(function (v) {
      $("#view-" + v).hidden = v !== view;
    });
    document.querySelectorAll(".tab").forEach(function (t) {
      var on = t.getAttribute("data-view") === view;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    window.scrollTo(0, 0);
    if (view === "mine") renderMine();
    if (view === "prices") renderPrices();
    if (view === "wants") renderWants();
    if (view === "post") setTimeout(function () { var f = $("#post-form").elements.farmer_name; if (f) f.focus(); }, 120);
  }

  /* ---------------- cards ---------------- */
  function trustLine(p) {
    var t = L.trustFor(state.posts, p.phone);
    return t ? L.trustLabel(t) : "";
  }

  function card(p, opts) {
    opts = opts || {};
    var c = el("div", "card" + (p.status === "sold" ? " sold" : ""));
    c.setAttribute("data-post-id", p.id);

    var top = el("div", "card-top");
    var left = el("div");
    var cropLine = el("div", "crop");
    cropLine.appendChild(document.createTextNode(p.crop || "محصول"));
    if (p.status === "sold") cropLine.appendChild(el("span", "badge-sold", "اتبيع"));
    if (p.kind === "want") cropLine.appendChild(el("span", "badge-want", "مطلوب"));
    left.appendChild(cropLine);
    left.appendChild(el("div", "qty", L.fmtNum(p.quantity) + " " + p.unit));
    top.appendChild(left);

    var price = el("div", "price");
    if (p.status === "sold" && p.sold_price != null) {
      price.appendChild(document.createTextNode(L.fmtPrice(p.sold_price)));
      price.appendChild(el("small", null, "اتبيع بـ"));
    } else if (p.price != null) {
      price.appendChild(document.createTextNode(L.fmtPrice(p.price)));
      var perKg = L.pricePerKg(p.price, p.unit);
      price.appendChild(el("small", null, perKg ? "للوحدة ≈ " + L.fmtNum(Math.round(perKg)) + " ج/كيلو" : "للوحدة"));
    } else {
      price.appendChild(el("small", null, "السعر بالاتفاق"));
    }
    top.appendChild(price);
    c.appendChild(top);

    var meta = el("div", "meta");
    if (p.governorate || p.place) {
      meta.appendChild(el("span", null, "📍 " + [p.governorate, p.place].filter(Boolean).join(" - ")));
    }
    meta.appendChild(el("span", null, "👤 " + (p.farmer_name || "")));
    meta.appendChild(el("span", null, "🕒 " + L.timeAgo(p.created_at)));
    c.appendChild(meta);

    var trust = trustLine(p);
    if (trust) c.appendChild(el("div", "trust", "✓ " + trust));

    if (p.notes) c.appendChild(el("div", "notes", p.notes));

    if (opts.manage) {
      var row = el("div", "actions");
      if (p.status === "sold") {
        var back = el("button", "btn small ghost", "رجّعه للسوق");
        back.type = "button";
        back.onclick = function () { reopenPost(p, opts.key, back); };
        row.appendChild(back);
      } else {
        var sold = el("button", "btn small ghost", "اتبيع — سجّل السعر");
        sold.type = "button";
        sold.onclick = function () { showSoldEditor(c, p, opts.key, sold); };
        row.appendChild(sold);
      }
      var del = el("button", "btn small danger", "امسح");
      del.type = "button";
      del.onclick = function () { removePost(p, opts.key, del); };
      row.appendChild(del);
      c.appendChild(row);
    } else if (p.status !== "sold") {
      var acts = el("div", "actions");
      var call = el("a", "btn call", "📞 اتصل");
      call.href = "tel:" + L.phoneForDial(p.phone);
      var wa = el("a", "btn wa", "واتساب");
      wa.href = L.whatsAppLink(p);
      wa.target = "_blank";
      wa.rel = "noopener";
      acts.appendChild(call);
      acts.appendChild(wa);
      var share = el("button", "btn small ghost", "↗");
      share.type = "button";
      share.title = "شارك الإعلان";
      share.setAttribute("aria-label", "شارك الإعلان");
      share.onclick = function () { sharePost(p); };
      acts.appendChild(share);
      c.appendChild(acts);

      var foot = el("div", "card-foot");
      var rep = el("button", "link-btn", "بلّغ");
      rep.type = "button";
      rep.onclick = function () { reportPost(p, rep); };
      foot.appendChild(rep);
      c.appendChild(foot);
    }
    return c;
  }

  function showSoldEditor(cardEl, p, key, triggerBtn) {
    if ($(".sold-editor", cardEl)) return;
    triggerBtn.disabled = true;
    var box = el("div", "sold-editor");
    var label = el("label", "field");
    label.appendChild(el("span", null, "اتباع بكام؟ (سعر " + p.unit + " بالجنيه)"));
    var input = el("input");
    input.type = "number";
    input.inputMode = "decimal";
    input.min = "0";
    input.step = "any";
    input.placeholder = p.price != null ? String(p.price) : "مثال: 900";
    label.appendChild(input);
    box.appendChild(label);

    var row = el("div", "actions");
    var ok = el("button", "btn small call", "سجّل البيع");
    ok.type = "button";
    var cancel = el("button", "btn small ghost", "إلغاء");
    cancel.type = "button";
    cancel.onclick = function () { box.remove(); triggerBtn.disabled = false; };
    row.appendChild(ok);
    row.appendChild(cancel);
    box.appendChild(row);
    cardEl.appendChild(box);
    input.focus();

    ok.onclick = function () {
      var v = input.value === "" ? null : Number(input.value);
      if (v == null || !isFinite(v) || v <= 0) { toast("اكتب سعر البيع", "bad"); return; }
      ok.disabled = true;
      store.markSold(p.id, key, v).then(function () {
        toast("تم تسجيل البيع. شكرًا، ده بيخلي الأسعار أدق.", "ok");
        return load(true);
      }).catch(function () {
        ok.disabled = false;
        toast("معرفتش أسجّل البيع. جرب تاني.", "bad");
      });
    };
  }

  function reopenPost(p, key, btn) {
    btn.disabled = true;
    store.reopen(p.id, key).then(function () {
      toast("رجع للسوق تاني.", "ok");
      return load(true);
    }).catch(function () {
      btn.disabled = false;
      toast("معرفتش أرجّعه. جرب تاني.", "bad");
    });
  }

  function removePost(p, key, btn) {
    if (!window.confirm("تمسح الإعلان خلاص؟")) return;
    btn.disabled = true;
    store.remove(p.id, key).then(function () {
      saveMine(state.mine.filter(function (m) { return m.id !== p.id; }));
      toast("الإعلان اتمسح.", "ok");
      return load(true);
    }).catch(function () {
      btn.disabled = false;
      toast("معرفتش أمسحه. جرب تاني.", "bad");
    });
  }

  function reportPost(p, btn) {
    if (!window.confirm("تبلّغ عن الإعلان ده؟ لو ٣ ناس بلّغوا عنه هيتشال من السوق.")) return;
    btn.disabled = true;
    store.report(p.id, state.device).then(function (added) {
      if (!added) { toast("انت بلّغت عن الإعلان ده قبل كده.", "bad"); return; }
      toast("تم. شكرًا على التنبيه.", "ok");
      return load(true);
    }).catch(function () {
      btn.disabled = false;
      toast("معرفتش أبلّغ. جرب تاني.", "bad");
    });
  }

  function sharePost(p) {
    var url = location.origin + location.pathname + "#p=" + p.id;
    var text = p.crop + " " + L.fmtNum(p.quantity) + " " + p.unit + " في سوق المحاصيل";
    if (navigator.share) {
      navigator.share({ title: "سوق المحاصيل", text: text, url: url }).catch(function () {});
      return;
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast("اللينك اتنسخ.", "ok"); },
        function () { toast(url, ""); });
      return;
    }
    toast(url, "");
  }

  /* ---------------- renders ---------------- */
  function renderMarket() {
    var box = $("#posts");
    var list = L.filterPosts(state.posts, { kind: "offer", q: state.q, crop: state.crop, governorate: state.gov, sort: state.sort });
    box.innerHTML = "";
    var open = list.filter(function (p) { return p.status === "open"; });
    $("#market-count").textContent = list.length
      ? open.length + " عرض معروض" + (list.length !== open.length ? " · " + (list.length - open.length) + " اتباع" : "")
      : "";

    if (!list.length) {
      var any = state.posts.some(function (p) { return p.kind === "offer"; });
      setState($("#market-state"), "<span class='big-ic'>🌱</span>" +
        (any ? "مفيش عرض بالوصف ده. جرب كلمة تانية أو غيّر المحافظة."
             : "مفيش عروض لسه. كن أول واحد ينشر محصوله."));
      return;
    }
    setState($("#market-state"), "");
    list.forEach(function (p) { box.appendChild(card(p)); });
  }

  function renderWants() {
    var box = $("#wants");
    var list = L.filterPosts(state.posts, { kind: "want", q: state.wantsQ, governorate: state.wantsGov, sort: "new" });
    box.innerHTML = "";
    $("#wants-count").textContent = list.length ? list.length + " طلب" : "";
    if (!list.length) {
      setState($("#wants-state"), "<span class='big-ic'>🤝</span>مفيش طلبات شراء دلوقتي. لو انت تاجر، انشر طلبك.");
      return;
    }
    setState($("#wants-state"), "");
    list.forEach(function (p) { box.appendChild(card(p)); });
  }

  function renderChips() {
    var box = $("#chips");
    var crops = L.topCrops(state.posts, 8);
    box.innerHTML = "";
    if (!crops.length) return;
    crops.forEach(function (c) {
      var b = el("button", "chip" + (state.crop === c.crop ? " on" : ""), c.crop);
      b.type = "button";
      b.onclick = function () {
        state.crop = state.crop === c.crop ? "" : c.crop;
        renderChips();
        renderMarket();
      };
      box.appendChild(b);
    });
  }

  function renderPrices() {
    var box = $("#price-cards");
    var dealsBox = $("#deals");
    box.innerHTML = "";
    dealsBox.innerHTML = "";

    var stats = L.priceStats(state.posts, { windowDays: 30 });
    if (!stats.length) {
      $("#deals-title").hidden = true;
      setState($("#prices-state"),
        "<span class='big-ic'>📈</span>لسه مفيش بيوع متسجلة. لما فلاح يسجّل إن محصوله اتباع بالسعر، السعر بيظهر هنا.");
      return;
    }
    setState($("#prices-state"), "");

    stats.forEach(function (s) {
      var c = el("div", "card price-card");
      var top = el("div", "card-top");
      var left = el("div");
      left.appendChild(el("div", "crop", s.crop));
      left.appendChild(el("div", "qty", s.deals === 1 ? "بيع واحد في ٣٠ يوم" : s.deals + " بيوع في ٣٠ يوم"));
      top.appendChild(left);
      var pr = el("div", "price");
      pr.appendChild(document.createTextNode(L.fmtNum(Math.round(s.avgKg)) + " ج"));
      pr.appendChild(el("small", null, "متوسط الكيلو"));
      top.appendChild(pr);
      c.appendChild(top);

      var trend = el("div", "trend");
      if (s.trendPct == null) {
        trend.textContent = "مفيش بيانات كفاية للمقارنة بالشهر اللي فات";
        trend.className = "trend flat";
      } else if (s.trendPct > 0) {
        trend.textContent = "▲ " + s.trendPct + "% عن الشهر اللي فات";
        trend.className = "trend up";
      } else if (s.trendPct < 0) {
        trend.textContent = "▼ " + Math.abs(s.trendPct) + "% عن الشهر اللي فات";
        trend.className = "trend down";
      } else {
        trend.textContent = "زي الشهر اللي فات";
        trend.className = "trend flat";
      }
      c.appendChild(trend);
      if (s.lastKg) {
        c.appendChild(el("div", "meta-line", "آخر بيع: " + L.fmtNum(Math.round(s.lastKg)) + " ج/كيلو · " + L.timeAgo(s.lastAt)));
      }
      box.appendChild(c);
    });

    var deals = L.recentDeals(state.posts, 20);
    if (deals.length) {
      $("#deals-title").hidden = false;
      deals.forEach(function (p) {
        var row = el("div", "deal");
        row.appendChild(el("span", "deal-crop", p.crop));
        row.appendChild(el("span", "deal-price", L.fmtNum(Math.round(L.pricePerKg(p.sold_price, p.unit))) + " ج/كيلو"));
        row.appendChild(el("span", "deal-meta", [p.governorate, p.place].filter(Boolean).join(" - ")));
        row.appendChild(el("span", "deal-meta", L.timeAgo(p.sold_at)));
        dealsBox.appendChild(row);
      });
    }
  }

  function renderMine() {
    var box = $("#mine-posts");
    box.innerHTML = "";
    var ids = state.mine.map(function (m) { return m.id; });
    var mine = state.posts.filter(function (p) { return ids.indexOf(p.id) !== -1; });
    if (!mine.length) {
      setState($("#mine-state"), "<span class='big-ic'>📭</span>لسه منشرتش حاجة من الموبايل ده. اضغط «＋ انشر».");
      return;
    }
    setState($("#mine-state"), "");
    mine.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    mine.forEach(function (p) {
      var rec = state.mine.filter(function (m) { return m.id === p.id; })[0] || {};
      box.appendChild(card(p, { manage: true, key: rec.key }));
    });
  }

  /* ---------------- load ---------------- */
  function load(silent) {
    if (!silent) {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) {}
      if (cached && cached.length) { state.posts = cached; renderAll(); }
    }
    return store.listPosts(90, 500).then(function (rows) {
      state.posts = rows || [];
      state.loaded = true;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(state.posts.slice(0, 200))); } catch (e) {}
      renderAll();
      focusDeepLink();
    }).catch(function (err) {
      if (window.console) console.warn(err);
      if (!state.posts.length) {
        setState($("#market-state"), "<span class='big-ic'>📡</span>مش قادر أجيب الإعلانات. اتأكد من النت واضغط ↻.", true);
      }
    });
  }

  function renderAll() {
    renderChips();
    renderMarket();
    renderWants();
    if (!$("#view-prices").hidden) renderPrices();
    if (!$("#view-mine").hidden) renderMine();
  }

  function focusDeepLink() {
    var m = /#p=([0-9a-fA-F-]+)/.exec(location.hash || "");
    if (!m) return;
    var post = state.posts.filter(function (p) { return p.id === m[1]; })[0];
    if (!post) return;
    go(post.kind === "want" ? "wants" : "market");
    var node = document.querySelector('[data-post-id="' + m[1] + '"]');
    if (!node) return;
    node.classList.add("highlight");
    node.scrollIntoView({ block: "center" });
  }

  /* ---------------- form ---------------- */
  function setErr(name, msg) {
    var e = $('.err[data-for="' + name + '"]');
    if (e) e.textContent = msg || "";
  }
  function clearErrors() {
    document.querySelectorAll(".err").forEach(function (e) { e.textContent = ""; });
    $("#form-err").hidden = true;
  }

  function collect(form) {
    var f = form.elements;
    return {
      kind: state.kind,
      farmer_name: f.farmer_name.value,
      phone: f.phone.value,
      crop: f.crop.value,
      quantity: f.quantity.value,
      unit: f.unit.value,
      price: f.price.value === "" ? null : Number(f.price.value),
      governorate: f.governorate.value || null,
      place: f.place.value || null,
      notes: f.notes.value || null
    };
  }

  function submit(e) {
    e.preventDefault();
    clearErrors();
    var form = e.target;
    var row = collect(form);
    var check = L.validatePost(row);
    if (!check.ok) {
      Object.keys(check.errors).forEach(function (k) { setErr(k, check.errors[k]); });
      var first = Object.keys(check.errors)[0];
      var fld = form.elements[first];
      if (fld) { fld.focus(); }
      toast("فيه حاجة ناقصة فوق", "bad");
      return;
    }

    var btn = $("#publish");
    btn.disabled = true;
    btn.textContent = "بيتنشر…";

    var id = uuid();
    var key = uuid();
    var record = {
      id: id,
      created_at: new Date().toISOString(),
      kind: row.kind,
      farmer_name: L.clean(row.farmer_name),
      phone: L.normalizePhone(row.phone),
      crop: L.clean(row.crop),
      quantity: Number(row.quantity),
      unit: row.unit,
      price: row.price,
      governorate: row.governorate ? L.clean(row.governorate) : null,
      place: row.place ? L.clean(row.place) : null,
      notes: row.notes ? L.clean(row.notes) : null,
      manage_key: key
    };

    store.create(record).then(function () {
      saveMine(state.mine.concat([{ id: id, key: key, kind: row.kind, at: Date.now() }]));
      form.reset();
      toast("تم النشر. إعلانك بقى في " + (row.kind === "want" ? "طلبات التجار" : "السوق") + ".", "ok");
      return load(true).then(function () {
        go(row.kind === "want" ? "wants" : "market");
        var node = document.querySelector('[data-post-id="' + id + '"]');
        if (node) { node.classList.add("highlight"); node.scrollIntoView({ block: "center" }); }
      });
    }).catch(function (err) {
      if (window.console) console.warn(err);
      $("#form-err").hidden = false;
      $("#form-err").textContent = "مش قادر ينشر دلوقتي. اتأكد من النت وجرب تاني.";
      toast("النشر ما تمّش. جرب تاني.", "bad");
    }).then(function () {
      btn.disabled = false;
      btn.textContent = "انشر";
    });
  }

  function setKind(kind) {
    state.kind = kind;
    document.querySelectorAll(".kind").forEach(function (b) {
      var on = b.getAttribute("data-kind") === kind;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("#form-title").textContent = kind === "want" ? "انشر طلب شراء" : "انشر محصولك";
    $("#form-hint").textContent = kind === "want"
      ? "اكتب انت عايز تشتري إيه وكام، والفلاح هيتصل بيك."
      : "اكتب اللي عندك وكام، والتاجر هيتصل بيك على الرقم اللي هتكتبه.";
  }

  /* ---------------- boot ---------------- */
  function fillSelects() {
    var opts = L.GOVERNORATES.map(function (g) { return "<option value='" + g + "'>" + g + "</option>"; }).join("");
    ["#gov", "#gov-wants"].forEach(function (sel) {
      var s = $(sel);
      s.insertAdjacentHTML("beforeend", opts);
    });
    var formGov = document.querySelector('#post-form select[name="governorate"]');
    formGov.insertAdjacentHTML("beforeend", opts);
  }

  document.addEventListener("DOMContentLoaded", function () {
    fillSelects();

    document.querySelectorAll(".tab").forEach(function (t) {
      t.addEventListener("click", function () { go(t.getAttribute("data-view")); });
    });
    $("#btn-publish").addEventListener("click", function () { go("post"); });
    document.querySelectorAll(".kind").forEach(function (b) {
      b.addEventListener("click", function () { setKind(b.getAttribute("data-kind")); });
    });

    var tmr;
    $("#q").addEventListener("input", function () {
      clearTimeout(tmr);
      tmr = setTimeout(function () { state.q = $("#q").value; renderMarket(); }, 120);
    });
    $("#q-wants").addEventListener("input", function () {
      clearTimeout(tmr);
      tmr = setTimeout(function () { state.wantsQ = $("#q-wants").value; renderWants(); }, 120);
    });
    $("#gov").addEventListener("change", function () { state.gov = $("#gov").value; renderMarket(); });
    $("#gov-wants").addEventListener("change", function () { state.wantsGov = $("#gov-wants").value; renderWants(); });
    $("#sort").addEventListener("change", function () { state.sort = $("#sort").value; renderMarket(); });
    $("#refresh").addEventListener("click", function () { load(true).then(function () { toast("اتحدّث.", "ok"); }); });
    $("#post-form").addEventListener("submit", submit);

    window.addEventListener("hashchange", focusDeepLink);
    load(false);
  });

  window.CropApp = { state: state, load: load, go: go };
})();
