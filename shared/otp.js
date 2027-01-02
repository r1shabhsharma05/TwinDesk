// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// A one-time code in a notification's text ("Your code is 482913", "G-482913 is your Google
// verification code", "OTP: 4829-13"): the digits, for a Copy button on the notification here and
// in the lists. Only next to a word that says it's a code, so an order number or a price doesn't
// count. otpOf(text) → '482913' | ''. Main process (require) and pages (window.Otp).
'use strict';

(function (root) {
  const WORDS = new RegExp([
    /\b(?:code|otp|one[- ]time|passcode|pass code|verification|verify|security|login|log-in|sign[- ]in|2fa|two[- ]factor|pin|token|authenticat\w*|confirm\w*)\b|кода?|код\b|コード|验证码|驗證碼|校验码|校驗碼|动态码|動態碼|动态密码|動態密碼|动态口令|一次性密码|一次性密碼|确认码|確認碼|登录码|登入碼|인증번호|認証|인증|รหัส|कोड|رمز|කේතය/.source,
    // The other languages the apps speak, with or without the accents (texts often leave them out).
    // Whole phrases: "código" or "kod" alone may be a postal, discount or customer code.
    /c[oó]digo de (?:verifica|seguridad|seguran[cç]a|acceso|acesso|autentica|ac?tiva[cç]|inicio de sesi)/.source, // Spanish, Portuguese
    /(?:c[oó]digo|clave|contrase[ñn]a|senha) de (?:(?:un solo|[uú]nico) uso|uso [uú]nico)/.source,
    /(?:codice|password) (?:di (?:verifica|sicurezza|conferma|accesso|autenticazione|attivazione)|monouso)/.source, // Italian
    /(?:best(?:ä|ae?)tigungs|verifizierungs|verifikations|authentifizierungs|sicherheits|aktivierungs|anmelde|zugangs|einmal)code|einmal(?:passwort|kennwort)/.source, // German
    /kod(?:u|em)? (?:weryfikac|potwierdz|autoryzac|uwierzytelni|jednorazow|bezpiecze[ńn]stwa|zabezpiecz|aktywac|logowania|dost[ęe]pu)/.source, // Polish
    /has[łl]o jednorazow|jednorazow[ey] (?:kod|has[łl]o)/.source,
    /(?:do[ğg]rulama|onay|g[üu]venl[iİ]k|g[iİ]r[iİ][şs]|akt[iİ]vasyon|tek kullan[ıi]ml[ıi]k) (?:kod|[şs][iİ]fre|parola)/.source, // Turkish
    /קוד ה?(?:אימות|אבטחה|כניסה|גישה|זיהוי|הזדהות)|(?:קוד|סיסמ[הא]) ה?חד[ -]פעמי/.source, // Hebrew
    /(?:ਤਸਦੀਕ|ਸੁਰੱਖਿਆ) ਕੋਡ/.source, // Punjabi
  ].join('|'), 'i');
  // 4–8 digits, alone or in two groups ("482 913", "4829-13"); a G- prefix (Google) is allowed.
  const CODE = /(?:^|[^\w.,:/+-]|[^\d\s]:)(?:G-)?(\d{3,4}[ -]\d{2,4}|\d{4,8})(?![\w%/]|[.,]\d|:\d)/g;

  // A "code" that isn't a one-time one: a zip code, a promo code, an error code…
  const OTHER = 'zip|postal|area|country|promo|promotion(?:al)?|discount|coupon|voucher|gift|referral|invite|bar|qr|dress|source|error|status|fault|tracking|sort|swift|bic|ifsc|hs|colou?r|product|item|tax';
  const OTHER_CODE = new RegExp(`\\b(?:${OTHER})[ -]codes?\\b`, 'gi');
  const OTHER_END = new RegExp(`\\b(?:${OTHER})[ -]codes?\\s*(?:is|was|:|#|no\\.?)?\\s*$`, 'i');
  // Right before the digits: money ("$1250", "Rs. 5000"), a card, account or order number, a
  // country code ("+44 7911…").
  const MONEY = /(?:[$€£¥₹₩₦₱₺₪]|\b(?:rs|inr|usd|eur|gbp|lkr|aud|cad)\.?)\s*$/i;
  const NUMBER_OF = /(?:\b(?:ending(?: in)?|ends in|account|acct|a\/c|card|order|invoice|package|parcel|tracking|ref(?:erence)?|room|flight|seat)\s*(?:no\.?|number|#)?\s*[:#]?\s*|#\s*|\+\d{1,3}[ -]?)$/i;
  // Such numbers in the other languages ("pedido: 948201", "konta nr 948201"). Not with a colon or a
  // new line right after a card or account word ("código de verificación de tu cuenta: 482913" is a
  // code), nor when "is your code" or the like follows the number: a notification's title comes
  // first, with a space, so one titled "Carta" reads "Carta 482913 is your verification code".
  const NUMBER_OF_MORE = /(?:\b(?:pedido|encomenda|ordine|fa[ct]?tura|faktur[aąęy]?)|bestell(?:ung)?|auftrags?|rechnungs?|zam[óo]wieni[ae]|s[iİ]par[iİ][şs](?:[iİ]n[iİ]z)?|הזמנה|חשבונית|(?:(?:terminad|acabad)[ao] e[nm]|termina (?:en|em|con|in)|cart[ãa]o[^\d]{0,16} final|end(?:et|end) auf|\bendung|ko[ńn]cz[^\s]+ si[ęe] na|(?:\b(?:tarjeta|cuenta|cart[ãa]o|conta|carta|conto|kart(?:[aąęyıi]|[ıi]n[ıi]z)?)|karten?|konto|konta|rachunku|hesa(?:p|b[ıi]n[ıi]z)|כרטיס|חשבון)(?: visa| mastercard| d[ei] (?:cr[ée]dito|d[ée]bito)| אשראי)?)(?![:\n]))(?: n[uúù]m[^\s]*| n[^\s]{0,2}| מספר|-?nummer|-?nr\.?)?\s*:?\s*\**$/i;
  // Right after the digits: the currency ("1500 €"), but not the next amount's ("Your code is 482913
  // $45.90 at Amazon"), or in Turkish a card, account or order number ("4821 ile biten kart", "4821
  // nolu kart").
  const NOT_BEFORE = /^(?!\n)\s?(?:(?:[$€£¥₹₩₦₱₺₪]|(?:eur|euros?|usd|gbp|inr|lkr|aud|cad|chf|reais|z[łl](?:ot(?:ych|y|e))?|pln|tl(?!;dr)|lira(?:l[ıi]k)?|ש["״]ח)(?!\p{L}))(?!\s?\d)|[iİ]le b[iİ]ten|numaral[ıi]|no['’]?lu)/iu;
  const LIRA = /^\s?TRY(?!\p{L})/u; // in capitals: "482913 try it now" is a code
  // Right after the digits: "482913 is your Google verification code" — that one is the code,
  // whatever number follows it ("…, order total 5500" was taken instead).
// Not across a stop or a comma, nor when a number follows the word: "Balance 5500. Code: 482913" is 482913.
  const CODE_AFTER = new RegExp(`^["')\\]]*[ \\t]+((?:is|was|es|[éè]|ist|jest|to tw[óo]j|הוא|como|come|als|jako)\\s+(?:(?:your|the|a)\\s+)?(?:[\\p{L}]+\\s+){0,2})?(?:${WORDS.source})(?![^\\d.,;!?\\n]{0,24}\\d{3})`, 'iu');

  function otpOf(text) {
    const raw = String(text || '');
    if (!raw) return '';
    // The other kinds of code don't count as a code word.
    // A hyphen joining the word to its code ("OTP-482913", "code -482913") counts as the colon in
    // "OTP: 482913": CODE won't take digits after a hyphen (a date's or a phone number's groups),
    // so that one hyphen becomes a colon, in place, after the other kinds above are blanked out
    // ("error code-4040" keeps its hyphen and stays out).
    const t = raw.replace(OTHER_CODE, (w) => ' '.repeat(w.length))
      .replace(/(\b(?:code|otp|passcode|pass code|verification|verify|security|login|log-in|sign[- ]in|2fa|two[- ]factor|pin|token|authenticat\w*|confirm\w*)|कोड|رمز|รหัส|කේතය)(\s*)[-–—](?=\d)/gi, (m, w, sp) => w + ':' + sp);
    if (!WORDS.test(t)) return '';
    let best = '';
    for (const m of t.matchAll(CODE)) {
      const digits = m[1].replace(/\D/g, '');
      if (digits.length < 4 || digits.length > 8) continue;
      if (/^(19|20)\d\d$/.test(digits) && !/\d[ -]\d/.test(m[1])) continue; // a year
      const start = m.index + m[0].length - m[1].length;
      const lead = raw.slice(Math.max(0, start - 24), start).replace(/G-$/, '');
      if (OTHER_END.test(lead) || MONEY.test(lead) || NUMBER_OF.test(lead)) continue;
      const after = raw.slice(start + m[1].length);
      const said = CODE_AFTER.exec(t.slice(start + m[1].length, start + m[1].length + 48)); // [1]: the "is your"
      if (!(said && said[1]) && NUMBER_OF_MORE.test(lead)) continue;
      if (NOT_BEFORE.test(after) || LIRA.test(after)) continue;
      // More digit groups around it: a date (2026-10-08) or a phone number (+44 7911 123456).
      if (/^[ -/]\d{2,}/.test(after) || /\d[ -]$/.test(lead)) continue;
      if (said) return digits;
      best = digits;
      // The first code after a code word wins ("Code 1234 for order 99887766").
      const before = t.slice(Math.max(0, m.index - 40), m.index);
      if (WORDS.test(before)) return digits;
    }
    return best;
  }

  // A code put on the clipboard by itself (Notifications › Copy codes by themselves): kept out of
  // clipboard sync and history (each clipboard module asks isQuiet before sending or keeping), and
  // taken off the clipboard after 2 minutes if it's still there. Main process only.
  const quiet = new Map(); // text -> until
  function isQuiet(text) {
    const now = Date.now();
    for (const [k, until] of quiet) if (until < now) quiet.delete(k);
    return typeof text === 'string' && quiet.has(text.trim());
  }
  function quietCopy(code, clipboard) {
    if (!code) return;
    const cb = clipboard || require('electron').clipboard;
    quiet.set(code, Date.now() + 5 * 60000);
    cb.writeText(code);
    const t = setTimeout(() => { Promise.resolve().then(() => cb.readText()).then((now) => { if (String(now || '') === code) cb.writeText(''); }).catch(() => {}); }, 120000);
    if (t && t.unref) t.unref();
  }

  const api = { otpOf, isQuiet, quietCopy };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Otp = api;
})(typeof window !== 'undefined' ? window : globalThis);
