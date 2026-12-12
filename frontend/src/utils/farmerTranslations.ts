import type { CropType, FarmerLanguage, RiskStatusType, StorageTierType } from '../types/shelfzero';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function fmtDigits(input: string | number, lang: FarmerLanguage): string {
  const s = String(input);
  if (lang === 'en') return s;
  return s.replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)]);
}

export interface FarmerDict {
  brandSub: string;
  readAloud: string;
  farmerProfileName: string;
  switchOperator: string;
  resetDemo: string;
  alertsTitle: string;
  noAlerts: string;
  close: string;

  // Sidebar
  navHome: string;
  navLogHarvest: string;
  navSellBuy: string;
  navStorage: string;
  navTransport: string;
  navReports: string;
  navPassport: string;

  // Greeting & Quick Cards
  greetingTitle: string;
  greetingSub: string;
  cardLogHarvest: string;
  cardFindBuyers: string;
  cardFindStorage: string;
  cardBookTransport: string;

  // 4-Step Wizard
  wizardTitle: string;
  step1Short: string;
  step2Short: string;
  step3Short: string;
  step4Short: string;
  step1Prompt: string;
  step2Prompt: string;
  step3Prompt: string;
  step4Prompt: string;
  nextBtn: string;
  backBtn: string;
  saveHarvestBtn: string;
  savingBtn: string;
  savedToast: string;

  // Units & Fields
  unitQuintal: string;
  unitCrate: string;
  unitBag: string;
  quintalsUnit: string;
  qualityLabel: string;
  qualityBest: string;
  qualityRegular: string;
  qualityProcessing: string;
  storageLabel: string;
  marketLabel: string;
  farmerNameLabel: string;
  freeLabel: string;

  // Batches Table
  myBatchesTitle: string;
  noBatchesTitle: string;
  noBatchesSub: string;
  viewAllBatches: string;
  showLessBatches: string;
  colBatch: string;
  colCrop: string;
  colQuantity: string;
  colFreshness: string;
  colStatus: string;
  colEstValue: string;
  colAction: string;
  hrsLeft: string;
  viewBtn: string;
  statusSafe: string;
  statusMedium: string;
  statusUrgent: string;

  // AI Assistant
  assistantTitle: string;
  onlineBadge: string;
  urgentTitle: string;
  noUrgentTitle: string;
  noUrgentSub: string;
  sellNowBtn: string;
  findOtherStorageBtn: string;
  tileMarketOpp: string;
  tileStorageSugg: string;
  tileTransportUpd: string;
  tileOtherAlerts: string;
  confirmAdviceBtn: string;

  // Voice Bar
  voiceTitle: string;
  voiceListening: string;
  voiceProcessing: string;
  voiceExample: string;
  voiceSampleUtterance: string;
  voiceUnderstoodPrefix: string;
  voiceHeardPrefix: string;
  voiceFallbackPlaceholder: string;
  voiceApplyBtn: string;
  voiceMicUnsupported: string;
}

export const FARMER_T: Record<FarmerLanguage, FarmerDict> = {
  en: {
    brandSub: 'Smart Post-Harvest Platform',
    readAloud: 'Read Aloud',
    farmerProfileName: 'Ramesh Patil',
    switchOperator: 'Operator / Demo View',
    resetDemo: 'Reset Demo State',
    alertsTitle: 'Alerts',
    noAlerts: 'No active alerts right now.',
    close: 'Close',

    navHome: 'Home',
    navLogHarvest: 'Log Harvest',
    navSellBuy: 'Sell / Buy',
    navStorage: 'Storage',
    navTransport: 'Transport',
    navReports: 'My Reports',
    navPassport: 'Crop Record (QR)',

    greetingTitle: 'Namaskar, Ramesh ji!',
    greetingSub: 'How can we help you today?',
    cardLogHarvest: 'Log Harvest',
    cardFindBuyers: 'Find Buyers',
    cardFindStorage: 'Find Storage',
    cardBookTransport: 'Book Transport',

    wizardTitle: 'Log Your Harvest',
    step1Short: 'Select Crop',
    step2Short: 'Quantity',
    step3Short: 'Quality',
    step4Short: 'Next Action',
    step1Prompt: '1. Select the crop you have harvested',
    step2Prompt: '2. How much crop did you harvest?',
    step3Prompt: '3. Select quality & where it is stored',
    step4Prompt: '4. Choose market & confirm',
    nextBtn: 'Next',
    backBtn: 'Back',
    saveHarvestBtn: 'Save Harvest & Get Advice',
    savingBtn: 'Saving...',
    savedToast: 'Harvest saved! Advice updated below.',

    unitQuintal: 'Quintals',
    unitCrate: 'Crates',
    unitBag: 'Bags',
    quintalsUnit: 'q',
    qualityLabel: 'Crop Quality',
    qualityBest: 'Best Quality',
    qualityRegular: 'Regular',
    qualityProcessing: 'Processing',
    storageLabel: 'Storage Place',
    marketLabel: 'Target Market',
    farmerNameLabel: 'Farmer Name',
    freeLabel: 'Free',

    myBatchesTitle: 'My Harvest Batches',
    noBatchesTitle: 'No harvest batches logged yet',
    noBatchesSub: 'Use the 4-step form above or Speak to ShelfZero to add your first real batch.',
    viewAllBatches: 'View all batches',
    showLessBatches: 'Show top 3',
    colBatch: 'Batch',
    colCrop: 'Crop',
    colQuantity: 'Quantity',
    colFreshness: 'Freshness (Est.)',
    colStatus: 'Status',
    colEstValue: 'Est. Net (₹)',
    colAction: 'Action',
    hrsLeft: 'hrs left',
    viewBtn: 'View',
    statusSafe: 'Safe',
    statusMedium: 'Medium Risk',
    statusUrgent: 'Urgent',

    assistantTitle: 'AI Farmer Assistant',
    onlineBadge: 'Online',
    urgentTitle: 'Urgent Alert!',
    noUrgentTitle: 'All Crops Safe',
    noUrgentSub: 'No spoilage risk right now. Check today’s market rates or pool a truck.',
    sellNowBtn: 'Sell Immediately',
    findOtherStorageBtn: 'Find Other Storage',
    tileMarketOpp: 'Market Opportunities',
    tileStorageSugg: 'Storage Suggestions',
    tileTransportUpd: 'Transport Updates',
    tileOtherAlerts: 'Other Alerts',
    confirmAdviceBtn: 'Confirm Advice',

    voiceTitle: 'Speak to ShelfZero',
    voiceListening: 'Listening... Tap mic to finish',
    voiceProcessing: 'Understanding with Whisper...',
    voiceExample: 'e.g. "I have 6 quintals of tomato"',
    voiceSampleUtterance: '6 quintal tomato Pune',
    voiceUnderstoodPrefix: 'Understood',
    voiceHeardPrefix: 'Heard',
    voiceFallbackPlaceholder: 'Type or tap example: 6 quintal tomato Pune',
    voiceApplyBtn: 'Fill',
    voiceMicUnsupported: 'Mic access unavailable. Tap the example or type below.',
  },

  mr: {
    brandSub: 'स्मार्ट काढणी-पश्चात व्यासपीठ',
    readAloud: 'ऐकून घ्या',
    farmerProfileName: 'रमेश पाटील',
    switchOperator: 'ऑपरेटर / डेमो दृश्य',
    resetDemo: 'डेमो रीसेट करा',
    alertsTitle: 'सूचना',
    noAlerts: 'सध्या कोणतीही सक्रिय सूचना नाही.',
    close: 'बंद करा',

    navHome: 'मुख्य पान',
    navLogHarvest: 'पीक नोंदवा',
    navSellBuy: 'विक्री / खरेदी',
    navStorage: 'साठवणूक',
    navTransport: 'वाहतूक',
    navReports: 'माझे अहवाल',
    navPassport: 'पीक नोंद (QR)',

    greetingTitle: 'नमस्कार, रमेश जी!',
    greetingSub: 'आज तुम्हाला काय मदत हवी आहे?',
    cardLogHarvest: 'पीक नोंदवा',
    cardFindBuyers: 'पीक विक्री करा',
    cardFindStorage: 'साठवणूक शोधा',
    cardBookTransport: 'वाहतूक बुक करा',

    wizardTitle: 'पीक नोंदवा',
    step1Short: 'पीक निवडा',
    step2Short: 'प्रमाण सांगा',
    step3Short: 'गुणवत्ता निवडा',
    step4Short: 'पुढील कृती',
    step1Prompt: '१. तुम्ही कोणते पीक घेतले आहे?',
    step2Prompt: '२. तुमचे पीक किती प्रमाणात आहे?',
    step3Prompt: '३. गुणवत्ता आणि साठवणूक निवडा',
    step4Prompt: '४. बाजार निवडा आणि जतन करा',
    nextBtn: 'पुढे जा',
    backBtn: 'मागे जा',
    saveHarvestBtn: 'पीक नोंदवा व सल्ला मिळवा',
    savingBtn: 'जतन होत आहे...',
    savedToast: 'पीक नोंदवले! खालील सल्ला पहा.',

    unitQuintal: 'क्विंटल',
    unitCrate: 'क्रेट',
    unitBag: 'गोण्या',
    quintalsUnit: 'क्विंटल',
    qualityLabel: 'पिकाचा दर्जा',
    qualityBest: 'उत्तम दर्जा',
    qualityRegular: 'सामान्य',
    qualityProcessing: 'प्रक्रियेसाठी',
    storageLabel: 'साठवणुकीची जागा',
    marketLabel: 'पसंतीचा बाजार',
    farmerNameLabel: 'शेतकऱ्याचे नाव',
    freeLabel: 'मोफत',

    myBatchesTitle: 'माझी नोंदलेली पिके',
    noBatchesTitle: 'अद्याप कोणतीही काढणी नोंदवलेली नाही',
    noBatchesSub: 'तुमची पहिली खरी बॅच जोडण्यासाठी वरील फॉर्म वापरा किंवा बोलून सांगा.',
    viewAllBatches: 'सर्व बॅचेस पहा',
    showLessBatches: 'पहिले ३ पहा',
    colBatch: 'बॅच',
    colCrop: 'पीक',
    colQuantity: 'प्रमाण',
    colFreshness: 'ताजेपणा (अंदाजे)',
    colStatus: 'स्थिती',
    colEstValue: 'अंदाजे कमाई (₹)',
    colAction: 'कृती',
    hrsLeft: 'तास शिल्लक',
    viewBtn: 'पाहा',
    statusSafe: 'सुरक्षित',
    statusMedium: 'मध्यम धोका',
    statusUrgent: 'तातडीचे',

    assistantTitle: 'AI शेतकरी सहाय्यक',
    onlineBadge: 'ऑनलाईन',
    urgentTitle: 'तातडीची सूचना!',
    noUrgentTitle: 'सर्व पिके सुरक्षित आहेत',
    noUrgentSub: 'सध्या खराब होण्याचा धोका नाही. आजचे बाजारभाव किंवा शेअर्ड ट्रक पहा.',
    sellNowBtn: 'तत्काळ विक्री करा',
    findOtherStorageBtn: 'दुसरे गोदाम शोधा',
    tileMarketOpp: 'बाजारातील संधी',
    tileStorageSugg: 'साठवणूक सूचना',
    tileTransportUpd: 'वाहतूक अपडेट',
    tileOtherAlerts: 'इतर सूचना',
    confirmAdviceBtn: 'सल्ला मंजूर करा',

    voiceTitle: 'बोलून सांगा',
    voiceListening: 'ऐकत आहे... थांबवण्यासाठी पुन्हा दाबा',
    voiceProcessing: 'व्हिस्पर आवाज ओळखत आहे...',
    voiceExample: 'उदा. "माझ्याकडे ६ क्विंटल टोमॅटो आहेत"',
    voiceSampleUtterance: '६ क्विंटल टोमॅटो पुणे',
    voiceUnderstoodPrefix: 'समजले',
    voiceHeardPrefix: 'ऐकले',
    voiceFallbackPlaceholder: 'उदा. ६ क्विंटल टोमॅटो पुणे...',
    voiceApplyBtn: 'भरा',
    voiceMicUnsupported: 'माइक उपलब्ध नाही. वरील नमुना क्लिक करा किंवा टाइप करा.',
  },

  hi: {
    brandSub: 'स्मार्ट फसल-पश्चात मंच',
    readAloud: 'सुनें',
    farmerProfileName: 'रमेश पाटिल',
    switchOperator: 'ऑपरेटर / डेमो व्यू',
    resetDemo: 'डेमो रीसेट करें',
    alertsTitle: 'अलर्ट',
    noAlerts: 'अभी कोई सक्रिय अलर्ट नहीं है।',
    close: 'बंद करें',

    navHome: 'होम',
    navLogHarvest: 'फसल दर्ज करें',
    navSellBuy: 'बिक्री / खरीद',
    navStorage: 'स्टोरेज',
    navTransport: 'परिवहन',
    navReports: 'मेरी रिपोर्ट',
    navPassport: 'फसल रिकॉर्ड (QR)',

    greetingTitle: 'नमस्कार, रमेश जी!',
    greetingSub: 'आज आपको क्या मदद चाहिए?',
    cardLogHarvest: 'फसल दर्ज करें',
    cardFindBuyers: 'खरीदार खोजें',
    cardFindStorage: 'स्टोरेज खोजें',
    cardBookTransport: 'वाहन बुक करें',

    wizardTitle: 'फसल दर्ज करें',
    step1Short: 'फसल चुनें',
    step2Short: 'मात्रा बताएं',
    step3Short: 'गुणवत्ता चुनें',
    step4Short: 'अगला कदम',
    step1Prompt: '१. आपने कौन सी फसल काटी है?',
    step2Prompt: '२. आपकी फसल कितनी मात्रा में है?',
    step3Prompt: '३. गुणवत्ता और स्टोरेज चुनें',
    step4Prompt: '४. मंडी चुनें और सहेजें',
    nextBtn: 'आगे बढ़ें',
    backBtn: 'पीछे जाएं',
    saveHarvestBtn: 'फसल दर्ज करें व सलाह पाएं',
    savingBtn: 'सहेजा जा रहा है...',
    savedToast: 'फसल सहेजी गई! नीचे सलाह देखें।',

    unitQuintal: 'क्विंटल',
    unitCrate: 'क्रेट',
    unitBag: 'बोरी',
    quintalsUnit: 'क्विंटल',
    qualityLabel: 'फसल की गुणवत्ता',
    qualityBest: 'सर्वोत्तम',
    qualityRegular: 'सामान्य',
    qualityProcessing: 'प्रोसेसिंग',
    storageLabel: 'स्टोरेज स्थान',
    marketLabel: 'लक्ष्य मंडी',
    farmerNameLabel: 'किसान का नाम',
    freeLabel: 'मुफ़्त',

    myBatchesTitle: 'मेरी दर्ज फसलें',
    noBatchesTitle: 'अभी तक कोई फसल दर्ज नहीं हुई है',
    noBatchesSub: 'अपना पहला वास्तविक बैच जोड़ने के लिए ऊपर दिए गए फॉर्म या बोलकर बताएं का उपयोग करें।',
    viewAllBatches: 'सभी बैच देखें',
    showLessBatches: 'शीर्ष ३ देखें',
    colBatch: 'बैच',
    colCrop: 'फसल',
    colQuantity: 'मात्रा',
    colFreshness: 'ताज़गी (अनुमान)',
    colStatus: 'स्थिति',
    colEstValue: 'अनुमानित आय (₹)',
    colAction: 'कार्रवाई',
    hrsLeft: 'घंटे शेष',
    viewBtn: 'देखें',
    statusSafe: 'सुरक्षित',
    statusMedium: 'मध्यम जोखिम',
    statusUrgent: 'तत्काल',

    assistantTitle: 'AI किसान सहायक',
    onlineBadge: 'ऑनलाइन',
    urgentTitle: 'तत्काल सूचना!',
    noUrgentTitle: 'सभी फसलें सुरक्षित हैं',
    noUrgentSub: 'अभी खराब होने का खतरा नहीं है। आज के मंडी भाव या साझा ट्रक देखें।',
    sellNowBtn: 'तुरंत बेचें',
    findOtherStorageBtn: 'अन्य गोदाम खोजें',
    tileMarketOpp: 'मंडी अवसर',
    tileStorageSugg: 'स्टोरेज सुझाव',
    tileTransportUpd: 'परिवहन अपडेट',
    tileOtherAlerts: 'अन्य अलर्ट',
    confirmAdviceBtn: 'सलाह पक्की करें',

    voiceTitle: 'बोलकर बताएं',
    voiceListening: 'सुन रहा हूँ... रोकने के लिए फिर दबाएं',
    voiceProcessing: 'व्हिस्पर आवाज़ समझ रहा है...',
    voiceExample: 'उदा. "मेरे पास ६ क्विंटल टमाटर हैं"',
    voiceSampleUtterance: '६ क्विंटल टमाटर पुणे',
    voiceUnderstoodPrefix: 'समझ आया',
    voiceHeardPrefix: 'सुना गया',
    voiceFallbackPlaceholder: 'उदा. ६ क्विंटल टमाटर पुणे...',
    voiceApplyBtn: 'भरें',
    voiceMicUnsupported: 'माइक उपलब्ध नहीं है। ऊपर दिए गए उदाहरण पर टैप करें या लिखें।',
  },
};

export function cropName(crop: CropType, lang: FarmerLanguage): string {
  const MAP: Record<CropType, Record<FarmerLanguage, string>> = {
    tomato: { en: 'Tomato', mr: 'टोमॅटो', hi: 'टमाटर' },
    onion: { en: 'Onion', mr: 'कांदा', hi: 'प्याज' },
    potato: { en: 'Potato', mr: 'बटाटा', hi: 'आलू' },
  };
  return MAP[crop][lang];
}

export function marketName(marketId: string, lang: FarmerLanguage): string {
  const MAP: Record<string, Record<FarmerLanguage, string>> = {
    'APMC-PUNE': { en: 'Pune Gultekdi', mr: 'पुणे गुलटेकडी', hi: 'पुणे गुलटेकड़ी' },
    'APMC-MUM': { en: 'Mumbai Vashi', mr: 'मुंबई वाशी', hi: 'मुंबई वाशी' },
    'APMC-NSK': { en: 'Nashik APMC', mr: 'नाशिक बाजार', hi: 'नाशिक मंडी' },
    'APMC-LSG': { en: 'Lasalgaon APMC', mr: 'लासलगाव बाजार', hi: 'लासलगांव मंडी' },
  };
  return MAP[marketId]?.[lang] ?? marketId;
}

export function storageTierName(tier: StorageTierType, lang: FarmerLanguage): string {
  const MAP: Record<StorageTierType, Record<FarmerLanguage, string>> = {
    ambient: { en: 'Open Shade', mr: 'खुली सावली', hi: 'खुली छांव' },
    zecc: { en: 'Brick Cooler', mr: 'विटांचे कूलर', hi: 'ईंट कूलर' },
    evaporative: { en: 'Water Cooler', mr: 'पाण्याचे कूलर', hi: 'पानी कूलर' },
    solar: { en: 'Solar Room', mr: 'सौर खोली', hi: 'सोलर कक्ष' },
    cold: { en: 'Cold Room', mr: 'कोल्ड रूम', hi: 'कोल्ड रूम' },
    reefer: { en: 'Reefer Truck', mr: 'रेफर ट्रक', hi: 'रीफर ट्रक' },
  };
  return MAP[tier][lang];
}

export function riskLabel(status: RiskStatusType, lang: FarmerLanguage): string {
  const t = FARMER_T[lang];
  if (status === 'RED') return t.statusUrgent;
  if (status === 'AMBER') return t.statusMedium;
  return t.statusSafe;
}
