/** Every refusal the server can give. Hindi wording is a draft and has not been reviewed by a person. */
interface Info { readonly status: number; readonly retry: 'NO' | 'AFTER_REFRESH' | 'LATER'; readonly en: string; readonly hi: string; readonly next: 'BACK' | 'REFRESH' | 'KEEP_OR_SEARCH' | 'HELP' | 'WAIT' | 'FIX_INPUT' | 'SIGN_IN' }
export const ERRORS = {
  PLAN_CHANGED: { status: 409, retry: 'NO', next: 'REFRESH', en: 'This plan has changed. See what is different before deciding.', hi: 'यह योजना बदल गई है। निर्णय से पहले देखें कि क्या बदला है।' },
  EXPIRED: { status: 409, retry: 'NO', next: 'KEEP_OR_SEARCH', en: 'This offer has ended. Nothing changed.', hi: 'यह प्रस्ताव समाप्त हो गया है। कुछ नहीं बदला।' },
  MEMBERSHIP_REVOKED: { status: 403, retry: 'NO', next: 'HELP', en: 'You no longer have access to this journey.', hi: 'अब आपके पास इस यात्रा की पहुँच नहीं है।' },
  STALE_SNAPSHOT: { status: 409, retry: 'AFTER_REFRESH', next: 'REFRESH', en: 'The information has moved on. Refresh and look again.', hi: 'जानकारी बदल चुकी है। रीफ़्रेश करके फिर देखें।' },
  REVIEW_REQUIRED: { status: 409, retry: 'NO', next: 'WAIT', en: 'This is waiting for the review step.', hi: 'यह समीक्षा की प्रतीक्षा में है।' },
  HANDOVER_DISPUTED: { status: 409, retry: 'NO', next: 'HELP', en: 'Someone needs help with this change.', hi: 'इस बदलाव में किसी को मदद चाहिए।' },
  RUN_FROZEN: { status: 409, retry: 'LATER', next: 'WAIT', en: 'Changes are paused on this train. Your ticket is unaffected.', hi: 'इस ट्रेन पर बदलाव रुके हुए हैं। आपके टिकट पर कोई असर नहीं है।' },
  IDEMPOTENCY_CONFLICT: { status: 409, retry: 'NO', next: 'REFRESH', en: 'That action was already used for something else.', hi: 'यह क्रिया पहले किसी और काम में उपयोग हो चुकी है।' },
  DUPLICATE_REQUEST: { status: 409, retry: 'NO', next: 'REFRESH', en: 'You already have a request for this journey.', hi: 'इस यात्रा के लिए आपका अनुरोध पहले से है।' },
  RATE_LIMITED: { status: 429, retry: 'LATER', next: 'WAIT', en: 'Too many tries. Wait a little.', hi: 'बहुत अधिक प्रयास। थोड़ा रुकें।' },
  NOT_AVAILABLE: { status: 404, retry: 'NO', next: 'BACK', en: 'This is not available.', hi: 'यह उपलब्ध नहीं है।' },
  NOT_SYNTHETIC: { status: 400, retry: 'NO', next: 'FIX_INPUT', en: 'Use a demo reference such as DEMO-ABC234. Never enter a real booking number.', hi: 'DEMO-ABC234 जैसा डेमो संदर्भ दें। असली बुकिंग नंबर कभी न डालें।' },
  BAD_REQUEST: { status: 400, retry: 'NO', next: 'FIX_INPUT', en: 'Something in this request is missing or not allowed.', hi: 'इस अनुरोध में कुछ छूटा है या मान्य नहीं है।' },
  TOO_LARGE: { status: 413, retry: 'NO', next: 'FIX_INPUT', en: 'That is too large.', hi: 'यह बहुत बड़ा है।' },
  CANNOT_CHECK: { status: 422, retry: 'NO', next: 'FIX_INPUT', en: 'We cannot check that wish on this coach, so we will not guess.', hi: 'इस कोच पर यह पसंद जाँची नहीं जा सकती, इसलिए हम अनुमान नहीं लगाएँगे।' },
  EXCLUDED_ALL: { status: 422, retry: 'NO', next: 'FIX_INPUT', en: 'These choices leave no berth. Change one, or keep yours.', hi: 'इन विकल्पों से कोई बर्थ नहीं बचती। कोई एक बदलें या अपनी बर्थ रखें।' },
  ALREADY_SUITS: { status: 422, retry: 'NO', next: 'KEEP_OR_SEARCH', en: 'Your present berth already fits these wishes.', hi: 'आपकी मौजूदा बर्थ पहले से इन पसंदों के अनुसार है।' },
  TEXT_NOT_ALLOWED: { status: 422, retry: 'NO', next: 'FIX_INPUT', en: 'Links, contact details, booking numbers and money are not allowed in chat. Nothing was sent.', hi: 'चैट में लिंक, संपर्क जानकारी, बुकिंग नंबर और पैसे की बात की अनुमति नहीं है। कुछ नहीं भेजा गया।' },
  NOT_ELIGIBLE: { status: 422, retry: 'NO', next: 'KEEP_OR_SEARCH', en: 'This booking cannot take part in swaps.', hi: 'यह बुकिंग अदला-बदली में भाग नहीं ले सकती।' },
  UNAUTHENTICATED: { status: 401, retry: 'NO', next: 'SIGN_IN', en: 'Please sign in again.', hi: 'कृपया फिर से साइन इन करें।' },
  INTERNAL: { status: 500, retry: 'LATER', next: 'REFRESH', en: 'Something went wrong. Nothing was changed.', hi: 'कुछ गड़बड़ हुई। कुछ नहीं बदला।' },
} as const satisfies Record<string, Info>;
export type ErrorCode = keyof typeof ERRORS;

export interface Reply { readonly status: number; readonly body: unknown;
  /** What to remember instead of `body` when the answer holds a secret. A repeated call gets this. */
  readonly remember?: unknown }
export function refuse(code: ErrorCode): Reply {
  const { status, retry, next, en, hi } = ERRORS[code];
  return { status, body: { code, retry, next, message: { en, hi } } };
}
/** Thrown to refuse and undo everything done so far in the transaction. */
export class Refusal extends Error { readonly code: ErrorCode; constructor(code: ErrorCode) { super(code); this.code = code; } }
