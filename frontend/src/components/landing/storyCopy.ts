import type { FarmerLanguage } from '../../types/shelfzero';

type L = Record<FarmerLanguage, string>;

/**
 * Copy for the 3D story: one day with Ganesh, a tomato grower, and Pip, a tomato.
 * The day, its clock and Pip's freshness dial are an illustration; prices come from the API.
 */
export const STORY = {
  clock: {
    label: { en: 'Pip’s freshness', mr: 'पिपचा ताजेपणा', hi: 'पिप की ताज़गी' } as L,
    note: { en: 'Story illustration, not live data', mr: 'कथेसाठीचे चित्रण, थेट माहिती नाही', hi: 'कहानी का चित्रण, लाइव डेटा नहीं' } as L,
  },
  harvest: {
    title: {
      en: 'The clock starts when the tomato leaves the vine.',
      mr: 'टोमॅटो वेलीवरून निघताच घड्याळ सुरू होते.',
      hi: 'टमाटर बेल से टूटते ही घड़ी चलने लगती है.',
    } as L,
    body: {
      en: 'Ganesh picked 600 kg this morning. From now on, heat, humidity and hours decide what it is worth. ShelfZero turns the weather and the crop’s biology into one freshness estimate for every batch.',
      mr: 'गणेशने आज सकाळी ६०० किलो टोमॅटो तोडले. आता ऊन, आर्द्रता आणि वेळ त्यांची किंमत ठरवतात. ShelfZero हवामान आणि पिकाच्या स्वभावावरून प्रत्येक बॅचच्या ताजेपणाचा अंदाज देते.',
      hi: 'गणेश ने आज सुबह 600 किलो टमाटर तोड़े। अब गर्मी, नमी और समय उनकी कीमत तय करेंगे। ShelfZero मौसम और फसल के स्वभाव से हर बैच की ताज़गी का अनुमान देता है।',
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
      en: 'ShelfZero reads the crop, the weather and the market, then suggests a move. Ganesh always makes the final call.',
      mr: 'ShelfZero पीक, हवामान आणि बाजार तपासून पर्याय सुचवते. अंतिम निर्णय नेहमी गणेशचाच.',
      hi: 'ShelfZero फसल, मौसम और बाज़ार देखकर सुझाव देता है। आख़िरी फैसला हमेशा गणेश का होता है।',
    } as L,
    options: [
      {
        name: { en: 'Sell', mr: 'विका', hi: 'बेचें' } as L,
        desc: {
          en: 'Compare buyers and mandis on what is left after freight and fees.',
          mr: 'वाहतूक व शुल्क वजा करून खरेदीदार आणि बाजार समित्यांची तुलना करा.',
          hi: 'भाड़ा और शुल्क घटाकर खरीदारों और मंडियों की तुलना करें।',
        } as L,
      },
      {
        name: { en: 'Store', mr: 'साठवा', hi: 'रखें' } as L,
        desc: {
          en: 'Find a cooling hub with free space at the right temperature.',
          mr: 'योग्य तापमान आणि मोकळी जागा असलेले शीतगृह शोधा.',
          hi: 'सही तापमान और खाली जगह वाला कोल्ड हब खोजें।',
        } as L,
      },
      {
        name: { en: 'Move', mr: 'पाठवा', hi: 'भेजें' } as L,
        desc: {
          en: 'Share a refrigerated truck that is already going your way.',
          mr: 'तुमच्याच मार्गावर जाणाऱ्या रीफर ट्रकमध्ये जागा घ्या.',
          hi: 'आपके ही रास्ते जा रहे रीफर ट्रक में जगह साझा करें।',
        } as L,
      },
    ],
    fresh: { en: 'Freshness estimate', mr: 'ताजेपणाचा अंदाज', hi: 'ताज़गी का अनुमान' } as L,
  },
  pool: {
    solo: { en: 'Truck to yourself', mr: 'एकट्यासाठी ट्रक', hi: 'अकेले का ट्रक' } as L,
    shared: { en: 'Shared truck', mr: 'सामायिक ट्रक', hi: 'साझा ट्रक' } as L,
    note: { en: 'Demo freight rates per quintal. Real freight varies.', mr: 'प्रति क्विंटल डेमो वाहतूक दर. प्रत्यक्ष दर वेगळे असू शकतात.', hi: 'प्रति क्विंटल डेमो भाड़ा दर। असली भाड़ा अलग हो सकता है।' } as L,
  },
  rescue: {
    title: { en: 'The cooling fails. The harvest doesn’t have to.', mr: 'कूलिंग बंद पडले. पीक मात्र वाचू शकते.', hi: 'कूलिंग बंद हुई. फसल फिर भी बच सकती है.' } as L,
    body: {
      en: 'When something breaks on the road, ShelfZero works down four ways to save the load.',
      mr: 'वाटेत बिघाड झाला, तर ShelfZero माल वाचवण्याचे चार मार्ग क्रमाने तपासते.',
      hi: 'रास्ते में कुछ बिगड़े, तो ShelfZero माल बचाने के चार रास्ते एक-एक कर जांचता है।',
    } as L,
    options: [
      { name: { en: 'Another mandi', mr: 'दुसरी बाजार समिती', hi: 'दूसरी मंडी' } as L, desc: { en: 'Reroute to a market it can still reach in time.', mr: 'वेळेत पोहोचता येईल अशा बाजाराकडे वळवा.', hi: 'ऐसी मंडी की ओर मोड़ें जहाँ समय पर पहुँच सके।' } as L },
      { name: { en: 'Sell nearby', mr: 'जवळपास विक्री', hi: 'पास में बिक्री' } as L, desc: { en: 'Offer it to buyers within 30 km.', mr: '३० किमीच्या आतील खरेदीदारांना द्या.', hi: '30 किमी के भीतर के खरीदारों को दें।' } as L },
      { name: { en: 'Processing', mr: 'प्रक्रिया उद्योग', hi: 'प्रोसेसिंग' } as L, desc: { en: 'Turn it into puree or ketchup.', mr: 'प्युरी किंवा केचप बनवा.', hi: 'प्यूरी या केचप बनाएं।' } as L },
      { name: { en: 'Food bank', mr: 'अन्नपेढी', hi: 'फूड बैंक' } as L, desc: { en: 'Feed someone while it is still safe to eat.', mr: 'खाण्यायोग्य असेपर्यंत कुणाची तरी भूक भागवा.', hi: 'खाने लायक रहते किसी का पेट भरें।' } as L },
    ],
  },
  settle: {
    title: { en: 'Weighed, scanned, settled.', mr: 'वजन, स्कॅन आणि हिशोब पूर्ण.', hi: 'तौला, स्कैन किया, हिसाब पूरा.' } as L,
    body: {
      en: 'The buyer confirms the weight and Ganesh sees exactly how his net payout was worked out. Each hand-off stays on the crop’s QR passport, shared with his consent.',
      mr: 'खरेदीदार वजन निश्चित करतो आणि गणेशला निव्वळ रक्कम कशी ठरली ते स्पष्ट दिसते. प्रत्येक टप्प्याची नोंद त्याच्या संमतीने QR पासपोर्टवर राहते.',
      hi: 'खरीदार वज़न की पुष्टि करता है और गणेश साफ़ देखता है कि शुद्ध भुगतान कैसे बना। हर पड़ाव उसकी सहमति से QR पासपोर्ट पर दर्ज रहता है।',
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
