import type { ProductRole } from '../../types/shelfzero';
import { l3, type L3 } from '../../lib/words';
import type { IconName } from '../ui/Icon';

export interface HowStep {
  icon: IconName;
  title: L3;
  text: L3;
}

export const HOW_IT_WORKS: Record<ProductRole, HowStep[]> = {
  farmer: [
    {
      icon: 'plus',
      title: l3('Add your harvest', 'तुमचे पीक जोडा', 'अपनी फसल जोड़ें'),
      text: l3('Tell us the crop and the weight. You can speak or tap.', 'पीक आणि वजन सांगा. बोला किंवा दाबा.', 'फसल और वज़न बताएँ। बोलें या दबाएँ।'),
    },
    {
      icon: 'rupee',
      title: l3('Choose who to sell to', 'कोणाला विकायचे ते निवडा', 'किसे बेचना है चुनें'),
      text: l3(
        'We show what reaches your hand after the truck cost.',
        'ट्रकचे भाडे वजा करून हातात किती येईल ते आम्ही दाखवतो.',
        'ट्रक का भाड़ा घटाकर हाथ में कितना आएगा, हम दिखाते हैं।',
      ),
    },
    {
      icon: 'truck',
      title: l3('Book a truck or a cool room', 'ट्रक किंवा थंड खोली ठरवा', 'ट्रक या ठंडा कमरा बुक करें'),
      text: l3('Send it now, or keep it fresh and sell later.', 'आता पाठवा, किंवा ताजे ठेवून नंतर विका.', 'अभी भेजें, या ताज़ा रखकर बाद में बेचें।'),
    },
    {
      icon: 'route',
      title: l3('Watch it until you are paid', 'पैसे मिळेपर्यंत लक्ष ठेवा', 'पैसे मिलने तक देखते रहें'),
      text: l3(
        'See where your crop is, who has it, and what happens next.',
        'पीक कुठे आहे, कोणाकडे आहे आणि पुढे काय होईल ते पहा.',
        'फसल कहाँ है, किसके पास है और आगे क्या होगा, देखें।',
      ),
    },
  ],
  aggregator: [
    {
      icon: 'check',
      title: l3('Answer each farmer', 'प्रत्येक शेतकऱ्याला उत्तर द्या', 'हर किसान को जवाब दें'),
      text: l3('Say yes or no to each crop offered to you.', 'आलेल्या प्रत्येक पिकाला होय किंवा नाही सांगा.', 'मिली हर फसल को हाँ या ना कहें।'),
    },
    {
      icon: 'box',
      title: l3('Collect and load', 'गोळा करा आणि भरा', 'इकट्ठा करें और लोड करें'),
      text: l3('Weigh the crops and put them in one load for a buyer.', 'पिकांचे वजन करा आणि खरेदीदारासाठी एका भारात घाला.', 'फसलें तौलें और खरीदार के लिए एक लोड में रखें।'),
    },
    {
      icon: 'wallet',
      title: l3('Pay each farmer', 'प्रत्येक शेतकऱ्याला पैसे द्या', 'हर किसान को भुगतान करें'),
      text: l3('When the buyer confirms, the app works out each share.', 'खरेदीदाराने मान्य केल्यावर ॲप प्रत्येकाचा वाटा काढते.', 'खरीदार की पुष्टि के बाद ऐप हर हिस्सा निकालता है।'),
    },
  ],
  buyer: [
    {
      icon: 'list',
      title: l3('Say what you need', 'काय हवे ते सांगा', 'क्या चाहिए बताएँ'),
      text: l3('Crop, weight, place and your best price.', 'पीक, वजन, ठिकाण आणि तुमचा भाव.', 'फसल, वज़न, जगह और आपका भाव।'),
    },
    {
      icon: 'rupee',
      title: l3('Make an offer', 'ऑफर द्या', 'ऑफ़र दें'),
      text: l3('Pick a load that matches and send your price.', 'जुळणारा भार निवडा आणि भाव पाठवा.', 'मेल खाता लोड चुनें और भाव भेजें।'),
    },
    {
      icon: 'check',
      title: l3('Confirm when it arrives', 'माल आल्यावर कळवा', 'माल आने पर पुष्टि करें'),
      text: l3('Check weight and quality. Farmers are paid after this.', 'वजन आणि दर्जा तपासा. यानंतर शेतकऱ्यांना पैसे मिळतात.', 'वज़न और गुणवत्ता जाँचें। इसके बाद किसानों को पैसे मिलते हैं।'),
    },
  ],
  storage: [
    {
      icon: 'warehouse',
      title: l3('Keep your rooms up to date', 'खोल्यांची माहिती ताजी ठेवा', 'कमरों की जानकारी ताज़ा रखें'),
      text: l3('Free space, price and temperature.', 'रिकामी जागा, दर आणि तापमान.', 'खाली जगह, दाम और तापमान।'),
    },
    {
      icon: 'check',
      title: l3('Answer each booking', 'प्रत्येक बुकिंगला उत्तर द्या', 'हर बुकिंग का जवाब दें'),
      text: l3('Say yes or no. The farmer sees it at once.', 'होय किंवा नाही सांगा. शेतकऱ्याला लगेच दिसते.', 'हाँ या ना कहें। किसान को तुरंत दिखता है।'),
    },
    {
      icon: 'box',
      title: l3('Mark arrival and exit', 'माल आला आणि गेला ते नोंदवा', 'आने और जाने की एंट्री करें'),
      text: l3('Press one button when a crop comes in or goes out.', 'पीक आत आले किंवा बाहेर गेले की एक बटण दाबा.', 'फसल आए या जाए तो एक बटन दबाएँ।'),
    },
  ],
  transport: [
    {
      icon: 'truck',
      title: l3('Add your trip', 'तुमची फेरी जोडा', 'अपनी यात्रा जोड़ें'),
      text: l3('From, to, time, free space and price.', 'कुठून, कुठे, वेळ, रिकामी जागा आणि दर.', 'कहाँ से, कहाँ तक, समय, खाली जगह और दाम।'),
    },
    {
      icon: 'check',
      title: l3('Answer each booking', 'प्रत्येक बुकिंगला उत्तर द्या', 'हर बुकिंग का जवाब दें'),
      text: l3('Say yes or no to each farmer who wants space.', 'जागा मागणाऱ्या प्रत्येक शेतकऱ्याला होय किंवा नाही सांगा.', 'जगह माँगने वाले हर किसान को हाँ या ना कहें।'),
    },
    {
      icon: 'route',
      title: l3('Press one button at each stop', 'प्रत्येक थांब्यावर एक बटण दाबा', 'हर पड़ाव पर एक बटन दबाएँ'),
      text: l3('Picked up, on the way, delivered. Everyone can follow.', 'उचलले, वाटेत, पोहोचले. सर्वांना दिसते.', 'उठाया, रास्ते में, पहुँचा। सबको दिखता है।'),
    },
  ],
  operator: [
    {
      icon: 'alert',
      title: l3('Look at red crops first', 'आधी लाल पिके पहा', 'पहले लाल फसलें देखें'),
      text: l3('They have the least time left.', 'त्यांच्याकडे सर्वात कमी वेळ आहे.', 'उनके पास सबसे कम समय है।'),
    },
    {
      icon: 'heart',
      title: l3('Suggest, do not decide', 'सुचवा, ठरवू नका', 'सुझाएँ, फ़ैसला न करें'),
      text: l3('Suggest a buyer or food bank. The farmer says yes or no.', 'खरेदीदार किंवा अन्न बँक सुचवा. शेतकरी होय किंवा नाही सांगतो.', 'खरीदार या फूड बैंक सुझाएँ। किसान हाँ या ना कहता है।'),
    },
    {
      icon: 'chart',
      title: l3('Check the results', 'निकाल तपासा', 'नतीजे देखें'),
      text: l3('Reports show what was saved and what was lost.', 'काय वाचले आणि काय गेले ते अहवालात दिसते.', 'क्या बचा और क्या गया, रिपोर्ट में दिखता है।'),
    },
  ],
};

export const STAY_SAFE: L3[] = [
  l3('Never tell anyone your PIN. Nobody from ShelfZero will ask for it.', 'तुमचा पिन कोणालाही सांगू नका. ShelfZero कडून कोणीही तो विचारणार नाही.', 'अपना पिन किसी को न बताएँ। ShelfZero से कोई भी इसे नहीं माँगेगा।'),
  l3('You never have to pay to add or sell a crop here.', 'इथे पीक जोडण्यासाठी किंवा विकण्यासाठी पैसे द्यावे लागत नाहीत.', 'यहाँ फसल जोड़ने या बेचने के लिए पैसे नहीं देने होते।'),
  l3('Nothing is sent until you press the yellow button on the last screen.', 'शेवटच्या स्क्रीनवरील पिवळे बटण दाबेपर्यंत काहीही पाठवले जात नाही.', 'आख़िरी स्क्रीन का पीला बटन दबाने तक कुछ भी नहीं भेजा जाता।'),
  l3('You can cancel until your crop is picked up. If a farmer company has already put it in a load, call them.', 'पीक उचलेपर्यंत तुम्ही रद्द करू शकता. शेतकरी कंपनीने ते आधीच ट्रकच्या मालात घेतले असेल तर त्यांना फोन करा.', 'फसल उठाए जाने तक आप रद्द कर सकते हैं। किसान कंपनी ने उसे पहले ही लोड में डाल दिया हो, तो उन्हें फ़ोन करें।'),
];
