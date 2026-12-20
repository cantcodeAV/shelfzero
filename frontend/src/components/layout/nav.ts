import type { ProductRole } from '../../types/shelfzero';
import { l3, type L3 } from '../../lib/words';
import type { IconName } from '../ui/Icon';

export interface NavItem {
  to: string;
  icon: IconName;
  label: L3;
  /** Short name for the bottom bar on phones. */
  short?: L3;
  /** What it does for this person, in one line. */
  about: L3;
}

export type ToolGroup = 'earn' | 'protect' | 'plan' | 'records';

/** More tools, sorted by what the person wants, not by how the app is built. */
export const TOOL_GROUPS: { id: ToolGroup; label: L3; hint: L3; icon: IconName }[] = [
  {
    id: 'earn',
    label: l3('Earn more', 'जास्त कमवा', 'ज़्यादा कमाएँ'),
    hint: l3('Better prices and lower truck cost', 'चांगला भाव आणि कमी भाडे', 'बेहतर भाव और कम भाड़ा'),
    icon: 'rupee',
  },
  {
    id: 'protect',
    label: l3('Protect crops', 'पीक वाचवा', 'फसल बचाएँ'),
    hint: l3('Act before heat, rain or delay spoils them', 'उष्णता, पाऊस किंवा उशिराने खराब होण्याआधी', 'गर्मी, बारिश या देरी से खराब होने से पहले'),
    icon: 'shield',
  },
  {
    id: 'plan',
    label: l3('Plan ahead', 'पुढचे ठरवा', 'आगे की योजना'),
    hint: l3('Ask, try and see before you decide', 'ठरवण्याआधी विचारा आणि तपासा', 'तय करने से पहले पूछें और जाँचें'),
    icon: 'sliders',
  },
  {
    id: 'records',
    label: l3('Messages and records', 'संदेश आणि नोंदी', 'संदेश और रिकॉर्ड'),
    hint: l3('What happened, with proof', 'काय घडले, पुराव्यासह', 'क्या हुआ, सबूत के साथ'),
    icon: 'receipt',
  },
];

const GROUP_OF: Record<string, ToolGroup> = {
  '/together': 'earn',
  '/collectives': 'earn',
  '/matching': 'earn',
  '/transport': 'earn',
  '/rescue': 'protect',
  '/intelligence': 'protect',
  '/weather': 'protect',
  '/simulator': 'plan',
  '/advisor': 'plan',
  '/twin': 'plan',
  '/notifications': 'records',
  '/analytics': 'records',
  '/passport': 'records',
  '/impact': 'records',
};

export const toolsByGroup = (more: NavItem[]) =>
  TOOL_GROUPS.map((g) => ({ ...g, items: more.filter((i) => (GROUP_OF[i.to] ?? 'records') === g.id) })).filter((g) => g.items.length > 0);

const HOME: NavItem = {
  to: '/farmer',
  icon: 'home',
  label: l3('Home', 'मुख्य पान', 'होम'),
  short: l3('Home', 'मुख्य', 'होम'),
  about: l3('Your crops, your money and what to do next', 'तुमची पिके, पैसे आणि पुढे काय करायचे', 'आपकी फसलें, पैसा और आगे क्या करना है'),
};

const FARMER_MAIN: NavItem[] = [
  HOME,
  {
    to: '/decisions',
    icon: 'store',
    label: l3('Sell my crop', 'पीक विका', 'फसल बेचें'),
    short: l3('Sell', 'विका', 'बेचें'),
    about: l3('See who pays most after the truck cost', 'ट्रक भाडे वजा करून जास्त पैसे कोण देतो ते पहा', 'ट्रक भाड़ा घटाकर सबसे ज़्यादा कौन देता है देखें'),
  },
  {
    to: '/storage',
    icon: 'warehouse',
    label: l3('Store my crop', 'पीक साठवा', 'फसल रखें'),
    short: l3('Store', 'साठवा', 'रखें'),
    about: l3('Book a cool room near you', 'जवळच्या थंड खोलीत जागा घ्या', 'पास के ठंडे कमरे में जगह लें'),
  },
  {
    to: '/dispatch',
    icon: 'truck',
    label: l3('Book a truck', 'ट्रक बुक करा', 'ट्रक बुक करें'),
    short: l3('Truck', 'ट्रक', 'ट्रक'),
    about: l3('Share a truck and pay less', 'ट्रक वाटून घ्या आणि कमी भाडे द्या', 'ट्रक साझा करें और कम भाड़ा दें'),
  },
  {
    to: '/passport',
    icon: 'wallet',
    label: l3('My money and records', 'माझे पैसे आणि नोंदी', 'मेरा पैसा और रिकॉर्ड'),
    short: l3('Money', 'पैसे', 'पैसा'),
    about: l3('What you were paid, and a QR code to show buyers', 'किती पैसे मिळाले आणि खरेदीदाराला दाखवायचा QR', 'कितना पैसा मिला और खरीदार को दिखाने का QR'),
  },
];

const FARMER_MORE: NavItem[] = [
  {
    to: '/together',
    icon: 'scale',
    label: l3('Sell together', 'एकत्र विक्री', 'मिलकर बिक्री'),
    about: l3('Plan with nearby farmers so the price does not fall', 'भाव पडू नये म्हणून शेजाऱ्यांसोबत ठरवा', 'भाव न गिरे, इसलिए पास के किसानों के साथ योजना बनाएँ'),
  },
  {
    to: '/collectives',
    icon: 'users',
    label: l3('Farmer groups', 'शेतकरी गट', 'किसान समूह'),
    about: l3('Fill one truck with your neighbours', 'शेजाऱ्यांसोबत एकच ट्रक भरा', 'पड़ोसियों के साथ एक ट्रक भरें'),
  },
  {
    to: '/matching',
    icon: 'store',
    label: l3('Find buyers', 'खरेदीदार शोधा', 'खरीदार खोजें'),
    about: l3('Who wants your crop, and at what price', 'तुमचे पीक कोणाला हवे आणि कोणत्या भावाने', 'आपकी फसल किसे चाहिए और किस भाव पर'),
  },
  {
    to: '/rescue',
    icon: 'heart',
    label: l3('Quick sale', 'लवकर विक्री', 'जल्दी बिक्री'),
    about: l3(
      'A fast buyer, factory or food bank before a crop spoils',
      'पीक खराब होण्याआधी जवळचा खरेदीदार, कारखाना किंवा अन्न बँक',
      'फसल खराब होने से पहले पास का खरीदार, फ़ैक्ट्री या फ़ूड बैंक',
    ),
  },
  {
    to: '/intelligence',
    icon: 'sprout',
    label: l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'),
    about: l3('How long it stays fresh and what it needs', 'किती वेळ ताजे राहील आणि काय हवे', 'कितनी देर ताज़ी रहेगी और क्या चाहिए'),
  },
  {
    to: '/weather',
    icon: 'cloud',
    label: l3('Weather', 'हवामान', 'मौसम'),
    about: l3('Heat, rain and road trouble ahead', 'पुढील उष्णता, पाऊस आणि रस्त्यांच्या अडचणी', 'आगे की गर्मी, बारिश और सड़क की दिक्कतें'),
  },
  {
    to: '/simulator',
    icon: 'sliders',
    label: l3('What if I wait?', 'थांबलो तर काय?', 'रुकूँ तो क्या होगा?'),
    about: l3('The likely money if you wait or the weather turns', 'थांबल्यास किंवा हवामान बदलल्यास किती पैसे मिळतील', 'रुकने या मौसम बदलने पर कितना पैसा मिलेगा'),
  },
  {
    to: '/advisor',
    icon: 'message',
    label: l3('Ask for advice', 'सल्ला विचारा', 'सलाह पूछें'),
    about: l3('Ask a question in your own words', 'तुमच्या शब्दांत प्रश्न विचारा', 'अपने शब्दों में सवाल पूछें'),
  },
  {
    to: '/notifications',
    icon: 'bell',
    label: l3('Messages and complaints', 'संदेश आणि तक्रारी', 'संदेश और शिकायतें'),
    about: l3('Alerts, complaints and who can see your details', 'सूचना, तक्रारी आणि तुमची माहिती कोण पाहू शकते', 'सूचनाएँ, शिकायतें और आपकी जानकारी कौन देख सकता है'),
  },
];

const REPORTS = (about: L3): NavItem => ({
  to: '/analytics',
  icon: 'chart',
  label: l3('Reports', 'अहवाल', 'रिपोर्ट'),
  about,
});
const LIVE_MAP: NavItem = {
  to: '/twin',
  icon: 'pin',
  label: l3('Live map', 'थेट नकाशा', 'लाइव नक्शा'),
  about: l3('Crops, trucks and stores on one map', 'पिके, ट्रक आणि गोदामे एका नकाशावर', 'फसलें, ट्रक और गोदाम एक नक्शे पर'),
};
const WEATHER: NavItem = {
  to: '/weather',
  icon: 'cloud',
  label: l3('Weather', 'हवामान', 'मौसम'),
  about: l3('Heat, rain and road trouble ahead', 'पुढील उष्णता, पाऊस आणि रस्त्यांच्या अडचणी', 'आगे की गर्मी, बारिश और सड़क की दिक्कतें'),
};
const ALERTS: NavItem = {
  to: '/notifications',
  icon: 'bell',
  label: l3('Messages', 'संदेश', 'संदेश'),
  about: l3('Alerts, complaints and past records', 'सूचना, तक्रारी आणि जुन्या नोंदी', 'सूचना, शिकायतें और पुराने रिकॉर्ड'),
};
const HEALTH: NavItem = {
  to: '/intelligence',
  icon: 'sprout',
  label: l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'),
  about: l3('How fresh each crop is and what it needs', 'प्रत्येक पीक किती ताजे आहे आणि काय हवे', 'हर फसल कितनी ताज़ा है और क्या चाहिए'),
};
const WHAT_IF: NavItem = {
  to: '/simulator',
  icon: 'sliders',
  label: l3('What if?', 'असे झाले तर?', 'अगर ऐसा हो तो?'),
  about: l3('Try a delay, heat or breakdown before it happens', 'उशीर, उष्णता किंवा बिघाड आधीच तपासा', 'देरी, गर्मी या खराबी को पहले ही जाँचें'),
};
const ADVICE: NavItem = {
  to: '/advisor',
  icon: 'message',
  label: l3('Ask for advice', 'सल्ला विचारा', 'सलाह पूछें'),
  about: l3('Ask a question in your own words', 'तुमच्या शब्दांत प्रश्न विचारा', 'अपने शब्दों में सवाल पूछें'),
};
const TOGETHER: NavItem = {
  to: '/together',
  icon: 'scale',
  label: l3('Sell together', 'एकत्र विक्री', 'मिलकर बिक्री'),
  about: l3('One fair price round for many farmers', 'अनेक शेतकऱ्यांसाठी एकच योग्य भाव', 'कई किसानों के लिए एक सही भाव'),
};
const FIND_BUYERS: NavItem = {
  to: '/matching',
  icon: 'store',
  label: l3('Find buyers', 'खरेदीदार शोधा', 'खरीदार खोजें'),
  about: l3('Who wants which crop, and at what price', 'कोणाला कोणते पीक हवे आणि कोणत्या भावाने', 'किसे कौन सी फसल चाहिए और किस भाव पर'),
};
const GROUPS: NavItem = {
  to: '/collectives',
  icon: 'users',
  label: l3('Farmer groups', 'शेतकरी गट', 'किसान समूह'),
  about: l3('Join small loads into one truck', 'छोटे भार एका ट्रकमध्ये एकत्र करा', 'छोटे लोड एक ट्रक में मिलाएँ'),
};
const SAVE_CROP: NavItem = {
  to: '/rescue',
  icon: 'heart',
  label: l3('Save a crop', 'पीक वाचवा', 'फसल बचाएँ'),
  about: l3('Suggest a quick buyer before a crop spoils', 'पीक खराब होण्याआधी लवकर खरेदीदार सुचवा', 'फसल खराब होने से पहले जल्दी खरीदार सुझाएँ'),
};

export interface RoleNav {
  home: string;
  title: L3;
  main: NavItem[];
  more: NavItem[];
}

export const ROLE_NAV: Record<ProductRole, RoleNav> = {
  farmer: {
    home: '/farmer',
    title: l3('Farmer', 'शेतकरी', 'किसान'),
    main: FARMER_MAIN,
    more: FARMER_MORE,
  },
  aggregator: {
    home: '/agg/listings',
    title: l3('Farmer company (FPO)', 'शेतकरी उत्पादक कंपनी (FPO)', 'किसान उत्पादक कंपनी (FPO)'),
    main: [
      {
        to: '/agg/listings',
        icon: 'home',
        label: l3('Crops offered to you', 'तुम्हाला आलेली पिके', 'आपको मिली फसलें'),
        short: l3('Offers', 'ऑफर', 'ऑफ़र'),
        about: l3('Say yes or no to farmers, then collect', 'शेतकऱ्यांना होय किंवा नाही सांगा, मग माल घ्या', 'किसानों को हाँ या ना कहें, फिर माल लें'),
      },
      {
        to: '/agg/stock',
        icon: 'box',
        label: l3('My stock', 'माझा साठा', 'मेरा स्टॉक'),
        short: l3('Stock', 'साठा', 'स्टॉक'),
        about: l3('What you have collected and where it is', 'तुम्ही काय गोळा केले आणि ते कुठे आहे', 'आपने क्या इकट्ठा किया और वह कहाँ है'),
      },
      {
        to: '/aggregator',
        icon: 'wallet',
        label: l3('Loads and payments', 'भार आणि पेमेंट', 'लोड और भुगतान'),
        short: l3('Loads', 'भार', 'लोड'),
        about: l3('Make a load, sell it, then pay each farmer', 'भार बनवा, विका, मग प्रत्येक शेतकऱ्याला पैसे द्या', 'लोड बनाएँ, बेचें, फिर हर किसान को भुगतान करें'),
      },
    ],
    more: [
      TOGETHER,
      FIND_BUYERS,
      GROUPS,
      SAVE_CROP,
      HEALTH,
      WEATHER,
      ADVICE,
      ALERTS,
      REPORTS(l3('How your collection centre is doing', 'तुमचे संकलन केंद्र कसे चालले आहे', 'आपका संग्रह केंद्र कैसा चल रहा है')),
      LIVE_MAP,
    ],
  },
  buyer: {
    home: '/buyer',
    title: l3('Buyer', 'खरेदीदार', 'खरीदार'),
    main: [
      {
        to: '/buyer',
        icon: 'home',
        label: l3('Buy and receive', 'खरेदी आणि पावती', 'खरीद और रसीद'),
        short: l3('Buy', 'खरेदी', 'खरीद'),
        about: l3('Say what you need, make offers, confirm deliveries', 'काय हवे ते सांगा, ऑफर द्या, माल मिळाल्याचे कळवा', 'क्या चाहिए बताएँ, ऑफ़र दें, माल मिलने की पुष्टि करें'),
      },
      {
        ...FIND_BUYERS,
        label: l3('Find crops', 'पिके शोधा', 'फसलें खोजें'),
        short: l3('Find', 'शोधा', 'खोजें'),
        about: l3('Crops that match what you need', 'तुमच्या गरजेला जुळणारी पिके', 'आपकी ज़रूरत से मेल खाती फसलें'),
      },
      {
        ...SAVE_CROP,
        label: l3('Quick-sale crops', 'लवकर विक्रीची पिके', 'जल्दी बिक्री की फसलें'),
        short: l3('Quick sale', 'लवकर विक्री', 'जल्दी बिक्री'),
        about: l3('Good crops that must move soon, at a lower price', 'लवकर विकायची चांगली पिके, कमी भावात', 'जल्दी बिकने वाली अच्छी फसलें, कम भाव पर'),
      },
    ],
    more: [
      ALERTS,
      REPORTS(l3('What you bought and what it cost', 'तुम्ही काय घेतले आणि किती खर्च झाला', 'आपने क्या खरीदा और कितना खर्च हुआ')),
      LIVE_MAP,
    ],
  },
  storage: {
    home: '/store/bookings',
    title: l3('Storage owner', 'गोदाम मालक', 'गोदाम मालिक'),
    main: [
      {
        to: '/store/bookings',
        icon: 'home',
        label: l3('Bookings', 'बुकिंग', 'बुकिंग'),
        about: l3('Who wants to store, who arrives, who leaves', 'कोणाला साठवायचे आहे, कोण येते, कोण नेते', 'कौन रखना चाहता है, कौन आ रहा है, कौन ले जा रहा है'),
      },
      {
        to: '/store/details',
        icon: 'warehouse',
        label: l3('My rooms', 'माझ्या खोल्या', 'मेरे कमरे'),
        short: l3('Rooms', 'खोल्या', 'कमरे'),
        about: l3('Free space, temperature and your prices', 'रिकामी जागा, तापमान आणि तुमचे दर', 'खाली जगह, तापमान और आपके दाम'),
      },
    ],
    more: [
      HEALTH,
      WEATHER,
      WHAT_IF,
      ALERTS,
      REPORTS(l3('How full your rooms are over time', 'तुमच्या खोल्या किती भरतात', 'आपके कमरे कितने भरते हैं')),
      LIVE_MAP,
    ],
  },
  transport: {
    home: '/transport/bookings',
    title: l3('Transporter', 'वाहतूकदार', 'ट्रांसपोर्टर'),
    main: [
      {
        to: '/transport/bookings',
        icon: 'home',
        label: l3('Pickups and deliveries', 'माल उचलणे आणि पोहोचवणे', 'माल उठाना और पहुँचाना'),
        short: l3('Jobs', 'कामे', 'काम'),
        about: l3('What to pick up today and where to take it', 'आज काय उचलायचे आणि कुठे न्यायचे', 'आज क्या उठाना है और कहाँ ले जाना है'),
      },
      {
        to: '/transport/trips',
        icon: 'truck',
        label: l3('My trips', 'माझ्या फेऱ्या', 'मेरी यात्राएँ'),
        short: l3('Trips', 'फेऱ्या', 'यात्राएँ'),
        about: l3('Add a trip and fill the empty space', 'फेरी जोडा आणि रिकामी जागा भरा', 'यात्रा जोड़ें और खाली जगह भरें'),
      },
    ],
    more: [
      {
        to: '/transport',
        icon: 'box',
        label: l3('Trucks and loads', 'ट्रक आणि भार', 'ट्रक और लोड'),
        about: l3('Add trucks and drivers, and plan a full load', 'ट्रक आणि चालक जोडा आणि पूर्ण भार ठरवा', 'ट्रक और ड्राइवर जोड़ें और पूरा लोड बनाएँ'),
      },
      { ...GROUPS, label: l3('Group pickups', 'गटाचा माल', 'समूह का माल') },
      WEATHER,
      WHAT_IF,
      ALERTS,
      LIVE_MAP,
    ],
  },
  operator: {
    home: '/command',
    title: l3('Network team', 'नेटवर्क टीम', 'नेटवर्क टीम'),
    main: [
      {
        to: '/command',
        icon: 'home',
        label: l3('Control room', 'नियंत्रण कक्ष', 'नियंत्रण कक्ष'),
        short: l3('Control', 'नियंत्रण', 'नियंत्रण'),
        about: l3('Crops that need help right now', 'आत्ता मदत हवी असलेली पिके', 'जिन फसलों को अभी मदद चाहिए'),
      },
      { ...SAVE_CROP, label: l3('Save crops', 'पिके वाचवा', 'फसलें बचाएँ'), short: l3('Save', 'वाचवा', 'बचाएँ') },
      { ...TOGETHER, short: l3('Together', 'एकत्र', 'मिलकर') },
      { ...LIVE_MAP, short: l3('Map', 'नकाशा', 'नक्शा') },
    ],
    more: [
      HEALTH,
      FIND_BUYERS,
      GROUPS,
      WEATHER,
      WHAT_IF,
      ADVICE,
      ALERTS,
      REPORTS(l3('How the whole network is doing', 'संपूर्ण नेटवर्क कसे चालले आहे', 'पूरा नेटवर्क कैसा चल रहा है')),
      {
        to: '/passport',
        icon: 'qr',
        label: l3('Crop records', 'पिकांच्या नोंदी', 'फसल रिकॉर्ड'),
        about: l3('The full story of any crop, with its QR code', 'कोणत्याही पिकाची पूर्ण नोंद, QR कोडसह', 'किसी भी फसल का पूरा रिकॉर्ड, QR कोड के साथ'),
      },
      {
        to: '/impact',
        icon: 'shield',
        label: l3('Food and money saved', 'वाचवलेले अन्न आणि पैसे', 'बचाया गया अनाज और पैसा'),
        about: l3('What the network has saved so far', 'नेटवर्कने आतापर्यंत काय वाचवले', 'नेटवर्क ने अब तक क्या बचाया'),
      },
    ],
  },
};

export const SERVICES_ITEM: NavItem = {
  to: '/services',
  icon: 'grid',
  label: l3('More tools', 'इतर साधने', 'और टूल'),
  short: l3('More', 'अधिक', 'और'),
  about: l3('Everything ShelfZero can do for you', 'ShelfZero तुमच्यासाठी काय करू शकते', 'ShelfZero आपके लिए क्या कर सकता है'),
};

/** The menu entry for an address, so a page always carries the same name as its button. */
export function navItemFor(pathname: string, role: ProductRole): NavItem | null {
  const find = (r: ProductRole) => {
    const all = [...ROLE_NAV[r].main, ...ROLE_NAV[r].more];
    return all.find((i) => i.to === pathname) ?? all.find((i) => pathname.startsWith(`${i.to}/`)) ?? null;
  };
  // A page that is not in this person's menu keeps the name it has for the people who use it.
  return find(role) ?? (Object.keys(ROLE_NAV) as ProductRole[]).map(find).find(Boolean) ?? null;
}

/** Plain name of any page, used for links that come from the server. */
export function pageName(route: string, role: ProductRole): L3 | null {
  const path = route.split('?')[0];
  const nav = ROLE_NAV[role];
  return [...nav.main, ...nav.more].find((i) => path === i.to || path.startsWith(`${i.to}/`))?.label ?? null;
}
