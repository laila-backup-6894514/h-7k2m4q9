/* منطق نقي: تحقق، فلترة، إحصائيات أسعار، ثقة. مشترك بين الموقع والاختبارات. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CropLogic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var UNITS = ["كيلو", "قنطار", "طن", "شيكارة", "كرتونة"];
  var KG_PER_UNIT = { "كيلو": 1, "قنطار": 100, "طن": 1000 };

  var GOVERNORATES = [
    "القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "الشرقية", "المنوفية", "القليوبية",
    "البحيرة", "الغربية", "كفر الشيخ", "دمياط", "بورسعيد", "الإسماعيلية", "السويس",
    "شمال سيناء", "جنوب سيناء", "الفيوم", "بني سويف", "المنيا", "أسيوط", "سوهاج",
    "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد", "مطروح"
  ];

  function clean(v) { return String(v == null ? "" : v).trim(); }

  function normalizePhone(v) {
    var p = clean(v).replace(/[^\d+]/g, "");
    if (p.indexOf("+20") === 0) p = "0" + p.slice(3);
    else if (p.indexOf("0020") === 0) p = "0" + p.slice(4);
    else if (p.indexOf("20") === 0 && p.length === 12) p = "0" + p.slice(2);
    p = p.replace(/\D/g, "");
    return p;
  }

  function validPhone(p) { return /^01[0125][0-9]{8}$/.test(clean(p)); }

  function phoneForDial(p) {
    var n = normalizePhone(p);
    return n ? "+20" + n.slice(1) : "";
  }

  function phoneForWhatsApp(p) {
    var n = normalizePhone(p);
    return n ? "20" + n.slice(1) : "";
  }

  function kgPerUnit(unit) { return KG_PER_UNIT[unit] || null; }

  function pricePerKg(price, unit) {
    var f = kgPerUnit(unit);
    if (f == null) return null;
    var n = Number(price);
    if (!isFinite(n) || n <= 0) return null;
    return n / f;
  }

  function fmtNum(n) {
    if (n == null || !isFinite(Number(n))) return "";
    var v = Math.round(Number(n) * 100) / 100;
    var parts = String(v).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  function fmtPrice(n) {
    if (n == null || !isFinite(Number(n))) return "";
    var v = Math.round(Number(n) * 100) / 100;
    return fmtNum(v) + " ج";
  }

  function timeAgo(iso, now) {
    var t = new Date(iso).getTime();
    if (!t) return "";
    var ms = (now == null ? Date.now() : now) - t;
    if (ms < 0) ms = 0;
    var m = Math.floor(ms / 60000);
    if (m < 1) return "دلوقتي";
    if (m < 60) return "من " + m + " دقيقة";
    var h = Math.floor(m / 60);
    if (h < 24) return "من " + h + " ساعة";
    var d = Math.floor(h / 24);
    if (d === 1) return "امبارح";
    if (d === 2) return "من يومين";
    if (d < 11) return "من " + d + " أيام";
    return "من " + d + " يوم";
  }

  function daysBetween(a, b) {
    return Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
  }

  /* ---------------- تحقق ---------------- */
  function validatePost(row) {
    var e = {};
    var name = clean(row.farmer_name);
    var phone = normalizePhone(row.phone);
    var crop = clean(row.crop);
    var qty = Number(row.quantity);
    var price = row.price === "" || row.price == null ? null : Number(row.price);

    if (name.length < 2) e.farmer_name = "اكتب اسمك";
    else if (name.length > 60) e.farmer_name = "الاسم طويل أوي";
    if (!validPhone(phone)) e.phone = "رقم الموبايل لازم 11 رقم ويبدأ بـ 01";
    if (crop.length < 2) e.crop = "اكتب اسم المحصول";
    else if (crop.length > 60) e.crop = "اسم المحصول طويل أوي";
    if (!isFinite(qty) || qty <= 0) e.quantity = "اكتب الكمية";
    else if (qty > 1000000) e.quantity = "الكمية كبيرة أوي";
    if (UNITS.indexOf(row.unit) === -1) e.unit = "اختار الوحدة";
    if (price != null && (!isFinite(price) || price < 0)) e.price = "السعر غلط";
    else if (price != null && price > 1000000) e.price = "السعر كبير أوي";
    if (clean(row.notes).length > 300) e.notes = "الكلام زيادة عن ٣٠٠ حرف";

    return { ok: Object.keys(e).length === 0, errors: e };
  }

  /* ---------------- فلترة وترتيب ---------------- */
  function matchesQuery(p, q) {
    q = clean(q).toLowerCase();
    if (!q) return true;
    var hay = [p.crop, p.place, p.farmer_name, p.governorate, p.notes].join(" ").toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function filterPosts(posts, opts) {
    opts = opts || {};
    var out = (posts || []).filter(function (p) {
      if (p.status === "hidden") return false;
      if (opts.kind && p.kind !== opts.kind) return false;
      if (opts.crop && clean(p.crop) !== clean(opts.crop)) return false;
      if (opts.governorate && clean(p.governorate) !== clean(opts.governorate)) return false;
      if (!matchesQuery(p, opts.q)) return false;
      return true;
    });

    var sort = opts.sort || "new";
    out.sort(function (a, b) {
      if (sort === "cheap" || sort === "expensive") {
        var pa = pricePerKg(a.price, a.unit), pb = pricePerKg(b.price, b.unit);
        if (pa == null && pb == null) return new Date(b.created_at) - new Date(a.created_at);
        if (pa == null) return 1;
        if (pb == null) return -1;
        return sort === "cheap" ? pa - pb : pb - pa;
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });
    return out;
  }

  function topCrops(posts, n) {
    var counts = {};
    (posts || []).forEach(function (p) {
      if (p.kind !== "offer" || p.status !== "open") return;
      var c = clean(p.crop);
      if (c) counts[c] = (counts[c] || 0) + 1;
    });
    return Object.keys(counts)
      .sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b, "ar"); })
      .slice(0, n || 8)
      .map(function (c) { return { crop: c, count: counts[c] }; });
  }

  /* ---------------- إحصائيات الأسعار ---------------- */
  function priceStats(posts, opts) {
    opts = opts || {};
    var windowDays = opts.windowDays || 30;
    var now = opts.now == null ? Date.now() : opts.now;
    var cur = now - windowDays * 86400000;
    var prev = cur - windowDays * 86400000;
    var byCrop = {};

    (posts || []).forEach(function (p) {
      if (p.status !== "sold" || p.sold_price == null || !p.sold_at) return;
      var perKg = pricePerKg(p.sold_price, p.unit);
      if (perKg == null) return;
      var t = new Date(p.sold_at).getTime();
      if (!t || t < prev) return;
      var key = clean(p.crop);
      if (!key) return;
      var rec = byCrop[key] || (byCrop[key] = { crop: key, deals: 0, sumKg: 0, prevDeals: 0, prevSumKg: 0, lastAt: null, lastKg: null });
      if (t >= cur) {
        rec.deals++;
        rec.sumKg += perKg;
        if (!rec.lastAt || t > new Date(rec.lastAt).getTime()) { rec.lastAt = p.sold_at; rec.lastKg = perKg; }
      } else {
        rec.prevDeals++;
        rec.prevSumKg += perKg;
      }
    });

    return Object.keys(byCrop).map(function (k) {
      var r = byCrop[k];
      var avg = r.deals ? r.sumKg / r.deals : null;
      var prevAvg = r.prevDeals ? r.prevSumKg / r.prevDeals : null;
      var trend = (avg != null && prevAvg != null && prevAvg > 0)
        ? Math.round(((avg - prevAvg) / prevAvg) * 100) : null;
      return {
        crop: r.crop,
        deals: r.deals,
        avgKg: avg,
        prevAvgKg: prevAvg,
        trendPct: trend,
        lastAt: r.lastAt,
        lastKg: r.lastKg
      };
    }).filter(function (r) { return r.deals > 0; })
      .sort(function (a, b) { return b.deals - a.deals || a.crop.localeCompare(b.crop, "ar"); });
  }

  function recentDeals(posts, n, now) {
    var cutoff = (now == null ? Date.now() : now) - 90 * 86400000;
    return (posts || []).filter(function (p) {
      return p.status === "sold" && p.sold_price != null && p.sold_at &&
        new Date(p.sold_at).getTime() >= cutoff && pricePerKg(p.sold_price, p.unit) != null;
    }).sort(function (a, b) { return new Date(b.sold_at) - new Date(a.sold_at); })
      .slice(0, n || 20);
  }

  /* ---------------- ثقة ---------------- */
  function trustFor(posts, phone, now) {
    var p0 = normalizePhone(phone);
    var mine = (posts || []).filter(function (p) { return normalizePhone(p.phone) === p0; });
    if (!mine.length) return null;
    var sold = mine.filter(function (p) { return p.status === "sold"; }).length;
    var first = mine.reduce(function (min, p) {
      var t = new Date(p.created_at).getTime();
      return (!min || t < min) ? t : min;
    }, 0);
    var days = first ? Math.max(0, daysBetween(first, now == null ? Date.now() : now)) : 0;
    return {
      posts: mine.length,
      sold: sold,
      memberDays: days,
      level: sold >= 3 ? "موثوق" : (sold >= 1 ? "بايع قبل كده" : (mine.length >= 2 ? "ناشر أكتر من مرة" : "جديد"))
    };
  }

  function trustLabel(trust) {
    if (!trust) return "";
    var bits = [];
    bits.push(trust.posts === 1 ? "أول إعلان" : "نشر " + trust.posts + " إعلانات");
    if (trust.sold) bits.push(trust.sold === 1 ? "باع مرة" : "باع " + trust.sold + " مرات");
    if (trust.memberDays >= 1) bits.push("عضو من " + trust.memberDays + " يوم");
    return bits.join(" · ");
  }

  /* ---------------- رسالة واتساب ---------------- */
  function whatsAppMessage(post) {
    var name = clean(post.farmer_name);
    if (post.kind === "want") {
      return "السلام عليكم " + name + "، شفت طلبك في سوق المحاصيل على " +
        clean(post.crop) + " (" + fmtNum(post.quantity) + " " + post.unit + "). عندي اللي طالبه.";
    }
    return "السلام عليكم " + name + "، شفت إعلانك في سوق المحاصيل عن " +
      clean(post.crop) + " (" + fmtNum(post.quantity) + " " + post.unit + "). لسه موجود؟";
  }

  function whatsAppLink(post) {
    return "https://wa.me/" + phoneForWhatsApp(post.phone) + "?text=" +
      encodeURIComponent(whatsAppMessage(post));
  }

  return {
    UNITS: UNITS,
    KG_PER_UNIT: KG_PER_UNIT,
    GOVERNORATES: GOVERNORATES,
    clean: clean,
    normalizePhone: normalizePhone,
    validPhone: validPhone,
    phoneForDial: phoneForDial,
    phoneForWhatsApp: phoneForWhatsApp,
    kgPerUnit: kgPerUnit,
    pricePerKg: pricePerKg,
    fmtNum: fmtNum,
    fmtPrice: fmtPrice,
    timeAgo: timeAgo,
    daysBetween: daysBetween,
    validatePost: validatePost,
    matchesQuery: matchesQuery,
    filterPosts: filterPosts,
    topCrops: topCrops,
    priceStats: priceStats,
    recentDeals: recentDeals,
    trustFor: trustFor,
    trustLabel: trustLabel,
    whatsAppMessage: whatsAppMessage,
    whatsAppLink: whatsAppLink
  };
});
