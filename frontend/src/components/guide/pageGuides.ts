import { l3, type L3 } from '../../lib/words';

type Guide = [L3, L3, L3];

/** Three short steps for every screen. Shown open on the first visit, one tap away after that. */
export const PAGE_GUIDES: Record<string, Guide> = {
  '/decisions': [
    l3('Pick your crop at the top', 'वर तुमचे पीक निवडा', 'ऊपर अपनी फसल चुनें'),
    l3('Compare what reaches your hand', 'हातात किती पैसे येतील ते पहा', 'देखें हाथ में कितना पैसा आएगा'),
    l3('Press Select, then confirm', 'निवडा दाबा, मग नक्की करा', 'चुनें दबाएँ, फिर पक्का करें'),
  ],
  '/storage': [
    l3('Pick your crop and the days', 'पीक आणि दिवस निवडा', 'फसल और दिन चुनें'),
    l3('Compare rooms by price and distance', 'दर आणि अंतर पाहून खोली निवडा', 'दाम और दूरी देखकर कमरा चुनें'),
    l3('Book, then wait for the owner to say yes', 'बुक करा, मग मालकाच्या होकाराची वाट पहा', 'बुक करें, फिर मालिक की हाँ का इंतज़ार करें'),
  ],
  '/dispatch': [
    l3('Pick your crop', 'तुमचे पीक निवडा', 'अपनी फसल चुनें'),
    l3('Share a truck to pay less', 'कमी भाड्यासाठी ट्रक वाटून घ्या', 'कम भाड़े के लिए ट्रक साझा करें'),
    l3('Book a space and call the driver', 'जागा बुक करा आणि चालकाला फोन करा', 'जगह बुक करें और ड्राइवर को फ़ोन करें'),
  ],
  '/passport': [
    l3('Choose a crop', 'पीक निवडा', 'फसल चुनें'),
    l3('See each step and the money', 'प्रत्येक टप्पा आणि पैसे पहा', 'हर कदम और पैसा देखें'),
    l3('Show the QR code to a buyer as proof', 'खरेदीदाराला पुरावा म्हणून QR दाखवा', 'खरीदार को सबूत में QR दिखाएँ'),
  ],
  '/together': [
    l3('Nearby harvests are planned together', 'जवळची पिके एकत्र ठरवली जातात', 'पास की फसलों की योजना साथ में बनती है'),
    l3('The extra money is shown first', 'जास्तीचे पैसे आधी दाखवले जातात', 'ज़्यादा पैसा पहले दिखाया जाता है'),
    l3('Each farmer says yes or no', 'प्रत्येक शेतकरी होय किंवा नाही सांगतो', 'हर किसान हाँ या ना कहता है'),
  ],
  '/collectives': [
    l3('Pick crops of the same kind', 'एकाच प्रकारची पिके निवडा', 'एक जैसी फसलें चुनें'),
    l3('Choose the market and truck', 'बाजार आणि ट्रक निवडा', 'मंडी और ट्रक चुनें'),
    l3('It starts only when every farmer agrees', 'सर्व शेतकरी हो म्हणाले तरच सुरू होते', 'सभी किसान हाँ कहें तभी शुरू होता है'),
  ],
  '/matching': [
    l3('Pick a crop', 'पीक निवडा', 'फसल चुनें'),
    l3('Compare buyers and markets', 'खरेदीदार आणि बाजार तपासा', 'खरीदार और मंडी की तुलना करें'),
    l3('Check the money, then confirm', 'पैसे तपासा, मग नक्की करा', 'पैसा जाँचें, फिर पक्का करें'),
  ],
  '/rescue': [
    l3('See crops that will spoil soon', 'लवकर खराब होणारी पिके पहा', 'जल्दी खराब होने वाली फसलें देखें'),
    l3('Pick a quick buyer, factory or food bank', 'जवळचा खरेदीदार, कारखाना किंवा अन्न बँक निवडा', 'पास का खरीदार, फ़ैक्ट्री या फ़ूड बैंक चुनें'),
    l3('Nothing moves until the farmer says yes', 'शेतकरी हो म्हणेपर्यंत काहीही हलत नाही', 'किसान की हाँ के बिना कुछ नहीं भेजा जाता'),
  ],
  '/intelligence': [
    l3('Choose a crop', 'पीक निवडा', 'फसल चुनें'),
    l3('See how many hours it stays fresh', 'ते किती तास ताजे राहील ते पहा', 'देखें कितने घंटे ताज़ी रहेगी'),
    l3('Follow the marked choice', 'सुचवलेला पर्याय वापरा', 'सुझाया गया विकल्प अपनाएँ'),
  ],
  '/weather': [
    l3('Read the top line for danger', 'धोका आहे का ते वरच्या ओळीत पहा', 'ख़तरा है या नहीं, ऊपर की लाइन में देखें'),
    l3('See heat and rain near you', 'जवळची उष्णता आणि पाऊस पहा', 'पास की गर्मी और बारिश देखें'),
    l3('Move crops early if there is a warning', 'इशारा असेल तर पीक लवकर हलवा', 'चेतावनी हो तो फसल जल्दी भेजें'),
  ],
  '/advisor': [
    l3('Pick a crop', 'पीक निवडा', 'फसल चुनें'),
    l3('Tap a question or type your own', 'प्रश्न दाबा किंवा स्वतः लिहा', 'सवाल दबाएँ या खुद लिखें'),
    l3('Read the answer, then decide yourself', 'उत्तर वाचा, मग तुम्हीच ठरवा', 'जवाब पढ़ें, फिर खुद तय करें'),
  ],
  '/simulator': [
    l3('Pick a crop and how long to wait', 'पीक आणि किती दिवस थांबायचे ते निवडा', 'फसल और कितने दिन रुकना है चुनें'),
    l3('Press Compare', 'तुलना करा दाबा', 'तुलना करें दबाएँ'),
    l3('See the likely money. Nothing real changes', 'अंदाजे पैसे पहा. खरे काही बदलत नाही', 'अनुमानित पैसा देखें। असल में कुछ नहीं बदलता'),
  ],
  '/notifications': [
    l3('Read what is new', 'नवीन काय आहे ते वाचा', 'नया क्या है पढ़ें'),
    l3('Press Open to act on it', 'पुढे जाण्यासाठी उघडा दाबा', 'काम करने के लिए खोलें दबाएँ'),
    l3('Complaints are in the last tab', 'तक्रारी शेवटच्या भागात आहेत', 'शिकायतें आख़िरी टैब में हैं'),
  ],
  '/agg/stock': [
    l3('See what you have collected', 'तुम्ही काय गोळा केले ते पहा', 'देखें आपने क्या इकट्ठा किया'),
    l3('Compare market and buyer prices', 'बाजार आणि खरेदीदारांचे भाव तपासा', 'मंडी और खरीदार के भाव देखें'),
    l3('Store it, send it or sell it', 'साठवा, पाठवा किंवा विका', 'रखें, भेजें या बेचें'),
  ],
  '/aggregator': [
    l3('Put crops of one kind in a load', 'एकाच प्रकारची पिके एका भारात घाला', 'एक तरह की फसलें एक लोड में डालें'),
    l3('Send the load to a buyer', 'तो भार खरेदीदाराला द्या', 'लोड खरीदार को भेजें'),
    l3('Work out each share and pay farmers', 'प्रत्येकाचा वाटा काढा आणि पैसे द्या', 'हर हिस्सा निकालें और भुगतान करें'),
  ],
  '/store/details': [
    l3('Check your free space', 'तुमची रिकामी जागा पहा', 'अपनी खाली जगह देखें'),
    l3('Watch the temperature of each room', 'प्रत्येक खोलीचे तापमान पहा', 'हर कमरे का तापमान देखें'),
    l3('Set your price for each crop and save', 'प्रत्येक पिकाचा दर टाका आणि जतन करा', 'हर फसल का दाम भरें और सहेजें'),
  ],
  '/transport/trips': [
    l3('Press Add a trip', 'नवीन फेरी जोडा दाबा', 'यात्रा जोड़ें दबाएँ'),
    l3('Say from, to, time and free space', 'कुठून, कुठे, वेळ आणि रिकामी जागा सांगा', 'कहाँ से, कहाँ तक, समय और खाली जगह बताएँ'),
    l3('Farmers book the empty space', 'शेतकरी रिकामी जागा बुक करतात', 'किसान खाली जगह बुक करते हैं'),
  ],
  '/transport': [
    l3('Add your trucks and drivers', 'तुमचे ट्रक आणि चालक जोडा', 'अपने ट्रक और ड्राइवर जोड़ें'),
    l3('Pick a truck and a market', 'ट्रक आणि बाजार निवडा', 'ट्रक और मंडी चुनें'),
    l3('Plan the load, then start the trip', 'भार ठरवा, मग फेरी सुरू करा', 'लोड की योजना बनाएँ, फिर यात्रा शुरू करें'),
  ],
  '/twin': [
    l3('Choose a crop or a place', 'पीक किंवा ठिकाण निवडा', 'फसल या जगह चुनें'),
    l3('Tap anything on the map to see more', 'अधिक पाहण्यासाठी नकाशावर दाबा', 'और देखने के लिए नक्शे पर दबाएँ'),
    l3('Red means it needs help now', 'लाल म्हणजे आत्ता मदत हवी', 'लाल मतलब अभी मदद चाहिए'),
  ],
  '/analytics': [
    l3('Choose the days and the crop', 'दिवस आणि पीक निवडा', 'दिन और फसल चुनें'),
    l3('Read the totals at the top', 'वरची बेरीज वाचा', 'ऊपर का जोड़ पढ़ें'),
    l3('See the chart for each crop', 'प्रत्येक पिकाचा तक्ता पहा', 'हर फसल का चार्ट देखें'),
  ],
  '/impact': [
    l3('See the extra money and food saved', 'जास्तीचे पैसे आणि वाचलेले अन्न पहा', 'ज़्यादा पैसा और बचा अनाज देखें'),
    l3('Compare it with the usual way', 'नेहमीच्या पद्धतीशी तुलना करा', 'आम तरीके से तुलना करें'),
    l3('Press Verify for the proof of any crop', 'कोणत्याही पिकाच्या पुराव्यासाठी तपासा दाबा', 'किसी भी फसल के सबूत के लिए जाँचें दबाएँ'),
  ],
};

export function guideFor(pathname: string): Guide | null {
  if (PAGE_GUIDES[pathname]) return PAGE_GUIDES[pathname];
  const parent = ['/passport', '/intelligence'].find((p) => pathname.startsWith(`${p}/`));
  return parent ? PAGE_GUIDES[parent] : null;
}
