import type { FarmerLanguage } from '../../types/shelfzero';
import type { ClearingOptionView } from '../../types/clearing';
import { cropName, fmtDigits } from '../../utils/farmerTranslations';

type Tri = Record<FarmerLanguage, string>;

export const TOGETHER_T = {
  navLabel: { en: 'Sell Together', mr: 'एकत्र विक्री', hi: 'साथ में बेचें' },
  newBadge: { en: 'New', mr: 'नवीन', hi: 'नया' },
  pageEyebrow: { en: 'Sell Together', mr: 'एकत्र विक्री', hi: 'साथ में बेचें' },
  pageTitle: { en: 'Earn more by planning with nearby farmers', mr: 'जवळच्या शेतकऱ्यांसोबत नियोजन करून जास्त कमवा', hi: 'पास के किसानों के साथ योजना बनाकर ज़्यादा कमाएँ' },
  pageSub: {
    en: 'When everyone sends crop to the same market, the price falls. ShelfZero plans nearby harvests together so markets are not flooded — and you always get at least what you would get alone.',
    mr: 'सगळे एकाच बाजारात माल पाठवतात तेव्हा भाव पडतो. ShelfZero जवळपासच्या पिकांचे एकत्र नियोजन करते, म्हणजे बाजार भरून जात नाही — आणि तुम्हाला एकट्याने मिळणाऱ्या रकमेइतके तरी नक्की मिळते.',
    hi: 'जब सब एक ही मंडी में फसल भेजते हैं, तो भाव गिरता है। ShelfZero पास की फसलों की साथ में योजना बनाता है ताकि मंडी में भीड़ न हो — और आपको अकेले मिलने वाली रकम जितना तो ज़रूर मिलता है।',
  },
  howTitle: { en: 'How it works', mr: 'हे कसे काम करते', hi: 'यह कैसे काम करता है' },
  how1: { en: 'We look at all nearby harvests ready today.', mr: 'आज तयार असलेली जवळपासची सर्व पिके आम्ही पाहतो.', hi: 'हम आज तैयार पास की सभी फसलें देखते हैं।' },
  how2: { en: 'We spread them across markets, storage and buyers so no market is flooded.', mr: 'कोणताही बाजार भरून जाऊ नये म्हणून ती बाजार, साठवण आणि खरेदीदारांमध्ये वाटतो.', hi: 'हम उन्हें मंडियों, भंडारण और खरीदारों में बाँटते हैं ताकि कोई मंडी न भरे।' },
  how3: { en: 'The extra money is shared fairly. You can always say no and keep your own plan.', mr: 'जास्तीचे पैसे न्याय्यपणे वाटले जातात. तुम्ही कधीही नाही म्हणून स्वतःची योजना ठेवू शकता.', hi: 'अतिरिक्त पैसा बराबरी से बाँटा जाता है। आप कभी भी मना करके अपनी योजना रख सकते हैं।' },
  offerTitle: { en: 'Sell Together offer', mr: 'एकत्र विक्री प्रस्ताव', hi: 'साथ में बेचने का प्रस्ताव' },
  aloneLabel: { en: 'Selling alone', mr: 'एकट्याने विकल्यास', hi: 'अकेले बेचने पर' },
  togetherLabel: { en: 'Selling together', mr: 'एकत्र विकल्यास', hi: 'साथ में बेचने पर' },
  extraLabel: { en: 'Extra for you', mr: 'तुम्हाला जास्त', hi: 'आपको अतिरिक्त' },
  goTo: { en: 'Go to', mr: 'कुठे', hi: 'कहाँ' },
  samePlan: { en: 'Same plan as yours — you also get a share of the extra money.', mr: 'तुमचीच योजना — शिवाय जास्तीच्या पैशातील वाटा.', hi: 'आपकी ही योजना — साथ में अतिरिक्त पैसे में हिस्सा।' },
  changedPlan: { en: 'A different plan than yours, topped up so you still earn more.', mr: 'तुमच्यापेक्षा वेगळी योजना, पण भरपाईसह त्यामुळे तुम्हाला जास्त मिळते.', hi: 'आपसे अलग योजना, पर भरपाई के साथ ताकि आपको फिर भी ज़्यादा मिले।' },
  accept: { en: 'Accept offer', mr: 'प्रस्ताव स्वीकारा', hi: 'प्रस्ताव स्वीकारें' },
  decline: { en: 'No, keep my plan', mr: 'नको, माझी योजना ठेवा', hi: 'नहीं, मेरी योजना रखें' },
  accepted: { en: 'You accepted', mr: 'तुम्ही स्वीकारले', hi: 'आपने स्वीकार किया' },
  waitingOthers: { en: 'Waiting for other farmers', mr: 'इतर शेतकऱ्यांची वाट', hi: 'अन्य किसानों का इंतज़ार' },
  acceptedCount: { en: 'batches accepted so far', mr: 'बॅच आतापर्यंत स्वीकारल्या', hi: 'बैच अब तक स्वीकार' },
  yourAnswer: { en: 'Your answer needed', mr: 'तुमचे उत्तर हवे', hi: 'आपका जवाब चाहिए' },
  of: { en: 'of', mr: 'पैकी', hi: 'में से' },
  expires: { en: 'Offer open until', mr: 'प्रस्ताव वैध', hi: 'प्रस्ताव मान्य' },
  termsChanged: { en: 'Updated: the group plan changed, so your offer changed. Please check and answer again.', mr: 'बदल: गट योजना बदलली, म्हणून तुमचा प्रस्ताव बदलला. कृपया तपासून पुन्हा उत्तर द्या.', hi: 'बदलाव: समूह योजना बदली, इसलिए आपका प्रस्ताव बदला। कृपया देखकर फिर से जवाब दें।' },
  confirmed: { en: 'Plan confirmed', mr: 'योजना निश्चित', hi: 'योजना पक्की' },
  confirmedSub: { en: 'Your plan is saved. You can see it under My Activity.', mr: 'तुमची योजना जतन झाली. ती माझी कामे मध्ये दिसेल.', hi: 'आपकी योजना सहेजी गई। यह मेरी गतिविधि में दिखेगी।' },
  keptPlan: { en: 'You kept your own plan', mr: 'तुम्ही स्वतःची योजना ठेवली', hi: 'आपने अपनी योजना रखी' },
  noOffer: { en: 'No Sell Together offer right now', mr: 'सध्या एकत्र विक्री प्रस्ताव नाही', hi: 'अभी साथ में बेचने का कोई प्रस्ताव नहीं' },
  noOfferSub: {
    en: 'When nearby harvests can earn more by planning together, your offer will appear here and on your Home page.',
    mr: 'जवळची पिके एकत्र नियोजनाने जास्त कमवू शकतील तेव्हा तुमचा प्रस्ताव इथे आणि मुख्य पानावर दिसेल.',
    hi: 'जब पास की फसलें साथ में योजना से ज़्यादा कमा सकेंगी, आपका प्रस्ताव यहाँ और होम पेज पर दिखेगा।',
  },
  closedRound: { en: 'This offer is closed — your own plan stays as it is.', mr: 'हा प्रस्ताव बंद झाला — तुमची योजना तशीच राहील.', hi: 'यह प्रस्ताव बंद है — आपकी योजना वैसी ही रहेगी।' },
  estimateNote: {
    en: 'Amounts are safe estimates (with a margin for price risk), not guaranteed payments.',
    mr: 'रकमा सुरक्षित अंदाज आहेत (भाव जोखमीसाठी फरक ठेवून), खात्रीशीर पैसे नाहीत.',
    hi: 'राशियाँ सुरक्षित अनुमान हैं (भाव जोखिम के लिए गुंजाइश के साथ), पक्का भुगतान नहीं।',
  },
  declineTitle: { en: 'Keep your own plan?', mr: 'स्वतःची योजना ठेवायची?', hi: 'अपनी योजना रखें?' },
  declineMsg: {
    en: 'You will not join this group plan. Nothing else changes for you.',
    mr: 'तुम्ही या गट योजनेत सहभागी होणार नाही. तुमच्यासाठी बाकी काही बदलत नाही.',
    hi: 'आप इस समूह योजना में शामिल नहीं होंगे। आपके लिए और कुछ नहीं बदलेगा।',
  },
  cancel: { en: 'Go back', mr: 'मागे', hi: 'वापस' },
  homeTeaser: { en: 'New offer: plan with nearby farmers and earn', mr: 'नवा प्रस्ताव: जवळच्या शेतकऱ्यांसोबत नियोजन करा व कमवा', hi: 'नया प्रस्ताव: पास के किसानों के साथ योजना बनाएँ और कमाएँ' },
  homeTeaserMore: { en: 'more', mr: 'जास्त', hi: 'ज़्यादा' },
  reviewOffer: { en: 'See offer', mr: 'प्रस्ताव पाहा', hi: 'प्रस्ताव देखें' },
  learnMore: { en: 'How it works', mr: 'कसे चालते', hi: 'कैसे काम करता है' },
  readAloud: { en: 'Read aloud', mr: 'ऐकून घ्या', hi: 'सुनें' },
  sell: { en: 'Sell today at', mr: 'आज विका:', hi: 'आज बेचें:' },
  store: { en: 'Store', mr: 'साठवा', hi: 'भंडारण' },
  days: { en: 'days, then sell at', mr: 'दिवस, नंतर विका:', hi: 'दिन, फिर बेचें:' },
  process: { en: 'Sell to processor', mr: 'प्रक्रिया उद्योगाला विका', hi: 'प्रोसेसर को बेचें' },
  loadError: { en: 'Could not load your offers. Please try again.', mr: 'प्रस्ताव लोड झाले नाहीत. पुन्हा प्रयत्न करा.', hi: 'प्रस्ताव लोड नहीं हुए। फिर कोशिश करें।' },
  retry: { en: 'Try again', mr: 'पुन्हा', hi: 'फिर कोशिश' },
} satisfies Record<string, Tri>;

export function tt(key: keyof typeof TOGETHER_T, lang: FarmerLanguage): string {
  return TOGETHER_T[key][lang] ?? TOGETHER_T[key].en;
}

export function formatInr(value: number | null | undefined, lang: FarmerLanguage = 'en', signed = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const abs = Math.abs(rounded).toLocaleString('en-IN');
  const sign = signed ? (rounded > 0 ? '+' : rounded < 0 ? '−' : '') : rounded < 0 ? '−' : '';
  return fmtDigits(`${sign}₹${abs}`, lang);
}

const MARKET_SHORT: Record<string, Tri> = {
  'APMC-PUNE': { en: 'Pune market', mr: 'पुणे बाजार', hi: 'पुणे मंडी' },
  'APMC-MUM': { en: 'Mumbai (Vashi) market', mr: 'मुंबई (वाशी) बाजार', hi: 'मुंबई (वाशी) मंडी' },
  'APMC-NSK': { en: 'Nashik market', mr: 'नाशिक बाजार', hi: 'नाशिक मंडी' },
  'APMC-LSG': { en: 'Lasalgaon market', mr: 'लासलगाव बाजार', hi: 'लासलगाव मंडी' },
};

export function placeName(opt: Pick<ClearingOptionView, 'target_market' | 'target_name'>, lang: FarmerLanguage): string {
  return MARKET_SHORT[opt.target_market]?.[lang] ?? opt.target_name ?? opt.target_market;
}

/** Plain-language one-line plan, e.g. "Store 2 days, then sell at Pune market". */
export function planSentence(opt: ClearingOptionView, lang: FarmerLanguage): string {
  const place = placeName(opt, lang);
  if (opt.action === 'PROCESS') return `${tt('process', lang)} · ${place}`;
  if (opt.action === 'STORE_THEN_SELL') {
    return `${tt('store', lang)} ${fmtDigits(opt.hold_days, lang)} ${tt('days', lang)} ${place}`;
  }
  return `${tt('sell', lang)} ${place}`;
}

export function cropLabel(crop: 'tomato' | 'onion' | 'potato', lang: FarmerLanguage): string {
  return cropName(crop, lang);
}

export function qtyLabel(q: number, lang: FarmerLanguage): string {
  const unit = lang === 'en' ? 'quintal' : 'क्विंटल';
  return `${fmtDigits(Number.isInteger(q) ? q : q.toFixed(1), lang)} ${unit}`;
}

export function timeLabel(iso: string | null | undefined, lang: FarmerLanguage): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const locale = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  return d.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' });
}
