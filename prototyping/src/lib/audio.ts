/**
 * Lightweight Mandarin Chinese pronunciation player using the Web Speech API
 * (with automatic selection of high-quality zh-CN voices on Windows/macOS/iOS).
 */

let cachedVoice: SpeechSynthesisVoice | null = null;

function scoreMandarinVoice(voice: SpeechSynthesisVoice): number {
  const lang = (voice.lang || "").toLowerCase().replace("_", "-");
  const name = (voice.name || "").toLowerCase();

  let score = 0;
  if (lang === "zh-cn" || lang === "zh-hans-cn") score += 100;
  else if (lang.startsWith("zh-cn") || lang.startsWith("cmn")) score += 90;
  else if (lang === "zh-tw" || lang === "zh-hant-tw") score += 40;
  else if (lang.startsWith("zh")) score += 30;
  else return -1;

  // Prefer natural/neural voices available on Edge, Safari, and Chrome
  if (name.includes("xiaoxiao") || name.includes("yunxi") || name.includes("natural")) score += 40;
  if (name.includes("tingting") || name.includes("ting-ting") || name.includes("siri")) score += 35;
  if (name.includes("google") && name.includes("普通话")) score += 30;
  if (name.includes("huihui") || name.includes("yaoyao") || name.includes("kangkang")) score += 15;
  if (voice.localService) score += 5;

  return score;
}

function getMandarinVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return cachedVoice;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreMandarinVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  if (best) cachedVoice = best;
  return best;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  getMandarinVoice();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    cachedVoice = null;
    getMandarinVoice();
  });
}

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Speak a Mandarin word, character, or sentence cleanly.
 * Must be invoked synchronously inside a user gesture for iOS Safari compatibility.
 */
export function speakChinese(text: string, rate = 0.92): boolean {
  if (!text.trim() || !isSpeechSupported()) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utter = new SpeechSynthesisUtterance(text.trim());
    utter.lang = "zh-CN";
    utter.rate = rate;

    const voice = getMandarinVoice();
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    }

    synth.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
