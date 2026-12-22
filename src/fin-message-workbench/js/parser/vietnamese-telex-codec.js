// VSD telex escape "?code?" for Vietnamese letters + reserved symbols; same 139 codes as the Carbon and CCP back ends (behaviour differences: see phase-02 Bàn giao).
const VnTelex = (() => {
  const VOWELS = [["a", "A", ""], ["a", "AW", 0x306], ["a", "AA", 0x302], ["e", "E", ""], ["e", "EE", 0x302], ["i", "I", ""],
    ["o", "O", ""], ["o", "OO", 0x302], ["o", "OW", 0x31B], ["u", "U", ""], ["u", "UW", 0x31B], ["y", "Y", ""]];
  const TONES = [["F", 0x300], ["S", 0x301], ["R", 0x309], ["X", 0x303], ["J", 0x323]];
  const SYMBOLS = [["/", "?_?"], ["&", "?_38?"], ["#", "?_35?"], ["%", "?_37?"], ['"', "?_92?"]];
  // SWIFT X character set minus "/" (always escaped) and "?" (escape marker).
  const SAFE = /^[A-Za-z0-9\-:().,'+ \n]$/;
  const MAX_CODE = 6;

  const toCode = new Map(), toChar = new Map();
  const put = (ch, code) => { toCode.set(ch, code); toChar.set(code, ch); };
  const mark = cp => (cp ? String.fromCharCode(cp) : "");
  for (const [base, key, mod] of VOWELS) {
    const variants = mod ? [["", 0]].concat(TONES) : TONES;
    for (const [tone, cp] of variants) {
      const lower = (base + mark(mod) + mark(cp)).normalize("NFC");
      put(lower.toUpperCase(), "?" + key + tone + "?");
      put(lower, "?" + (key + tone).toLowerCase() + "?");
    }
  }
  put(String.fromCharCode(0x110), "?DD?");
  put(String.fromCharCode(0x111), "?dd?");
  for (const [ch, code] of SYMBOLS) put(ch, code);

  // Code starting at s[i] ("?AWF?") or null; a "?" that opens no known code is a telex problem.
  function codeAt(s, i) {
    const end = s.indexOf("?", i + 1);
    if (end < 0 || end - i + 1 > MAX_CODE) return null;
    const code = s.slice(i, end + 1);
    return toChar.has(code) ? code : null;
  }

  function decode(s) {
    if (!s) return "";
    let out = "";
    for (let i = 0; i < s.length;) {
      const code = s[i] === "?" ? codeAt(s, i) : null;
      if (code) { out += toChar.get(code); i += code.length; continue; }
      if (s.startsWith("(at)", i)) { out += "@"; i += 4; continue; }
      out += s[i++];
    }
    return out.normalize("NFC");
  }

  // Indexes of "?" that do not open a known code.
  function problems(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== "?") continue;
      const code = codeAt(s, i);
      if (code) { i += code.length - 1; continue; }
      out.push(i);
      const end = s.indexOf("?", i + 1);
      // "?zz?" is one bad code, unless its closing "?" opens a real one ("A?B?OO?").
      if (end > i && end - i < MAX_CODE && !codeAt(s, end)) i = end;
    }
    return out;
  }

  // Returns the escaped text plus characters VSD would reject (kept as is, never dropped silently); index is in the NFC input.
  function encode(s) {
    const src = (s || "").normalize("NFC");
    let text = "";
    const bad = [];
    let i = 0;
    for (const ch of src) {
      if (toCode.has(ch)) text += toCode.get(ch);
      else if (ch === "@") text += "(at)";
      else {
        if (src.startsWith("(at)", i)) bad.push({ index: i, char: "(at)" });
        if (!SAFE.test(ch)) bad.push({ index: i, char: ch });
        text += ch;
      }
      i += ch.length;
    }
    return { text, bad };
  }

  const encodedLength = s => encode(s).text.length;

  return { encode, decode, problems, encodedLength, size: () => toCode.size };
})();
