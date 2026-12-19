import type { CropType, FarmerLanguage } from '../../types/shelfzero';

type L = Record<FarmerLanguage, string>;

/** All landing-page copy, in English, Marathi and Hindi. Words wrapped in *stars* are highlighted. */
export const LP = {
  nav: {
    overview: { en: 'Overview', mr: 'आढावा', hi: 'अवलोकन' },
    how: { en: 'How it works', mr: 'कार्यपद्धती', hi: 'कार्यप्रणाली' },
    crops: { en: 'Crops', mr: 'पिके', hi: 'फसलें' },
    roles: { en: 'Roles', mr: 'भूमिका', hi: 'भूमिकाएं' },
    rates: { en: 'Market rates', mr: 'बाजारभाव', hi: 'मंडी भाव' },
    menu: { en: 'Menu', mr: 'मेनू', hi: 'मेनू' },
    close: { en: 'Close', mr: 'बंद करा', hi: 'बंद करें' },
    signIn: { en: 'Sign in', mr: 'लॉगिन करा', hi: 'साइन इन करें' },
    openWorkspace: { en: 'Open my workspace', mr: 'माझ्या डॅशबोर्डवर जा', hi: 'मेरा कार्यक्षेत्र खोलें' },
    language: { en: 'Language', mr: 'भाषा', hi: 'भाषा' },
  },
  hero: {
    eyebrow: { en: 'Maharashtra post-harvest intelligence', mr: 'महाराष्ट्र काढणीपश्चात कृषी मंच', hi: 'महाराष्ट्र कटाई-पश्चात कृषि मंच' },
    line1: { en: 'Protect every harvest.', mr: 'प्रत्येक पीक वाचवा.', hi: 'हर फसल सुरक्षित रखें.' },
    line2: { en: 'Profit at every mile.', mr: 'जास्त नफा मिळवा.', hi: 'हर मील पर लाभ कमाएं.' },
    sub: {
      en: 'Spoilage intelligence, cooling hubs, pooled reefer transport, buyer matching and tamper-evident crop records — on one connected platform.',
      mr: 'पिकाचा ताजेपणा, जवळची थंड साठवणूक, सामायिक ट्रक, थेट खरेदीदार आणि पिकाची सुरक्षित नोंद — एकाच जोडलेल्या व्यासपीठावर.',
      hi: 'फसल की ताज़गी, नजदीकी कोल्ड स्टोरेज, साझा रीफर ट्रक, सीधे खरीदार और सत्यापित फसल रिकॉर्ड — एक जुड़े हुए मंच पर।',
    },
    ctaFarmer: { en: "I'm a farmer — protect & sell", mr: 'शेतकरी म्हणून सुरू करा', hi: 'किसान के रूप में शुरू करें' },
    ctaExplore: { en: 'Follow a harvest', mr: 'पिकाचा प्रवास पहा', hi: 'फसल की यात्रा देखें' },
    metaApmcs: { en: 'Maharashtra APMCs indexed', mr: 'नोंदवलेल्या बाजार समित्या', hi: 'महाराष्ट्र मंडियां दर्ज' },
    metaCold: { en: 'cooling projects tracked', mr: 'शीतगृह प्रकल्प माहिती', hi: 'कोल्ड चेन परियोजनाएं' },
    metaCrops: { en: 'Tomato · Onion · Potato', mr: 'टोमॅटो · कांदा · बटाटा', hi: 'टमाटर · प्याज़ · आलू' },
    scroll: { en: 'Scroll', mr: 'खाली सरका', hi: 'नीचे स्क्रॉल करें' },
  },
  problem: {
    kicker: { en: 'Why it matters', mr: 'हे का महत्त्वाचे', hi: 'यह क्यों ज़रूरी है' },
    sameCrop: { en: 'Same crop.', mr: 'तेच पीक.', hi: 'वही फसल.' },
    sameDay: { en: 'Same day.', mr: 'तोच दिवस.', hi: 'वही दिन.' },
    lowest: { en: 'Lowest corridor mandi', mr: 'सर्वात कमी भाव', hi: 'सबसे कम भाव' },
    highest: { en: 'Highest corridor mandi', mr: 'सर्वात जास्त भाव', hi: 'सबसे ज़्यादा भाव' },
    perQ: { en: 'per quintal', mr: 'प्रति क्विंटल', hi: 'प्रति क्विंटल' },
    notLive: { en: 'snapshot, not live today', mr: 'जुनी नोंद, आजचा थेट भाव नाही', hi: 'स्नैपशॉट, आज का लाइव भाव नहीं' },
    caption: {
      en: 'Tomato modal prices observed on {date} across {n} corridor mandis.',
      mr: '{date} रोजी {n} बाजार समित्यांमध्ये नोंदवलेले टोमॅटोचे सरासरी भाव.',
      hi: '{date} को {n} मंडियों में दर्ज टमाटर के मॉडल भाव।',
    },
    fallback: {
      en: 'Prices for the same crop differ sharply between corridor mandis on the same day.',
      mr: 'एकाच दिवशी एकाच पिकाचे भाव वेगवेगळ्या बाजार समित्यांमध्ये खूप वेगळे असतात.',
      hi: 'एक ही दिन, एक ही फसल के भाव अलग-अलग मंडियों में बहुत अलग होते हैं।',
    },
    closing: {
      en: 'Where and when you sell decides what you earn.',
      mr: 'कुठे आणि केव्हा विकता, यावर तुमची कमाई ठरते.',
      hi: 'कहाँ और कब बेचते हैं, इसी से कमाई तय होती है।',
    },
  },
  statement: {
    en: 'A harvest starts losing value the moment it is cut. ShelfZero reads the *crop*, the *weather* and the *market* — then tells every farmer whether to *sell*, *store* or *move* before the loss happens.',
    mr: 'काढणी होताच पिकाची किंमत कमी होऊ लागते. ShelfZero *पीक*, *हवामान* आणि *बाजार* तपासते — आणि नुकसान होण्याआधीच प्रत्येक शेतकऱ्याला सांगते की माल *विकावा*, *साठवावा* की *हलवावा*.',
    hi: 'कटाई होते ही फसल की कीमत घटने लगती है। ShelfZero *फसल*, *मौसम* और *बाज़ार* को पढ़ता है — और नुकसान से पहले हर किसान को बताता है कि माल *बेचें*, *रखें* या *भेजें*।',
  } as L,
  journey: {
    kicker: { en: 'From harvest to settlement', mr: 'काढणीपासून पेमेंटपर्यंत', hi: 'कटाई से भुगतान तक' },
    title: {
      en: 'One harvest. Seven hand-offs. Nothing lost in between.',
      mr: 'एक पीक. सात टप्पे. मधे काहीही वाया नाही.',
      hi: 'एक फसल. सात पड़ाव. बीच में कुछ नहीं खोता.',
    },
    sub: {
      en: 'Every step keeps the produce fresh while each farmer’s lot identity and net payout stay intact.',
      mr: 'प्रत्येक टप्प्यावर माल ताजा राहतो आणि प्रत्येक शेतकऱ्याची बॅच व हिशोब अचूक राहतो.',
      hi: 'हर चरण में फसल ताज़ा रहती है और हर किसान की लॉट पहचान व भुगतान सुरक्षित रहता है।',
    },
    step: { en: 'Step', mr: 'टप्पा', hi: 'चरण' },
    steps: [
      {
        title: { en: 'Harvest logged', mr: 'पीक नोंद', hi: 'फसल दर्ज' },
        desc: { en: 'Voice, crop photo or guided taps record the batch and its grade.', mr: 'आवाज, फोटो किंवा सोप्या टॅपने बॅच व प्रतवारी नोंदवा.', hi: 'आवाज़, फोटो या आसान टैप से बैच और ग्रेड दर्ज करें।' },
        img: 'hero-farmer',
        pos: '78% 40%',
      },
      {
        title: { en: 'FPO collection', mr: 'एफपीओ संकलन', hi: 'FPO संग्रह' },
        desc: { en: 'Lots are pooled, but every farmer’s original lot ID stays intact.', mr: 'माल एकत्र होतो, पण प्रत्येक शेतकऱ्याचा मूळ बॅच क्रमांक कायम राहतो.', hi: 'माल एक साथ जुड़ता है, पर हर किसान का मूल लॉट नंबर बना रहता है।' },
        img: 'fpo-collection-center',
        pos: '50% 50%',
      },
      {
        title: { en: 'Freshness check', mr: 'ताजेपणा तपासणी', hi: 'ताज़गी जांच' },
        desc: { en: 'Live weather and crop biology estimate how urgent each batch is.', mr: 'हवामान आणि पिकाच्या स्वभावावरून प्रत्येक बॅचची तातडी ठरते.', hi: 'मौसम और फसल जीवविज्ञान से हर बैच की तात्कालिकता का अनुमान।' },
        img: 'farm-sunrise',
        pos: '50% 60%',
      },
      {
        title: { en: 'Smart storage', mr: 'योग्य साठवणूक', hi: 'स्मार्ट भंडारण' },
        desc: { en: 'Crop-safe cool chambers prevent chilling damage and mixing.', mr: 'पिकाला योग्य शीतकक्ष — थंडीचे नुकसान आणि मिसळ टळते.', hi: 'फसल-अनुकूल कूल चैंबर ठंड से नुकसान और मिलावट रोकते हैं।' },
        img: 'cold-storage-hub',
        pos: '50% 50%',
      },
      {
        title: { en: 'Market matching', mr: 'बाजार जुळवणी', hi: 'बाज़ार मिलान' },
        desc: { en: 'Buyer contracts, mandis and cooling are compared on net return.', mr: 'खरेदीदार करार, बाजार समिती आणि साठवणूक — निव्वळ नफ्यावर तुलना.', hi: 'खरीदार अनुबंध, मंडी और भंडारण की शुद्ध लाभ पर तुलना।' },
        img: 'mandi-market-corridor',
        pos: '50% 55%',
      },
      {
        title: { en: 'Pooled transport', mr: 'सामायिक वाहतूक', hi: 'साझा परिवहन' },
        desc: { en: 'Compatible lots share reefer truck space along the route.', mr: 'जुळणारा माल एकाच रीफर ट्रकमध्ये मार्गावर जागा वाटून घेतो.', hi: 'मेल खाने वाला माल रास्ते में रीफर ट्रक की जगह साझा करता है।' },
        img: 'reefer-freight-corridor',
        pos: '70% 55%',
      },
      {
        title: { en: 'QR & settlement', mr: 'QR व हिशोब', hi: 'QR और भुगतान' },
        desc: { en: 'The buyer confirms weight and a transparent net payout settles.', mr: 'खरेदीदार वजन निश्चित करतो आणि पारदर्शक निव्वळ रक्कम मिळते.', hi: 'खरीदार वज़न पुष्टि करता है और पारदर्शी शुद्ध भुगतान होता है।' },
        img: 'wholesale-buyer-crates',
        pos: '50% 50%',
      },
    ],
  },
  crops: {
    kicker: { en: 'Core corridor crops', mr: 'प्रमुख पिके', hi: 'प्रमुख फसलें' },
    title: {
      en: 'Three crops. Three ways to keep them fresh.',
      mr: 'तीन पिके. ताजी ठेवण्याच्या तीन पद्धती.',
      hi: 'तीन फसलें. ताज़ा रखने के तीन तरीके.',
    },
    cta: { en: 'Explore crop plan', mr: 'पर्याय पहा', hi: 'विकल्प देखें' },
    median: { en: 'Median corridor price', mr: 'मध्यम बाजारभाव', hi: 'मध्य मंडी भाव' },
    range: { en: 'Range', mr: 'भावाची श्रेणी', hi: 'भाव सीमा' },
    items: [
      {
        crop: 'tomato' as CropType,
        img: 'tomato',
        name: { en: 'Tomatoes', mr: 'टोमॅटो', hi: 'टमाटर' },
        region: { en: 'Nashik · Pimpalgaon belt', mr: 'नाशिक · पिंपळगाव पट्टा', hi: 'नाशिक · पिंपलगांव क्षेत्र' },
        temp: { en: '13–15°C safe zone', mr: '१३–१५°C सुरक्षित तापमान', hi: '13–15°C सुरक्षित तापमान' },
        tip: {
          en: 'Evaporative cooling at 13–15°C prevents chilling injury.',
          mr: '१३–१५°C बाष्पीभवन थंडाव्यात टोमॅटो सुरक्षित राहतो.',
          hi: '13–15°C ईवापोरेटिव कूलिंग चिलिंग से बचाती है।',
        },
      },
      {
        crop: 'onion' as CropType,
        img: 'onion',
        name: { en: 'Red onions', mr: 'लाल कांदा', hi: 'लाल प्याज़' },
        region: { en: 'Lasalgaon · Niphad', mr: 'लासलगाव · निफाड', hi: 'लासलगांव · निफाड' },
        temp: { en: 'Low-humidity ventilated', mr: 'कोरडी हवाशीर साठवण', hi: 'कम नमी, हवादार' },
        tip: {
          en: 'Dry, ventilated curing slows sprouting and weight loss.',
          mr: 'कोरडी हवाशीर साठवणूक कोंब येणे व वजन घट कमी करते.',
          hi: 'सूखा हवादार भंडारण अंकुरण और वज़न घटना धीमा करता है।',
        },
      },
      {
        crop: 'potato' as CropType,
        img: 'potato',
        name: { en: 'Table potatoes', mr: 'बटाटा', hi: 'आलू' },
        region: { en: 'Pune · Khed corridor', mr: 'पुणे · खेड पट्टा', hi: 'पुणे · खेड क्षेत्र' },
        temp: { en: '4–10°C cold vault', mr: '४–१०°C शीतगृह', hi: '4–10°C कोल्ड वॉल्ट' },
        tip: {
          en: 'Cold vaults preserve starch quality across weeks.',
          mr: 'शीतगृहात बटाट्याचा दर्जा आठवडेभर टिकतो.',
          hi: 'कोल्ड वॉल्ट में हफ्तों तक गुणवत्ता बनी रहती है।',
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
      en: 'When everyone sends crop to the same mandi on the same day, the price falls. ShelfZero plans nearby harvests together across markets, storage and buyers — and offers each farmer at least what they would earn alone.',
      mr: 'सगळे एकाच दिवशी एकाच बाजारात माल पाठवतात तेव्हा भाव पडतो. ShelfZero जवळपासच्या पिकांचे बाजार, साठवण आणि खरेदीदारांमध्ये एकत्र नियोजन करते — आणि प्रत्येक शेतकऱ्याला एकट्याने मिळणाऱ्या रकमेइतके तरी देते.',
      hi: 'जब सब एक ही दिन एक ही मंडी में माल भेजते हैं, तो भाव गिरता है। ShelfZero पास की फसलों को बाज़ारों, भंडारण और खरीदारों में मिलकर योजना बनाता है — और हर किसान को कम से कम उतना देता है जितना वह अकेले कमाता।',
    },
    points: [
      { en: 'Every farmer can say no and keep their own plan', mr: 'प्रत्येक शेतकरी नाही म्हणून स्वतःची योजना ठेवू शकतो', hi: 'हर किसान मना कर अपनी योजना रख सकता है' },
      { en: 'The extra money is shared fairly and openly', mr: 'जास्तीचे पैसे न्याय्य व उघडपणे वाटले जातात', hi: 'अतिरिक्त पैसा न्यायपूर्ण और खुले तौर पर बंटता है' },
      { en: 'Amounts are cautious estimates, never promises', mr: 'रकमा सावध अंदाज आहेत, खात्री नव्हे', hi: 'राशियां सतर्क अनुमान हैं, वादा नहीं' },
    ],
    cta: { en: 'See it in your workspace', mr: 'तुमच्या डॅशबोर्डमध्ये पहा', hi: 'अपने कार्यक्षेत्र में देखें' },
  },
  roles: {
    kicker: { en: 'One ecosystem · six workspaces', mr: 'एक व्यवस्था · सहा कार्यमंच', hi: 'एक तंत्र · छह कार्यक्षेत्र' },
    title: {
      en: 'Built for every role in the chain.',
      mr: 'साखळीतील प्रत्येक घटकासाठी.',
      hi: 'श्रृंखला की हर भूमिका के लिए.',
    },
    sub: {
      en: 'Six tailored workspaces connected by one authoritative inventory and reservation engine.',
      mr: 'सहा जोडलेले कार्यमंच आणि एकच अचूक साठा व बुकिंग व्यवस्था.',
      hi: 'छह अलग कार्यक्षेत्र, एक साझा इन्वेंट्री और बुकिंग सिस्टम से जुड़े।',
    },
    decision: { en: 'AI recommends · you confirm', mr: 'AI सुचवते · निर्णय तुमचा', hi: 'AI सुझाव देता है · फैसला आपका' },
    audit: { en: 'Role-scoped access · tamper-evident audit chain', mr: 'भूमिकेनुसार प्रवेश · सुरक्षित नोंद साखळी', hi: 'भूमिका-आधारित पहुंच · सुरक्षित ऑडिट श्रृंखला' },
    open: { en: 'Open workspace', mr: 'कार्यमंच उघडा', hi: 'कार्यक्षेत्र खोलें' },
    items: [
      {
        img: 'hero-farmer',
        pos: '78% 40%',
        title: { en: 'Farmer', mr: 'शेतकरी', hi: 'किसान' },
        badge: { en: 'Mobile-first', mr: 'मोबाइलसाठी', hi: 'मोबाइल-प्रथम' },
        desc: {
          en: 'Freshness alerts, 4-step harvest logging, best-price comparison and one-tap storage or truck booking.',
          mr: 'ताजेपणाचे इशारे, ४ टप्प्यांत पीक नोंद, सर्वोत्तम भावाची तुलना आणि एका टॅपमध्ये साठवण किंवा ट्रक बुकिंग.',
          hi: 'ताज़गी अलर्ट, 4-चरण फसल दर्ज, सबसे अच्छे भाव की तुलना और एक टैप में भंडारण या ट्रक बुकिंग।',
        },
      },
      {
        img: 'fpo-collection-center',
        pos: '50% 50%',
        title: { en: 'FPO / Aggregator', mr: 'एफपीओ / संकलक', hi: 'FPO / संग्राहक' },
        badge: { en: 'Collection hub', mr: 'संकलन केंद्र', hi: 'संग्रह केंद्र' },
        desc: {
          en: 'Review incoming harvests, manage collected stock, bundle consignments and disburse settlements.',
          mr: 'येणारे पीक तपासा, जमा साठा सांभाळा, माल एकत्र करा आणि पेमेंट वाटा.',
          hi: 'आने वाली फसल देखें, जमा स्टॉक संभालें, खेप बनाएं और भुगतान बांटें।',
        },
      },
      {
        img: 'wholesale-buyer-crates',
        pos: '50% 50%',
        title: { en: 'Commercial buyer', mr: 'व्यापारी खरेदीदार', hi: 'व्यापारिक खरीदार' },
        badge: { en: 'Direct supply', mr: 'थेट पुरवठा', hi: 'सीधी आपूर्ति' },
        desc: {
          en: 'Browse graded pooled consignments, post demand, confirm received weight or flag a dispute.',
          mr: 'प्रतवारी केलेला माल पहा, मागणी नोंदवा, मिळालेले वजन निश्चित करा किंवा तक्रार नोंदवा.',
          hi: 'ग्रेडेड खेप देखें, मांग दर्ज करें, प्राप्त वज़न पुष्टि करें या विवाद दर्ज करें।',
        },
      },
      {
        img: 'cold-storage-hub',
        pos: '50% 50%',
        title: { en: 'Storage owner', mr: 'शीतगृह चालक', hi: 'भंडारण मालिक' },
        badge: { en: 'Chamber control', mr: 'कक्ष नियंत्रण', hi: 'चैंबर नियंत्रण' },
        desc: {
          en: 'See occupied versus reserved space, enforce crop–temperature compatibility and approve bookings.',
          mr: 'भरलेली व आरक्षित जागा पहा, पिकानुसार तापमान पाळा आणि बुकिंग मंजूर करा.',
          hi: 'भरी और आरक्षित जगह देखें, फसल-तापमान अनुकूलता लागू करें और बुकिंग मंज़ूर करें।',
        },
      },
      {
        img: 'reefer-freight-corridor',
        pos: '70% 55%',
        title: { en: 'Transporter', mr: 'वाहतूकदार', hi: 'ट्रांसपोर्टर' },
        badge: { en: 'Pooled fleet', mr: 'सामायिक ताफा', hi: 'साझा बेड़ा' },
        desc: {
          en: 'Publish shared reefer trips, fill remaining quintal space safely and update deliveries in transit.',
          mr: 'सामायिक रीफर फेऱ्या जाहीर करा, उरलेली जागा सुरक्षितपणे भरा आणि प्रवासातील माहिती द्या.',
          hi: 'साझा रीफर ट्रिप प्रकाशित करें, बची जगह सुरक्षित भरें और रास्ते की जानकारी अपडेट करें।',
        },
      },
      {
        img: 'mandi-market-corridor',
        pos: '50% 55%',
        title: { en: 'Network operator', mr: 'नेटवर्क संचालक', hi: 'नेटवर्क संचालक' },
        badge: { en: 'Control tower', mr: 'नियंत्रण केंद्र', hi: 'नियंत्रण केंद्र' },
        desc: {
          en: 'A control tower with a corridor digital twin, risk queues, incident triage and audit trails.',
          mr: 'डिजिटल नकाशा, जोखीम यादी, घटना हाताळणी आणि नोंदींसह नियंत्रण केंद्र.',
          hi: 'डिजिटल ट्विन नक्शा, जोखिम सूची, घटना प्रबंधन और ऑडिट ट्रेल के साथ नियंत्रण केंद्र।',
        },
      },
    ],
  },
  engines: {
    kicker: { en: 'Under the hood', mr: 'आतील यंत्रणा', hi: 'अंदर की तकनीक' },
    title: {
      en: 'Eight engines, explained in plain language.',
      mr: 'आठ यंत्रणा, सोप्या भाषेत.',
      hi: 'आठ इंजन, आसान भाषा में.',
    },
    items: [
      { title: { en: 'Freshness intelligence', mr: 'ताजेपणा अंदाज', hi: 'ताज़गी अनुमान' }, desc: { en: 'Weather-adjusted remaining freshness and spoilage-risk triage.', mr: 'हवामानानुसार उरलेला ताजेपणा आणि खराब होण्याचा धोका.', hi: 'मौसम के अनुसार बची ताज़गी और खराब होने का जोखिम।' } },
      { title: { en: 'Smart storage matching', mr: 'योग्य साठवण जुळवणी', hi: 'स्मार्ट भंडारण मिलान' }, desc: { en: 'Keeps ethylene- and chilling-sensitive crops in the right rooms.', mr: 'संवेदनशील पिके योग्य कक्षात वेगळी ठेवते.', hi: 'संवेदनशील फसलों को सही कमरों में अलग रखता है।' } },
      { title: { en: 'Market matcher', mr: 'बाजार जुळवणी', hi: 'बाज़ार मिलान' }, desc: { en: 'Ranks buyer demand against mandi return, net of freight and fees.', mr: 'वाहतूक व शुल्क वजा करून खरेदीदार व बाजार भावांची क्रमवारी.', hi: 'भाड़ा और शुल्क घटाकर खरीदार मांग और मंडी भाव की रैंकिंग।' } },
      { title: { en: 'Collective pooling', mr: 'गट विक्री', hi: 'सामूहिक पूलिंग' }, desc: { en: 'Combines smallholder lots voluntarily, with per-farmer settlement.', mr: 'लहान शेतकऱ्यांचा माल स्वेच्छेने एकत्र, प्रत्येकाचा हिशोब वेगळा.', hi: 'छोटे किसानों का माल स्वेच्छा से जोड़ना, हर किसान का अलग हिसाब।' } },
      { title: { en: '4-tier surplus rescue', mr: '४-स्तरीय माल बचाव', hi: '4-स्तरीय अधिशेष बचाव' }, desc: { en: 'Redirects at-risk produce to buyers, processors or food banks.', mr: 'धोक्यातील माल खरेदीदार, प्रक्रिया उद्योग किंवा अन्नपेढीकडे वळवते.', hi: 'जोखिम वाली फसल खरीदारों, प्रोसेसर या फूड बैंक तक पहुंचाता है।' } },
      { title: { en: 'QR quality passport', mr: 'QR दर्जा पासपोर्ट', hi: 'QR गुणवत्ता पासपोर्ट' }, desc: { en: 'Public, consent-based verification backed by a chained event log.', mr: 'संमतीवर आधारित सार्वजनिक तपासणी, जोडलेल्या नोंदींसह.', hi: 'सहमति-आधारित सार्वजनिक सत्यापन, जुड़ी घटना-नोंद के साथ।' } },
      { title: { en: 'What-if & crisis lab', mr: 'काय-जर प्रयोगशाळा', hi: 'क्या-अगर संकट लैब' }, desc: { en: 'Simulates compressor faults, rain delays and route detours.', mr: 'कंप्रेसर बिघाड, पावसाचा उशीर आणि मार्ग बदलाचे अनुकरण.', hi: 'कंप्रेसर खराबी, बारिश की देरी और रास्ता बदलने का अनुकरण।' } },
      { title: { en: 'Corridor digital twin', mr: 'डिजिटल नकाशा', hi: 'कॉरिडोर डिजिटल ट्विन' }, desc: { en: 'One map of batches, cooling hubs, mandis, buyers and active trips.', mr: 'बॅच, शीतगृह, बाजार, खरेदीदार व चालू फेऱ्यांचा एक नकाशा.', hi: 'बैच, कोल्ड हब, मंडी, खरीदार और चालू ट्रिप का एक नक्शा।' } },
    ],
  },
  rates: {
    kicker: { en: 'Corridor benchmarks', mr: 'बाजार संदर्भ', hi: 'मंडी संदर्भ' },
    title: { en: 'Corridor modal rates', mr: 'प्रमुख बाजारभाव', hi: 'प्रमुख मंडी भाव' },
    note: {
      en: 'Observed APMC benchmarks — a market reference, separate from buyer contracts.',
      mr: 'नोंदवलेले बाजार समिती भाव — संदर्भासाठी, खरेदीदार करारांपेक्षा वेगळे.',
      hi: 'दर्ज मंडी भाव — संदर्भ के लिए, खरीदार अनुबंधों से अलग।',
    },
    crop: { en: 'Crop', mr: 'पीक', hi: 'फसल' },
    median: { en: 'Median ₹/q', mr: 'मध्यम ₹/क्विं.', hi: 'मध्य ₹/क्विं.' },
    range: { en: 'Range ₹/q', mr: 'श्रेणी ₹/क्विं.', hi: 'सीमा ₹/क्विं.' },
    mandis: { en: 'Mandis', mr: 'बाजार', hi: 'मंडियां' },
    observed: { en: 'Observed', mr: 'नोंद दिनांक', hi: 'दर्ज तिथि' },
    stale: {
      en: 'Snapshot from {date} — not live today',
      mr: '{date} ची नोंद — आजचा थेट भाव नाही',
      hi: '{date} का स्नैपशॉट — आज का लाइव भाव नहीं',
    },
    loading: { en: 'Fetching the latest market snapshot…', mr: 'ताजे बाजारभाव आणत आहोत…', hi: 'ताज़ा मंडी भाव ला रहे हैं…' },
    unavailable: {
      en: 'Market benchmarks are unavailable right now. Sign in to see local corridor estimates.',
      mr: 'बाजारभाव सध्या उपलब्ध नाहीत. स्थानिक अंदाजासाठी लॉगिन करा.',
      hi: 'मंडी भाव अभी उपलब्ध नहीं हैं। स्थानीय अनुमान के लिए साइन इन करें।',
    },
    source: { en: 'Source', mr: 'स्रोत', hi: 'स्रोत' },
    compare: { en: 'Compare in the seller desk', mr: 'सर्व दर व खरेदीदार पहा', hi: 'बिक्री डेस्क पर तुलना करें' },
  },
  final: {
    line1: { en: 'Every harvest', mr: 'प्रत्येक पिकाला', hi: 'हर फसल' },
    line2: { en: 'deserves a better route.', mr: 'योग्य वाट हवी.', hi: 'बेहतर रास्ते की हक़दार है.' },
    sub: {
      en: 'Sign in to your workspace, explore the demo roles, or verify a crop’s public QR passport.',
      mr: 'तुमच्या खात्याने लॉगिन करा, डेमो भूमिका पहा किंवा पिकाचा QR पासपोर्ट तपासा.',
      hi: 'अपने कार्यक्षेत्र में साइन इन करें, डेमो भूमिकाएं देखें या फसल का QR पासपोर्ट जांचें।',
    },
    cta: { en: 'Sign in & explore', mr: 'लॉगिन करून पहा', hi: 'साइन इन करके देखें' },
    qr: { en: 'Verify a QR passport', mr: 'QR नोंद तपासा', hi: 'QR रिकॉर्ड जांचें' },
  },
  footer: {
    tagline: {
      en: 'Maharashtra post-harvest intelligence & coordination platform',
      mr: 'महाराष्ट्र काढणीपश्चात माहिती व समन्वय मंच',
      hi: 'महाराष्ट्र कटाई-पश्चात सूचना और समन्वय मंच',
    },
    explore: { en: 'Explore', mr: 'पहा', hi: 'देखें' },
    access: { en: 'Access', mr: 'प्रवेश', hi: 'प्रवेश' },
    data: { en: 'Data transparency', mr: 'माहितीची पारदर्शकता', hi: 'डेटा पारदर्शिता' },
    dataBody: {
      en: 'Observed APMC benchmarks, verified registries and clearly labelled model estimates. Prices shown are references, not offers.',
      mr: 'नोंदवलेले बाजारभाव, तपासलेल्या नोंदी आणि स्पष्ट लेबल असलेले अंदाज. दाखवलेले भाव संदर्भासाठी आहेत, प्रस्ताव नाहीत.',
      hi: 'दर्ज मंडी भाव, सत्यापित रजिस्ट्री और साफ़ लेबल वाले अनुमान। दिखाए भाव संदर्भ हैं, प्रस्ताव नहीं।',
    },
  },
};

export const tl = (s: L, lang: FarmerLanguage): string => s[lang] ?? s.en;

export const fill = (s: string, vars: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

export const img = (name: string, size: 'lg' | 'sm' = 'lg'): string => `/images/landing/${name}-${size}.webp`;
