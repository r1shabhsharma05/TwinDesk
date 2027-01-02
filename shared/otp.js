// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// A one-time code in a notification's text ("Your code is 482913", "G-482913 is your Google
// verification code", "OTP: 4829-13"): the digits, for a Copy button on the notification here and
// in the lists. Only next to a word that says it's a code, so an order number or a price doesn't
// count. otpOf(text) → '482913' | ''. Main process (require) and pages (window.Otp).
'use strict';

(function (root) {
  const WORDS = /\b(?:code|otp|one[- ]time|passcode|pass code|verification|verify|security|login|log-in|sign[- ]in|2fa|two[- ]factor|pin|token|authenticat\w*|confirm\w*)\b|кода?|код\b|コード|验证码|驗證碼|校验码|校驗碼|动态码|動態碼|动态密码|動態密碼|动态口令|一次性密码|一次性密碼|确认码|確認碼|登录码|登入碼|인증번호|認証|인증|รหัส|कोड|رمز|කේතය/i;
  // 4–8 digits, alone or in two groups ("482 913", "4829-13"); a G- prefix (Google) is allowed.
  const CODE = /(?:^|[^\w.,:/+-]|[^\d\s]:)(?:G-)?(\d{3,4}[ -]\d{2,4}|\d{4,8})(?![\w%/]|[.,]\d|:\d)/g;

  // A "code" that isn't a one-time one: a zip code, a promo code, an error code…
  const OTHER = 'zip|postal|area|country|promo|promotion(?:al)?|discount|coupon|voucher|gift|referral|invite|bar|qr|dress|source|error|status|fault|tracking|sort|swift|bic|ifsc|hs|colou?r|product|item|tax';
  const OTHER_CODE = new RegExp(`\\b(?:${OTHER})[ -]codes?\\b`, 'gi');
  const OTHER_END = new RegExp(`\\b(?:${OTHER})[ -]codes?\\s*(?:is|was|:|#|no\\.?)?\\s*$`, 'i');
  // Right before the digits: money ("$1250", "Rs. 5000"), a card, account or order number, a
  // country code ("+44 7911…").
  const MONEY = /(?:[$€£¥₹₩₦₱]|\b(?:rs|inr|usd|eur|gbp|lkr|aud|cad)\.?)\s*$/i;
  const NUMBER_OF = /(?:\b(?:ending(?: in)?|ends in|account|acct|a\/c|card|order|invoice|package|parcel|tracking|ref(?:erence)?|room|flight|seat)\s*(?:no\.?|number|#)?\s*[:#]?\s*|#\s*|\+\d{1,3}[ -]?)$/i;
  // Right after the digits: "482913 is your Google verification code" — that one is the code,
  // whatever number follows it ("…, order total 5500" was taken instead).
// Not across a stop or a comma, nor when a number follows the word: "Balance 5500. Code: 482913" is 482913.
  const CODE_AFTER = new RegExp(`^["')\\]]*[ \\t]+(?:(?:is|was)\\s+(?:(?:your|the|a)\\s+)?(?:[\\p{L}]+\\s+){0,2})?(?:${WORDS.source})(?![^\\d.,;!?\\n]{0,24}\\d{3})`, 'iu');

  // The other languages the apps speak, with or without the accents (texts often leave them out).
  // Whole phrases: "código" or "kod" alone may be a postal, discount or customer code. And not when it was
  // sent or is needed: "1500 TL ödeme için onay kodu gerekli".
  const TURKISH = 'do[ğg]rulama|onay|g[üu]venl[iİ]k|g[iİ]r[iİ][şs]|er[iİ][şs][iİ]m|akt[iİ]vasyon|whatsapp|tek kullan[ıi]ml[ıi]k';
  const PHRASE = `(?:${[
    'c[oó]digo (?:de (?:verifica|seguridad|seguran[cç]a|acceso|acesso|autentica|ac?tiva[cç]|inicio de sesi)|d[eo] whatsapp)', // Spanish, Portuguese
    '(?:c[oó]digo|clave|contrase[ñn]a|senha) de (?:(?:un solo|[uú]nico) uso|uso [uú]nico)',
    '(?:codice|password) (?:di (?:verifica|sicurezza|conferma|accesso|autenticazione|attivazione)|monouso|whatsapp)', // Italian
    '(?:best(?:ä|ae?)tigungs|verifizierungs|verifikations|authentifizierungs|sicherheits|aktivierungs|anmelde|zugangs|einmal)code|einmal(?:passwort|kennwort)', // German
    'kod(?:u|em)? (?:weryfikac|potwierdz|autoryzac|uwierzytelni|jednorazow|bezpiecze[ńn]stwa|zabezpiecz|aktywac|logowania|dost[ęe]pu|whatsapp)', // Polish
    'has[łl]o jednorazow|jednorazow[ey] (?:kod|has[łl]o)',
    `(?:${TURKISH}) (?:kod|[şs][iİ]fre|parola)`, // Turkish
    'קוד (?:ה-?)?(?:whatsapp|אימות|אבטחה|כניסה|גישה|זיהוי|הזדהות)|(?:קוד|סיסמ[הא]) ה?חד[ -]פעמי', // Hebrew
    '(?:ਤਸਦੀਕ|ਸੁਰੱਖਿਆ) ਕੋਡ', // Punjabi
  ].join('|')})(?![^.!?।\\n\\d]{0,40}(?:env[ií]a|inviat|gesendet|geschickt|ver(?:sand|send|schick)|wys[łl]a|g[öo]nderil|iletil|gelir|gelecek|\\sנשלח|יישלח|ਭੇਜਿ|neces|requer|erforderlich|n[öo]tig|wymagan|gerek|נדרש|ਲੋੜ))`;
  // It only counts for the number it names, as others often stand beside it. Named before the number:
  // "Onay kodunuz 482913", "Tu código de verificación de Google es 482913".
  const NAMED = new RegExp(`${PHRASE}\\p{L}*(?:\\s(?:olarak|שלך))?(?:\\s*[:–—-]?|(?:[^.,!?।;()]|,(?=\\d)|[.!?](?!\\s+[^\\d\\s])){0,90}(?::|\\n|\\s[–—-]|\\s(?:es|[eéè]|e['’]|ist|lautet|to|brzmi|הוא|היא|הינו)(?:\\s(?:el|la|o|a|il))?))\\s*$`, 'iu');
  // After it: "482913 è il tuo codice di verifica".
  const NAMES = new RegExp(`^["')\\]]*\\s+(?:(?:es|[éè]|e['’]|jest|to|הוא|היא|זה|como|come|jako)\\s+(?:(?:(?:tu|su|el|la|o|a|il|seu|sua|teu|tua|tuo|suo|tw[óo]j|twoje)\\s+){1,2}(?:[^\\s\\d.,!?]+[\\s-])?)?|ਤੁਹਾਡਾ\\s+(?:[^\\s\\d.,!?]+\\s+)?|e\\s+(?:il|o|a)\\s+(?:tuo|suo|tua|sua|teu|seu)\\s+)ה?${PHRASE}`, 'iu');
  // After it, but less sure: "482913 - Ihr Sicherheitscode", "482913 Google doğrulama kodunuz".
  const NEXT_TO = new RegExp(`^["')\\]]*(?:(?:\\s+(?:כ|בתור\\s+)|\\s*[-–—(]\\s*(?:[^\\s\\d.,!?]+\\s+){0,3})${PHRASE}(?![^\\d.,;!?\\n]{0,24}\\d{3})|\\s+(?:ist|als|lautet)\\s+(?:(?:deine?|ihre?|das|der)\\s+(?:[^\\s\\d.,!?]+[\\s-])?)?${PHRASE}|\\s+(?:${TURKISH}) kodunu\\s+(?:[^\\s\\d.,!?]+\\s+)?(?:g[iİ]r|kullan)|,?\\s+(?:(?!i[çc]in\\s)[^\\s\\d.,!?]+\\s+){0,2}(?:${TURKISH}) (?:kodun(?:uz(?:dur)?)?|[şs][iİ]fren(?:[iİ]z(?:d[iİ]r)?)?|parolan(?:[ıi]z(?:d[ıi]r)?)?)(?!\\p{L}|\\s*[:–—-]?\\s*\\d{3}|[^.!?\\n\\d]{0,30}(?:g[öo]nderil|iletil|gelir|gelecek)))`, 'iu');
  // Before a number that NAMED and NEXT_TO don't take: "Konto 948201 - Ihr Sicherheitscode", "Sipariş no: 948201".
  const OTHER_NUMBER = /(?:^|[^\p{L}])(?:(?:pedido|encomenda|ordine|fa[ct]?tura|faktur[aąęy]?|bestellung|auftrag|rechnung|zam[óo]wieni[ae]|s[iİ]par[iİ][şs](?:[iİ]n[iİ]z)?|הזמנה|חשבונית|reserva|buchung|sendung|paket|paquete|pacco|spedizione|paczk[aięi]|przesy[łl]k[aięi]|g[öo]nderi|משלוח|destek|hotline|kundenservice|soporte|suporte|assistenza|infolinia|endung|final|hanes[iİ]|n[uúro]{0,2}[mr]?[oº°]?|\p{L}*n(?:umme)?r|n[uú]mer[oau]?|numaras[ıi]|numaran[ıi]z|ref(?:er\p{L}*)?|מספר)\.?\s*[:#]?|tarjeta|cuenta|cart[ãa]o|conta|carta|conto|\p{L}*karten?|kart(?:[aąęyıi]|[ıi]n[ıi]z)?|\p{L}*konto|konta|rachunku|hesa(?:p|b[ıi]n[ıi]z)|כרטיס|חשבון|eur|usd|gbp|chf|pln|tl|try)\s*\**$|[$€£₺₪₹]\s*$/iu;
  // After one that's no code: an amount, or in Turkish a card, an order or a phone ("4821 ile biten kart").
  const NO_CODE = /^\s?(?:(?:[$€£₺₪₹]|(?:eur|euros?|eurol\p{L}*|usd|gbp|chf|franken|brl|mxn|reais|pesos|d[oó]lar\p{L}*|dollari?|z[łl](?:ot\p{L}+)?|pln|tl|try|lira\p{L}*|t[üu]rk liras\p{L}*|ש["״]ח|שקל\p{L}*)(?!\p{L}))(?!\s?\d)|[iİ]le b(?:[iİ]ten|a[şs]layan)|numaral[ıi]|no['’.]?\s?lu|['’]?ਤੇ|\*\*)/iu;
  function named(raw) {
    for (const m of raw.matchAll(CODE)) {
      const digits = m[1].replace(/\D/g, ''), end = m.index + m[0].length, start = end - m[1].length;
      if (digits.length < 4 || digits.length > 8 || (/^(19|20)\d\d$/.test(digits) && !/\d[ -]\d/.test(m[1]))) continue;
      const lead = raw.slice(Math.max(0, start - 160), start).replace(/G-$/, ''), after = raw.slice(end, end + 100);
      if (/^(?:[ -/]\d{2,}|[ -]\d[ -]\d)/.test(after) || /\d[ -]$/.test(lead) || NO_CODE.test(after)) continue; // a date, a phone number
      if (NAMES.test(after) || (!OTHER_NUMBER.test(lead) && (NAMED.test(lead) || NEXT_TO.test(after)))) return digits;
    }
    return '';
  }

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
    if (!WORDS.test(t)) return named(raw);
    let best = '';
    for (const m of t.matchAll(CODE)) {
      const digits = m[1].replace(/\D/g, '');
      if (digits.length < 4 || digits.length > 8) continue;
      if (/^(19|20)\d\d$/.test(digits) && !/\d[ -]\d/.test(m[1])) continue; // a year
      const start = m.index + m[0].length - m[1].length;
      const lead = raw.slice(Math.max(0, start - 24), start).replace(/G-$/, '');
      if (OTHER_END.test(lead) || MONEY.test(lead) || NUMBER_OF.test(lead)) continue;
      // More digit groups around it: a date (2026-10-08) or a phone number (+44 7911 123456).
      if (/^[ -/]\d{2,}/.test(raw.slice(start + m[1].length)) || /\d[ -]$/.test(lead)) continue;
      if (CODE_AFTER.test(t.slice(start + m[1].length, start + m[1].length + 48))) return digits;
      best = digits;
      // The first code after a code word wins ("Code 1234 for order 99887766").
      const before = t.slice(Math.max(0, m.index - 40), m.index);
      if (WORDS.test(before)) return digits;
    }
    return best || named(raw);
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
