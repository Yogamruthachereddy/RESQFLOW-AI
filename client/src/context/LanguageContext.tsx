import React, { createContext, useContext, useState } from 'react';

export type SupportedLang = 'en' | 'te' | 'hi';

const DICT: Record<SupportedLang, Record<string, string>> = {
  en: {
    commandCenter: 'Command Center',
    disasterIntel: 'Disaster Intelligence',
    emergencyRequests: 'Emergency Requests',
    inventory: 'Inventory & Warehouses',
    agents: 'Agent Collaboration',
    fleet: 'Fleet & Deliveries',
    routes: 'Route Intelligence',
    reliefTwin: 'ReliefTwin Digital Twin',
    analytics: 'Analytics & Impact',
    organisations: 'Organisation Network',
    offlineBanner: 'OfflineFirst Emergency Mode Active — Real-time tracking & weather feeds are paused offline. Drafts are queued for sync.',
    submitRequest: 'Submit Emergency Request',
    pendingApprovals: 'Pending Human Approvals',
    tagline: 'When Every Second Counts, Intelligence Moves Relief.',
  },
  te: {
    commandCenter: 'కమాండ్ సెంటర్',
    disasterIntel: 'విపత్తు సమాచారం',
    emergencyRequests: 'అత్యవసర అభ్యర్థనలు',
    inventory: 'గిడ్డంగి నిల్వలు',
    agents: 'AI ఏజెంట్ కేంద్రం',
    fleet: 'వాహనాలు & డెలివరీ',
    routes: 'మార్గ సమాచారం',
    reliefTwin: 'రిలీఫ్‌ట్విన్ డిజిటల్ ట్విన్',
    analytics: 'విశ్లేషణ & ప్రభావం',
    organisations: 'సంస్థల నెట్‌వర్క్',
    offlineBanner: 'ఆఫ్‌లైన్ ఎమర్జెన్సీ మోడ్ సక్రియం — ఆఫ్‌లైన్‌లో లైవ్ ట్రాకింగ్ మరియు వాతావరణ నవీకరణలు అందుబాటులో ఉండవు. అభ్యర్థనలు సింక్ కోసం సేవ్ చేయబడతాయి.',
    submitRequest: 'అత్యవసర అభ్యర్థన పంపండి',
    pendingApprovals: 'పెండింగ్ ఆమోదాలు',
    tagline: 'ప్రతి సెకను ముఖ్యమైనప్పుడు, తెలివితేటలు సహాయాన్ని నడిపిస్తాయి.',
  },
  hi: {
    commandCenter: 'कमांड सेंटर',
    disasterIntel: 'आपदा खुफिया केंद्र',
    emergencyRequests: 'आपातकालीन अनुरोध',
    inventory: 'गोदाम और स्टॉक',
    agents: 'AI एजेंट सहयोग',
    fleet: 'वाहन और डिलीवरी',
    routes: 'मार्ग बुद्धिमत्ता',
    reliefTwin: 'रिलीफट्विन डिजिटल ट्विन',
    analytics: 'विश्लेषण और प्रभाव',
    organisations: 'संगठन नेटवर्क',
    offlineBanner: 'ऑफ़लाइन आपातकालीन मोड सक्रिय — ऑफ़लाइन स्थिति में लाइव ट्रैकिंग व मौसम अपडेट काम नहीं करते। ड्राफ्ट सिंक के लिए सहेजे जा रहे हैं।',
    submitRequest: 'आपातकालीन अनुरोध सबमिट करें',
    pendingApprovals: 'लंबित मानव अनुमोदन',
    tagline: 'जब हर सेकंड मायने रखता है, बुद्धिमत्ता राहत पहुंचाती है।',
  },
};

interface LanguageContextValue {
  lang: SupportedLang;
  setLang: (lang: SupportedLang) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<SupportedLang>(() => {
    const saved = localStorage.getItem('resqflow_lang');
    return saved === 'te' || saved === 'hi' ? saved : 'en';
  });

  function setLang(next: SupportedLang) {
    setLangState(next);
    localStorage.setItem('resqflow_lang', next);
  }

  function t(key: string): string {
    return DICT[lang][key] ?? DICT.en[key] ?? key;
  }

  return <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
