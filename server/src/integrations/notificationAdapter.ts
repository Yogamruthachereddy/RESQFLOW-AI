export type SupportedLanguage = 'en' | 'te' | 'hi';

export interface MultilingualMessage {
  en: string;
  te: string;
  hi: string;
}

const PHRASE_MAP: Record<string, MultilingualMessage> = {
  shortage_alert: {
    en: 'Critical supply shortage detected. Coordinator review required for allocation.',
    te: 'అత్యవసర సరఫరా కొరత గుర్తించబడింది. కేటాయింపు కోసం సమన్వయకర్త ఆమోదం అవసరం.',
    hi: 'आवश्यक आपूर्ति की कमी पाई गई है। आवंटन के लिए समन्वयक की स्वीकृति आवश्यक है।',
  },
  order_approved: {
    en: 'Relief order approved and inventory reserved. Dispatch preparation underway.',
    te: 'సహాయ ఆర్డర్ ఆమోదించబడింది మరియు నిల్వ రిజర్వ్ చేయబడింది. పంపిణీ సిద్ధమవుతోంది.',
    hi: 'राहत आदेश स्वीकृत हो गया है और स्टॉक आरक्षित कर दिया गया है। प्रेषण की तैयारी जारी है।',
  },
  route_reroute: {
    en: 'Road closure reported on primary corridor. Alternative route recommended for review.',
    te: 'ప్రధాన మార్గంలో రహదారి మూసివేత నివేదించబడింది. ప్రత్యామ్నాయ మార్గం పరిశీలనకు సూచించబడింది.',
    hi: 'मुख्य मार्ग पर सड़क बंद होने की सूचना मिली है। समीक्षा के लिए वैकल्पिक मार्ग सुझाया गया है।',
  },
  delivery_dispatched: {
    en: 'Relief vehicle dispatched with verified cargo batch. Track progress via Supply ID.',
    te: 'ధృవీకరించబడిన సరుకు బ్యాచ్‌తో సహాయ వాహనం బయలుదేరింది. సప్లై ఐడీ ద్వారా ట్రాక్ చేయండి.',
    hi: 'सत्यापित सामग्री बैच के साथ राहत वाहन रवाना हो गया है। सप्लाई आईडी से स्थिति देखें।',
  },
  delivery_confirmed: {
    en: 'Delivery confirmed with Proof of Relief receipt. Regional impact metrics updated.',
    te: 'డెలివరీ రసీదుతో నిర్ధారించబడింది. ప్రాంతీయ ప్రభావ వివరాలు నవీకరించబడ్డాయి.',
    hi: 'प्रूफ ऑफ रिलीफ रसीद के साथ डिलीवरी की पुष्टि हो गई है। क्षेत्रीय प्रभाव आंकड़े अपडेट किए गए हैं।',
  },
  approval_reminder: {
    en: 'Pending AI recommendation awaits human coordinator approval before execution.',
    te: 'అమలుకు ముందు మానవ సమన్వయకర్త ఆమోదం కోసం AI సిఫార్సు వేచి ఉంది.',
    hi: 'निष्पादन से पहले मानव समन्वयक की स्वीकृति के लिए AI अनुशंसा प्रतीक्षारत है।',
  },
};

export function buildMultilingualNotification(
  templateKey: keyof typeof PHRASE_MAP,
  contextSuffixEn: string,
  contextSuffixTe?: string,
  contextSuffixHi?: string
): MultilingualMessage {
  const base = PHRASE_MAP[templateKey];
  return {
    en: `${base.en} ${contextSuffixEn}`.trim(),
    te: `${base.te} ${contextSuffixTe ?? contextSuffixEn}`.trim(),
    hi: `${base.hi} ${contextSuffixHi ?? contextSuffixEn}`.trim(),
  };
}

export function translateSummary(text: string, targetLang: SupportedLanguage): string {
  if (targetLang === 'en') return text;
  // Deterministic emergency glossary enrichment for Telugu and Hindi operational summaries
  const replacements: Array<[RegExp, string, string]> = [
    [/Critical/gi, 'అత్యవసర', 'गंभीर'],
    [/Drinking Water/gi, 'తాగునీరు', 'पीने का पानी'],
    [/Food Packets/gi, 'ఆహార ప్యాకెట్లు', 'भोजन पैकेट'],
    [/Essential Medicines/gi, 'అత్యవసర మందులు', 'आवश्यक दवाइयां'],
    [/First-Aid Kits/gi, 'ప్రథమ చికిత్స కిట్లు', 'प्राथमिक चिकित्सा किट'],
    [/Approved/gi, 'ఆమోదించబడింది', 'स्वीकृत'],
    [/Dispatched/gi, 'పంపబడింది', 'प्रेषित'],
    [/Delivered/gi, 'అందజేయబడింది', 'वितरित'],
    [/Road Closed/gi, 'రహదారి మూసివేత', 'सड़क बंद'],
  ];

  let out = text;
  for (const [pattern, te, hi] of replacements) {
    out = out.replace(pattern, targetLang === 'te' ? te : hi);
  }
  const prefix = targetLang === 'te' ? '[తెలుగు సారాంశం] ' : '[हिन्दी सारांश] ';
  return `${prefix}${out}`;
}
