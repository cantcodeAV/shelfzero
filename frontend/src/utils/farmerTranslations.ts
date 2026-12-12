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

  // Farmer ID Isolation & Switcher
  farmerIdLabel: string;
  switchFarmerLabel: string;
  newFarmerBtn: string;
  newFarmerTitle: string;
  newFarmerNamePlaceholder: string;
  newFarmerVillagePlaceholder: string;
  createIdBtn: string;
  creatingIdBtn: string;
  greetingPrefix: string;
  noPassportTitle: string;
  noPassportSub: string;
  goLogHarvestBtn: string;

  // Login & Register Page
  loginSubtitle: string;
  loginTab: string;
  registerTab: string;
  emailLabel: string;
  emailPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  passwordHint: string;
  showPassword: string;
  hidePassword: string;
  signInBtn: string;
  signingInBtn: string;
  createAccountBtn: string;
  creatingAccountBtn: string;
  logoutBtn: string;
  securityBadgeLocal: string;
  securityBadgeSupabase: string;
  quickDemoLabel: string;
  confirmEmailNotice: string;
  signInAccountBtn: string;
  continueDirectBtn: string;

  // Farmer Sell & Buy Page
  sellBuyTitle: string;
  sellBuySubtitle: string;
  chooseCropPrompt: string;
  todaysMandiTitle: string;
  loadingRates: string;
  bestRateBadge: string;
  perQuintal: string;
  perKg: string;
  priceRangeLabel: string;
  sellOrWaitTitle: string;
  selectBatchLabel: string;
  waitDaysLabel: string;
  dayUnit: string;
  daysUnit: string;
  bestAdviceLabel: string;
  actionSellNow: string;
  actionStoreSell: string;
  actionProcess: string;
  expectedProfitLabel: string;
  safeRangeLabel: string;
  reserveStorageBtn: string;
  shareTruckBtn: string;
  noBatchAdviceTitle: string;
  noBatchAdviceSub: string;
  otherOptionsLabel: string;
  spoilsWarningLabel: string;
  directBuyersTitle: string;
  filterAllBuyers: string;
  filterLocalBuyers: string;
  filterFactories: string;
  filterFoodBanks: string;
  acceptsUpTo: string;
  callBuyerBtn: string;
  noBuyersForCrop: string;

  // Interactive Selection Plan
  step1ChooseCropTitle: string;
  step2ChooseBuyerTitle: string;
  step3ChooseStorageTitle: string;
  step4ChooseTransportTitle: string;
  step5PlanSummaryTitle: string;
  selectBtn: string;
  selectedBtn: string;
  noStorageSellToday: string;
  noStorageDesc: string;
  freeSpaceLabel: string;
  chamberFullLabel: string;
  costPerDayLabel: string;
  transportSharedTitle: string;
  transportSharedDesc: string;
  transportSoloTitle: string;
  transportSoloDesc: string;
  transportSelfTitle: string;
  transportSelfDesc: string;
  selectedBuyerLabel: string;
  selectedStorageLabel: string;
  selectedTransportLabel: string;
  confirmPlanBtn: string;
  savingPlanBtn: string;
  planSavedTitle: string;
  planSavedSub: string;
  viewPassportBtn: string;
  quantityPreviewLabel: string;
  perDayShort: string;
  mandiTabLabel: string;
  directBuyerTabLabel: string;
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

    farmerIdLabel: 'Farmer ID',
    switchFarmerLabel: 'Switch Farmer Account',
    newFarmerBtn: '+ New Farmer ID',
    newFarmerTitle: 'Create Your Farmer ID',
    newFarmerNamePlaceholder: 'Farmer Full Name',
    newFarmerVillagePlaceholder: 'Village (optional)',
    createIdBtn: 'Create ID',
    creatingIdBtn: 'Creating...',
    greetingPrefix: 'Namaskar',
    noPassportTitle: 'No Crop Record Yet',
    noPassportSub: 'Log your harvest on the Home page to get your own QR crop passport.',
    goLogHarvestBtn: 'Go to Log Harvest',

    loginSubtitle: 'Sign in with your Farmer Account to protect your harvest & market records.',
    loginTab: 'Sign In',
    registerTab: 'Create Account',
    emailLabel: 'Email Address',
    emailPlaceholder: 'farmer@example.com',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password',
    passwordHint: 'Minimum 6 characters (encrypted in database)',
    showPassword: 'Show',
    hidePassword: 'Hide',
    signInBtn: 'Sign In',
    signingInBtn: 'Signing in...',
    createAccountBtn: 'Create Farmer Account',
    creatingAccountBtn: 'Creating account...',
    logoutBtn: 'Log Out / Switch Farmer',
    securityBadgeLocal: 'Encrypted Password (scrypt) • Local SQLite Fallback',
    securityBadgeSupabase: 'Protected by Supabase Auth & Row-Level Security',
    quickDemoLabel: 'Quick Test Accounts (Local Dev):',
    confirmEmailNotice: 'Account created! Please check your email inbox to confirm your address, then sign in.',
    signInAccountBtn: 'Sign In / Register Account',
    continueDirectBtn: 'Continue Directly Without Login ->',

    sellBuyTitle: 'Today’s Rates & Where to Sell',
    sellBuySubtitle: 'Pick your crop to see today’s best mandi prices, whether to sell or store, and direct buyers.',
    chooseCropPrompt: 'Choose your crop:',
    todaysMandiTitle: 'Today’s Mandi Rates',
    loadingRates: 'Loading live market rates...',
    bestRateBadge: 'Best Rate',
    perQuintal: '/ quintal',
    perKg: '/ kg',
    priceRangeLabel: 'Day range',
    sellOrWaitTitle: 'Should I Sell Today or Store?',
    selectBatchLabel: 'Your batch',
    waitDaysLabel: 'Wait days',
    dayUnit: 'Day',
    daysUnit: 'Days',
    bestAdviceLabel: 'Best Advice for Your Crop',
    actionSellNow: 'Sell Today',
    actionStoreSell: 'Store & Sell Later',
    actionProcess: 'Sell to Factory',
    expectedProfitLabel: 'Expected Money in Hand',
    safeRangeLabel: 'Safe range',
    reserveStorageBtn: 'Book Storage Room',
    shareTruckBtn: 'Book Shared Truck',
    noBatchAdviceTitle: 'Log a harvest batch first to check Sell vs Store profit',
    noBatchAdviceSub: 'Go to Home, enter your crop & quintals, and come back here for exact profit advice.',
    otherOptionsLabel: 'Other safe options',
    spoilsWarningLabel: 'Unsafe — crop may spoil before arrival',
    directBuyersTitle: 'Direct Buyers & Factories',
    filterAllBuyers: 'All',
    filterLocalBuyers: 'Local Buyers',
    filterFactories: 'Factories',
    filterFoodBanks: 'Food Banks',
    acceptsUpTo: 'Takes up to',
    callBuyerBtn: 'Call',
    noBuyersForCrop: 'No buyers listed for this crop right now.',

    step1ChooseCropTitle: '1. Select Crop & Batch',
    step2ChooseBuyerTitle: '2. Select Buyer or Mandi (Where to Sell)',
    step3ChooseStorageTitle: '3. Select Storage Room (Keep Safe or Sell Today)',
    step4ChooseTransportTitle: '4. Select Transport (How to Send)',
    step5PlanSummaryTitle: '5. Your Selected Plan — What To Do Next',
    selectBtn: 'Select',
    selectedBtn: 'Selected',
    noStorageSellToday: 'No Storage — Sell Today',
    noStorageDesc: 'Dispatch straight from farm today (₹0 storage cost)',
    freeSpaceLabel: 'free',
    chamberFullLabel: 'Full',
    costPerDayLabel: '/q/day',
    transportSharedTitle: 'Shared Truck Pooling',
    transportSharedDesc: 'Share truck with nearby farmers & save ~₹116/q (~₹200/q)',
    transportSoloTitle: 'Solo Vehicle',
    transportSoloDesc: 'Dedicated vehicle straight to buyer (~₹316/q)',
    transportSelfTitle: 'Buyer Pickup / Own Transport',
    transportSelfDesc: 'Direct farm pickup or own tractor (₹0 transport deduction)',
    selectedBuyerLabel: 'Buyer / Mandi',
    selectedStorageLabel: 'Storage',
    selectedTransportLabel: 'Transport',
    confirmPlanBtn: 'Confirm & Save My Plan',
    savingPlanBtn: 'Saving Plan...',
    planSavedTitle: 'Your Plan Is Saved!',
    planSavedSub: 'Your buyer, storage reservation, and transport have been saved to your crop record.',
    viewPassportBtn: 'Open QR Crop Record',
    quantityPreviewLabel: 'Quantity to plan',
    perDayShort: '/q/day',
    mandiTabLabel: 'APMC Mandis',
    directBuyerTabLabel: 'Direct Buyers & Factories',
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

    farmerIdLabel: 'शेतकरी ओळखपत्र (ID)',
    switchFarmerLabel: 'शेतकरी खाते बदला',
    newFarmerBtn: '+ नवीन शेतकरी ID',
    newFarmerTitle: 'नवीन शेतकरी ID तयार करा',
    newFarmerNamePlaceholder: 'शेतकऱ्याचे पूर्ण नाव',
    newFarmerVillagePlaceholder: 'गाव (ऐच्छिक)',
    createIdBtn: 'ID तयार करा',
    creatingIdBtn: 'तयार होत आहे...',
    greetingPrefix: 'नमस्कार',
    noPassportTitle: 'अद्याप कोणतेही पीक रेकॉर्ड नाही',
    noPassportSub: 'तुमचा QR पीक पासपोर्ट मिळवण्यासाठी मुख्य पानावर पीक नोंदवा.',
    goLogHarvestBtn: 'पीक नोंदणीकडे जा',

    loginSubtitle: 'तुमची पिके आणि बाजारभाव सुरक्षित ठेवण्यासाठी शेतकरी खात्यात लॉगिन करा.',
    loginTab: 'लॉगिन करा',
    registerTab: 'नवीन खाते तयार करा',
    emailLabel: 'ईमेल पत्ता',
    emailPlaceholder: 'farmer@example.com',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: 'पासवर्ड टाका',
    passwordHint: 'किमान ६ अक्षरे (डेटाबेसमध्ये सुरक्षित एन्क्रिप्टेड)',
    showPassword: 'दाखवा',
    hidePassword: 'लपवा',
    signInBtn: 'लॉगिन करा',
    signingInBtn: 'लॉगिन होत आहे...',
    createAccountBtn: 'नवीन शेतकरी खाते तयार करा',
    creatingAccountBtn: 'खाते तयार होत आहे...',
    logoutBtn: 'लॉग आउट / दुसरा शेतकरी',
    securityBadgeLocal: 'एन्क्रिप्टेड पासवर्ड (scrypt) • स्थानिक डेटाबेस',
    securityBadgeSupabase: 'Supabase Auth आणि RLS द्वारे सुरक्षित',
    quickDemoLabel: 'चाचणी खाती (जलद लॉगिन):',
    confirmEmailNotice: 'खाते तयार झाले! कृपया तुमचा ईमेल तपासून पुष्टी करा आणि नंतर लॉगिन करा.',
    signInAccountBtn: 'लॉगिन / नवीन खाते (Supabase)',
    continueDirectBtn: 'लॉगिन शिवाय थेट पुढे जा ->',

    sellBuyTitle: 'आजचे बाजारभाव आणि कोठे विकावे',
    sellBuySubtitle: 'तुमचे पीक निवडा आणि आजचे बाजारभाव, आज विकावे की साठवावे, व थेट खरेदीदार पहा.',
    chooseCropPrompt: 'तुमचे पीक निवडा:',
    todaysMandiTitle: 'आजचे बाजारभाव',
    loadingRates: 'ताजे बाजारभाव लोड होत आहेत...',
    bestRateBadge: 'सर्वोत्तम भाव',
    perQuintal: '/ क्विंटल',
    perKg: '/ किलो',
    priceRangeLabel: 'आजची पातळी',
    sellOrWaitTitle: 'आज विकायचे की थांबायचे?',
    selectBatchLabel: 'तुमची बॅच',
    waitDaysLabel: 'साठवणुकीचे दिवस',
    dayUnit: 'दिवस',
    daysUnit: 'दिवस',
    bestAdviceLabel: 'तुमच्या पिकासाठी सर्वोत्तम सल्ला',
    actionSellNow: 'आजच विक्री करा',
    actionStoreSell: 'साठवा आणि नंतर विका',
    actionProcess: 'कारखान्याला विका',
    expectedProfitLabel: 'हातात येणारे अंदाजे पैसे',
    safeRangeLabel: 'अंदाजे श्रेणी',
    reserveStorageBtn: 'गोदाम बुक करा',
    shareTruckBtn: 'शेअर्ड ट्रक बुक करा',
    noBatchAdviceTitle: 'नफा पाहण्यासाठी आधी मुख्य पानावर पीक नोंदवा',
    noBatchAdviceSub: 'मुख्य पानावर तुमचे पीक आणि क्विंटल भरा, मग येथे अचूक सल्ला दिसेल.',
    otherOptionsLabel: 'इतर सुरक्षित पर्याय',
    spoilsWarningLabel: 'धोकादायक — पोहोचण्यापूर्वी पीक खराब होऊ शकते',
    directBuyersTitle: 'थेट खरेदीदार आणि कारखाने',
    filterAllBuyers: 'सर्व',
    filterLocalBuyers: 'स्थानिक खरेदीदार',
    filterFactories: 'कारखाने',
    filterFoodBanks: 'अन्न बँक',
    acceptsUpTo: 'क्षमता',
    callBuyerBtn: 'फोन करा',
    noBuyersForCrop: 'सध्या या पिकासाठी खरेदीदार उपलब्ध नाहीत.',

    step1ChooseCropTitle: '१. पीक आणि बॅच निवडा',
    step2ChooseBuyerTitle: '२. खरेदीदार किंवा बाजार निवडा (कोठे विकावे)',
    step3ChooseStorageTitle: '३. साठवणूक जागा निवडा (आज विकावे की गोदाम)',
    step4ChooseTransportTitle: '४. वाहतूक निवडा (माल कसा पाठवायचा)',
    step5PlanSummaryTitle: '५. तुमची निवडलेली योजना — पुढे काय करायचे',
    selectBtn: 'निवडा',
    selectedBtn: 'निवडले',
    noStorageSellToday: 'गोदाम नको — आजच विका',
    noStorageDesc: 'आजच शेतातून थेट पाठवा (₹० साठवणूक खर्च)',
    freeSpaceLabel: 'जागा उपलब्ध',
    chamberFullLabel: 'भरलेले',
    costPerDayLabel: '/क्विंटल/दिवस',
    transportSharedTitle: 'शेअर्ड ट्रक (सामायिक वाहतूक)',
    transportSharedDesc: 'जवळच्या शेतकऱ्यांसोबत ट्रक शेअर करा व ₹११६/क्विंटल वाचवा (~₹२००/क्विंटल)',
    transportSoloTitle: 'स्वतंत्र गाडी',
    transportSoloDesc: 'थेट बाजारात स्वतंत्र वाहन (~₹३१६/क्विंटल)',
    transportSelfTitle: 'खरेदीदार पिकअप / स्वतःचा ट्रॅक्टर',
    transportSelfDesc: 'खरेदीदार शेतातून नेईल किंवा स्वतःची सोय (₹० खर्च)',
    selectedBuyerLabel: 'खरेदीदार / बाजार',
    selectedStorageLabel: 'साठवणूक',
    selectedTransportLabel: 'वाहतूक',
    confirmPlanBtn: 'माझी योजना पक्की करा व जतन करा',
    savingPlanBtn: 'जतन होत आहे...',
    planSavedTitle: 'तुमची योजना जतन झाली आहे!',
    planSavedSub: 'तुमचा खरेदीदार, गोदाम बुकिंग आणि वाहतूक रेकॉर्डमध्ये जतन केले आहे.',
    viewPassportBtn: 'QR पीक पासपोर्ट पहा',
    quantityPreviewLabel: 'नियोजनाचे प्रमाण',
    perDayShort: '/क्विंटल/दिवस',
    mandiTabLabel: 'बाजार समित्या (APMC)',
    directBuyerTabLabel: 'थेट खरेदीदार व कारखाने',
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

    farmerIdLabel: 'किसान पहचान (ID)',
    switchFarmerLabel: 'किसान खाता बदलें',
    newFarmerBtn: '+ नया किसान ID',
    newFarmerTitle: 'अपना किसान ID बनाएं',
    newFarmerNamePlaceholder: 'किसान का पूरा नाम',
    newFarmerVillagePlaceholder: 'गाँव (वैकल्पिक)',
    createIdBtn: 'ID बनाएं',
    creatingIdBtn: 'बन रहा है...',
    greetingPrefix: 'नमस्कार',
    noPassportTitle: 'अभी तक कोई फसल रिकॉर्ड नहीं है',
    noPassportSub: 'अपना QR फसल पासपोर्ट पाने के लिए होम पेज पर फसल दर्ज करें।',
    goLogHarvestBtn: 'फसल दर्ज करें',

    loginSubtitle: 'अपनी फसल और मंडी जानकारी सुरक्षित रखने के लिए किसान खाते में लॉगिन करें।',
    loginTab: 'लॉगिन करें',
    registerTab: 'नया खाता बनाएं',
    emailLabel: 'ईमेल पता',
    emailPlaceholder: 'farmer@example.com',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: 'पासवर्ड दर्ज करें',
    passwordHint: 'कम से कम 6 अक्षर (डेटाबेस में एन्क्रिप्टेड)',
    showPassword: 'दिखाएं',
    hidePassword: 'छुपाएं',
    signInBtn: 'लॉगिन करें',
    signingInBtn: 'लॉगिन हो रहा है...',
    createAccountBtn: 'नया किसान खाता बनाएं',
    creatingAccountBtn: 'खाता बन रहा है...',
    logoutBtn: 'लॉग आउट / दूसरा किसान',
    securityBadgeLocal: 'एन्क्रिप्टेड पासवर्ड (scrypt) • लोकल डेटाबेस',
    securityBadgeSupabase: 'Supabase Auth व RLS से सुरक्षित',
    quickDemoLabel: 'परीक्षण खाते (त्वरित लॉगिन):',
    confirmEmailNotice: 'खाता बन गया! कृपया ईमेल इनबॉक्स में पुष्टि करें और फिर लॉगिन करें।',
    signInAccountBtn: 'लॉगिन / नया खाता (Supabase)',
    continueDirectBtn: 'बिना लॉगिन सीधे आगे बढ़ें ->',

    sellBuyTitle: 'आज के मंडी भाव और कहाँ बेचें',
    sellBuySubtitle: 'अपनी फसल चुनें और आज के मंडी भाव, आज बेचें या रोकें, व सीधे खरीदार देखें।',
    chooseCropPrompt: 'अपनी फसल चुनें:',
    todaysMandiTitle: 'आज के मंडी भाव',
    loadingRates: 'ताज़ा मंडी भाव लोड हो रहे हैं...',
    bestRateBadge: 'सबसे अच्छा भाव',
    perQuintal: '/ क्विंटल',
    perKg: '/ किलो',
    priceRangeLabel: 'आज का दायरा',
    sellOrWaitTitle: 'आज बेचें या कुछ दिन रुकें?',
    selectBatchLabel: 'आपका बैच',
    waitDaysLabel: 'रुकने के दिन',
    dayUnit: 'दिन',
    daysUnit: 'दिन',
    bestAdviceLabel: 'आपकी फसल के लिए सही सलाह',
    actionSellNow: 'आज ही बेचें',
    actionStoreSell: 'रखें और बाद में बेचें',
    actionProcess: 'प्रोसेसिंग फैक्ट्री को बेचें',
    expectedProfitLabel: 'हाथ में आने वाली अनुमानित रकम',
    safeRangeLabel: 'अनुमानित दायरा',
    reserveStorageBtn: 'कोल्ड स्टोरेज बुक करें',
    shareTruckBtn: 'साझा ट्रक बुक करें',
    noBatchAdviceTitle: 'सही मुनाफा जानने के लिए पहले होम पेज पर फसल दर्ज करें',
    noBatchAdviceSub: 'होम पेज पर अपनी फसल और क्विंटल जोड़ें, फिर यहाँ पक्की सलाह दिखेगी।',
    otherOptionsLabel: 'अन्य सुरक्षित विकल्प',
    spoilsWarningLabel: 'असुरक्षित — मंडी पहुँचने से पहले फसल खराब हो सकती है',
    directBuyersTitle: 'सीधे खरीदार और फैक्ट्रियाँ',
    filterAllBuyers: 'सभी',
    filterLocalBuyers: 'स्थानीय खरीदार',
    filterFactories: 'फैक्ट्री',
    filterFoodBanks: 'फूड बैंक',
    acceptsUpTo: 'क्षमता',
    callBuyerBtn: 'कॉल करें',
    noBuyersForCrop: 'अभी इस फसल के लिए खरीदार सूचीबद्ध नहीं हैं।',

    step1ChooseCropTitle: '१. फसल और बैच चुनें',
    step2ChooseBuyerTitle: '२. खरीदार या मंडी चुनें (कहाँ बेचें)',
    step3ChooseStorageTitle: '३. स्टोरेज चुनें (आज बेचें या कोल्ड स्टोर)',
    step4ChooseTransportTitle: '४. परिवहन चुनें (फसल कैसे भेजें)',
    step5PlanSummaryTitle: '५. आपकी चुनी हुई योजना — आगे क्या करें',
    selectBtn: 'चुनें',
    selectedBtn: 'चुना गया',
    noStorageSellToday: 'स्टोरेज नहीं — आज ही बेचें',
    noStorageDesc: 'आज सीधे खेत से भेजें (₹० स्टोरेज खर्च)',
    freeSpaceLabel: 'जगह खाली',
    chamberFullLabel: 'भरा हुआ',
    costPerDayLabel: '/क्विंटल/दिन',
    transportSharedTitle: 'साझा ट्रक पूलिंग',
    transportSharedDesc: 'आसपास के किसानों के साथ ट्रक साझा करें (~₹२००/क्विंटल)',
    transportSoloTitle: 'अकेली गाड़ी',
    transportSoloDesc: 'सीधे मंडी जाने वाला अलग वाहन (~₹३१६/क्विंटल)',
    transportSelfTitle: 'खरीदार पिकअप / अपना वाहन',
    transportSelfDesc: 'खरीदार खेत से ले जाएगा या अपना ट्रैक्टर (₹० भाड़ा)',
    selectedBuyerLabel: 'खरीदार / मंडी',
    selectedStorageLabel: 'स्टोरेज',
    selectedTransportLabel: 'परिवहन',
    confirmPlanBtn: 'मेरी योजना पक्की करें व सहेजें',
    savingPlanBtn: 'सहेजा जा रहा है...',
    planSavedTitle: 'आपकी योजना सहेजी गई!',
    planSavedSub: 'आपका खरीदार, स्टोरेज और परिवहन फसल रिकॉर्ड में सुरक्षित हो गया है।',
    viewPassportBtn: 'QR फसल रिकॉर्ड देखें',
    quantityPreviewLabel: 'योजना की मात्रा',
    perDayShort: '/क्विंटल/दिन',
    mandiTabLabel: 'APMC मंडियाँ',
    directBuyerTabLabel: 'सीधे खरीदार व फैक्ट्रियाँ',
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
