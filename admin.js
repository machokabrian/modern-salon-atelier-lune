(function () {
  "use strict";
  var CATS = ["hair", "barber", "nails", "spa"], root = document.getElementById("sections"), msg = document.getElementById("msg");
  var cfg, cl = { apiKey: "", apiSecret: "", remember: false };

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  cl.apiKey = store("cl_key") || ""; cl.apiSecret = store("cl_secret") || ""; cl.remember = !!cl.apiSecret;

  var PROPS = { value: 1, checked: 1, text: 1, className: 1, disabled: 1, htmlFor: 1 };
  function h(tag, props, kids) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k === "text") e.textContent = v;
      else if (PROPS[k] || typeof v === "function") e[k] = v;
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { e.append(c); });
    return e;
  }
  function say(t, cls) { msg.textContent = t; msg.className = cls || ""; }

  function field(label, obj, key, o) {
    o = o || {};
    var inp = h(o.area ? "textarea" : "input", { type: o.type || "text", value: obj[key] == null ? "" : obj[key] });
    inp.oninput = function () { obj[key] = o.type === "number" ? +inp.value : inp.value; if (o.after) o.after(inp.value); };
    if (o.list) inp.setAttribute("list", o.list);
    if (o.ph) inp.placeholder = o.ph;
    if (o.type === "number") { inp.min = o.min; if (o.max != null) inp.max = o.max; inp.step = o.step || 1; inp.inputMode = "decimal"; }
    return h("label", { className: "f" }, [h("span", { text: label }), inp, o.hint ? h("small", { text: o.hint }) : ""]);
  }
  function check(label, obj, key, after) {
    var c = h("input", { type: "checkbox", checked: !!obj[key] });
    c.onchange = function () { obj[key] = c.checked; if (after) after(); };
    return h("label", { className: "chk" }, [c, label]);
  }
  function catSelect(obj, key) {
    var s = h("select");
    CATS.forEach(function (c) { var o = h("option", { value: c, text: cfg.studios[c].name }); s.appendChild(o); });
    s.value = obj[key];
    s.onchange = function () { obj[key] = s.value; };
    return h("label", { className: "f" }, [h("span", { text: "Studio" }), s]);
  }
  function section(title, kids) { return h("details", { open: "" }, [h("summary", { text: title })].concat(kids)); }
  function listBlock(arr, make, blank, addLabel) {
    var wrap = h("div");
    function draw() {
      wrap.textContent = "";
      arr.forEach(function (item, i) {
        var row = h("div", { className: "row" }, make(item));
        row.appendChild(h("button", { type: "button", className: "x", text: "Remove", onclick: function () { arr.splice(i, 1); draw(); } }));
        wrap.appendChild(row);
      });
      wrap.appendChild(h("button", { type: "button", text: addLabel, onclick: function () { arr.push(blank()); draw(); } }));
    }
    draw();
    return wrap;
  }
  function datalist(id, type) {
    var d = h("datalist", { id: id });
    try { Intl.supportedValuesOf(type).forEach(function (v) { d.appendChild(h("option", { value: v })); }); } catch (e) {}
    return d;
  }

  function build() {
    root.textContent = "";
    cfg.chatbot = cfg.chatbot || { on: false, name: "Salon assistant", greeting: "Hi! I’m the salon’s AI assistant. Ask me about services, prices, opening hours or how to book.", extra: "" };
    cfg.payments = cfg.payments || { note: "", methods: [] };
    cfg.payments.deposit = cfg.payments.deposit || { on: false, mode: "fixed", value: 20 };
    cfg.cloudinary = cfg.cloudinary || { cloudName: "", uploadPreset: "" };
    var b = cfg.business;
    var tzBtn = h("button", { type: "button", className: "x", text: "Use this device’s time zone", onclick: function () {
      b.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; build();
    } });

    root.append(
      section("Business and location", [
        field("Business name", b, "name"),
        field("Address shown on the site", b, "address"),
        field("Map search (address or lat,lng)", b, "mapQuery", { hint: "What Google Maps should show and give directions to, for example “Westlands, Nairobi, Kenya” or “-1.2634,36.8008”." }),
        h("div", { className: "grid" }, [
          field("Phone shown on the site", b, "phone"),
          field("WhatsApp number", b, "whatsapp", { type: "tel", hint: "Country code first, digits only. Kenya 0110 922 252 becomes 254110922252." })
        ]),
        field("Time zone", b, "timezone", { list: "tz", ph: "Africa/Nairobi", hint: "Controls “Open now” and the booking times." }), tzBtn,
        h("div", { className: "grid" }, [
          field("Currency code", b, "currency", { list: "cur", ph: "KES", hint: "KES, USD, EUR, GBP, NGN…" }),
          field("Language / region", b, "locale", { ph: "en-KE", hint: "Sets number and date style: en-US, en-GB, fr-FR…" })
        ]),
        datalist("tz", "timeZone"), datalist("cur", "currency")
      ]),
      section("Homepage text", [
        field("Small label above the title", b, "pill"),
        field("Title line 1", b, "line1"), field("Title line 2 (italic)", b, "line2"), field("Title line 3", b, "line3"),
        field("Intro paragraph", b, "intro", { area: true }),
        field("Note above the price list", b, "servicesNote", { area: true })
      ]),
      section("Numbers under the title", [listBlock(cfg.stats, function (s) {
        return [h("div", { className: "grid" }, [field("Number", s, "v"), field("Label", s, "l")])];
      }, function () { return { v: "", l: "" }; }, "Add a number")]),
      section("Photos (Cloudinary)", [
        h("p", { className: "muted", text: "Photos upload to your Cloudinary account using the details in the Publishing section at the bottom." })
      ].concat(["hero", "hair", "barber", "nails", "spa"].map(function (k) {
        var pv = h("img", { className: "pv", src: cfg.images[k], alt: "" });
        var f = field(k === "hero" ? "Main photo link" : cfg.studios[k].name + " photo link", cfg.images, k, { after: function (v) { pv.src = v; } });
        var pick = h("input", { type: "file", accept: "image/*", hidden: "" });
        var btn = h("button", { type: "button", className: "x", text: "Upload from this device", onclick: function () { pick.click(); } });
        pick.onchange = function () { if (pick.files[0]) upload(k, pick.files[0], f.querySelector("input"), pv); };
        f.append(btn, pick, pv);
        return f;
      }))),
      section("Studios", CATS.map(function (c) {
        return h("div", { className: "row" }, [field("Studio name", cfg.studios[c], "name"), field("Description", cfg.studios[c], "desc", { area: true })]);
      })),
      section("Services and prices", [listBlock(cfg.services, function (s) {
        return [field("Service", s, "n"),
          h("div", { className: "grid" }, [field("Length", s, "d", { hint: "45 min, 2 hr, 1 hr 30 min" }), field("Starting price", s, "p", { type: "number", min: 0, step: "any" })]),
          catSelect(s, "c")];
      }, function () { return { n: "", d: "60 min", p: 0, c: "hair" }; }, "Add a service")]),
      section("Opening hours (24-hour clock)", cfg.hours.map(function (d) {
        return h("div", { className: "row" }, [h("strong", { text: d.day }), check("Closed", d, "closed"),
          h("div", { className: "grid" }, [field("Opens at (hour)", d, "open", { type: "number", min: 0, max: 23 }), field("Closes at (hour)", d, "close", { type: "number", min: 1, max: 24 })])]);
      })),
      section("Team", [listBlock(cfg.team, function (t) {
        return [field("Name", t, "name"), field("Role or specialty", t, "role"), catSelect(t, "cat")];
      }, function () { return { name: "", role: "", cat: "hair" }; }, "Add a team member")]),
      section("Payment methods", [
        h("p", { className: "muted", text: "Methods you switch on appear on your website in a Payment options section. Switch them all off to hide it." }),
        field("Message above the methods", cfg.payments, "note", { area: true }),
        h("datalist", { id: "paytypes" }, ["Cash", "Card", "Cash App", "Zelle", "Venmo", "PayPal", "Apple Pay", "M-Pesa", "Bank transfer", "Stripe payment link"].map(function (t) { return h("option", { value: t }); })),
        h("p", { className: "muted", text: "Deposits: after someone books, the site shows how much to pay and your payment buttons. PayPal.me and Cash App links get the amount filled in; a Stripe payment link has a fixed amount, so create one for your deposit. The site cannot tell whether a deposit was paid, so check your account before confirming." }),
        check("Ask for a deposit when someone books", cfg.payments.deposit, "on"),
        (function () {
          var d = cfg.payments.deposit, sel = h("select");
          sel.appendChild(h("option", { value: "fixed", text: "Fixed amount" })); sel.appendChild(h("option", { value: "percent", text: "Percent of the service price" }));
          sel.value = d.mode; sel.onchange = function () { d.mode = sel.value; };
          return h("label", { className: "f" }, [h("span", { text: "Deposit type" }), sel]);
        })(),
        field("Deposit amount (or percent)", cfg.payments.deposit, "value", { type: "number", min: 0, step: "any" }),
        listBlock(cfg.payments.methods, function (m) {
          return [field("Method", m, "type", { list: "paytypes", ph: "Cash App" }),
            field("Details", m, "detail", { hint: "Your $cashtag, @venmo name, Zelle email or phone, M-Pesa number, or a short note." }),
            field("Payment link (optional)", m, "link", { ph: "https://", hint: "Leave empty and a link is built for Cash App, Venmo and PayPal. Paste your Stripe or other payment link here." }),
            check("Show on website", m, "on"), check("Use for deposits", m, "deposit")];
        }, function () { return { type: "", detail: "", link: "", on: true }; }, "Add a payment method")
      ]),
      section("AI chat assistant", [
        h("p", { className: "muted", text: "A chat button on your website where Gemini answers customers using your services, prices, hours and payment details. It cannot confirm bookings. The Gemini key is kept in Vercel, never on this page." }),
        check("Show the chat assistant on my website", cfg.chatbot, "on"),
        field("Assistant name", cfg.chatbot, "name"),
        field("First message customers see", cfg.chatbot, "greeting", { area: true }),
        field("Extra things the assistant should know", cfg.chatbot, "extra", { area: true, hint: "For example: parking, cancellation policy, products you use, languages you speak, what to bring." })
      ]),
      section("Colors", [h("div", { className: "grid" }, [field("Main color", b, "accent", { type: "color", hint: "Buttons and the booking band. Pick a darker color." }), field("Gold accent", b, "brass", { type: "color" })])]),
      section("Publishing (Cloudinary)", [
        h("p", { className: "muted", text: "Find these on the Cloudinary dashboard under Settings, API Keys. The API key and secret stay on this device only and are never added to your website." }),
        field("Cloud name", cfg.cloudinary, "cloudName", { hint: "Also put this once in the site’s config.json so visitors’ browsers know where to look." }),
        field("API key", cl, "apiKey", { after: persist }),
        field("API secret", cl, "apiSecret", { type: "password", after: persist }),
        check("Remember the secret on this device", cl, "remember", persist)
      ])
    );
  }
  function sign(p) {
    var str = Object.keys(p).sort().map(function (k) { return k + "=" + p[k]; }).join("&") + cl.apiSecret.trim();
    return crypto.subtle.digest("SHA-1", new TextEncoder().encode(str)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  function cloudUpload(kind, file, extra) {
    var c = cfg.cloudinary;
    if (!c.cloudName.trim() || !cl.apiKey.trim() || !cl.apiSecret.trim()) return Promise.reject(new Error("Fill in the Publishing section: cloud name, API key and API secret."));
    var p = Object.assign({ timestamp: Math.floor(Date.now() / 1000) }, extra);
    return sign(p).then(function (sig) {
      var fd = new FormData();
      fd.append("file", file); fd.append("api_key", cl.apiKey.trim()); fd.append("signature", sig);
      Object.keys(p).forEach(function (k) { fd.append(k, p[k]); });
      return fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(c.cloudName.trim()) + "/" + kind + "/upload", { method: "POST", body: fd });
    }).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || "Upload failed"); return j; });
    });
  }
  function upload(key, file, input, pv) {
    say("Uploading photo…");
    cloudUpload("image", file, { folder: "salon" }).then(function (j) {
      var url = j.secure_url.replace("/upload/", "/upload/f_auto,q_auto,w_" + (key === "hero" ? 1000 : 700) + "/");
      cfg.images[key] = url; input.value = url; pv.src = url;
      say("Photo uploaded. Press Publish to put it on your site.", "good");
    }).catch(function (e) { say("Cloudinary says: " + e.message, "bad"); });
  }

  function persist() { store("cl_key", cl.apiKey); store("cl_secret", cl.remember ? cl.apiSecret : null); }

  function problem() {
    var b = cfg.business;
    if (!b.name.trim()) return "Enter the business name.";
    if (b.whatsapp.replace(/\D/g, "").length < 9) return "The WhatsApp number needs the country code, digits only.";
    try { new Intl.DateTimeFormat("en", { timeZone: b.timezone }); } catch (e) { return "Time zone not recognised. Example: Africa/Nairobi."; }
    try { new Intl.NumberFormat(b.locale, { style: "currency", currency: b.currency }); } catch (e) { return "Currency or language code not recognised. Example: KES and en-KE."; }
    for (var i = 0; i < cfg.hours.length; i++) { var d = cfg.hours[i]; if (!d.closed && !(d.open < d.close)) return d.day + ": closing time must be after opening time."; }
    if (!cfg.services.length) return "Add at least one service.";
    var D = cfg.payments.deposit;
    if (D.on) {
      if (!(D.value > 0) || (D.mode === "percent" && D.value > 100)) return "Enter a deposit amount above 0 (a percent cannot be over 100).";
      if (!cfg.payments.methods.some(function (m) { return m.on && m.deposit && m.type; })) return "Tick “Use for deposits” on at least one payment method.";
    }
    var bad = cfg.payments.methods.filter(function (m) { return m.link && !/^https?:\/\//i.test(m.link.trim()); })[0];
    if (bad) return "The payment link for " + (bad.type || "a method") + " must start with https://";
    return "";
  }

  document.getElementById("publish").onclick = function () {
    var p = problem(); if (p) return say(p, "bad");
    persist();
    say("Publishing…");
    var file = new Blob([JSON.stringify(cfg, null, 2)], { type: "application/json" });
    cloudUpload("raw", file, { public_id: "salon/config.json", overwrite: "true", invalidate: "true" }).then(function () {
      say("Published to Cloudinary. Your website shows the changes within a few minutes.", "good");
    }).catch(function (e) { say("Could not publish: " + e.message, "bad"); });
  };

  document.getElementById("download").onclick = function () {
    var a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 2)], { type: "application/json" })), download: "config.json" });
    a.click(); say("Downloaded as a backup copy.", "good");
  };
  var file = document.getElementById("file");
  document.getElementById("import").onclick = function () { file.click(); };
  file.onchange = function () {
    var r = new FileReader();
    r.onload = function () { try { cfg = JSON.parse(r.result); build(); say("File loaded. Press Publish to save it.", "good"); } catch (e) { say("That file is not a valid config.json.", "bad"); } };
    if (file.files[0]) r.readAsText(file.files[0]);
  };

  function load(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error("not found"); return r.json(); }); }
  load("config.json?v=" + Date.now()).then(function (local) {
    var cn = local.cloudinary && local.cloudinary.cloudName;
    if (!cn) return local;
    return load("https://res.cloudinary.com/" + encodeURIComponent(cn) + "/raw/upload/salon/config.json?v=" + Date.now()).catch(function () { return local; });
  }).then(function (c) { cfg = c; build(); })
    .catch(function () { say("Could not load config.json. Open this page from your website address, or use Import file.", "bad"); });
})();
