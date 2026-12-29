/** What a rider is told about a saved action. Hindi is a draft that no person has reviewed. */
export const WORDS = {
  SAVED_NOT_SENT: { en: 'Saved on this device only. Not sent, and nothing is agreed yet.', hi: 'केवल इस डिवाइस पर सहेजा गया। भेजा नहीं गया, और अभी कुछ तय नहीं हुआ है।' },
  CANCEL_NOT_SENT: { en: 'Your cancellation is saved here but has not reached the server. Until it does, the plan may still go ahead.', hi: 'आपका रद्द करना यहाँ सहेजा है, पर सर्वर तक नहीं पहुँचा। तब तक योजना आगे बढ़ सकती है।' },
  CHECKING: { en: 'We do not know if this reached the server. We will check before doing anything else.', hi: 'हमें नहीं पता कि यह सर्वर तक पहुँचा या नहीं। कुछ और करने से पहले हम जाँचेंगे।' },
  RECEIVED: { en: 'The server has your answer.', hi: 'सर्वर को आपका उत्तर मिल गया है।' },
  CANCELLED: { en: 'This plan will not go ahead for you, or help has been opened.', hi: 'यह योजना आपके लिए आगे नहीं बढ़ेगी, या मदद शुरू कर दी गई है।' },
  NOT_USED: { en: 'This was not used. Look at the plan again before deciding.', hi: 'इसका उपयोग नहीं हुआ। निर्णय से पहले योजना फिर देखें।' },
} as const;
export type Label = keyof typeof WORDS;
