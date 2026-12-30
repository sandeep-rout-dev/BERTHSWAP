import type { Lang, Say } from './text.ts';

/** A fixed, dated list of checked answers. Nothing here is worked out or guessed. */
export const GUIDE_VERSION = '2026-12-30';
interface Entry { readonly id: string; readonly find: readonly string[]; readonly answer: readonly [en: string, hi: string]; readonly source: string }
const RULES = 'research/RAILWAY_RULES_REGISTER.csv';
export const GUIDE: readonly Entry[] = [
  { id: 'ticket', find: ['ticket change', 'change my ticket', 'transfer', 'टिकट बद', 'टिकट किसी'], answer: ['Nothing here changes or transfers a ticket. For that, use the official booking service.', 'यहाँ कुछ भी टिकट नहीं बदलता या किसी और के नाम नहीं करता। उसके लिए आधिकारिक बुकिंग सेवा देखें।'], source: `BerthSwap rules; ${RULES}` },
  { id: 'agree', find: ['said yes', 'say yes', 'say no', 'refuse', 'decline', 'cancel', 'मना', 'रद्द'], answer: ['You can say no, or take back your yes, at any time before everyone is ready. No reason is needed and nobody is told who it was.', 'सबके तैयार होने से पहले आप कभी भी मना कर सकते हैं या अपनी हाँ वापस ले सकते हैं। कारण बताना ज़रूरी नहीं और किसी को नहीं बताया जाता कि वह कौन था।'], source: 'STATE_TRANSITIONS.md' },
  { id: 'problem', find: ['will not move', 'not moving', 'refuses to move', 'wrong seat', 'sitting in my', 'नहीं हट', 'मेरी सीट पर'], answer: ['Stay calm and stay where you are if you can. Nobody has to give way. Open the plan, choose “I need help”, and speak to railway staff on a real train.', 'शांत रहें और हो सके तो वहीं रहें। किसी को हटना ज़रूरी नहीं। योजना खोलकर “मुझे मदद चाहिए” चुनें, और असली ट्रेन में रेलवे कर्मचारी से बात करें।'], source: 'SCREEN_FLOWS.md, D12' },
  { id: 'emergency', find: ['emergency', 'doctor', 'danger', 'sick', 'ill', 'police', 'आपात', 'डॉक्टर', 'बीमार', 'ख़तर', 'खतर'], answer: ['This demo cannot reach anyone. Find railway staff, or call 139 (rail enquiry) or 112 (emergency).', 'यह डेमो किसी तक नहीं पहुँच सकता। रेलवे कर्मचारी से मिलें, या 139 (रेल पूछताछ) या 112 (आपातकाल) पर कॉल करें।'], source: `${RULES}, R22` },
  { id: 'real', find: ['official', 'irctc', 'real train', 'is this real', 'असली', 'आधिकारिक'], answer: ['No. BerthSwap is a simulation with made-up trains and riders. It is not a railway service.', 'नहीं। BerthSwap काल्पनिक ट्रेनों और यात्रियों वाला सिमुलेशन है। यह रेलवे की सेवा नहीं है।'], source: 'PRODUCT_SCOPE.md' },
  { id: 'cost', find: ['cost', 'fee', 'price', 'pay', 'money', 'पैस', 'शुल्क', 'कीमत'], answer: ['Nothing. There is no fee, and money cannot buy a berth or a better place in the queue.', 'कुछ नहीं। कोई शुल्क नहीं है, और पैसे से बर्थ या कतार में बेहतर जगह नहीं मिलती।'], source: 'PRODUCT_SCOPE.md' },
  { id: 'children', find: ['child', 'kid', 'baby', 'son', 'daughter', 'बच्च', 'बेट'], answer: ['Bookings for children stay out of swaps here, because the demo cannot check who is responsible for them.', 'बच्चों की बुकिंग यहाँ अदला-बदली से बाहर रहती है, क्योंकि डेमो नहीं जाँच सकता कि उनकी ज़िम्मेदारी किसकी है।'], source: 'DECISIONS.md' },
  { id: 'who', find: ['who sees', 'my name', 'privacy', 'private', 'नाम', 'कौन देख'], answer: ['Other riders see a berth type and a part of the coach. Your group also sees your berth. Nobody sees your name.', 'दूसरे यात्री बर्थ का प्रकार और कोच का हिस्सा देखते हैं। आपका समूह आपकी बर्थ भी देखता है। आपका नाम कोई नहीं देखता।'], source: 'SECURITY_AND_PRIVACY.md' },
];
export interface Reached { readonly text: string; readonly source: string }
/** The best entry, a stop of this made-up trip, or null when the guide does not know. */
export function askGuide(question: string, lang: Lang, say: Say, stops: readonly { readonly name: string; readonly time: string }[] = []): Reached | null {
  const q = ` ${question.normalize('NFKC').toLowerCase().replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  // English words must match whole, so that "ill" is not found in "will".
  const has = (f: string) => (/^[a-z ]+$/.test(f) ? new RegExp(`\\b${f}`).test(q) && (f.length > 4 || new RegExp(`\\b${f}s?\\b`).test(q)) : q.includes(f));
  const hits = GUIDE.map((e) => ({ e, score: e.find.filter(has).reduce((t, f) => t + f.length, 0) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  // Danger comes first, whatever else was asked.
  const best = hits.find((x) => x.e.id === 'emergency') ?? hits[0];
  if (best) return { text: best.e.answer[lang === 'en' ? 0 : 1], source: `${best.e.source} (${GUIDE_VERSION})` };
  const stop = stops.find((s) => q.includes(` ${s.name.toLowerCase()} `));
  return stop ? { text: say('guideStop', { s: stop.name, t: stop.time }), source: say('guideStops') } : null;
}
