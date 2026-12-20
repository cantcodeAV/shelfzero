import type { CropType, FarmerLanguage } from '../../types/shelfzero';

type L = Record<FarmerLanguage, string>;

/** All landing-page copy, in English, Marathi and Hindi. Words wrapped in *stars* are highlighted. */
export const LP = {
  nav: {
    overview: { en: 'Overview', mr: 'आढावा', hi: 'अवलोकन' },
    how: { en: 'How it works', mr: 'हे कसे चालते', hi: 'यह कैसे काम करता है' },
    crops: { en: 'Crops', mr: 'पिके', hi: 'फसलें' },
    roles: { en: 'Who it is for', mr: 'कोणासाठी', hi: 'किसके लिए' },
    rates: { en: 'Prices', mr: 'बाजारभाव', hi: 'मंडी भाव' },
    menu: { en: 'Menu', mr: 'मेनू', hi: 'मेनू' },
    close: { en: 'Close', mr: 'बंद करा', hi: 'बंद करें' },
    signIn: { en: 'Sign in', mr: 'लॉगिन करा', hi: 'साइन इन करें' },
    openWorkspace: { en: 'Open my page', mr: 'माझे पान उघडा', hi: 'मेरा पेज खोलें' },
    language: { en: 'Language', mr: 'भाषा', hi: 'भाषा' },
  },
  hero: {
    eyebrow: { en: 'For farmers of Maharashtra', mr: 'महाराष्ट्रातील शेतकऱ्यांसाठी', hi: 'महाराष्ट्र के किसानों के लिए' },
    line1: { en: 'Protect every harvest.', mr: 'प्रत्येक पीक वाचवा.', hi: 'हर फसल सुरक्षित रखें.' },
    line2: { en: 'Profit at every mile.', mr: 'जास्त नफा मिळवा.', hi: 'हर मील पर लाभ कमाएं.' },
    sub: {
      en: 'See how long your crop stays fresh, who pays most, and where to find a cool room or a truck. From your farm until you are paid.',
      mr: 'पीक किती दिवस ताजे राहील, कोण जास्त पैसे देतो, आणि थंड खोली किंवा ट्रक कुठे मिळेल ते पहा. शेतापासून पैसे मिळेपर्यंत.',
      hi: 'फसल कितने दिन ताज़ा रहेगी, कौन ज़्यादा पैसे देता है, और ठंडा कमरा या ट्रक कहाँ मिलेगा, सब देखें। खेत से पैसे मिलने तक।',
    },
    ctaFarmer: { en: 'I am a farmer', mr: 'मी शेतकरी आहे', hi: 'मैं किसान हूँ' },
    ctaExplore: { en: 'Follow a harvest', mr: 'पिकाचा प्रवास पहा', hi: 'फसल की यात्रा देखें' },
    metaApmcs: { en: 'mandis listed', mr: 'बाजार समित्यांची माहिती', hi: 'मंडियों की जानकारी' },
    metaCold: { en: 'cold storage projects listed', mr: 'शीतगृह प्रकल्पांची माहिती', hi: 'कोल्ड स्टोरेज परियोजनाओं की जानकारी' },
    metaCrops: { en: 'Tomato · Onion · Potato', mr: 'टोमॅटो · कांदा · बटाटा', hi: 'टमाटर · प्याज़ · आलू' },
    scroll: { en: 'Scroll', mr: 'खाली सरका', hi: 'नीचे स्क्रॉल करें' },
  },
  problem: {
    kicker: { en: 'Why it matters', mr: 'हे का महत्त्वाचे', hi: 'यह क्यों ज़रूरी है' },
    sameCrop: { en: 'Same crop.', mr: 'तेच पीक.', hi: 'वही फसल.' },
    sameDay: { en: 'Same day.', mr: 'तोच दिवस.', hi: 'वही दिन.' },
    lowest: { en: 'Lowest price mandi', mr: 'सर्वात कमी भाव', hi: 'सबसे कम भाव' },
    highest: { en: 'Highest price mandi', mr: 'सर्वात जास्त भाव', hi: 'सबसे ज़्यादा भाव' },
    perQ: { en: 'per quintal', mr: 'प्रति क्विंटल', hi: 'प्रति क्विंटल' },
    notLive: { en: 'from an earlier day, not today', mr: 'आधीच्या दिवसाचा भाव, आजचा नाही', hi: 'पहले के दिन का भाव, आज का नहीं' },
    caption: {
      en: 'Tomato prices on {date} in {n} mandis.',
      mr: '{date} रोजी {n} बाजार समित्यांमधील टोमॅटोचे भाव.',
      hi: '{date} को {n} मंडियों में टमाटर के भाव।',
    },
    fallback: {
      en: 'On the same day, the same crop gets very different prices in different mandis.',
      mr: 'एकाच दिवशी एकाच पिकाचे भाव वेगवेगळ्या बाजार समित्यांमध्ये खूप वेगळे असतात.',
      hi: 'एक ही दिन, एक ही फसल के भाव अलग-अलग मंडियों में बहुत अलग होते हैं।',
    },
    closing: {
      en: 'Where and when you sell decides what you earn.',
      mr: 'कुठे आणि केव्हा विकता, यावर तुमची कमाई ठरते.',
      hi: 'कहाँ और कब बेचते हैं, इसी से कमाई तय होती है।',
    },
  },
  crops: {
    kicker: { en: 'The crops we help with', mr: 'आम्ही मदत करतो ती पिके', hi: 'जिन फसलों में हम मदद करते हैं' },
    title: {
      en: 'Three crops. Three ways to keep them fresh.',
      mr: 'तीन पिके. ताजी ठेवण्याच्या तीन पद्धती.',
      hi: 'तीन फसलें. ताज़ा रखने के तीन तरीके.',
    },
    cta: { en: 'See what to do', mr: 'काय करायचे ते पहा', hi: 'क्या करें, देखें' },
    median: { en: 'Middle price', mr: 'मधला भाव', hi: 'बीच का भाव' },
    range: { en: 'Lowest to highest', mr: 'कमी ते जास्त', hi: 'कम से ज़्यादा' },
    items: [
      {
        crop: 'tomato' as CropType,
        name: { en: 'Tomatoes', mr: 'टोमॅटो', hi: 'टमाटर' },
        region: { en: 'Nashik · Pimpalgaon belt', mr: 'नाशिक · पिंपळगाव पट्टा', hi: 'नाशिक · पिंपलगांव क्षेत्र' },
        temp: { en: 'Likes 13–15°C', mr: '१३–१५°C मध्ये चांगला राहतो', hi: '13–15°C में अच्छा रहता है' },
        tip: {
          en: 'Keep it cool, but never in a very cold room. Too much cold spoils tomatoes.',
          mr: 'थंड ठेवा, पण खूप थंड खोलीत नको. जास्त थंडीने टोमॅटो खराब होतो.',
          hi: 'ठंडा रखें, पर बहुत ठंडे कमरे में नहीं। ज़्यादा ठंड से टमाटर ख़राब होता है।',
        },
      },
      {
        crop: 'onion' as CropType,
        name: { en: 'Red onions', mr: 'लाल कांदा', hi: 'लाल प्याज़' },
        region: { en: 'Lasalgaon · Niphad', mr: 'लासलगाव · निफाड', hi: 'लासलगांव · निफाड' },
        temp: { en: 'Likes dry, moving air', mr: 'कोरडी, खेळती हवा हवी', hi: 'सूखी, चलती हवा चाहिए' },
        tip: {
          en: 'Dry air stops onions from sprouting and losing weight.',
          mr: 'कोरड्या हवेत कांद्याला कोंब येत नाहीत आणि वजन घटत नाही.',
          hi: 'सूखी हवा में प्याज़ में अंकुर नहीं आते और वज़न नहीं घटता।',
        },
      },
      {
        crop: 'potato' as CropType,
        name: { en: 'Potatoes', mr: 'बटाटा', hi: 'आलू' },
        region: { en: 'Pune · Khed', mr: 'पुणे · खेड', hi: 'पुणे · खेड' },
        temp: { en: 'Likes 4–10°C', mr: '४–१०°C मध्ये चांगला राहतो', hi: '4–10°C में अच्छा रहता है' },
        tip: {
          en: 'In cold storage, potatoes stay good for weeks.',
          mr: 'शीतगृहात बटाटा अनेक आठवडे चांगला राहतो.',
          hi: 'कोल्ड स्टोरेज में आलू हफ़्तों तक अच्छा रहता है।',
        },
      },
    ],
  },
  together: {
    marquee: {
      en: 'Protect every harvest · Profit at every mile ·',
      mr: 'प्रत्येक पीक वाचवा · जास्त नफा मिळवा ·',
      hi: 'हर फसल सुरक्षित रखें · हर मील पर लाभ कमाएं ·',
    },
    kicker: { en: 'New · Sell Together', mr: 'नवीन · एकत्र विक्री', hi: 'नया · साथ में बेचें' },
    title: {
      en: 'Sell together. Earn more than selling alone.',
      mr: 'एकत्र विका. एकट्याने विकण्यापेक्षा जास्त कमवा.',
      hi: 'साथ बेचें. अकेले बेचने से ज़्यादा कमाएं.',
    },
    body: {
      en: 'When everyone sends their crop to the same mandi on the same day, the price falls. ShelfZero helps nearby farmers send to different places, so each one gets at least what they would earn alone.',
      mr: 'सगळे एकाच दिवशी एकाच बाजारात माल पाठवतात तेव्हा भाव पडतो. ShelfZero जवळच्या शेतकऱ्यांना वेगवेगळ्या ठिकाणी माल पाठवायला मदत करते, म्हणजे प्रत्येकाला एकट्याने मिळाले असते तेवढे तरी मिळते.',
      hi: 'जब सब एक ही दिन एक ही मंडी में माल भेजते हैं, तो भाव गिरता है। ShelfZero पास के किसानों को अलग-अलग जगह माल भेजने में मदद करता है, ताकि हर किसी को कम से कम उतना मिले जितना अकेले मिलता।',
    },
    points: [
      { en: 'Every farmer can say no and keep their own plan', mr: 'प्रत्येक शेतकरी नाही म्हणून स्वतःची योजना ठेवू शकतो', hi: 'हर किसान मना कर अपनी योजना रख सकता है' },
      { en: 'The extra money is shared fairly and openly', mr: 'जास्तीचे पैसे न्याय्य व उघडपणे वाटले जातात', hi: 'अतिरिक्त पैसा न्यायपूर्ण और खुले तौर पर बंटता है' },
      { en: 'The amounts are careful guesses, not promises', mr: 'रकमा सावध अंदाज आहेत, खात्री नव्हे', hi: 'रकम सोच-समझकर लगाया अंदाज़ा है, वादा नहीं' },
    ],
    cta: { en: 'See how it works for me', mr: 'माझ्यासाठी कसे चालेल ते पहा', hi: 'मेरे लिए कैसे काम करेगा, देखें' },
  },
  roles: {
    kicker: { en: 'Who it is for', mr: 'कोणासाठी', hi: 'किसके लिए' },
    title: {
      en: 'Everyone who helps a crop reach its buyer.',
      mr: 'पीक खरेदीदारापर्यंत पोहोचवणारे सगळे.',
      hi: 'फसल को खरीदार तक पहुँचाने वाले सभी.',
    },
    sub: {
      en: 'Each person sees only their own work. Everyone sees the same crop and the same weight.',
      mr: 'प्रत्येकाला फक्त स्वतःचे काम दिसते. पीक आणि वजन मात्र सगळ्यांना सारखेच दिसते.',
      hi: 'हर किसी को सिर्फ़ अपना काम दिखता है। फसल और वज़न सबको एक जैसा दिखता है।',
    },
    decision: { en: 'ShelfZero suggests · you decide', mr: 'ShelfZero सुचवते · निर्णय तुमचा', hi: 'ShelfZero सुझाता है · फ़ैसला आपका' },
    audit: { en: 'Your details stay private · every step is written down', mr: 'तुमची माहिती खासगी · प्रत्येक टप्प्याची नोंद', hi: 'आपकी जानकारी निजी · हर कदम दर्ज' },
    open: { en: 'Start here', mr: 'इथून सुरू करा', hi: 'यहाँ से शुरू करें' },
    items: [
      {
        title: { en: 'Farmer', mr: 'शेतकरी', hi: 'किसान' },
        badge: { en: 'Works on your phone', mr: 'फोनवर चालते', hi: 'फ़ोन पर चलता है' },
        desc: {
          en: 'Add your crop, see who pays most, and book a cool room or a truck. We warn you before it spoils.',
          mr: 'पीक नोंदवा, कोण जास्त पैसे देतो ते पहा आणि थंड खोली किंवा ट्रक ठरवा. खराब होण्याआधी आम्ही कळवतो.',
          hi: 'फसल जोड़ें, कौन ज़्यादा पैसे देता है देखें, और ठंडा कमरा या ट्रक बुक करें। ख़राब होने से पहले हम बता देते हैं।',
        },
      },
      {
        title: { en: 'Farmer company (FPO)', mr: 'शेतकरी कंपनी (FPO)', hi: 'किसान कंपनी (FPO)' },
        badge: { en: 'Collect and sell', mr: 'गोळा करा आणि विका', hi: 'इकट्ठा करें और बेचें' },
        desc: {
          en: 'Say yes to crops offered to you, send them together in one load, and pay each farmer.',
          mr: 'तुम्हाला आलेल्या पिकांना होकार द्या, एकत्र पाठवा आणि प्रत्येक शेतकऱ्याला पैसे द्या.',
          hi: 'आई हुई फसलों को हाँ कहें, एक साथ भेजें, और हर किसान को पैसे दें।',
        },
      },
      {
        title: { en: 'Buyer', mr: 'खरेदीदार', hi: 'खरीदार' },
        badge: { en: 'Buy from farmers', mr: 'शेतकऱ्यांकडून खरेदी', hi: 'किसानों से खरीदें' },
        desc: {
          en: 'Say what you need, make an offer, and check the weight when the crop arrives.',
          mr: 'काय हवे ते सांगा, ऑफर द्या आणि पीक आल्यावर वजन तपासा.',
          hi: 'क्या चाहिए बताएँ, भाव दें, और फसल आने पर वज़न जाँचें।',
        },
      },
      {
        title: { en: 'Storage owner', mr: 'शीतगृह चालक', hi: 'भंडारण मालिक' },
        badge: { en: 'Fill your rooms', mr: 'तुमच्या खोल्या भरा', hi: 'अपने कमरे भरें' },
        desc: {
          en: 'See your free space, say yes to bookings, and keep each crop at the right cold.',
          mr: 'रिकामी जागा पहा, बुकिंगला होकार द्या आणि प्रत्येक पीक योग्य तापमानात ठेवा.',
          hi: 'खाली जगह देखें, बुकिंग को हाँ कहें, और हर फसल को सही ठंडक में रखें।',
        },
      },
      {
        title: { en: 'Transporter', mr: 'वाहतूकदार', hi: 'ट्रांसपोर्टर' },
        badge: { en: 'Fill your truck', mr: 'तुमचा ट्रक भरा', hi: 'अपना ट्रक भरें' },
        desc: {
          en: 'Tell farmers where you are going, fill the empty space in your truck, and mark when you deliver.',
          mr: 'कुठे जात आहात ते सांगा, ट्रकमधील रिकामी जागा भरा आणि माल पोहोचल्यावर नोंदवा.',
          hi: 'कहाँ जा रहे हैं बताएँ, ट्रक की खाली जगह भरें, और पहुँचने पर दर्ज करें।',
        },
      },
      {
        title: { en: 'ShelfZero team', mr: 'ShelfZero टीम', hi: 'ShelfZero टीम' },
        badge: { en: 'Watch and help', mr: 'लक्ष ठेवा, मदत करा', hi: 'देखें और मदद करें' },
        desc: {
          en: 'See every crop on one map, spot trouble early, and find help before anything spoils.',
          mr: 'सर्व पिके एका नकाशावर पहा, अडचण लवकर ओळखा आणि खराब होण्याआधी मदत शोधा.',
          hi: 'सारी फसलें एक नक्शे पर देखें, दिक्कत जल्दी पहचानें, और ख़राब होने से पहले मदद ढूँढें।',
        },
      },
    ],
  },
  engines: {
    kicker: { en: 'What ShelfZero does for you', mr: 'ShelfZero तुमच्यासाठी काय करते', hi: 'ShelfZero आपके लिए क्या करता है' },
    title: {
      en: 'Eight ways we help.',
      mr: 'आठ प्रकारे मदत.',
      hi: 'आठ तरीकों से मदद.',
    },
    items: [
      { title: { en: 'How long it stays fresh', mr: 'किती दिवस ताजे राहील', hi: 'कितने दिन ताज़ा रहेगी' }, desc: { en: 'We look at the weather and tell you how many hours or days are left.', mr: 'हवामान पाहून किती तास किंवा दिवस उरले ते सांगतो.', hi: 'मौसम देखकर बताते हैं कि कितने घंटे या दिन बचे हैं।' } },
      { title: { en: 'The right cool room', mr: 'योग्य थंड खोली', hi: 'सही ठंडा कमरा' }, desc: { en: 'Some crops spoil each other. We keep them in different rooms.', mr: 'काही पिके एकमेकांना खराब करतात. आम्ही ती वेगळ्या खोल्यांत ठेवतो.', hi: 'कुछ फसलें एक-दूसरे को ख़राब करती हैं। हम उन्हें अलग कमरों में रखते हैं।' } },
      { title: { en: 'Who pays most', mr: 'कोण जास्त पैसे देतो', hi: 'कौन ज़्यादा पैसे देता है' }, desc: { en: 'We take away the truck cost and fees, then show what reaches your hand.', mr: 'ट्रकचे भाडे आणि शुल्क वजा करून हातात किती येईल ते दाखवतो.', hi: 'ट्रक का भाड़ा और शुल्क घटाकर दिखाते हैं कि हाथ में कितना आएगा।' } },
      { title: { en: 'Selling together', mr: 'एकत्र विक्री', hi: 'साथ में बेचना' }, desc: { en: 'Small farmers can join their crops, only if they want. Each one’s money is counted separately.', mr: 'लहान शेतकरी हवे असल्यास माल एकत्र करू शकतात. प्रत्येकाचा हिशोब वेगळा असतो.', hi: 'छोटे किसान चाहें तो माल जोड़ सकते हैं। हर किसी का हिसाब अलग होता है।' } },
      { title: { en: 'Help before it spoils', mr: 'खराब होण्याआधी मदत', hi: 'ख़राब होने से पहले मदद' }, desc: { en: 'We look for a nearer mandi, a quick buyer, a factory or a food bank.', mr: 'जवळचा बाजार, लगेच घेणारा खरेदीदार, कारखाना किंवा अन्नपेढी शोधतो.', hi: 'पास की मंडी, जल्दी लेने वाला खरीदार, कारखाना या फ़ूड बैंक ढूँढते हैं।' } },
      { title: { en: 'A QR code for your crop', mr: 'तुमच्या पिकाचा QR कोड', hi: 'आपकी फसल का QR कोड' }, desc: { en: 'A buyer scans it and sees where the crop came from. You choose if your name shows.', mr: 'खरेदीदार स्कॅन करून पीक कुठून आले ते पाहतो. नाव दाखवायचे की नाही ते तुम्ही ठरवता.', hi: 'खरीदार स्कैन करके देखता है कि फसल कहाँ से आई। नाम दिखाना है या नहीं, आप तय करते हैं।' } },
      { title: { en: 'Practice for bad days', mr: 'अडचणीच्या दिवसांचा सराव', hi: 'मुश्किल दिनों की तैयारी' }, desc: { en: 'Try it out: what if the cooling stops, it rains, or the road is closed?', mr: 'करून पहा: कूलिंग बंद पडले, पाऊस आला किंवा रस्ता बंद झाला तर?', hi: 'आज़माकर देखें: ठंडक बंद हो, बारिश आए या रास्ता बंद हो तो?' } },
      { title: { en: 'Everything on one map', mr: 'सर्व काही एका नकाशावर', hi: 'सब कुछ एक नक्शे पर' }, desc: { en: 'Crops, cool rooms, mandis, buyers and trucks, all in one place.', mr: 'पिके, थंड खोल्या, बाजार, खरेदीदार आणि ट्रक, सर्व एकाच ठिकाणी.', hi: 'फसलें, ठंडे कमरे, मंडियाँ, खरीदार और ट्रक, सब एक जगह।' } },
    ],
  },
  rates: {
    kicker: { en: 'Mandi prices', mr: 'बाजारभाव', hi: 'मंडी भाव' },
    title: { en: 'What mandis are paying', mr: 'बाजारात काय भाव मिळतो', hi: 'मंडियों में क्या भाव है' },
    note: {
      en: 'Prices reported by mandis, so you can compare. They are not an offer to buy.',
      mr: 'बाजार समित्यांनी नोंदवलेले भाव, तुलनेसाठी. ही खरेदीची ऑफर नाही.',
      hi: 'मंडियों के बताए भाव, तुलना के लिए। यह खरीदने की पेशकश नहीं है।',
    },
    crop: { en: 'Crop', mr: 'पीक', hi: 'फसल' },
    median: { en: 'Middle price, ₹ a quintal', mr: 'मधला भाव, ₹/क्विं.', hi: 'बीच का भाव, ₹/क्विं.' },
    range: { en: 'Lowest to highest', mr: 'कमी ते जास्त', hi: 'कम से ज़्यादा' },
    mandis: { en: 'Mandis', mr: 'बाजार', hi: 'मंडियां' },
    observed: { en: 'Price from', mr: 'भावाचा दिवस', hi: 'भाव का दिन' },
    stale: {
      en: 'Prices from {date}, not today',
      mr: '{date} चे भाव, आजचे नाहीत',
      hi: '{date} के भाव, आज के नहीं',
    },
    loading: { en: 'Getting the latest prices…', mr: 'ताजे भाव आणत आहोत…', hi: 'ताज़ा भाव ला रहे हैं…' },
    unavailable: {
      en: 'We cannot show prices right now. Please try again in a while.',
      mr: 'आत्ता भाव दाखवता येत नाहीत. थोड्या वेळाने पुन्हा पहा.',
      hi: 'अभी भाव नहीं दिखा पा रहे। थोड़ी देर में फिर देखें।',
    },
    source: { en: 'From', mr: 'कुठून', hi: 'कहाँ से' },
    compare: { en: 'See what reaches my hand', mr: 'माझ्या हातात किती येईल ते पहा', hi: 'मेरे हाथ में कितना आएगा, देखें' },
  },
  final: {
    line1: { en: 'Every harvest', mr: 'प्रत्येक पिकाला', hi: 'हर फसल' },
    line2: { en: 'deserves a better route.', mr: 'योग्य वाट हवी.', hi: 'बेहतर रास्ते की हक़दार है.' },
    sub: {
      en: 'Start with your mobile number, look around with pretend crops, or check a crop’s QR code.',
      mr: 'मोबाइल नंबरने सुरू करा, नमुना पिकांसह फिरून पहा किंवा पिकाचा QR कोड तपासा.',
      hi: 'मोबाइल नंबर से शुरू करें, नमूना फसलों के साथ घूमकर देखें, या फसल का QR कोड जाँचें।',
    },
    cta: { en: 'Start now', mr: 'आता सुरू करा', hi: 'अभी शुरू करें' },
    qr: { en: 'Check a QR code', mr: 'QR कोड तपासा', hi: 'QR कोड जाँचें' },
  },
  footer: {
    tagline: {
      en: 'Helping Maharashtra’s crops reach the buyer fresh',
      mr: 'महाराष्ट्रातील पीक खरेदीदारापर्यंत ताजे पोहोचवण्यासाठी',
      hi: 'महाराष्ट्र की फसल खरीदार तक ताज़ा पहुँचाने के लिए',
    },
    explore: { en: 'Explore', mr: 'पहा', hi: 'देखें' },
    access: { en: 'Sign in', mr: 'लॉगिन', hi: 'साइन इन' },
    data: { en: 'About our numbers', mr: 'आमच्या आकड्यांबद्दल', hi: 'हमारे आँकड़ों के बारे में' },
    dataBody: {
      en: 'Prices come from mandi records. When a number is our own estimate, we say so. A price here is only for comparing, not an offer.',
      mr: 'भाव बाजार समित्यांच्या नोंदींमधून येतात. आकडा आमचा अंदाज असेल तर तसे लिहितो. इथला भाव फक्त तुलनेसाठी आहे, ऑफर नाही.',
      hi: 'भाव मंडियों के रिकॉर्ड से आते हैं। कोई आँकड़ा हमारा अंदाज़ा हो तो हम बता देते हैं। यहाँ का भाव सिर्फ़ तुलना के लिए है, पेशकश नहीं।',
    },
  },
};

export const tl = (s: L, lang: FarmerLanguage): string => s[lang] ?? s.en;

export const fill = (s: string, vars: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
