import { PAGE_PHRASES } from './pagePhrases';
import type { FarmerLanguage } from '../types/shelfzero';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function toDevanagariDigits(input: string): string {
  // Preserve technical uppercase-hyphenated identifiers like LOT-DEMO-101, APMC-PUNE, TRP-01, NH-160.
  // Use Private-Use Unicode codepoints with NO ASCII digits so the digit replacer never corrupts placeholders.
  const saved: string[] = [];
  const masked = input.replace(/\b[A-Z]{2,8}(?:-[A-Z0-9]+)+\b/g, (m) => {
    const idx = saved.length;
    saved.push(m);
    const encoded = idx
      .toString(26)
      .split('')
      .map((ch) => String.fromCharCode(0xe200 + ch.charCodeAt(0)))
      .join('');
    return `\ue000${encoded}\ue001`;
  });
  const converted = masked.replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)]);
  return converted.replace(/\ue000([^\ue001]+)\ue001/g, (_, encoded: string) => {
    const b26 = encoded
      .split('')
      .map((ch) => String.fromCharCode(ch.charCodeAt(0) - 0xe200))
      .join('');
    const idx = Number.parseInt(b26, 26);
    return saved[idx] ?? '';
  });
}

/**
 * Comprehensive phrase-level dictionary for Marathi (mr) and Hindi (hi).
 * Sorted longest-first at runtime so full sentences/labels match cleanly before word fallbacks.
 */
const PHRASE_DICT: Record<string, { mr: string; hi: string }> = {
  // Brand & Header
  'Harvest freshness, market prices & shared transport': {
    mr: 'पिकाचा ताजेपणा, बाजारभाव आणि शेअर्ड वाहतूक',
    hi: 'फसल की ताज़गी, मंडी भाव और साझा परिवहन',
  },
  'Test Alerts': { mr: 'चाचणी सूचना', hi: 'टेस्ट अलर्ट' },
  'Simulate Corridor Faults': { mr: 'कॉरिडॉर बिघाड चाचणी', hi: 'कॉरिडोर खराबी टेस्ट' },
  'Heat spike (TRK-01)': { mr: 'तापमान वाढ (TRK-01)', hi: 'तापमान बढ़ोतरी (TRK-01)' },
  'Door open (Storage)': { mr: 'दरवाजा उघडा (साठवणूक)', hi: 'दरवाज़ा खुला (स्टोरेज)' },
  '6h Road jam (NH-160)': { mr: '६ तास रस्ता जाम (NH-160)', hi: '६ घंटे सड़क जाम (NH-160)' },
  'Gas alert (Mixed room)': { mr: 'गॅस इशारा (मिश्र खोली)', hi: 'गैस अलर्ट (मिश्रित कक्ष)' },
  'Mode: Virtual Sim': { mr: 'मोड: व्हर्च्युअल सिम', hi: 'मोड: वर्चुअल सिम' },
  'Mode: ESP32 Live': { mr: 'मोड: ESP32 लाईव्ह', hi: 'मोड: ESP32 लाइव' },
  'Reset demo state': { mr: 'डेमो रीसेट करा', hi: 'डेमो रीसेट करें' },
  'Data info': { mr: 'डेटा माहिती', hi: 'डेटा जानकारी' },
  'Switch View': { mr: 'दृश्य बदला', hi: 'व्यू बदलें' },
  'Operator View': { mr: 'ऑपरेटर दृश्य', hi: 'ऑपरेटर व्यू' },
  'Farmer / किसान (मराठी)': { mr: 'शेतकरी (मराठी)', hi: 'किसान (हिंदी)' },
  'Truck Coordinator': { mr: 'ट्रक समन्वयक', hi: 'ट्रक समन्वयक' },
  'Storage Operator': { mr: 'साठवणूक ऑपरेटर', hi: 'स्टोरेज ऑपरेटर' },
  'Buyer / Record Check': { mr: 'खरेदीदार / नोंद तपासणी', hi: 'खरीदार / रिकॉर्ड जांच' },
  'Connection notice: retrying automatically...': {
    mr: 'कनेक्शन सूचना: आपोआप पुन्हा प्रयत्न करत आहे...',
    hi: 'कनेक्शन सूचना: स्वतः पुनः प्रयास कर रहा है...',
  },

  // Sidebar Navigation
  'Menu': { mr: 'मेनू', hi: 'मेनू' },
  'Home & Corridor': { mr: 'मुख्यपृष्ठ व कॉरिडॉर', hi: 'होम और कॉरिडोर' },
  'Live Map': { mr: 'थेट नकाशा', hi: 'लाइव मैप' },
  'Log Harvest': { mr: 'काढणी नोंदवा', hi: 'फसल दर्ज करें' },
  'Live crops & map': { mr: 'थेट पिके व नकाशा', hi: 'लाइव फसलें और नक्शा' },
  'Farmer Home': { mr: 'शेतकरी मुख्यपृष्ठ', hi: 'किसान होम' },
  'Log harvest (मराठी)': { mr: 'काढणी नोंदवा (मराठी)', hi: 'फसल दर्ज करें (हिंदी)' },
  'Prices & Sharing': { mr: 'बाजारभाव व शेअरिंग', hi: 'भाव और शेयरिंग' },
  'Best market & truck': { mr: 'सर्वोत्तम बाजार व ट्रक', hi: 'सबसे अच्छी मंडी और ट्रक' },
  'Storage': { mr: 'साठवणूक', hi: 'स्टोरेज' },
  'Keep crop fresh': { mr: 'पीक ताजे ठेवा', hi: 'फसल ताज़ा रखें' },
  'Earnings & Impact': { mr: 'उत्पन्न व परिणाम', hi: 'कमाई और प्रभाव' },
  'Savings report': { mr: 'बचत अहवाल', hi: 'बचत रिपोर्ट' },
  'Crop Record': { mr: 'पीक नोंद', hi: 'फसल रिकॉर्ड' },
  'Safe QR record': { mr: 'सुरक्षित QR नोंद', hi: 'सुरक्षित QR रिकॉर्ड' },

  // KPI Strip
  'Extra Earnings Saved': { mr: 'वाचलेले अतिरिक्त उत्पन्न', hi: 'बचाई गई अतिरिक्त कमाई' },
  'kg crop saved': { mr: 'किलो पीक वाचवले', hi: 'किलो फसल बचाई' },
  'Spoilage Rate': { mr: 'नासाडीचा दर', hi: 'खराबी की दर' },
  'Usual loss ~17.5%': { mr: 'सामान्य नुकसान ~१७.५%', hi: 'सामान्य नुकसान ~१७.५%' },
  'Average Net Price': { mr: 'सरासरी निव्वळ भाव', hi: 'औसत शुद्ध भाव' },
  'After transport & fees': { mr: 'वाहतूक व शुल्क वजा करून', hi: 'परिवहन और शुल्क के बाद' },
  'Shared Truck Cost': { mr: 'शेअर्ड ट्रक खर्च', hi: 'साझा ट्रक खर्च' },
  'Shared truck active': { mr: 'शेअर्ड ट्रक सक्रिय', hi: 'साझा ट्रक सक्रिय' },
  'Solo truck': { mr: 'एकटा ट्रक', hi: 'अकेला ट्रक' },
  'Truck Fill Rate': { mr: 'ट्रक भरणा दर', hi: 'ट्रक भराव दर' },
  'Active truck load': { mr: 'सक्रिय ट्रक भार', hi: 'सक्रिय ट्रक लोड' },
  'Arriving Fresh': { mr: 'ताजे पोहोचणारे', hi: 'ताज़ा पहुँचने वाली' },
  'Freshness > travel time': { mr: 'ताजेपणा > प्रवास वेळ', hi: 'ताज़गी > यात्रा समय' },
  'Alert Response': { mr: 'सूचना प्रतिसाद', hi: 'अलर्ट प्रतिक्रिया' },
  'Time to act on alert': { mr: 'कारवाईचा वेळ', hi: 'कार्रवाई का समय' },
  'Ready': { mr: 'तयार', hi: 'तैयार' },

  // Page Titles & Subtitles
  'Corridor Overview': { mr: 'कॉरिडॉर आढावा', hi: 'कॉरिडोर अवलोकन' },
  'Live crop freshness, active trucks, and storage hubs across the Nashik–Pune–Mumbai corridor': {
    mr: 'नाशिक–पुणे–मुंबई कॉरिडॉरमधील पिकांचा ताजेपणा, सक्रिय ट्रक आणि साठवणूक केंद्रे',
    hi: 'नाशिक–पुणे–मुंबई कॉरिडोर में फसल की ताज़गी, सक्रिय ट्रक और स्टोरेज केंद्र',
  },
  'Market Prices & Shared Transport': { mr: 'बाजारभाव आणि शेअर्ड वाहतूक', hi: 'मंडी भाव और साझा परिवहन' },
  'Compare live Maharashtra market prices, 7-day supply outlook, best storage options, and shared trucks': {
    mr: 'महाराष्ट्रातील थेट बाजारभाव, ७ दिवसांचा अंदाज, साठवणूक पर्याय आणि शेअर्ड ट्रक तुलना करा',
    hi: 'महाराष्ट्र के लाइव मंडी भाव, ७ दिन का अनुमान, स्टोरेज विकल्प और साझा ट्रक की तुलना करें',
  },
  'Market Prices & Route Economics': { mr: 'बाजारभाव व मार्ग खर्च', hi: 'मंडी भाव और मार्ग खर्च' },
  'Corridor Weather, Solar & Sensor Archives': { mr: 'हवामान, सौर ऊर्जा व सेन्सर नोंदी', hi: 'मौसम, सौर ऊर्जा और सेंसर रिकॉर्ड' },
  'Real Maharashtra market prices, 7-day forecast, and road transport costs': {
    mr: 'महाराष्ट्रातील खरे बाजारभाव, ७ दिवसांचा अंदाज आणि रस्ते वाहतूक खर्च',
    hi: 'महाराष्ट्र के वास्तविक मंडी भाव, ७ दिन का अनुमान और सड़क परिवहन खर्च',
  },
  'Open-Meteo weather, NASA solar cooling charge, real sensor recordings & verified cold stores': {
    mr: 'ओपन-मेटिओ हवामान, नासा सौर कूलिंग चार्ज, खरे सेन्सर रेकॉर्डिंग व प्रमाणित कोल्ड स्टोअर्स',
    hi: 'ओपन-मेटियो मौसम, नासा सोलर कूलिंग चार्ज, वास्तविक सेंसर रिकॉर्डिंग और प्रमाणित कोल्ड स्टोर',
  },
  '7-Day Supply & Price Outlook': { mr: '७ दिवसांचा आवक व भाव अंदाज', hi: '७ दिन की आवक और भाव अनुमान' },
  'Expected market arrivals and likely price range per quintal': {
    mr: 'अपेक्षित बाजार आवक आणि प्रति क्विंटल संभाव्य भाव श्रेणी',
    hi: 'अपेक्षित मंडी आवक और प्रति क्विंटल संभावित भाव सीमा',
  },
  'Best Place to Keep or Sell Your Crop': { mr: 'पीक ठेवण्यासाठी किंवा विकण्यासाठी सर्वोत्तम जागा', hi: 'फसल रखने या बेचने की सबसे अच्छी जगह' },
  'Compare 6 storage options and expected rupee earnings before selling': {
    mr: 'विक्रीपूर्वी ६ साठवणूक पर्याय आणि अपेक्षित उत्पन्नाची तुलना करा',
    hi: 'बेचने से पहले ६ स्टोरेज विकल्पों और संभावित कमाई की तुलना करें',
  },
  'Share a Truck with Nearby Farmers': { mr: 'जवळच्या शेतकऱ्यांसोबत ट्रक शेअर करा', hi: 'आसपास के किसानों के साथ ट्रक साझा करें' },
  'Combine nearby 5–8 quintal batches into one truck to cut transport cost per quintal': {
    mr: 'प्रति क्विंटल वाहतूक खर्च कमी करण्यासाठी जवळच्या ५–८ क्विंटल माल एकत्र एका ट्रकमध्ये पाठवा',
    hi: 'प्रति क्विंटल भाड़ा कम करने के लिए आसपास के ५–८ क्विंटल माल को एक ट्रक में मिलाएं',
  },
  'Nearby Storage Rooms & Space': { mr: 'जवळची साठवणूक केंद्रे व जागा', hi: 'नज़दीकी स्टोरेज कक्ष और जगह' },
  'Check temperature, free space, and reserve room for your crop': {
    mr: 'तापमान, रिकामी जागा तपासा आणि आपल्या पिकासाठी जागा आरक्षित करा',
    hi: 'तापमान, खाली जगह जांचें और अपनी फसल के लिए जगह बुक करें',
  },
  'Earnings Saved & Corridor Impact': { mr: 'वाचलेले उत्पन्न आणि कॉरिडॉर परिणाम', hi: 'बचाई गई कमाई और कॉरिडोर प्रभाव' },
  'Compares usual open-shade selling + solo ₹316/q trips against ShelfZero guidance': {
    mr: 'सामान्य विक्री + एकटा ₹३१६/क्विं. वाहतूक विरुद्ध ShelfZero मार्गदर्शनाची तुलना',
    hi: 'सामान्य बिक्री + अकेले ₹३१६/क्विं. भाड़े की ShelfZero सलाह से तुलना',
  },
  'Safe Record of Your Crop': { mr: 'तुमच्या पिकाची सुरक्षित नोंद', hi: 'आपकी फसल का सुरक्षित रिकॉर्ड' },

  // Sections, Cards, Forms, Tables
  'Active Crop Batches': { mr: 'सक्रिय पीक बॅचेस', hi: 'सक्रिय फसल बैच' },
  'Most urgent freshness first • Tap any crop for advice': {
    mr: 'सर्वात तातडीचे पीक आधी • सल्ल्यासाठी कोणत्याही पिकावर क्लिक करा',
    hi: 'सबसे ज़रूरी फसल पहले • सलाह के लिए किसी भी फसल पर टैप करें',
  },
  'crop batches need urgent action': { mr: 'पीक बॅचना तातडीच्या कारवाईची गरज आहे', hi: 'फसल बैचों पर तुरंत कार्रवाई ज़रूरी है' },
  'crop batch needs urgent action': { mr: 'पीक बॅचवर तातडीच्या कारवाईची गरज आहे', hi: 'फसल बैच पर तुरंत कार्रवाई ज़रूरी है' },
  'Most urgent:': { mr: 'सर्वात तातडीचे:', hi: 'सबसे ज़रूरी:' },
  'Save my crop': { mr: 'माझे पीक वाचवा', hi: 'मेरी फसल बचाएं' },
  'Save My Crop': { mr: 'माझे पीक वाचवा', hi: 'मेरी फसल बचाएं' },
  'Market Prices': { mr: 'बाजारभाव', hi: 'मंडी भाव' },
  'Routes & Costs': { mr: 'मार्ग व खर्च', hi: 'मार्ग और खर्च' },
  'Weather & Solar': { mr: 'हवामान व सौर', hi: 'मौसम और सौर' },
  'Sensors & Places': { mr: 'सेन्सर व ठिकाणे', hi: 'सेंसर और स्थान' },
  'Update live prices': { mr: 'थेट भाव अपडेट करा', hi: 'लाइव भाव अपडेट करें' },
  'Updating...': { mr: 'अपडेट होत आहे...', hi: 'अपडेट हो रहा है...' },
  'Loading...': { mr: 'लोड होत आहे...', hi: 'लोड हो रहा है...' },
  'Next 7 Days Price Outlook (₹/quintal)': { mr: 'पुढील ७ दिवसांचा भाव अंदाज (₹/क्विंटल)', hi: 'अगले ७ दिनों का भाव अनुमान (₹/क्विंटल)' },
  'Past Monthly Price Trend': { mr: 'मागील मासिक भाव कल', hi: 'पिछले मासिक भाव का रुझान' },
  'Nearby & Maharashtra Market Prices (₹ per quintal)': { mr: 'जवळचे व महाराष्ट्रातील बाजारभाव (₹ प्रति क्विंटल)', hi: 'नज़दीकी और महाराष्ट्र मंडी भाव (₹ प्रति क्विंटल)' },
  'Current Maharashtra median:': { mr: 'सध्याचा महाराष्ट्र सरासरी भाव:', hi: 'वर्तमान महाराष्ट्र मध्य भाव:' },
  'Support scheme:': { mr: 'शासकीय योजना:', hi: 'सरकारी योजना:' },
  'Storage Options & Savings vs Open Shade': { mr: 'साठवणूक पर्याय व खुल्या सावलीपेक्षा बचत', hi: 'स्टोरेज विकल्प और खुली छांव से बचत' },
  'Recommended Actions (Expected Rupees)': { mr: 'शिफारस केलेली कृती (अपेक्षित रुपये)', hi: 'सुझाए गए कदम (संभावित रुपये)' },
  'Confirm Shared Truck': { mr: 'शेअर्ड ट्रक निश्चित करा', hi: 'साझा ट्रक पक्का करें' },
  'Recalculate': { mr: 'पुन्हा मोजा', hi: 'फिर से गणना करें' },
  'Select batches to share:': { mr: 'शेअर करण्यासाठी बॅच निवडा:', hi: 'साझा करने के लिए बैच चुनें:' },
  'Trucks Needed': { mr: 'लागणारे ट्रक', hi: 'आवश्यक ट्रक' },
  'Cost per Quintal': { mr: 'प्रति क्विंटल खर्च', hi: 'प्रति क्विंटल खर्च' },
  'You Save': { mr: 'तुमची बचत', hi: 'आपकी बचत' },
  'Truck Space Used': { mr: 'ट्रक जागा वापर', hi: 'ट्रक क्षमता उपयोग' },
  'Safe Truck Loading Plan': { mr: 'सुरक्षित ट्रक लोडिंग योजना', hi: 'सुरक्षित ट्रक लोडिंग योजना' },
  'Unloading Order & Fair Cost Split': { mr: 'उतरवण्याचा क्रम व योग्य खर्च विभागणी', hi: 'उतारने का क्रम और उचित भाड़ा विभाजन' },
  'Front Separate Section': { mr: 'पुढील वेगळा कप्पा', hi: 'आगे का अलग हिस्सा' },
  'Top Crate Shelf': { mr: 'वरील क्रेट रॅक', hi: 'ऊपरी क्रेट शेल्फ' },
  'Bottom Heavy Deck': { mr: 'खालील जड माल डेक', hi: 'निचला भारी डेक' },
  'Strong odor': { mr: 'तीव्र वास', hi: 'तेज़ गंध' },
  'Crush-safe': { mr: 'दबण्यापासून सुरक्षित', hi: 'दबने से सुरक्षित' },
  'Heavy sacks': { mr: 'जड पोती', hi: 'भारी बोरियां' },
  'Confirmed & saved': { mr: 'निश्चित व जतन केले', hi: 'पुष्ट और सहेजा गया' },
  'Request Storage Space': { mr: 'साठवणुकीची जागा मागा', hi: 'स्टोरेज जगह बुक करें' },
  'Request space': { mr: 'जागा आरक्षित करा', hi: 'जगह बुक करें' },
  'Room Conditions:': { mr: 'खोलीची स्थिती:', hi: 'कक्ष की स्थिति:' },
  'Stored Crops (Sell first → last)': { mr: 'साठवलेली पिके (प्रथम → शेवटी विका)', hi: 'संग्रहीत फसलें (पहले → बाद में बेचें)' },
  'Space available: ready to book': { mr: 'जागा उपलब्ध: बुकिंगसाठी तयार', hi: 'जगह उपलब्ध: बुकिंग के लिए तैयार' },
  'Sensor Test Bench (ESP32 + DHT22)': { mr: 'सेन्सर चाचणी केंद्र (ESP32 + DHT22)', hi: 'सेंसर टेस्ट बेंच (ESP32 + DHT22)' },
  'Send Sensor Reading': { mr: 'सेन्सर वाचन पाठवा', hi: 'सेंसर रीडिंग भेजें' },
  '1. Enable ESP32 Live Mode': { mr: '१. ESP32 लाईव्ह मोड सुरू करा', hi: '१. ESP32 लाइव मोड चालू करें' },
  'Sensor Location': { mr: 'सेन्सर ठिकाण', hi: 'सेंसर स्थान' },
  'Door Open Duration (seconds)': { mr: 'दरवाजा उघडा वेळ (सेकंद)', hi: 'दरवाज़ा खुला अवधि (सेकंड)' },
  'Batch-by-Batch Savings': { mr: 'बॅचनुसार बचत', hi: 'बैच-वार बचत' },
  'Tap Verify to open the safe crop record': { mr: 'सुरक्षित पीक नोंद पाहण्यासाठी तपासा दाबा', hi: 'सुरक्षित फसल रिकॉर्ड खोलने के लिए जांचें दबाएं' },
  'Nashik Storage Shortage Map': { mr: 'नाशिक साठवणूक कमतरता नकाशा', hi: 'नाशिक स्टोरेज कमी नक्शा' },
  'Areas where daily harvest exceeds local cooling capacity': {
    mr: 'स्थानिक कूलिंग क्षमतेपेक्षा जास्त दैनंदिन काढणी असलेले भाग',
    hi: 'वे क्षेत्र जहाँ दैनिक उपज स्थानीय कूलिंग क्षमता से अधिक है',
  },
  'Backup Buyers & Processing Plants': { mr: 'पर्यायी खरेदीदार व प्रक्रिया प्रकल्प', hi: 'वैकल्पिक खरीदार और प्रोसेसिंग प्लांट' },
  'Nearby buyers (<30 km), processing plants & food banks': {
    mr: 'जवळचे खरेदीदार (<३० किमी), प्रक्रिया प्रकल्प व फूड बँक',
    hi: 'नज़दीकी खरीदार (<३० किमी), प्रोसेसिंग प्लांट और फूड बैंक',
  },
  'Verified Crop History Timeline': { mr: 'प्रमाणित पीक इतिहास नोंदी', hi: 'प्रमाणित फसल इतिहास समयरेखा' },
  'Transport & Handover': { mr: 'वाहतूक व सुपूर्दगी', hi: 'परिवहन और सुपुर्दगी' },
  'Earnings Summary': { mr: 'उत्पन्न सारांश', hi: 'कमाई सारांश' },
  'Verify record': { mr: 'नोंद तपासा', hi: 'रिकॉर्ड जांचें' },
  'Test tamper check': { mr: 'छेडछाड चाचणी', hi: 'छेड़छाड़ जांच' },
  'Verified Safe': { mr: 'प्रमाणित सुरक्षित', hi: 'प्रमाणित सुरक्षित' },
  'Now (Live)': { mr: 'आता (थेट)', hi: 'अभी (लाइव)' },
  '+12 Hours': { mr: '+१२ तास', hi: '+१२ घंटे' },
  '+24 Hours': { mr: '+२४ तास', hi: '+२४ घंटे' },
  '+48 Hours': { mr: '+४८ तास', hi: '+४८ घंटे' },
  'Real Cold-Room Sensor Recordings': { mr: 'खरे कोल्ड-रूम सेन्सर रेकॉर्डिंग', hi: 'वास्तविक कोल्ड-रूम सेंसर रिकॉर्डिंग' },
  'Verified Maharashtra Facilities': { mr: 'प्रमाणित महाराष्ट्र केंद्रे', hi: 'प्रमाणित महाराष्ट्र सुविधाएं' },
  'Verified Markets': { mr: 'प्रमाणित बाजार', hi: 'प्रमाणित मंडियां' },
  'Mapped Facilities': { mr: 'नकाशावरील केंद्रे', hi: 'मैप की गई सुविधाएं' },
  'Cold-Chain Units': { mr: 'कोल्ड-चेन युनिट्स', hi: 'कोल्ड-चेन इकाइयाँ' },
  'Govt Godowns': { mr: 'शासकीय गोदामे', hi: 'सरकारी गोदाम' },
  'Solar cooling charge:': { mr: 'सौर कूलिंग चार्ज:', hi: 'सोलर कूलिंग चार्ज:' },
  'Wet-bulb:': { mr: 'वेट-बल्ब:', hi: 'वेट-बल्ब:' },
  'Dew point:': { mr: 'दवबिंदू:', hi: 'ओस बिंदु:' },
  'Cool chamber:': { mr: 'कूल चेंबर:', hi: 'कूल चैंबर:' },
  'Dryness:': { mr: 'कोरडेपणा:', hi: 'शुष्कता:' },
  '7-day weather forecast': { mr: '७ दिवसांचा हवामान अंदाज', hi: '७ दिन का मौसम पूर्वानुमान' },
  'Solar & climate archive': { mr: 'सौर व हवामान नोंदी', hi: 'सौर और जलवायु रिकॉर्ड' },
  'Data Sources, Freshness Guide & Notes': { mr: 'डेटा स्रोत, ताजेपणा मार्गदर्शक व टीपा', hi: 'डेटा स्रोत, ताज़गी गाइड और नोट्स' },
  'Crop Freshness Reference (ICAR / NHB / USDA)': { mr: 'पीक ताजेपणा संदर्भ (ICAR / NHB / USDA)', hi: 'फसल ताज़गी संदर्भ (ICAR / NHB / USDA)' },
  'Offline-Safe Data Snapshots': { mr: 'ऑफलाईन-सुरक्षित डेटा नोंदी', hi: 'ऑफ़लाइन-सुरक्षित डेटा स्नैपशॉट' },
  'Modeling Assumptions': { mr: 'मॉडेलिंग गृहीतके', hi: 'मॉडलिंग मान्यताएं' },
  'Known Limitations & Production Notes': { mr: 'ज्ञात मर्यादा व उत्पादन टीपा', hi: 'ज्ञात सीमाएं और उत्पादन नोट्स' },
  'Instant crop advice & 1-tap approval': { mr: 'तात्काळ पीक सल्ला व १-टॅप मंजुरी', hi: 'तुरंत फसल सलाह और १-टैप स्वीकृति' },
  'No messages yet.': { mr: 'अद्याप कोणताही संदेश नाही.', hi: 'अभी कोई संदेश नहीं है।' },
  'Type \'1\' to confirm active advice...': { mr: 'सक्रिय सल्ला मंजूर करण्यासाठी \'1\' टाइप करा...', hi: 'सक्रिय सलाह की पुष्टि के लिए \'1\' लिखें...' },
  'Add three nearby farmer batches (6q + 8q + 5q = 19q) for shared truck planning:': {
    mr: 'शेअर्ड ट्रक नियोजनासाठी जवळच्या ३ शेतकऱ्यांचे बॅच (६ + ८ + ५ = १९ क्विं.) जोडा:',
    hi: 'साझा ट्रक योजना के लिए आसपास के ३ किसानों के बैच (६ + ८ + ५ = १९ क्विं.) जोड़ें:',
  },
  'Save 37% with shared truck (₹316 → ₹200/q)': {
    mr: 'शेअर्ड ट्रकने ३७% बचत (₹३१६ → ₹२००/क्विं.)',
    hi: 'साझा ट्रक से ३७% बचत (₹३१६ → ₹२००/क्विं.)',
  },
  'Freshness days & safe crop record': { mr: 'ताजेपणाचे दिवस व सुरक्षित पीक नोंद', hi: 'ताज़गी के दिन और सुरक्षित फसल रिकॉर्ड' },
  'Crop batch:': { mr: 'पीक बॅच:', hi: 'फसल बैच:' },
  'Keep for:': { mr: 'किती दिवस ठेवायचे:', hi: 'कितने दिन रखें:' },
  'Safety': { mr: 'सुरक्षा', hi: 'सुरक्षा' },
  'Storage Type': { mr: 'साठवणूक प्रकार', hi: 'स्टोरेज प्रकार' },
  'Temp / RH': { mr: 'तापमान / आर्द्रता', hi: 'तापमान / नमी' },
  'Fresh Left': { mr: 'शिल्लक ताजेपणा', hi: 'बाकी ताज़गी' },
  'Extra Earned': { mr: 'अतिरिक्त कमाई', hi: 'अतिरिक्त कमाई' },
  'Result': { mr: 'निकाल', hi: 'परिणाम' },
  'Market / Buyer': { mr: 'बाजार / खरेदीदार', hi: 'मंडी / खरीदार' },
  'Road & Time': { mr: 'अंतर व वेळ', hi: 'दूरी और समय' },
  'Price ₹/q': { mr: 'भाव ₹/क्विं.', hi: 'भाव ₹/क्विं.' },
  'Truck + Toll': { mr: 'ट्रक + टोल', hi: 'ट्रक + टोल' },
  'Market Fee': { mr: 'बाजार शुल्क', hi: 'मंडी शुल्क' },
  'Net ₹/q': { mr: 'निव्वळ ₹/क्विं.', hi: 'शुद्ध ₹/क्विं.' },
  'Farmer & Crop': { mr: 'शेतकरी व पीक', hi: 'किसान और फसल' },
  'Crop & Grade': { mr: 'पीक व दर्जा', hi: 'फसल और ग्रेड' },
  'Freshness Left': { mr: 'शिल्लक ताजेपणा', hi: 'बाकी ताज़गी' },
  'Usual selling:': { mr: 'सामान्य विक्री:', hi: 'सामान्य बिक्री:' },
  'With ShelfZero:': { mr: 'ShelfZero सह:', hi: 'ShelfZero के साथ:' },
  'Extra earned:': { mr: 'अतिरिक्त कमाई:', hi: 'अतिरिक्त कमाई:' },
  'Solo Truck': { mr: 'एकटा ट्रक', hi: 'अकेला ट्रक' },
  'Shared Truck': { mr: 'शेअर्ड ट्रक', hi: 'साझा ट्रक' },
  'Solo Trucks': { mr: 'एकटे ट्रक', hi: 'अकेले ट्रक' },
  'Total load:': { mr: 'एकूण भार:', hi: 'कुल भार:' },
  '20 quintal truck capacity': { mr: '२० क्विंटल ट्रक क्षमता', hi: '२० क्विंटल ट्रक क्षमता' },
  'Spoils before arrival': { mr: 'पोहोचण्याआधी खराब होईल', hi: 'पहुँचने से पहले खराब होगा' },
  'Nearby (<30km)': { mr: 'जवळचे (<३० किमी)', hi: 'नज़दीकी (<३० किमी)' },
  'Processing': { mr: 'प्रक्रिया प्रकल्प', hi: 'प्रोसेसिंग' },
  'Food Bank': { mr: 'फूड बँक', hi: 'फूड बैंक' },
  'High Shortage (>800q)': { mr: 'जास्त कमतरता (>८०० क्विं.)', hi: 'अधिक कमी (>८०० क्विं.)' },
  'Medium (500–800q)': { mr: 'मध्यम (५००–८०० क्विं.)', hi: 'मध्यम (५००–८०० क्विं.)' },
  'Backup Buyer': { mr: 'पर्यायी खरेदीदार', hi: 'वैकल्पिक खरीदार' },
  'Temperature & Freshness Trend': { mr: 'तापमान व ताजेपणा कल', hi: 'तापमान और ताज़गी रुझान' },
  'Best Sell, Store & Processing Options': { mr: 'विक्री, साठवणूक व प्रक्रिया पर्याय', hi: 'बिक्री, स्टोरेज और प्रोसेसिंग विकल्प' },
  'Open full crop record': { mr: 'संपूर्ण पीक नोंद उघडा', hi: 'पूरा फसल रिकॉर्ड खोलें' },
  'Crop record': { mr: 'पीक नोंद', hi: 'फसल रिकॉर्ड' },

  // Statuses & Badges
  'Spoiling': { mr: 'खराब होण्याचा धोका', hi: 'खराब होने का खतरा' },
  'Watch': { mr: 'लवकर विका', hi: 'जल्द बेचें' },
  'Safe': { mr: 'सुरक्षित', hi: 'सुरक्षित' },
  'Price forecast': { mr: 'भाव अंदाज', hi: 'भाव अनुमान' },
  'Historical data': { mr: 'मागील डेटा', hi: 'पिछला डेटा' },
  'Recent market data': { mr: 'ताजे बाजारभाव', hi: 'ताज़ा मंडी डेटा' },
  'Sensor replay': { mr: 'सेन्सर रिप्ले', hi: 'सेंसर रीप्ले' },
  'Road route data': { mr: 'रस्ता मार्ग डेटा', hi: 'सड़क मार्ग डेटा' },
  'Verified data': { mr: 'प्रमाणित डेटा', hi: 'प्रमाणित डेटा' },
  'Recommended': { mr: 'शिफारस केलेले', hi: 'सुझाया गया' },
  'Best value': { mr: 'सर्वोत्तम पर्याय', hi: 'सबसे अच्छा' },
  'Best net': { mr: 'सर्वोत्तम निव्वळ', hi: 'सर्वोत्तम शुद्ध' },
  'Best choice': { mr: 'सर्वोत्तम निवड', hi: 'सबसे अच्छा विकल्प' },
  'Too far': { mr: 'खूप दूर', hi: 'बहुत दूर' },
  'Works': { mr: 'योग्य', hi: 'उपयुक्त' },
  'Not safe': { mr: 'सुरक्षित नाही', hi: 'सुरक्षित नहीं' },
  'Open': { mr: 'उघडे', hi: 'खुला' },
  'Closed': { mr: 'बंद', hi: 'बंद' },
  'Verify': { mr: 'तपासा', hi: 'जांचें' },
  'Close': { mr: 'बंद करा', hi: 'बंद करें' },
  'Virtual Sim': { mr: 'व्हर्च्युअल सिम', hi: 'वर्चुअल सिम' },
  'ESP32 Live': { mr: 'ESP32 लाईव्ह', hi: 'ESP32 लाइव' },
  'IN_TRANSIT': { mr: 'प्रवासात', hi: 'रास्ते में' },
  'IN_STORAGE': { mr: 'साठवणुकीत', hi: 'स्टोरेज में' },
  'HARVESTED': { mr: 'काढणी झालेले', hi: 'कटाई हो चुकी' },
  'READY_FOR_DISPATCH': { mr: 'पाठवण्यासाठी तयार', hi: 'भेजने के लिए तैयार' },
  'RESCUED': { mr: 'वाचवलेले', hi: 'बचाया गया' },
  'CRITICAL': { mr: 'अतितातडीचे', hi: 'अति गंभीर' },
  'HIGH': { mr: 'जास्त', hi: 'अधिक' },
  'MODERATE': { mr: 'मध्यम', hi: 'मध्यम' },

  // Places & Markets
  'Nashik City': { mr: 'नाशिक शहर', hi: 'नाशिक शहर' },
  'Lasalgaon APMC': { mr: 'लासलगाव बाजार समिती', hi: 'लासलगांव मंडी' },
  'Pimpalgaon Baswant': { mr: 'पिंपळगाव बसवंत', hi: 'पिंपलगांव बसवंत' },
  'Pune Gultekdi APMC': { mr: 'पुणे गुलटेकडी बाजार समिती', hi: 'पुणे गुलटेकड़ी मंडी' },
  'Mumbai Vashi APMC': { mr: 'मुंबई वाशी बाजार समिती', hi: 'मुंबई वाशी मंडी' },
  'Navi Mumbai Vashi APMC': { mr: 'नवी मुंबई वाशी बाजार समिती', hi: 'नवी मुंबई वाशी मंडी' },
  'Nashik APMC': { mr: 'नाशिक बाजार समिती', hi: 'नाशिक मंडी' },
  'Pune Moshi Sub-Yard': { mr: 'पुणे मोशी उपबाजार', hi: 'पुणे मोशी उप-मंडी' },
  'Junnar / Narayangaon': { mr: 'जुन्नर / नारायणगाव', hi: 'जुन्नर / नारायणगांव' },
  'Nashik': { mr: 'नाशिक', hi: 'नाशिक' },
  'Pune': { mr: 'पुणे', hi: 'पुणे' },
  'Mumbai': { mr: 'मुंबई', hi: 'मुंबई' },
  'Lasalgaon': { mr: 'लासलगाव', hi: 'लासलगांव' },
  'Pimpalgaon': { mr: 'पिंपळगाव', hi: 'पिंपलगांव' },
  'Sinnar': { mr: 'सिन्नर', hi: 'सिन्नर' },
  'Niphad': { mr: 'निफाड', hi: 'निफाड़' },
  'Dindori': { mr: 'दिंडोरी', hi: 'डिंडोरी' },
  'Satana': { mr: 'सटाणा', hi: 'सटाणा' },
  'Igatpuri': { mr: 'इगतपुरी', hi: 'इगतपुरी' },
  'Maharashtra': { mr: 'महाराष्ट्र', hi: 'महाराष्ट्र' },

  // Crops, Days, Common Labels
  'Tomato': { mr: 'टोमॅटो', hi: 'टमाटर' },
  'tomato': { mr: 'टोमॅटो', hi: 'टमाटर' },
  'Onion': { mr: 'कांदा', hi: 'प्याज़' },
  'onion': { mr: 'कांदा', hi: 'प्याज़' },
  'Potato': { mr: 'बटाटा', hi: 'आलू' },
  'potato': { mr: 'बटाटा', hi: 'आलू' },
  'All': { mr: 'सर्व', hi: 'सभी' },
  'all': { mr: 'सर्व', hi: 'सभी' },
  'Market': { mr: 'बाजार', hi: 'मंडी' },
  'District': { mr: 'जिल्हा', hi: 'जिला' },
  'Date': { mr: 'दिनांक', hi: 'तारीख' },
  'Low': { mr: 'किमान', hi: 'न्यूनतम' },
  'High': { mr: 'कमाल', hi: 'अधिकतम' },
  'Usual Price': { mr: 'सामान्य भाव', hi: 'सामान्य भाव' },
  'Farmer': { mr: 'शेतकरी', hi: 'किसान' },
  'Crop': { mr: 'पीक', hi: 'फसल' },
  'Status': { mr: 'स्थिती', hi: 'स्थिति' },
  'Freshness': { mr: 'ताजेपणा', hi: 'ताज़गी' },
  'Storage Hub': { mr: 'साठवणूक केंद्र', hi: 'स्टोरेज केंद्र' },
  'freshness left': { mr: 'ताजेपणा शिल्लक', hi: 'ताज़गी बाकी' },
  'fresh': { mr: 'ताजे', hi: 'ताज़ा' },
  'travel': { mr: 'प्रवास', hi: 'यात्रा' },
  'Alerts': { mr: 'सूचना', hi: 'अलर्ट' },
  'No active alerts right now.': { mr: 'सध्या कोणतीही सक्रिय सूचना नाही.', hi: 'अभी कोई सक्रिय अलर्ट नहीं है।' },
  'View details': { mr: 'तपशील पहा', hi: 'विवरण देखें' },
  'Resolved': { mr: 'निराकरण झाले', hi: 'हल हो गया' },
  'Batch': { mr: 'बॅच', hi: 'बैच' },
  'Batches': { mr: 'बॅचेस', hi: 'बैच' },
  'Record': { mr: 'नोंद', hi: 'रिकॉर्ड' },
  'Usual Loss': { mr: 'सामान्य नुकसान', hi: 'सामान्य नुकसान' },
  'ShelfZero Loss': { mr: 'ShelfZero नुकसान', hi: 'ShelfZero नुकसान' },
  'Usual ₹': { mr: 'सामान्य ₹', hi: 'सामान्य ₹' },
  'ShelfZero ₹': { mr: 'ShelfZero ₹', hi: 'ShelfZero ₹' },
  'Extra Earnings': { mr: 'अतिरिक्त कमाई', hi: 'अतिरिक्त कमाई' },
  'Crop saved from waste:': { mr: 'नासाडीतून वाचलेले पीक:', hi: 'बर्बादी से बचाई गई फसल:' },
  'Projected spoilage:': { mr: 'अंदाजित नासाडी:', hi: 'अनुमानित खराबी:' },
  'Farmer Messages': { mr: 'शेतकरी संदेश', hi: 'किसान संदेश' },
  'Log Your Harvest': { mr: 'तुमची काढणी नोंदवा', hi: 'अपनी फसल दर्ज करें' },
  'Farmer Name': { mr: 'शेतकऱ्याचे नाव', hi: 'किसान का नाम' },
  'Quantity (Quintals)': { mr: 'प्रमाण (क्विंटल)', hi: 'मात्रा (क्विंटल)' },
  'Quality Grade': { mr: 'दर्जा (ग्रेड)', hi: 'गुणवत्ता ग्रेड' },
  'Storage Place': { mr: 'साठवणूक जागा', hi: 'स्टोरेज स्थान' },
  'Preferred Market': { mr: 'पसंतीचा बाजार', hi: 'पसंदीदा मंडी' },
  'Quick Sample Batches': { mr: 'नमुना बॅचेस (त्वरित भरा)', hi: 'नमूना बैच (त्वरित भरें)' },
  'past days': { mr: 'मागील दिवस', hi: 'पिछले दिन' },
  'markets': { mr: 'बाजार', hi: 'मंडियां' },
  'quintal': { mr: 'क्विंटल', hi: 'क्विंटल' },
  'Temp': { mr: 'तापमान', hi: 'तापमान' },
  'Humidity': { mr: 'आर्द्रता', hi: 'नमी' },
  'Door Open': { mr: 'दरवाजा उघडा', hi: 'दरवाज़ा खुला' },
  'Door open': { mr: 'दरवाजा उघडा', hi: 'दरवाज़ा खुला' },
  'Saved': { mr: 'बचत', hi: 'बचत' },
  'Order': { mr: 'क्रम', hi: 'क्रम' },
  'Solo ₹/q': { mr: 'एकटा ₹/क्विं.', hi: 'अकेला ₹/क्विं.' },
  'Shared ₹/q': { mr: 'शेअर्ड ₹/क्विं.', hi: 'साझा ₹/क्विं.' },
  'Cost': { mr: 'खर्च', hi: 'खर्च' },
  'Rate': { mr: 'वेग', hi: 'दर' },
  'Range:': { mr: 'श्रेणी:', hi: 'सीमा:' },
  'Likely': { mr: 'संभाव्य', hi: 'संभावित' },
  'Score': { mr: 'गुण', hi: 'स्कोर' },
  'Expected': { mr: 'अपेक्षित', hi: 'अपेक्षित' },
  'Distance': { mr: 'अंतर', hi: 'दूरी' },
  'Destination:': { mr: 'गंतव्य:', hi: 'गंतव्य:' },
  'Driver:': { mr: 'चालक:', hi: 'ड्राइवर:' },
  'Vehicle:': { mr: 'वाहन:', hi: 'वाहन:' },
  'Travel time:': { mr: 'प्रवास वेळ:', hi: 'यात्रा समय:' },
  'Conditions:': { mr: 'स्थिती:', hi: 'स्थिति:' },
  'Capacity:': { mr: 'क्षमता:', hi: 'क्षमता:' },
  'Contact:': { mr: 'संपर्क:', hi: 'संपर्क:' },
  'Gap:': { mr: 'कमतरता:', hi: 'कमी:' },
  'Source:': { mr: 'स्रोत:', hi: 'स्रोत:' },
  'From:': { mr: 'पासून:', hi: 'से:' },
  'Day:': { mr: 'वार:', hi: 'दिन:' },
  'Days': { mr: 'दिवस', hi: 'दिन' },
  'Day': { mr: 'दिवस', hi: 'दिन' },
  'Now': { mr: 'आता', hi: 'अभी' },
  'Grade': { mr: 'दर्जा', hi: 'ग्रेड' },
  'Option': { mr: 'पर्याय', hi: 'विकल्प' },
  'Empty': { mr: 'रिकामे', hi: 'खाली' },
  'entries': { mr: 'नोंदी', hi: 'प्रविष्टियाँ' },
  'Monday': { mr: 'सोमवार', hi: 'सोमवार' },
  'Tuesday': { mr: 'मंगळवार', hi: 'मंगलवार' },
  'Wednesday': { mr: 'बुधवार', hi: 'बुधवार' },
  'Thursday': { mr: 'गुरुवार', hi: 'गुरुवार' },
  'Friday': { mr: 'शुक्रवार', hi: 'शुक्रवार' },
  'Saturday': { mr: 'शनिवार', hi: 'शनिवार' },
  'Sunday': { mr: 'रविवार', hi: 'रविवार' },
  'Evaporative': { mr: 'बाष्पीभवन कूलिंग', hi: 'इवैपोरेटिव कूलिंग' },
  'Solar': { mr: 'सौर', hi: 'सोलर' },
  'Cold Storage': { mr: 'कोल्ड स्टोरेज', hi: 'कोल्ड स्टोरेज' },
  'Ambient': { mr: 'सामान्य हवेत', hi: 'सामान्य छांव' },
  'Glut alert on': { mr: 'जास्त आवक इशारा:', hi: 'अधिक आवक अलर्ट:' },
  'Consider low-cost short-term storage to target': {
    mr: 'कमी खर्चात अल्पकालीन साठवणूक करून लक्ष्य ठेवा:',
    hi: 'कम खर्च में अल्पकालिक स्टोरेज करके लक्ष्य रखें:',
  },
  'supply': { mr: 'आवक', hi: 'आवक' },
  'median': { mr: 'सरासरी', hi: 'मध्य भाव' },
  'Toll': { mr: 'टोल', hi: 'टोल' },
  'fee': { mr: 'शुल्क', hi: 'शुल्क' },
  'into': { mr: 'मध्ये', hi: 'में' },
  'vs': { mr: 'विरुद्ध', hi: 'बनाम' },
  'Best': { mr: 'सर्वोत्तम', hi: 'सर्वोत्तम' },
  'Truck': { mr: 'ट्रक', hi: 'ट्रक' },
  'Demo Simulator': { mr: 'डेमो सिम्युलेटर', hi: 'डेमो सिम्युलेटर' },
  'ShelfZero: Nashik Corridor Farmer Advisory': {
    mr: 'शेल्फझिरो: नाशिक कॉरिडॉर शेतकरी सल्ला',
    hi: 'शेल्फ़ज़ीरो: नाशिक कॉरिडोर किसान सलाह',
  },
  'Keep tomatoes and potatoes in separate rooms.': {
    mr: 'टोमॅटो आणि बटाटे वेगवेगळ्या खोलीत ठेवा.',
    hi: 'टमाटर और आलू को अलग-अलग कमरों में रखें।',
  },
  'Keep ripening crops separated from sensitive crops.': {
    mr: 'पिकणारी पिके संवेदनशील पिकांपासून वेगळी ठेवा.',
    hi: 'पकने वाली फसलों को संवेदनशील फसलों से अलग रखें।',
  },
  'High humidity today: water cooling is less effective.': {
    mr: 'आज आर्द्रता जास्त आहे: पाण्याने थंड करणे कमी प्रभावी आहे.',
    hi: 'आज नमी अधिक है: पानी से ठंडक कम प्रभावी है।',
  },
  'Good sunlight today: solar cooling is fully charged.': {
    mr: 'आज चांगले ऊन आहे: सौर कूलिंग पूर्ण चार्ज आहे.',
    hi: 'आज अच्छी धूप है: सोलर कूलिंग पूरी तरह चार्ज है।',
  },
  'Too cold for tomatoes (below 10°C causes cold damage).': {
    mr: 'टोमॅटोसाठी खूप थंड आहे (१०°C खाली नुकसान होते).',
    hi: 'टमाटर के लिए बहुत ठंडा है (१०°C से नीचे नुकसान होता है)।',
  },
  'Keep onions in a separate room so smell does not spread.': {
    mr: 'वास पसरू नये म्हणून कांदा वेगळ्या खोलीत ठेवा.',
    hi: 'गंध न फैले इसलिए प्याज़ को अलग कमरे में रखें।',
  },
  'Select any room on the left to check its temperature and free space before reserving.': {
    mr: 'जागा आरक्षित करण्यापूर्वी तापमान आणि रिकामी जागा पाहण्यासाठी डावीकडील कोणतीही खोली निवडा.',
    hi: 'जगह बुक करने से पहले तापमान और खाली जगह देखने के लिए बाईं ओर कोई भी कमरा चुनें।',
  },
  'Safe for storage': { mr: 'साठवणुकीसाठी सुरक्षित', hi: 'स्टोरेज के लिए सुरक्षित' },
  'Free Space Available': { mr: 'उपलब्ध रिकामी जागा', hi: 'उपलब्ध खाली जगह' },
  'Total capacity:': { mr: 'एकूण क्षमता:', hi: 'कुल क्षमता:' },
  'Used:': { mr: 'वापरलेले:', hi: 'उपयोग:' },
  'free': { mr: 'रिकामे', hi: 'खाली' },
  'Confirm Advice': { mr: 'सल्ला मंजूर करा', hi: 'सलाह मंज़ूर करें' },
  'Urgent notice:': { mr: 'तातडीची सूचना:', hi: 'तत्काल सूचना:' },
  'Truck cooling stopped': { mr: 'ट्रकचे कूलिंग बंद पडले', hi: 'ट्रक की कूलिंग बंद हो गई' },
  'Suggested action: send to': { mr: 'सुचवलेला उपाय: येथे पाठवा -', hi: 'सुझाया गया उपाय: यहाँ भेजें -' },
  'Tap Confirm below to approve.': {
    mr: 'मंजुरीसाठी खालील बटण दाबा.',
    hi: 'मंज़ूरी के लिए नीचे बटन दबाएं।',
  },
  'Buyer / Plant Name': { mr: 'खरेदीदार / प्रकल्पाचे नाव', hi: 'खरीदार / प्लांट का नाम' },
  'Type': { mr: 'प्रकार', hi: 'प्रकार' },
  'Capacity': { mr: 'क्षमता', hi: 'क्षमता' },
  'Contact': { mr: 'संपर्क', hi: 'संपर्क' },
  'Tomato (₹/q)': { mr: 'टोमॅटो (₹/क्विं.)', hi: 'टमाटर (₹/क्विं.)' },
  'Onion (₹/q)': { mr: 'कांदा (₹/क्विं.)', hi: 'प्याज़ (₹/क्विं.)' },
  'Potato (₹/q)': { mr: 'बटाटा (₹/क्विं.)', hi: 'आलू (₹/क्विं.)' },
  'Harvest Logged': { mr: 'काढणी नोंदवली', hi: 'फसल दर्ज हुई' },
  'Storage Reserved': { mr: 'स्टोरेज आरक्षित', hi: 'स्टोरेज बुक हुआ' },
  'In Storage': { mr: 'स्टोरेजमध्ये', hi: 'स्टोरेज में' },
  'Shared Truck Planned': { mr: 'शेअर्ड ट्रक नियोजित', hi: 'साझा ट्रक तय हुआ' },
  'On the Way': { mr: 'प्रवासात', hi: 'रास्ते में' },
  'Freshness Alert': { mr: 'ताजेपणा इशारा', hi: 'ताज़गी अलर्ट' },
  'Moved to Nearby Market': { mr: 'जवळच्या बाजारात पाठवले', hi: 'नज़दीकी मंडी में भेजा गया' },
  'Sold to Nearby Buyer': { mr: 'जवळच्या खरेदीदाराला विकले', hi: 'नज़दीकी खरीदार को बेचा गया' },
  'Sent to Processing Plant': { mr: 'प्रक्रिया प्रकल्पात पाठवले', hi: 'प्रोसेसिंग प्लांट भेजा गया' },
  'Donated to Food Bank': { mr: 'फूड बँकेला दिले', hi: 'फ़ूड बैंक को दिया गया' },
  'Pune Gultekdi Mandi': { mr: 'पुणे गुलटेकडी बाजार समिती', hi: 'पुणे गुलटेकड़ी मंडी' },
  'Mumbai Vashi Mandi': { mr: 'मुंबई वाशी बाजार समिती', hi: 'मुंबई वाशी मंडी' },
  'Nashik Mandi': { mr: 'नाशिक बाजार समिती', hi: 'नाशिक मंडी' },
  'Lasalgaon Mandi': { mr: 'लासलगाव बाजार समिती', hi: 'लासलगांव मंडी' },
  'Pimpalgaon Evaporative Store': { mr: 'पिंपळगाव कूल स्टोअर', hi: 'पिंपलगांव कूल स्टोर' },
  'Pimpalgaon Brick Cooler': { mr: 'पिंपळगाव विटांचा कूलर', hi: 'पिंपलगांव ईंट कूलर' },
  'Lasalgaon Solar Store': { mr: 'लासलगाव सौर स्टोअर', hi: 'लासलगांव सोलर स्टोर' },
  'Lasalgaon Onion Chawl': { mr: 'लासलगाव कांदा चाळ', hi: 'लासलगांव प्याज़ चाल' },
  'Sinnar Cold Store': { mr: 'सिन्नर कोल्ड स्टोरेज', hi: 'सिन्नर कोल्ड स्टोरेज' },
  'High (₹/q)': { mr: 'उच्च (₹/क्विं.)', hi: 'उच्च (₹/क्विं.)' },
  'Likely (₹/q)': { mr: 'संभाव्य (₹/क्विं.)', hi: 'संभावित (₹/क्विं.)' },
  'Low (₹/q)': { mr: 'कमी (₹/क्विं.)', hi: 'कम (₹/क्विं.)' },
  'Avg Price ₹/q': { mr: 'सरासरी भाव ₹/क्विं.', hi: 'औसत भाव ₹/क्विं.' },
  'Usual Baseline (₹)': { mr: 'नेहमीचे उत्पन्न (₹)', hi: 'सामान्य कमाई (₹)' },
  'With ShelfZero (₹)': { mr: 'शेल्फझिरोसह (₹)', hi: 'शेल्फ़ज़ीरो के साथ (₹)' },
  'Step ': { mr: 'टप्पा ', hi: 'चरण ' },
  'Cool (': { mr: 'थंड (', hi: 'ठंडा (' },
  'Warm (': { mr: 'उबदार (', hi: 'गर्म (' },
  'best for onions & potatoes': { mr: 'कांदा व बटाट्यासाठी योग्य', hi: 'प्याज़ व आलू के लिए उपयुक्त' },
  'close door soon': { mr: 'दार लवकर बंद करा', hi: 'दरवाज़ा जल्दी बंद करें' },
  'Next 7 Days Price Outlook (₹ per quintal)': { mr: 'पुढील ७ दिवसांचा भाव अंदाज (₹ प्रति क्विंटल)', hi: 'अगले ७ दिनों का भाव अनुमान (₹ प्रति क्विंटल)' },
  'Prices expected to rise:': { mr: 'भाव वाढण्याची शक्यता:', hi: 'भाव बढ़ने की संभावना:' },
  'Prices expected to dip:': { mr: 'भाव कमी होण्याची शक्यता:', hi: 'भाव गिरने की संभावना:' },
  'Prices expected to stay steady around': { mr: 'या आठवड्यात भाव स्थिर राहण्याची शक्यता:', hi: 'इस सप्ताह भाव स्थिर रहने की संभावना:' },
  'in 7 days': { mr: '७ दिवसांत', hi: '७ दिनों में' },
  'this week': { mr: 'या आठवड्यात', hi: 'इस सप्ताह' },
  'Rising': { mr: 'वाढते भाव', hi: 'बढ़ते भाव' },
  'Falling': { mr: 'घटते भाव', hi: 'गिरते भाव' },
  'Steady': { mr: 'स्थिर भाव', hi: 'स्थिर भाव' },
  'Tomorrow': { mr: 'उद्या', hi: 'कल' },

  // P2 & P3 Flagship Pages & Controls (Genuine Marathi & Hindi Coverage)
  'Unified Corridor Control Tower': { mr: 'एकात्मिक कॉरिडॉर नियंत्रण कक्ष', hi: 'एकीकृत कॉरिडोर नियंत्रण कक्ष' },
  'Lot Intelligence': { mr: 'बॅच आरोग्य व बुद्धिमत्ता', hi: 'बैच स्वास्थ्य व विश्लेषण' },
  'Intelligent Market Matching': { mr: 'स्मार्ट बाजार व खरेदीदार जुळणी', hi: 'स्मार्ट मंडी व खरीदार मिलान' },
  'Collective Transport & Selling Engine': { mr: 'सामुदायिक वाहतूक व विक्री प्रणाली', hi: 'सामूहिक परिवहन व बिक्री प्रणाली' },
  'Surplus Rescue Network': { mr: 'अतिरिक्त पीक बचाव नेटवर्क', hi: 'अधिशेष फसल बचाव नेटवर्क' },
  'Live Agricultural Digital Twin': { mr: 'थेट कृषी डिजिटल ट्विन नकाशा', hi: 'लाइव कृषि डिजिटल ट्विन नक्शा' },
  'Weather Intelligence & Early Warnings': { mr: 'हवामान अंदाज व पूर्वसूचना', hi: 'मौसम विश्लेषण व पूर्व चेतावनी' },
  'Notifications & Governance Center': { mr: 'सूचना व नियमपालन केंद्र', hi: 'सूचना व प्रशासन केंद्र' },
  'What-If & Crisis Simulation Sandbox': { mr: 'परिस्थिती व संकट चाचणी सँडबॉक्स', hi: 'परिस्थिति व संकट परीक्षण सैंडबॉक्स' },
  'Operational Analytics & Ledger KPIs': { mr: 'कार्यप्रणाली व खातेवाहिनी विश्लेषण', hi: 'परिचालन विश्लेषण व खाता KPIs' },
  'Explainable AI Decision Support': { mr: 'स्पष्टीकरणासह AI निर्णय मदत', hi: 'तर्कसंगत AI निर्णय सहायता' },
  'Ask a Post-Harvest Decision Question': { mr: 'काढणीोत्तर निर्णयाबद्दल प्रश्न विचारा', hi: 'कटाई के बाद निर्णय के बारे में पूछें' },
  'Which lots need attention first?': { mr: 'कोणत्या बॅचकडे प्रथम लक्ष द्यावे?', hi: 'किस बैच पर सबसे पहले ध्यान देना चाहिए?' },
  'Which buyer is suitable for this lot?': { mr: 'या बॅचसाठी कोणता खरेदीदार योग्य आहे?', hi: 'इस बैच के लिए कौन सा खरीदार उपयुक्त है?' },
  'Should the farmer sell or store?': { mr: 'शेतकऱ्याने आज विकावे की साठवून ठेवावे?', hi: 'किसान को आज बेचना चाहिए या स्टोर करना चाहिए?' },
  'Can nearby farmers share a vehicle?': { mr: 'जवळचे शेतकरी मिळून गाडी शेअर करू शकतात का?', hi: 'क्या आस-पास के किसान वाहन साझा कर सकते हैं?' },
  'What happens if the highway closes?': { mr: 'महामार्ग बंद राहिल्यास काय परिणाम होईल?', hi: 'यदि राजमार्ग बंद हो जाए तो क्या होगा?' },
  'Which storage facilities are compatible?': { mr: 'कोणती गोदामे या पिकासाठी योग्य आहेत?', hi: 'इस फसल के लिए कौन से गोदाम उपयुक्त हैं?' },
  'What recovery options exist for surplus?': { mr: 'अतिरिक्त माल वाचवण्यासाठी कोणते पर्याय आहेत?', hi: 'अधिशेष फसल बचाने के क्या विकल्प हैं?' },
  'Get Explainable Advice': { mr: 'स्पष्टीकरणासह सल्ला मिळवा', hi: 'तर्क सहित सलाह पाएं' },
  'Decision Support Explanation': { mr: 'निर्णय सल्ल्याचे स्पष्टीकरण', hi: 'निर्णय सहायता स्पष्टीकरण' },
  'Supporting Evidence': { mr: 'आधारभूत पुरावे', hi: 'सहायक प्रमाण' },
  'No severe weather hazards detected': { mr: 'तीव्र हवामान धोक्याची नोंद नाही', hi: 'कोई गंभीर मौसम खतरा नहीं मिला' },
  'Refresh Weather': { mr: 'हवामान अद्ययावत करा', hi: 'मौसम रीफ़्रेश करें' },
  'Refresh Metrics': { mr: 'आकडेवारी अद्ययावत करा', hi: 'आंकड़े रीफ़्रेश करें' },
  'Refresh Rescue Queue': { mr: 'बचाव यादी अद्ययावत करा', hi: 'बचाव सूची रीफ़्रेश करें' },
  'Refresh Twin': { mr: 'नकाशा अद्ययावत करा', hi: 'ट्विन रीफ़्रेश करें' },
  'Sell Now vs Store & Sell Later': { mr: 'आता विका विरुद्ध साठवून नंतर विका', hi: 'अभी बेचें बनाम स्टोर करके बाद में बेचें' },
  'Active Early Warnings': { mr: 'सक्रिय हवामान इशारे', hi: 'सक्रिय मौसम चेतावनियां' },
  'Notification Category Preferences': { mr: 'सूचना प्राधान्य सेटिंग्ज', hi: 'सूचना श्रेणी प्राथमिकताएं' },
  'Verify Record': { mr: 'नोंद तपासा', hi: 'रिकॉर्ड जांचें' },
  'Online': { mr: 'ऑनलाइन', hi: 'ऑनलाइन' },
  'Back to ShelfZero': { mr: 'शेल्फझिरोवर परत जा', hi: 'शेल्फ़ज़ीरो पर वापस जाएं' },

  // P6.3 Business Portals & Humanized Status Labels
  'Buyer Procurement & Orders': { mr: 'खरेदीदार खरेदी व ऑर्डर्स', hi: 'खरीदार खरीद और ऑर्डर' },
  'Consignments & Farmer Payouts': { mr: 'एकत्रित माल व शेतकरी पेमेंट्स', hi: 'कंसाइनमेंट और किसान भुगतान' },
  'Available Pooled Consignments': { mr: 'उपलब्ध एकत्रित माल', hi: 'उपलब्ध समूहित कंसाइनमेंट' },
  'Inspect & Offer →': { mr: 'तपासा आणि दर द्या →', hi: 'जांचें और बोली लगाएं →' },
  'My Orders & Delivery Receipt': { mr: 'माझ्या ऑर्डर्स व डिलिव्हरी पावती', hi: 'मेरे ऑर्डर और डिलीवरी रसीद' },
  'Post Produce Requirement': { mr: 'माल मागणी नोंदवा', hi: 'उत्पाद मांग दर्ज करें' },
  'My Posted Requirements': { mr: 'माझ्या नोंदवलेल्या मागण्या', hi: 'मेरी दर्ज की गई मांगें' },
  'Storage Details': { mr: 'गोदाम तपशील', hi: 'गोदाम विवरण' },
  'Storage Bookings': { mr: 'गोदाम बुकिंग', hi: 'गोदाम बुकिंग' },
  'Manage Bookings →': { mr: 'बुकिंग व्यवस्थापित करा →', hi: 'बुकिंग प्रबंधित करें →' },
  'Accepted Crops & Storage Rates': { mr: 'स्वीकारलेली पिके व भाडे दर', hi: 'स्वीकृत फसलें और भंडारण दरें' },
  'My Trips': { mr: 'माझ्या फेऱ्या', hi: 'मेरी यात्राएं' },
  'Bookings & Delivery': { mr: 'बुकिंग आणि वितरण', hi: 'बुकिंग और डिलीवरी' },
  '+ Schedule New Trip': { mr: '+ नवीन फेरी नियोजित करा', hi: '+ नई यात्रा शेड्यूल करें' },
  'Offer Pending': { mr: 'प्रस्ताव प्रलंबित', hi: 'प्रस्ताव लंबित' },
  'Order Pending': { mr: 'ऑर्डर प्रलंबित', hi: 'ऑर्डर लंबित' },
  'Partial Delivery': { mr: 'अंशतः वितरण', hi: 'आंशिक डिलीवरी' },
  'Quality Disputed': { mr: 'गुणवत्ता तक्रार', hi: 'गुणवत्ता विवाद' },
  'Pooled Consignment': { mr: 'एकत्रित खेप', hi: 'समूहित कंसाइनमेंट' },
  'Checked In': { mr: 'गोदामात जमा', hi: 'गोदाम में जमा' },
  'Taken Out': { mr: 'बाहेर काढले', hi: 'बाहर निकाला गया' },
  'Accepted': { mr: 'स्वीकारले', hi: 'स्वीकृत' },
  'Requested': { mr: 'विनंती पाठवली', hi: 'अनुरोधित' },
  'Collected': { mr: 'संकलित', hi: 'संग्रहीत' },
  'Completed': { mr: 'पूर्ण झाले', hi: 'पूर्ण हुआ' },
  'Delivered': { mr: 'पोहोचवले', hi: 'डिलीवर हुआ' },
  'Review & Confirm Buyer Match': { mr: 'खरेदीदार जुळणी तपासा व पक्की करा', hi: 'खरीदार मिलान जांचें और पक्का करें' },
  'Confirm Buyer Demand Offer': { mr: 'खरेदीदार मागणी प्रस्ताव पक्का करा', hi: 'खरीदार मांग प्रस्ताव की पुष्टि करें' },
  'Confirm & Reserve Supply': { mr: 'प्रस्ताव पक्का करा आणि माल राखीव ठेवा', hi: 'प्रस्ताव पक्का करें और माल आरक्षित करें' },
  'Select & Confirm →': { mr: 'निवडा आणि पक्का करा →', hi: 'चुनें और पक्का करें →' },
  'Payments & Record': { mr: 'पैसे व नोंद', hi: 'भुगतान और रिकॉर्ड' },
  'Track every stage from farm harvest to settlement and share a QR quality record.': {
    mr: 'काढणीपासून ते पैसे मिळण्यापर्यंत प्रत्येक टप्पा पहा आणि QR नोंद शेअर करा.',
    hi: 'फसल कटाई से लेकर भुगतान तक हर चरण देखें और QR रिकॉर्ड साझा करें।',
  },
  'Open Public QR Page →': { mr: 'सार्वजनिक QR पान उघडा →', hi: 'पब्लिक QR पेज खोलें →' },
  'My Crop Journey (Farm to Payment)': { mr: 'माझा पीक प्रवास (शेतापासून पेमेंटपर्यंत)', hi: 'मेरी फसल यात्रा (खेत से भुगतान तक)' },
  'Harvest registered': { mr: 'काढणी नोंदवली गेली', hi: 'कटाई दर्ज की गई' },
  'Collection requested / accepted': { mr: 'संकलन विनंती / स्वीकारली', hi: 'संग्रह अनुरोध / स्वीकृत' },
  'Collected by aggregator': { mr: 'संकलकाकडून पीक घेतले गेले', hi: 'संकलक द्वारा फसल ली गई' },
  'Storage booking confirmed': { mr: 'गोदाम बुकिंग पक्की झाली', hi: 'गोदाम बुकिंग कन्फर्म हुई' },
  'Received in storage': { mr: 'गोदामात माल जमा झाला', hi: 'गोदाम में फसल जमा हुई' },
  'milestones completed': { mr: 'टप्पे पूर्ण झाले', hi: 'चरण पूरे हुए' },

  // M2 Cross-Role Navigation, Workflows & UI Primitives
  'Collection & Consolidation': { mr: 'संकलन आणि एकत्रीकरण', hi: 'संग्रह और समूहन' },
  'Markets & Network': { mr: 'बाजार आणि नेटवर्क', hi: 'बाज़ार और नेटवर्क' },
  'Analytics & Alerts': { mr: 'विश्लेषण आणि सूचना', hi: 'विश्लेषण और अलर्ट' },
  'Farmer Listings': { mr: 'शेतकरी माल यादी', hi: 'किसान उपज सूची' },
  'My Stock & Sales': { mr: 'माझा साठा आणि विक्री', hi: 'मेरा स्टॉक और बिक्री' },
  'Consignments & Payouts': { mr: 'एकत्रित माल व पेमेंट्स', hi: 'कंसाइनमेंट और भुगतान' },
  'Buyer Matching': { mr: 'खरेदीदार जुळणी', hi: 'खरीदार मिलान' },
  'Collective Pooling': { mr: 'गट एकत्रीकरण', hi: 'सामूहिक पूलिंग' },
  'Surplus Rescue': { mr: 'अतिरिक्त पीक बचाव', hi: 'अतिरिक्त उपज बचाव' },
  'Operations KPIs': { mr: 'कार्यप्रदर्शन निर्देशांक', hi: 'संचालन केपीआई' },
  'Weather Warnings': { mr: 'हवामान इशारे', hi: 'मौसम चेतावनियां' },
  'Decision Support': { mr: 'निर्णय सहाय्य', hi: 'निर्णय सहायता' },
  'Alerts & Governance': { mr: 'सूचना आणि प्रशासन', hi: 'अलर्ट और शासन' },
  'Live Twin Map': { mr: 'थेट कॉरिडॉर नकाशा', hi: 'लाइव कॉरिडोर मैप' },
  'Procurement': { mr: 'खरेदी विभाग', hi: 'खरीद प्रबंधन' },
  'Procurement & Orders': { mr: 'खरेदी आणि ऑर्डर्स', hi: 'खरीद और ऑर्डर' },
  'Supply Matching': { mr: 'पुरवठा जुळणी', hi: 'आपूर्ति मिलान' },
  'Surplus Recovery': { mr: 'अतिरिक्त माल पुनर्प्राप्ती', hi: 'अतिरिक्त उपज रिकवरी' },
  'Insights & Disputes': { mr: 'निरीक्षणे व तक्रारी', hi: 'अंतर्दृष्टि और विवाद' },
  'Procurement KPIs': { mr: 'खरेदी कामगिरी', hi: 'खरीद केपीआई' },
  'Alerts & Disputes': { mr: 'सूचना व तक्रारी', hi: 'अलर्ट और विवाद' },
  'Corridor Twin Map': { mr: 'कॉरिडॉर ट्विन नकाशा', hi: 'कॉरिडोर ट्विन मैप' },
  'Facility Management': { mr: 'गोदाम व्यवस्थापन', hi: 'सुविधा प्रबंधन' },
  'Capacity & Rates': { mr: 'क्षमता आणि दर', hi: 'क्षमता और दरें' },
  'Chamber Monitoring': { mr: 'चेंबर निरीक्षण', hi: 'चैंबर निगरानी' },
  'Lot Health & Safety': { mr: 'पीक आरोग्य व सुरक्षा', hi: 'लॉट स्वास्थ्य और सुरक्षा' },
  'Chamber Weather Risk': { mr: 'चेंबर हवामान धोका', hi: 'चैंबर मौसम जोखिम' },
  'Crisis & What-If': { mr: 'संकट व अंदाज चाचणी', hi: 'संकट और अनुमान परीक्षण' },
  'Utilization KPIs': { mr: 'वापर कामगिरी', hi: 'उपयोग केपीआई' },
  'Alerts & IoT Logs': { mr: 'सूचना व सेन्सर नोंदी', hi: 'अलर्ट और सेंसर लॉग' },
  'Transport & Fleet': { mr: 'वाहतूक आणि वाहने', hi: 'परिवहन और बेड़ा' },
  'Vehicles & Trips': { mr: 'वाहने आणि फेऱ्या', hi: 'वाहन और यात्राएं' },
  'Shared Corridor Trips': { mr: 'सामायिक कॉरिडॉर फेऱ्या', hi: 'साझा कॉरिडोर यात्राएं' },
  'Pooled Pickup Queue': { mr: 'एकत्रित पिकअप रांग', hi: 'सामूहिक पिकअप कतार' },
  'Delivery History': { mr: 'वितरण इतिहास', hi: 'डिलीवरी इतिहास' },
  'Route & Weather': { mr: 'मार्ग आणि हवामान', hi: 'मार्ग और मौसम' },
  'Weather & Road Risks': { mr: 'हवामान व रस्ते धोके', hi: 'मौसम और सड़क जोखिम' },
  'Fleet KPIs': { mr: 'वाहतूक कामगिरी', hi: 'बेड़ा केपीआई' },
  'Live Corridor Map': { mr: 'थेट कॉरिडॉर नकाशा', hi: 'लाइव कॉरिडोर मैप' },
  'Command Center': { mr: 'नियंत्रण केंद्र', hi: 'कमांड सेंटर' },
  'Operational Analytics': { mr: 'कार्यप्रदर्शन विश्लेषण', hi: 'परिचालन विश्लेषण' },
  'Active Harvests': { mr: 'सक्रिय पिके', hi: 'सक्रिय फसलें' },
  'Completed & Rescued': { mr: 'पूर्ण व वाचवलेली पिके', hi: 'पूर्ण और बचाई गई उपज' },
  'Pending Payouts': { mr: 'प्रलंबित पेमेंट', hi: 'लंबित भुगतान' },
  'Settled Total': { mr: 'एकूण जमा रक्कम', hi: 'कुल प्राप्त राशि' },
  'Open Stock': { mr: 'उपलब्ध साठा', hi: 'उपलब्ध स्टॉक' },
  'Previous': { mr: 'मागील', hi: 'पिछला' },
  'Next': { mr: 'पुढील', hi: 'अगला' },
  'Dismiss': { mr: 'बंद करा', hi: 'बंद करें' },
  'All Caught Up': { mr: 'सर्व अद्ययावत आहे', hi: 'सब कुछ अपडेट है' },
  'Active Batches': { mr: 'सक्रिय बॅचेस', hi: 'सक्रिय बैच' },
  'Risk Alerts': { mr: 'धोक्याचे इशारे', hi: 'जोखिम अलर्ट' },
  'Open Incidents': { mr: 'सक्रिय घटना', hi: 'खुली घटनाएं' },
  'Confirm Action': { mr: 'कृती पक्की करा', hi: 'कार्रवाई की पुष्टि करें' },
  'Switch Demo Account': { mr: 'डेमो खाते बदला', hi: 'डेमो खाता बदलें' },
  'Fleet & Deliveries': { mr: 'वाहने आणि वितरण', hi: 'बेड़ा और डिलीवरी' },
  'Route Intelligence': { mr: 'मार्ग माहिती', hi: 'मार्ग बुद्धिमत्ता' },
  'My Trips & Fleet': { mr: 'माझ्या फेऱ्या व वाहने', hi: 'मेरी यात्राएं और वाहन' },
  'Collective Pickups': { mr: 'एकत्रित पिकअप', hi: 'सामूहिक पिकअप' },
  'Corridor Weather': { mr: 'कॉरिडॉर हवामान', hi: 'कॉरिडोर मौसम' },
  'Route What-If': { mr: 'मार्ग अंदाज चाचणी', hi: 'मार्ग अनुमान परीक्षण' },
  'Alerts & Audit': { mr: 'सूचना व ऑडिट', hi: 'अलर्ट और ऑडिट' },
  'Default order': { mr: 'मूळ क्रम', hi: 'डिफ़ॉल्ट क्रम' },
  'Open →': { mr: 'उघडा →', hi: 'खोलें →' },
  '← Back': { mr: '← मागे', hi: '← वापस' },
  'INCOMING LISTINGS': { mr: 'येणाऱ्या ऑफर', hi: 'आने वाली सूची' },
  'COLLECTED STOCK': { mr: 'संकलित साठा', hi: 'एकत्रित स्टॉक' },
  'CONSIGNMENTS & PAYOUTS': { mr: 'एकत्रित माल व पेमेंट्स', hi: 'कंसाइनमेंट और भुगतान' },
};

// Pre-sorted longest keys first for safe replacement without partial overlaps
const PHRASES = new Map(PAGE_PHRASES.map(([en, mr, hi]) => [en, { mr, hi }]));
/** Phrases with {1} slots, longest first, so a name or a number may stand inside a whole sentence. */
const PATTERNS = PAGE_PHRASES.filter(([en]) => /\{\d\}/.test(en))
  .sort((a, b) => b[0].length - a[0].length)
  .map(([en, mr, hi]) => {
    const slots: number[] = [];
    const body = en
      .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
      .replace(/\{(\d)\}/g, (_, i: string) => {
        slots.push(Number(i));
        return '(.+?)';
      });
    return { re: new RegExp(`^${body}$`), slots, mr, hi };
  });

const SORTED_KEYS = Object.keys(PHRASE_DICT).sort((a, b) => b.length - a.length);

/** Translates a text only when all of it is known, so a sentence is never half in one language. */
export function translateWhole(raw: string, lang: FarmerLanguage): string {
  const trimmed = raw.trim();
  if (lang === 'en' || !trimmed || !/[A-Za-z]/.test(trimmed)) return raw;
  const exact = PHRASES.get(trimmed);
  if (exact) return raw.replace(trimmed, () => toDevanagariDigits(exact[lang]));
  for (const p of PATTERNS) {
    const m = p.re.exec(trimmed);
    if (!m) continue;
    const text = p[lang].replace(/\{(\d)\}/g, (_, i: string) => translateWhole(m[p.slots.indexOf(Number(i)) + 1] ?? '', lang));
    return raw.replace(trimmed, () => toDevanagariDigits(text));
  }
  return raw;
}

export function translateText(raw: string, lang: FarmerLanguage): string {
  if (lang === 'en' || !raw || !raw.trim()) return raw;

  const trimmed = raw.trim();
  const exact = PHRASES.get(trimmed) ?? PHRASE_DICT[trimmed];
  if (exact) {
    return raw.replace(trimmed, () => toDevanagariDigits(exact[lang]));
  }
  for (const p of PATTERNS) {
    const m = p.re.exec(trimmed);
    if (!m) continue;
    const text = p[lang].replace(/\{(\d)\}/g, (_, i: string) => translateText(m[p.slots.indexOf(Number(i)) + 1] ?? '', lang));
    return raw.replace(trimmed, () => toDevanagariDigits(text));
  }

  let out = raw;
  for (const key of SORTED_KEYS) {
    if (out.includes(key)) {
      if (key.length <= 6 && /^[A-Za-z]+$/.test(key)) {
        const boundaryRe = new RegExp(`\\b${key}\\b`, 'g');
        out = out.replace(boundaryRe, PHRASE_DICT[key][lang]);
      } else {
        out = out.split(key).join(PHRASE_DICT[key][lang]);
      }
    }
  }

  // Localize common compact numeric units (e.g. "200/q", "12 km", "50 kg")
  if (lang === 'mr') {
    out = out
      .replace(/\/q\b/g, '/क्विं.')
      .replace(/\bkm\b/g, 'किमी')
      .replace(/\bkg\b/g, 'किलो');
  } else if (lang === 'hi') {
    out = out
      .replace(/\/q\b/g, '/क्विं.')
      .replace(/\bkm\b/g, 'किमी')
      .replace(/\bkg\b/g, 'किलो');
  }

  // Convert ALL ASCII digits (0-9) into Devanagari numerals (०-९) for Marathi & Hindi
  return toDevanagariDigits(out);
}
