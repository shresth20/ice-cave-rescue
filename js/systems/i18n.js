/* Tiny i18n helper. Strings live in locales/locales.json (en = source of truth),
   bundled to locales/locales.js by tools/build_bundle.py. */
window.ICR = window.ICR || {};

(function (ICR) {
  var lang = 'en';
  try {
    lang = window.localStorage.getItem('icr.lang') || 'en';
  } catch (e) { /* storage blocked */ }

  ICR.t = function (key, params) {
    var all = window.ICR_LOCALES || {};
    var table = all[lang] || all.en || {};
    var str = table[key];
    if (str == null && all.en) str = all.en[key];
    if (str == null) str = key;
    if (params) {
      str = str.replace(/\{(\w+)\}/g, function (m, k) {
        return params[k] != null ? String(params[k]) : m;
      });
    }
    return str;
  };

  ICR.setLang = function (code) {
    lang = code;
    try { window.localStorage.setItem('icr.lang', code); } catch (e) { /* ignore */ }
  };
})(window.ICR);
