import type { FarmerLanguage } from '../../types/shelfzero';

type L = Record<FarmerLanguage, string>;

/**
 * Copy for the 3D story: one day with Ganesh, a tomato grower, and Pip, a tomato.
 * The day, its clock and Pip's freshness dial are an illustration; prices come from the API.
 */
export const STORY = {
  clock: {
    label: { en: 'Pip’s freshness', mr: 'पिपचा ताजेपणा', hi: 'पिप की ताज़गी' } as L,
    note: { en: 'Just a story, not real numbers', mr: 'ही फक्त कथा आहे, खरे आकडे नाहीत', hi: 'यह सिर्फ़ कहानी है, असली आँकड़े नहीं' } as L,
  },
  harvest: {
    title: {
      en: 'The clock starts when the tomato leaves the vine.',
      mr: 'टोमॅटो वेलीवरून निघताच घड्याळ सुरू होते.',
      hi: 'टमाटर बेल से टूटते ही घड़ी चलने लगती है.',
    } as L,
    body: {
      en: 'Ganesh picked 600 kg this morning. From now on, every hot hour makes it worth less. ShelfZero looks at the weather and tells him how long his tomatoes will stay fresh.',
      mr: 'गणेशने आज सकाळी ६०० किलो टोमॅटो तोडले. आता उन्हातला प्रत्येक तास त्यांची किंमत कमी करतो. ShelfZero हवामान पाहून टोमॅटो किती वेळ ताजे राहतील ते सांगते.',
      hi: 'गणेश ने आज सुबह 600 किलो टमाटर तोड़े। अब गर्मी का हर घंटा उनकी कीमत घटाता है। ShelfZero मौसम देखकर बताता है कि टमाटर कितनी देर ताज़ा रहेंगे।',
    } as L,
  },
  heat: {
    title: { en: 'Same crop. Same day. Two very different prices.', mr: 'तेच पीक. तोच दिवस. भाव मात्र वेगळे.', hi: 'वही फसल. वही दिन. भाव बिल्कुल अलग.' } as L,
    low: { en: 'Low price', mr: 'कमी भाव', hi: 'कम भाव' } as L,
    high: { en: 'High price', mr: 'जास्त भाव', hi: 'ज़्यादा भाव' } as L,
  },
  plan: {
    title: { en: 'One look, one clear next step.', mr: 'एक नजर, एक स्पष्ट पाऊल.', hi: 'एक नज़र, एक साफ़ अगला कदम.' } as L,
    body: {
      en: 'ShelfZero looks at the crop, the weather and the prices, then suggests what to do. Ganesh always decides.',
      mr: 'ShelfZero पीक, हवामान आणि भाव पाहून काय करावे ते सुचवते. निर्णय नेहमी गणेशचाच.',
      hi: 'ShelfZero फसल, मौसम और भाव देखकर सुझाता है कि क्या करें। फ़ैसला हमेशा गणेश का होता है।',
    } as L,
    options: [
      {
        name: { en: 'Sell', mr: 'विका', hi: 'बेचें' } as L,
        desc: {
          en: 'See who pays most after the truck cost.',
          mr: 'ट्रकचे भाडे वजा करून कोण जास्त देतो ते पहा.',
          hi: 'ट्रक का भाड़ा घटाकर कौन ज़्यादा देता है, देखें।',
        } as L,
      },
      {
        name: { en: 'Store', mr: 'साठवा', hi: 'रखें' } as L,
        desc: {
          en: 'Find a cool room nearby with free space.',
          mr: 'जवळची रिकामी थंड खोली शोधा.',
          hi: 'पास का खाली ठंडा कमरा खोजें।',
        } as L,
      },
      {
        name: { en: 'Move', mr: 'पाठवा', hi: 'भेजें' } as L,
        desc: {
          en: 'Share a truck that is already going your way.',
          mr: 'तुमच्याच मार्गावर जाणाऱ्या ट्रकमध्ये जागा घ्या.',
          hi: 'आपके ही रास्ते जा रहे ट्रक में जगह लें।',
        } as L,
      },
    ],
    fresh: { en: 'Stays fresh, about', mr: 'अंदाजे किती ताजे', hi: 'अंदाज़न कितना ताज़ा' } as L,
  },
  pool: {
    solo: { en: 'Truck to yourself', mr: 'एकट्यासाठी ट्रक', hi: 'अकेले का ट्रक' } as L,
    shared: { en: 'Shared truck', mr: 'सामायिक ट्रक', hi: 'साझा ट्रक' } as L,
    note: { en: 'Sample truck rates for one quintal. Real rates may be different.', mr: 'एका क्विंटलसाठी नमुना ट्रक भाडे. खरे भाडे वेगळे असू शकते.', hi: 'एक क्विंटल का नमूना ट्रक भाड़ा। असली भाड़ा अलग हो सकता है।' } as L,
  },
  rescue: {
    title: { en: 'The cooling fails. The harvest doesn’t have to.', mr: 'कूलिंग बंद पडले. पीक मात्र वाचू शकते.', hi: 'कूलिंग बंद हुई. फसल फिर भी बच सकती है.' } as L,
    body: {
      en: 'When something breaks on the road, ShelfZero looks for four ways to save the crop.',
      mr: 'वाटेत बिघाड झाला, तर ShelfZero पीक वाचवण्याचे चार मार्ग शोधते.',
      hi: 'रास्ते में कुछ बिगड़े, तो ShelfZero फसल बचाने के चार रास्ते ढूँढता है।',
    } as L,
    options: [
      { name: { en: 'Another mandi', mr: 'दुसरी बाजार समिती', hi: 'दूसरी मंडी' } as L, desc: { en: 'Go to a nearer market it can reach in time.', mr: 'वेळेत पोहोचता येईल अशा जवळच्या बाजारात जा.', hi: 'पास की ऐसी मंडी जाएँ जहाँ समय पर पहुँच सके।' } as L },
      { name: { en: 'Sell nearby', mr: 'जवळपास विक्री', hi: 'पास में बिक्री' } as L, desc: { en: 'Offer it to buyers within 30 km.', mr: '३० किमीच्या आतील खरेदीदारांना द्या.', hi: '30 किमी के भीतर के खरीदारों को दें।' } as L },
      { name: { en: 'A factory', mr: 'कारखाना', hi: 'कारखाना' } as L, desc: { en: 'Turn it into puree or ketchup.', mr: 'प्युरी किंवा केचप बनवा.', hi: 'प्यूरी या केचप बनाएं।' } as L },
      { name: { en: 'Food bank', mr: 'अन्नपेढी', hi: 'फूड बैंक' } as L, desc: { en: 'Feed someone while it is still safe to eat.', mr: 'खाण्यायोग्य असेपर्यंत कुणाची तरी भूक भागवा.', hi: 'खाने लायक रहते किसी का पेट भरें।' } as L },
    ],
  },
  settle: {
    title: { en: 'Weighed, checked, paid.', mr: 'वजन झाले, तपासले, पैसे मिळाले.', hi: 'तौला, जाँचा, पैसे मिले.' } as L,
    body: {
      en: 'The buyer checks the weight, and Ganesh sees how every rupee was counted. Each step is saved with the crop’s QR code, and he chooses what others can see.',
      mr: 'खरेदीदार वजन तपासतो आणि प्रत्येक रुपयाचा हिशोब गणेशला दिसतो. प्रत्येक टप्पा पिकाच्या QR कोडसोबत जतन होतो, आणि इतरांना काय दिसावे ते तोच ठरवतो.',
      hi: 'खरीदार वज़न जाँचता है और गणेश को हर रुपये का हिसाब दिखता है। हर कदम फसल के QR कोड के साथ सहेजा जाता है, और दूसरों को क्या दिखे, यह वही तय करता है।',
    } as L,
  },
};

export interface Line {
  beat: number;
  who: 'pip' | 'ganesh';
  /** Part of the scene (0..1 of its pinned scroll) during which the line is on screen. */
  from: number;
  to: number;
  text: L;
}

export const LINES: Line[] = [
  { beat: 0, who: 'pip', from: 0, to: 0.5, text: { en: 'Hi, I’m Pip! Ganesh and I have a long day ahead.', mr: 'नमस्कार, मी पिप! आज गणेश आणि माझा दिवस मोठा आहे.', hi: 'नमस्ते, मैं पिप! आज गणेश और मेरा दिन लंबा है।' } },
  { beat: 0, who: 'ganesh', from: 0.5, to: 1.1, text: { en: 'Scroll along. We leave at sunrise.', mr: 'सोबत चला. सूर्योदयाला निघायचंय.', hi: 'साथ चलिए। सूरज उगते ही निकलेंगे।' } },
  { beat: 1, who: 'ganesh', from: 0.02, to: 0.48, text: { en: 'Six quintals. A good morning’s work.', mr: 'सहा क्विंटल. सकाळ सार्थकी लागली.', hi: 'छह क्विंटल। सुबह की अच्छी मेहनत।' } },
  { beat: 1, who: 'pip', from: 0.5, to: 1.05, text: { en: 'And I’m the good-looking one.', mr: 'आणि सगळ्यात देखणा मीच!', hi: 'और सबसे सुंदर मैं ही हूँ!' } },
  { beat: 2, who: 'pip', from: 0, to: 0.48, text: { en: 'Is it hot, or am I turning into soup?', mr: 'ऊन आहे, की माझं सूप होतंय?', hi: 'गर्मी है, या मेरा सूप बन रहा है?' } },
  { beat: 2, who: 'ganesh', from: 0.5, to: 1.05, text: { en: 'Stuck in traffic. And which market do I even pick?', mr: 'ट्रॅफिकमध्ये अडकलो. आणि बाजार कोणता निवडू?', hi: 'जाम में फंस गए। और मंडी कौन-सी चुनूं?' } },
  { beat: 3, who: 'ganesh', from: 0, to: 0.36, text: { en: 'At last, it’s all on one screen.', mr: 'अखेर, सगळं एकाच स्क्रीनवर.', hi: 'आख़िरकार, सब एक ही स्क्रीन पर।' } },
  { beat: 3, who: 'pip', from: 0.38, to: 0.68, text: { en: 'Pick the cool one. Please.', mr: 'थंडगार पर्याय निवड ना. प्लीज!', hi: 'ठंडा वाला चुनो। प्लीज़!' } },
  { beat: 4, who: 'pip', from: 0.02, to: 0.33, text: { en: 'Ahh. Fourteen degrees. Perfect.', mr: 'आहा! चौदा अंश. एकदम मस्त.', hi: 'आहा! चौदह डिग्री। एकदम सही।' } },
  { beat: 4, who: 'ganesh', from: 0.36, to: 0.64, text: { en: 'Onions like it dry and breezy.', mr: 'कांद्याला कोरडी, खेळती हवा आवडते.', hi: 'प्याज़ को सूखी, खुली हवा पसंद है।' } },
  { beat: 4, who: 'pip', from: 0.69, to: 1.05, text: { en: 'Brrr! Wrong room! This one’s for potatoes!', mr: 'हुडहुडी! चुकीची खोली! ही बटाट्यांची आहे!', hi: 'ब्र्रर! गलत कमरा! यह तो आलू का है!' } },
  { beat: 5, who: 'ganesh', from: 0.02, to: 0.46, text: { en: 'Three farms, one truck.', mr: 'तीन शेतं, एक ट्रक.', hi: 'तीन खेत, एक ट्रक।' } },
  { beat: 5, who: 'pip', from: 0.48, to: 0.95, text: { en: 'Potatoes below, tomatoes on top. Always.', mr: 'बटाटे खाली, टोमॅटो वर. नेहमी!', hi: 'आलू नीचे, टमाटर ऊपर। हमेशा!' } },
  { beat: 6, who: 'pip', from: 0.02, to: 0.4, text: { en: 'Um, Ganesh? The cold just stopped.', mr: 'गणेश? गारवा बंद झाला.', hi: 'अरे गणेश? ठंडक बंद हो गई।' } },
  { beat: 6, who: 'ganesh', from: 0.43, to: 1.05, text: { en: 'Then we take another way.', mr: 'मग दुसरा मार्ग घेऊ.', hi: 'तो दूसरा रास्ता लेंगे।' } },
  { beat: 7, who: 'ganesh', from: 0.02, to: 0.48, text: { en: 'Fair weight, and I can see every rupee.', mr: 'वजन बरोबर, आणि प्रत्येक रुपया स्पष्ट.', hi: 'सही तौल, और हर रुपया साफ़।' } },
  { beat: 7, who: 'pip', from: 0.5, to: 1.05, text: { en: 'Goodbye, family! Make great curry!', mr: 'भावंडांनो, टाटा! मस्त भाजी बना!', hi: 'अलविदा, परिवार! बढ़िया सब्ज़ी बनना!' } },
  { beat: 9, who: 'pip', from: 0, to: 0.5, text: { en: 'Wait. Are we making soup?', mr: 'थांबा. आपण सूप बनवतोय का?', hi: 'रुको। क्या हम सूप बना रहे हैं?' } },
  { beat: 9, who: 'ganesh', from: 0.5, to: 2, text: { en: 'Relax, Pip. You’re family.', mr: 'घाबरू नकोस, पिप. तू घरचाच आहेस.', hi: 'घबराओ मत, पिप। तुम घर के हो।' } },
];

/** Story clock (minutes after midnight) and Pip's freshness at the start of each scene. */
export const DAY = [
  { min: 340, fresh: 100 },
  { min: 400, fresh: 99 },
  { min: 735, fresh: 93 },
  { min: 800, fresh: 78 },
  { min: 870, fresh: 76 },
  { min: 1000, fresh: 75 },
  { min: 1085, fresh: 72 },
  { min: 1145, fresh: 67 },
  { min: 1175, fresh: 66 },
  { min: 1290, fresh: 65 },
];
