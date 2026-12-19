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

const HOME: NavItem = {
  to: '/farmer',
  icon: 'home',
  label: l3('Home', 'मुख्य पान', 'होम'),
  about: l3('Your crops and what to do next', 'तुमची पिके आणि पुढे काय करायचे', 'आपकी फसलें और आगे क्या करना है'),
};

const FARMER_MAIN: NavItem[] = [
  HOME,
  {
    to: '/decisions',
    icon: 'store',
    label: l3('Sell my crop', 'पीक विका', 'फसल बेचें'),
    short: l3('Sell', 'विका', 'बेचें'),
    about: l3('See who pays you the most', 'कोण जास्त पैसे देतो ते पहा', 'देखें कौन सबसे ज़्यादा पैसे देता है'),
  },
  {
    to: '/storage',
    icon: 'warehouse',
    label: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
    about: l3('Keep the crop fresh until the price is good', 'चांगला भाव येईपर्यंत पीक ताजे ठेवा', 'अच्छा भाव आने तक फसल ताज़ा रखें'),
  },
  {
    to: '/dispatch',
    icon: 'truck',
    label: l3('Book a truck', 'ट्रक ठरवा', 'ट्रक बुक करें'),
    about: l3('Share a truck and pay less', 'ट्रक वाटून घ्या, भाडे कमी द्या', 'ट्रक साझा करें, कम भाड़ा दें'),
  },
  {
    to: '/passport',
    icon: 'wallet',
    label: l3('Money and records', 'पैसे आणि नोंदी', 'पैसे और रिकॉर्ड'),
    short: l3('Money', 'पैसे', 'पैसे'),
    about: l3('What you were paid and what is still due', 'किती पैसे मिळाले आणि किती बाकी आहेत', 'कितना मिला और कितना बाकी है'),
  },
];

const FARMER_MORE: NavItem[] = [
  {
    to: '/together',
    icon: 'scale',
    label: l3('Sell together', 'एकत्र विका', 'मिलकर बेचें'),
    about: l3('Join other farmers and get one fair price', 'इतर शेतकऱ्यांसोबत एकच योग्य भाव मिळवा', 'दूसरे किसानों के साथ एक सही भाव पाएँ'),
  },
  {
    to: '/collectives',
    icon: 'users',
    label: l3('Farmer groups', 'शेतकरी गट', 'किसान समूह'),
    about: l3('Fill one truck with your neighbours', 'शेजाऱ्यांसोबत एक ट्रक भरा', 'पड़ोसियों के साथ एक ट्रक भरें'),
  },
  {
    to: '/rescue',
    icon: 'heart',
    label: l3('Save a crop quickly', 'पीक लवकर वाचवा', 'फसल जल्दी बचाएँ'),
    about: l3(
      'Crop about to spoil? Find a nearby buyer, factory or food bank',
      'पीक खराब होत आहे? जवळचा खरेदीदार, कारखाना किंवा अन्न बँक शोधा',
      'फसल खराब हो रही है? पास का खरीदार, फैक्ट्री या फूड बैंक खोजें',
    ),
  },
  {
    to: '/intelligence',
    icon: 'sprout',
    label: l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'),
    about: l3('How fresh it is and how to keep it fresh', 'पीक किती ताजे आहे आणि ते कसे टिकवावे', 'फसल कितनी ताज़ा है और कैसे बचाएँ'),
  },
  {
    to: '/weather',
    icon: 'cloud',
    label: l3('Weather', 'हवामान', 'मौसम'),
    about: l3('Heat and rain that can harm your crop', 'पिकाला त्रास देणारी उष्णता आणि पाऊस', 'फसल को नुकसान पहुँचाने वाली गर्मी और बारिश'),
  },
  {
    to: '/advisor',
    icon: 'message',
    label: l3('Ask for advice', 'सल्ला विचारा', 'सलाह पूछें'),
    about: l3('Ask any question about your crop', 'तुमच्या पिकाबद्दल काहीही विचारा', 'अपनी फसल के बारे में कुछ भी पूछें'),
  },
  {
    to: '/simulator',
    icon: 'sliders',
    label: l3('What if I wait?', 'थांबलो तर काय?', 'रुकूँ तो क्या होगा?'),
    about: l3('See what a delay or heat does to your money', 'उशीर किंवा उष्णतेचा पैशांवर परिणाम पहा', 'देखें देरी या गर्मी से पैसों पर क्या असर होगा'),
  },
  {
    to: '/notifications',
    icon: 'bell',
    label: l3('Messages', 'संदेश', 'संदेश'),
    about: l3('Alerts, complaints and your privacy', 'सूचना, तक्रारी आणि तुमची गोपनीयता', 'सूचना, शिकायतें और आपकी निजता'),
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
  label: l3('What if', 'असे झाले तर', 'अगर ऐसा हो'),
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
    more: [{ ...GROUPS, label: l3('Group pickups', 'गटाचा माल', 'समूह का माल') }, WEATHER, WHAT_IF, ALERTS, LIVE_MAP],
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
  label: l3('All services', 'सर्व सेवा', 'सभी सेवाएँ'),
  short: l3('More', 'अधिक', 'और'),
  about: l3('Everything ShelfZero can do for you', 'ShelfZero तुमच्यासाठी काय करू शकते', 'ShelfZero आपके लिए क्या कर सकता है'),
};

/** Plain name of any page, used for links that come from the server. */
export function pageName(route: string, role: ProductRole): L3 | null {
  const path = route.split('?')[0];
  const nav = ROLE_NAV[role];
  return [...nav.main, ...nav.more].find((i) => path === i.to || path.startsWith(`${i.to}/`))?.label ?? null;
}
