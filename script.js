function showProblem(text) {
  document.body.insertAdjacentHTML("afterbegin", '<p style="padding:1rem;text-align:center;color:#b3261e">' + text + "</p>");
}
function loadJSON(u) {
  return fetch(u).then(function (r) {
    if (!r.ok) throw new Error(u.split("?")[0] + " was not found (error " + r.status + ")");
    return r.json();
  });
}
// config.json in the site is the starting copy; if a Cloudinary cloud name is set, the latest published copy is used
loadJSON("config.json?v=" + Date.now()).then(function (local) {
  var cn = local.cloudinary && local.cloudinary.cloudName;
  if (!cn) return local;
  return loadJSON("https://res.cloudinary.com/" + encodeURIComponent(cn) + "/raw/upload/salon/config.json?v=" + Date.now())
    .catch(function () { return local; });
}).then(function (cfg) {
  try { boot(cfg); } catch (e) { showProblem("The page could not start: " + e.message + ". Make sure index.html, style.css and script.js are all the latest versions."); }
}, function (e) {
  showProblem("Could not load the site content: " + e.message);
});

function boot(cfg) {
  "use strict";
  var B = cfg.business, WHATSAPP = B.whatsapp.replace(/\D/g, ""), DEST = B.mapQuery;
  var CATS = ["hair", "barber", "nails", "spa"], studios = {}, specialists = {};
  CATS.forEach(function (c) {
    studios[c] = cfg.studios[c].name;
    specialists[c] = cfg.team.filter(function (t) { return t.cat === c; }).map(function (t) { return t.name; });
  });
  var services = cfg.services;
  var hours = cfg.hours.map(function (h) { return [h.day, h.closed ? null : [h.open, h.close]]; });

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function money(n) {
    try { return new Intl.NumberFormat(B.locale, { style: "currency", currency: B.currency, maximumFractionDigits: 0 }).format(n); }
    catch (e) { return B.currency + " " + n; }
  }
  function fmtHour(h) { return ((h + 11) % 12 + 1) + (h >= 12 ? "pm" : "am"); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function isoDate(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function nakuruNow() {   // the salon’s own local time, whatever the visitor’s device says
    try { return new Date(new Date().toLocaleString("en-US", { timeZone: B.timezone })); } catch (e) { return new Date(); }
  }


  // contact details are applied first and on their own, so nothing else can stop them
  function applyContacts() {
    $("#addr").textContent = B.address || "";
    var ph = $("#phoneLink");
    ph.textContent = B.phone || "";
    ph.href = "tel:" + (B.phone || "").replace(/[^\d+]/g, "");
    $("#waBtn").href = "https://wa.me/" + WHATSAPP;
    $(".map").src = "https://www.google.com/maps?q=" + encodeURIComponent(B.mapQuery || B.address || "") + "&z=15&output=embed";
  }
  // payment methods added in the admin page; hidden when none are switched on
  function activePayments() {
    return ((cfg.payments && cfg.payments.methods) || []).filter(function (m) { return m.on && m.type; });
  }
  function payLink(m) {
    var d = (m.detail || "").trim(), t = m.type.toLowerCase(), l = (m.link || "").trim();
    if (!l && d) {
      if (t.indexOf("cash app") > -1) l = "https://cash.app/$" + d.replace(/^\$/, "");
      else if (t.indexOf("venmo") > -1) l = "https://venmo.com/u/" + d.replace(/^@/, "");
      else if (t.indexOf("paypal") > -1) l = /^https?:/i.test(d) ? d : "https://paypal.me/" + d;
    }
    return /^https?:\/\//i.test(l) ? l : "";
  }
  // creates the payment section and deposit area if an older index.html is still on the site
  function ensurePaymentMarkup() {
    if (!$("#pay")) {
      var sec = document.createElement("section"), v = $("#visit");
      sec.id = "pay"; sec.style.display = "none";
      sec.innerHTML = '<div class="wrap"><h2>Payment options</h2><p class="lead" id="payNote"></p><div class="pay-grid" id="payList"></div></div>';
      v.parentNode.insertBefore(sec, v);
    }
    if (!$("#depositBox") && $("#okText")) {
      var d = document.createElement("div");
      d.id = "depositBox";
      $("#okText").insertAdjacentElement("afterend", d);
    }
  }
  function applyPayments() {
    ensurePaymentMarkup();
    var list = activePayments(), sec = $("#pay");
    if (!list.length) { sec.style.display = "none"; return; }
    sec.style.display = "";
    $("#payNote").textContent = (cfg.payments && cfg.payments.note) || "";
    var box = $("#payList"); box.textContent = "";
    list.forEach(function (m) {
      var d = document.createElement("div"), h = document.createElement("h3"), p = document.createElement("p");
      d.className = "pay-card"; h.textContent = m.type; p.textContent = m.detail || "";
      d.append(h, p);
      var url = payLink(m);
      if (url) {
        var a = document.createElement("a");
        a.className = "btn small"; a.href = url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Pay with " + m.type;
        d.appendChild(a);
      } else if (m.detail && /[@$\d]/.test(m.detail) && m.detail.length < 60) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "btn small ghost"; b.textContent = "Copy details";
        b.onclick = function () {
          try { navigator.clipboard.writeText(m.detail).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy details"; }, 2000); }); } catch (e) {}
        };
        d.appendChild(b);
      }
      box.appendChild(d);
    });
  }

  // deposit: a fixed amount or a percent of the service price, capped at the price
  function depositFor(svc) {
    var D = (cfg.payments && cfg.payments.deposit) || {};
    if (!D.on || !(D.value > 0)) return 0;
    var amt = D.mode === "percent" ? Math.round(svc.p * D.value / 100) : D.value;
    return Math.max(0, Math.min(amt, svc.p));
  }
  // payment link with the amount filled in where the service allows it (PayPal.me, Cash App, Venmo)
  function depositLink(m, amt) {
    var u = payLink(m);
    if (!u) return "";
    if (/paypal\.me\//i.test(u)) return u.replace(/\/+$/, "") + "/" + amt + B.currency;
    if (/cash\.app\//i.test(u)) return u.replace(/\/+$/, "") + "/" + amt;
    if (/venmo\.com\//i.test(u)) return u + (u.indexOf("?") > -1 ? "&" : "?") + "txn=pay&amount=" + amt + "&note=" + encodeURIComponent("Deposit");
    return u;
  }
  function showDeposit(amt) {
    var box = $("#depositBox"), methods = activePayments().filter(function (m) { return m.deposit; });
    box.textContent = "";
    if (!(amt > 0) || !methods.length) return;
    var t = document.createElement("p");
    t.className = "dep"; t.textContent = "To secure your booking, pay a deposit of " + money(amt) + ", then send your request.";
    box.appendChild(t);
    methods.forEach(function (m) {
      var url = depositLink(m, amt), el;
      if (url) {
        el = document.createElement("a");
        el.className = "btn small"; el.href = url; el.target = "_blank"; el.rel = "noopener";
        el.textContent = "Pay " + money(amt) + " with " + m.type;
      } else {
        el = document.createElement("p");
        el.textContent = m.type + (m.detail ? ": " + m.detail : "");
      }
      box.appendChild(el);
    });
  }

  // AI chat assistant (answers come from /api/chat, which uses Gemini)
  function setupChat() {
    var C = cfg.chatbot;
    if (!C || !C.on) return;
    var el = function (t, c, txt) { var e = document.createElement(t); if (c) e.className = c; if (txt) e.textContent = txt; return e; };
    var fab = el("button", "chat-fab", "Chat with us"), panel = el("div", "chat-panel"), history = [], busy = false, greeted = false;
    fab.type = "button"; fab.setAttribute("aria-expanded", "false");
    panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", C.name || "Assistant");
    var head = el("div", "chat-head"), title = el("div", "", C.name || "Salon assistant"), close = el("button", "", "×");
    title.appendChild(el("small", "", "AI assistant")); close.type = "button"; close.setAttribute("aria-label", "Close chat");
    head.append(title, close);
    var log = el("div", "chat-log"), chips = el("div", "chat-chips"), form = el("form", "chat-form");
    log.setAttribute("aria-live", "polite");
    var input = el("input"), go = el("button", "", "Send");
    input.type = "text"; input.maxLength = 500; input.placeholder = "Type your question"; input.setAttribute("aria-label", "Your message"); go.type = "submit";
    form.append(input, go);
    var wa = el("a", "chat-wa", "Prefer a person? Chat on WhatsApp");
    wa.href = "https://wa.me/" + WHATSAPP; wa.target = "_blank"; wa.rel = "noopener";
    function add(role, text) { var b = el("div", "chat-msg " + role, text); log.appendChild(b); log.scrollTop = log.scrollHeight; return b; }
    function send(text) {
      text = text.trim();
      if (!text || busy) return;
      busy = true; chips.style.display = "none";
      add("user", text); history.push({ role: "user", text: text });
      var wait = add("bot", "…");
      fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history, debug: location.hash === "#chatdebug" }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error || "error") + (j.detail ? " [" + j.detail + "]" : "")); return j; }); })
        .then(function (j) { wait.textContent = j.reply; history.push({ role: "bot", text: j.reply }); })
        .catch(function (e) {
          // add #chatdebug to the page address to see the real reason while testing
          wait.textContent = /^Too many/.test(e.message) ? e.message
            : location.hash === "#chatdebug" ? "Debug: " + e.message
            : "Sorry, I can’t answer right now. Please message us on WhatsApp and we will help.";
          history.pop();
        })
        .then(function () { busy = false; log.scrollTop = log.scrollHeight; });
    }
    ["Prices", "Opening hours", "How do I book?"].forEach(function (q) {
      var b = el("button", "", q); b.type = "button"; b.onclick = function () { send(q); }; chips.appendChild(b);
    });
    form.onsubmit = function (e) { e.preventDefault(); var v = input.value; input.value = ""; send(v); };
    function toggle(open) {
      panel.hidden = !open; fab.setAttribute("aria-expanded", open);
      if (open) { if (!greeted) { add("bot", C.greeting || "Hi! How can I help?"); greeted = true; } input.focus(); }
    }
    fab.onclick = function () { toggle(panel.hidden); };
    close.onclick = function () { toggle(false); fab.focus(); };
    panel.append(head, log, chips, form, wa);
    document.body.append(panel, fab);
  }

  function applyContent() {
    var mk = function (t, txt) { var e = document.createElement(t); if (txt != null) e.textContent = txt; return e; };
    document.title = B.name;
    var words = B.name.trim().split(" "), last = words.pop(), logo = $(".logo");
    logo.textContent = words.length ? words.join(" ") + " " : "";
    logo.appendChild(mk("b", last));
    $(".pill").textContent = B.pill;
    var h1 = $(".hero h1"); h1.textContent = B.line1;
    h1.append(mk("br"), mk("span", B.line2), mk("br"), B.line3);
    $(".hero-copy>p").textContent = B.intro;
    $("#services .lead").textContent = B.servicesNote;
    var st = $(".stats"); st.textContent = "";
    cfg.stats.forEach(function (x) { var d = mk("div"); d.append(mk("b", x.v), mk("span", x.l)); st.appendChild(d); });
    $(".mirror img").src = cfg.images.hero;
    $$(".mini span").forEach(function (m, i) { m.textContent = studios[CATS[i]].split(" ")[0]; });
    $$(".house-card").forEach(function (c) {
      var k = c.dataset.cat;
      $("img", c).src = cfg.images[k]; $("h3", c).textContent = studios[k]; $("p", c).textContent = cfg.studios[k].desc;
    });
    $$(".tab").forEach(function (t) {
      var k = t.dataset.cat;
      if (k === "all") return;
      t.textContent = studios[k];
      if (!services.some(function (s) { return s.c === k; })) t.style.display = "none";
    });
    var tm = $(".team"); tm.textContent = "";
    cfg.team.forEach(function (p) {
      var d = mk("div"); d.className = "person"; d.dataset.cat = p.cat;
      var av = mk("div", p.name.charAt(0).toUpperCase()); av.className = "avatar";
      d.append(av, mk("h3", p.name), mk("p", p.role)); tm.appendChild(d);
    });
    // no team members added in the admin page means no team section and no specialist choice
    var hasTeam = cfg.team.length > 0;
    $("#team").style.display = hasTeam ? "" : "none";
    $$('a[href="#team"]').forEach(function (a) { (a.closest("li") || a).style.display = hasTeam ? "" : "none"; });
    $("#stylist").closest(".field").style.display = hasTeam ? "" : "none";
    $("footer .wrap span").textContent = "© " + new Date().getFullYear() + " " + B.name;
    var css = document.createElement("style");
    css.textContent = ":root{--accent:" + B.accent + ";--brass:" + B.brass + "}";
    document.head.appendChild(css);
  }
  try { applyContacts(); } catch (e) { showProblem("Contact details could not load: " + e.message); }
  try { applyContent(); } catch (e) { showProblem("Some content could not load: " + e.message); }
  try { setupChat(); } catch (e) { console.warn("Chat could not start", e); }
  try { applyPayments(); } catch (e) { showProblem("Payment options could not load: " + e.message); }

  /* ---------- service list, tabs, booking select ---------- */
  var list = $("#serviceList"), select = $("#service"), stylist = $("#stylist");
  var currentCat = "all";

  Object.keys(studios).forEach(function (cat) {
    var g = document.createElement("optgroup");
    g.label = studios[cat];
    services.forEach(function (s, i) {
      if (s.c !== cat) return;
      var o = document.createElement("option");
      o.value = i;
      o.textContent = s.n + " (from " + money(s.p) + ")";
      g.appendChild(o);
    });
    select.appendChild(g);
  });

  function fillSpecialists() {
    var cat = services[select.value].c, prev = stylist.value;
    stylist.innerHTML = "";
    ["Any specialist"].concat(specialists[cat]).forEach(function (name) {
      var o = document.createElement("option");
      o.textContent = name;
      stylist.appendChild(o);
    });
    if ($$("option", stylist).some(function (o) { return o.textContent === prev; })) stylist.value = prev;
  }
  select.addEventListener("change", fillSpecialists);
  fillSpecialists();

  function bookService(i) {
    select.value = i;
    fillSpecialists();
    buildTimes();
    $("#book").scrollIntoView();
    select.focus({ preventScroll: true });
  }

  function renderServices(cat) {
    currentCat = cat;
    list.innerHTML = "";
    $$(".tab").forEach(function (t) {
      var on = t.dataset.cat === cat;
      t.classList.toggle("active", on);
      t.setAttribute("aria-pressed", on);
    });
    services.forEach(function (s, i) {
      if (cat !== "all" && s.c !== cat) return;
      var r = document.createElement("div");
      r.className = "row";
      r.innerHTML = '<div><b></b><small></small></div><span class="price"></span><button class="link" type="button">Book</button>';
      $("b", r).textContent = s.n;
      $("small", r).textContent = studios[s.c] + ", " + s.d;
      $(".price", r).textContent = money(s.p);
      var btn = $(".link", r);
      btn.setAttribute("aria-label", "Book " + s.n);
      btn.onclick = function () { bookService(i); };
      list.appendChild(r);
    });
  }
  $$(".tab").forEach(function (t) {
    t.setAttribute("aria-pressed", t.classList.contains("active"));
    t.onclick = function () { renderServices(t.dataset.cat); };
  });
  renderServices("all");

  /* house cards: show the real starting price, and open that studio’s menu */
  $$(".house-card").forEach(function (card) {
    var cat = card.dataset.cat;
    var any = services.some(function (s) { return s.c === cat; });
    if (!any) { card.style.display = "none"; return; }
    var min = Math.min.apply(null, services.filter(function (s) { return s.c === cat; }).map(function (s) { return s.p; }));
    $("span", card).textContent = "From " + money(min);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    function open() { renderServices(cat); $("#services").scrollIntoView(); }
    card.onclick = open;
    card.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
  });

  /* ---------- opening hours and open-now status ---------- */
  var now = nakuruNow(), today = now.getDay(), tbl = $("#hours");
  hours.forEach(function (h, i) {
    var tr = document.createElement("tr");
    if (i === today) tr.className = "today";
    tr.innerHTML = "<td></td><td></td>";
    tr.children[0].textContent = h[0];
    tr.children[1].textContent = h[1] ? fmtHour(h[1][0]) + " to " + fmtHour(h[1][1]) : "Closed";
    tbl.appendChild(tr);
  });

  (function status() {
    var dot = $(".dot"), txt = $("#statusText");
    var hr = now.getHours() + now.getMinutes() / 60, t = hours[today][1];
    if (t && hr >= t[0] && hr < t[1]) {
      dot.classList.add("on");
      txt.textContent = "Open now until " + fmtHour(t[1]);
      return;
    }
    for (var k = 0; k < 8; k++) {
      var d = (today + k) % 7, w = hours[d][1];
      if (!w || (k === 0 && hr >= w[0])) continue;
      txt.textContent = "Closed now. Opens " + (k === 0 ? "today" : k === 1 ? "tomorrow" : hours[d][0]) + " at " + fmtHour(w[0]);
      return;
    }
    txt.textContent = "Closed now";
  })();

  /* ---------- booking form (sends the request on WhatsApp) ---------- */
  var dateEl = $("#date"), timeEl = $("#time"), err = $("#err"), form = $("#form"), ok = $("#ok");
  dateEl.min = isoDate(now);

  // service length in minutes, from text like "45 min", "2 hr" or "1 hr 30 min"
  function minutesOf(text) {
    var h = /(\d+)\s*hr/.exec(text), m = /(\d+)\s*min/.exec(text);
    return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
  }
  function fmtTime(total) {
    var h = Math.floor(total / 60), m = total % 60;
    return ((h + 11) % 12 + 1) + ":" + pad(m) + (h >= 12 ? "pm" : "am");
  }
  function timeOption(value, label) {
    var o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    timeEl.appendChild(o);
  }
  // half-hour start times that fit the service before closing; today’s past times are hidden
  function buildTimes() {
    var prev = timeEl.value, date = dateEl.value;
    timeEl.innerHTML = "";
    timeEl.disabled = true;
    if (!date) { timeOption("", "Choose a date first"); return; }
    var w = hours[new Date(date + "T12:00:00").getDay()][1];
    if (!w) { timeOption("", "Closed on this day"); return; }
    var n = nakuruNow(), earliest = date === isoDate(n) ? n.getHours() * 60 + n.getMinutes() + 30 : 0;
    var last = w[1] * 60 - minutesOf(services[select.value].d), count = 0;
    timeOption("", "Select a time");
    for (var m = w[0] * 60; m <= last; m += 30) {
      if (m < earliest) continue;
      timeOption(m, fmtTime(m));
      count++;
    }
    if (!count) { timeEl.innerHTML = ""; timeOption("", "No times left. Pick another day"); return; }
    timeEl.disabled = false;
    if (prev && $$("option", timeEl).some(function (o) { return o.value === prev; })) timeEl.value = prev;
  }
  dateEl.addEventListener("change", buildTimes);
  select.addEventListener("change", buildTimes);

  $("#submit").onclick = function () {
    var name = $("#name").value.trim(), phone = $("#phone").value.trim(), date = dateEl.value;
    if (!date) { err.textContent = "Choose a date for your visit."; dateEl.focus(); return; }
    var day = new Date(date + "T12:00:00").getDay();
    if (!hours[day][1]) { err.textContent = "We are closed on " + hours[day][0] + "s. Choose another date."; dateEl.focus(); return; }
    if (!timeEl.value) { err.textContent = "Choose a time for your visit."; timeEl.focus(); return; }
    if (!name) { err.textContent = "Enter your name."; $("#name").focus(); return; }
    if (phone.replace(/\D/g, "").length < 9) { err.textContent = "Enter a phone number we can reach on WhatsApp."; $("#phone").focus(); return; }
    err.textContent = "";

    var s = services[select.value], who = stylist.value, amt = depositFor(s);
    var when = new Date(date + "T12:00:00").toLocaleDateString(B.locale, { weekday: "long", day: "numeric", month: "long" });
    var at = timeEl.options[timeEl.selectedIndex].textContent;
    var msg = "Hello " + B.name + ", I would like to book " + s.n + " (" + studios[s.c] + ", from " + money(s.p) + ") with " +
      (who === "Any specialist" ? "the first available specialist" : who) + " on " + when + " at " + at + ". Name: " + name + ". Phone: " + phone + "." + (amt > 0 ? " Deposit due: " + money(amt) + "." : "");

    $("#okText").textContent = "Thanks, " + name + ". Your request for " + s.n.toLowerCase() + " on " + when + " at " + at +
      " is ready. Send it on WhatsApp and we will confirm within 1 hour." +
      (activePayments().length ? " You can pay by " + activePayments().map(function (m) { return m.type; }).join(", ") + "." : "");
    var a = $("#waLink");
    if (!a) {
      a = document.createElement("a");
      a.id = "waLink";
      a.className = "btn";
      a.target = "_blank";
      a.rel = "noopener";
      $("#depositBox").insertAdjacentElement("afterend", a);
    }
    a.textContent = "Send on WhatsApp";
    a.href = "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(msg);

    showDeposit(amt);
    form.style.display = "none";
    ok.style.display = "block";
  };
  $("#again").onclick = function () { form.style.display = "block"; ok.style.display = "none"; };

  /* ---------- directions from the visitor’s live location ---------- */
  var dirBtn = $("#dirBtn"), dirMsg = $("#dirMsg");
  var base = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(DEST);
  dirBtn.onclick = function () {
    if (!navigator.geolocation) { window.open(base, "_blank", "noopener"); return; }
    dirMsg.textContent = "Finding your location…";
    navigator.geolocation.getCurrentPosition(function (p) {
      dirMsg.textContent = "";
      window.open(base + "&origin=" + p.coords.latitude + "," + p.coords.longitude, "_blank", "noopener");
    }, function () {
      dirMsg.textContent = "Location is off. Opening directions without it.";
      window.open(base, "_blank", "noopener");
    }, { timeout: 8000 });
  };

  /* ---------- mobile menu and theme ---------- */
  var drawer = $("#drawer"), menuBtn = $("#menuBtn");
  menuBtn.onclick = function () {
    var open = drawer.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  drawer.addEventListener("click", function (e) {
    if (e.target.tagName === "A") {
      drawer.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    }
  });
  $("#themeBtn").onclick = function () {
    var r = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)").matches;
    var cur = r.getAttribute("data-theme") || (dark ? "dark" : "light");
    r.setAttribute("data-theme", cur === "dark" ? "light" : "dark");
  };
}
