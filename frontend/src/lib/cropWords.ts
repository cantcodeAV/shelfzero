import type { CropPart, CropPlace, CropView } from './crops';
import { placeName } from './places';
import { l3, type L3, type Words } from './words';

/** What kind of place it is, in one or two plain words. */
export const PLACE_KIND: Record<string, L3> = {
  mandi: l3('Market (mandi)', 'बाजार समिती (मंडी)', 'मंडी'),
  buyer: l3('Buyer', 'खरेदीदार', 'खरीदार'),
  factory: l3('Food factory', 'प्रक्रिया कारखाना', 'फूड फैक्ट्री'),
  food_bank: l3('Food bank (feeds people in need)', 'अन्न बँक (गरजूंना जेवण देते)', 'फूड बैंक (ज़रूरतमंदों को खाना देता है)'),
  animal_feed: l3('Cattle feed', 'जनावरांचा चारा', 'पशु आहार'),
  compost: l3('Compost', 'कंपोस्ट खत', 'कम्पोस्ट खाद'),
  disposal: l3('Safe disposal', 'सुरक्षित विल्हेवाट', 'सुरक्षित निपटान'),
  safety_hold: l3('Safety check', 'सुरक्षा तपासणी', 'सुरक्षा जाँच'),
  store: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
  group: l3('Farmer company', 'शेतकरी कंपनी', 'किसान कंपनी'),
};

export const PERSON_KIND: Record<string, L3> = {
  aggregator: l3('Farmer company', 'शेतकरी कंपनी', 'किसान कंपनी'),
  operator: l3('ShelfZero team', 'ShelfZero टीम', 'ShelfZero टीम'),
  storage: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
  transport: l3('Truck company', 'ट्रक कंपनी', 'ट्रक कंपनी'),
  driver: l3('Truck driver', 'ट्रक चालक', 'ट्रक ड्राइवर'),
  buyer: l3('Buyer', 'खरेदीदार', 'खरीदार'),
};

/** Each step as it reads when done, and as it reads while we wait for it. */
const STEP: Record<string, { done: L3; wait: L3 }> = {
  group_asked: { done: l3('{who} asked for your crop', '{who} ने तुमचे पीक मागितले', '{who} ने आपकी फसल माँगी'), wait: l3('{who} asks for your crop', '{who} तुमचे पीक मागेल', '{who} आपकी फसल माँगेगी') },
  someone_asked: { done: l3('{who} suggested this', '{who} ने हे सुचवले', '{who} ने यह सुझाया'), wait: l3('{who} suggests a place', '{who} जागा सुचवेल', '{who} जगह सुझाएगी') },
  you_said_yes: { done: l3('You said yes', 'तुम्ही हो म्हणालात', 'आपने हाँ कहा'), wait: l3('You say yes or no', 'तुम्ही हो किंवा नाही सांगा', 'आप हाँ या ना कहें') },
  you_chose: { done: l3('You chose {place}', 'तुम्ही {place} निवडले', 'आपने {place} को चुना'), wait: l3('You choose', 'तुम्ही निवडा', 'आप चुनें') },
  you_asked_group: { done: l3('You offered it to {who}', 'तुम्ही {who} ला पीक दिले', 'आपने {who} को फसल दी'), wait: l3('You offer it to {who}', 'तुम्ही {who} ला पीक द्या', 'आप {who} को फसल दें') },
  group_said_yes: { done: l3('{who} said yes', '{who} ने होकार दिला', '{who} ने हाँ कहा'), wait: l3('{who} will answer', '{who} उत्तर देईल', '{who} जवाब देगी') },
  group_picked_up: { done: l3('{who} picked up your crop', '{who} ने पीक नेले', '{who} फसल ले गई'), wait: l3('{who} will come to pick up your crop', '{who} पीक न्यायला येईल', '{who} फसल लेने आएगी') },
  buyer_found: { done: l3('Buyer: {place}', 'खरेदीदार: {place}', 'खरीदार: {place}'), wait: l3('{who} will find a buyer', '{who} खरेदीदार शोधेल', '{who} खरीदार ढूँढेगी') },
  on_the_way: { done: l3('It left on a truck', 'ट्रकने निघाले', 'ट्रक से निकल गई'), wait: l3('A truck will take it to the buyer', 'ट्रक खरेदीदाराकडे नेईल', 'ट्रक खरीदार के पास ले जाएगा') },
  reached_buyer: { done: l3('It reached the buyer', 'खरेदीदाराकडे पोहोचले', 'खरीदार के पास पहुँच गई'), wait: l3('It will reach the buyer', 'खरेदीदाराकडे पोहोचेल', 'खरीदार के पास पहुँचेगी') },
  money_paid: { done: l3('You were paid', 'तुम्हाला पैसे मिळाले', 'आपको पैसे मिल गए'), wait: l3('You will get your money', 'तुम्हाला पैसे मिळतील', 'आपको पैसे मिलेंगे') },
  picked_up: { done: l3('Your crop was picked up', 'पीक उचलले', 'फसल उठा ली गई'), wait: l3('Your crop will be picked up', 'पीक उचलले जाईल', 'फसल उठाई जाएगी') },
  reached_place: { done: l3('It reached {place}', '{place} येथे पोहोचले', '{place} पहुँच गई'), wait: l3('It will reach {place}', '{place} येथे पोहोचेल', '{place} पहुँचेगी') },
  you_asked_store: { done: l3('You asked for a place', 'तुम्ही जागा मागितली', 'आपने जगह माँगी'), wait: l3('You ask for a place', 'तुम्ही जागा मागा', 'आप जगह माँगें') },
  store_said_yes: { done: l3('The store said yes', 'शीतगृहाने होकार दिला', 'कोल्ड स्टोरेज ने हाँ कहा'), wait: l3('The store will answer', 'शीतगृह उत्तर देईल', 'कोल्ड स्टोरेज जवाब देगा') },
  in_store: { done: l3('Your crop is in the store', 'पीक शीतगृहात आहे', 'फसल कोल्ड स्टोरेज में है'), wait: l3('You bring the crop to the store', 'पीक शीतगृहात आणा', 'फसल कोल्ड स्टोरेज में लाएँ') },
  taken_out: { done: l3('Taken out of the store', 'शीतगृहातून बाहेर काढले', 'कोल्ड स्टोरेज से निकाली गई'), wait: l3('You take it out when you sell', 'विकताना बाहेर काढा', 'बेचते समय बाहर निकालें') },
  you_asked_truck: { done: l3('You asked for a truck', 'तुम्ही ट्रक मागितला', 'आपने ट्रक माँगा'), wait: l3('You ask for a truck', 'तुम्ही ट्रक मागा', 'आप ट्रक माँगें') },
  driver_said_yes: { done: l3('The truck is confirmed', 'ट्रक नक्की झाला', 'ट्रक पक्का हो गया'), wait: l3('The driver will answer', 'चालक उत्तर देईल', 'ड्राइवर जवाब देगा') },
  truck_given: { done: l3('A truck was arranged', 'ट्रकची सोय झाली', 'ट्रक की व्यवस्था हो गई'), wait: l3('A truck is arranged', 'ट्रकची सोय होईल', 'ट्रक की व्यवस्था होगी') },
  held_for_safety: { done: l3('Kept aside for a safety check', 'सुरक्षा तपासणीसाठी बाजूला ठेवले', 'सुरक्षा जाँच के लिए अलग रखी गई'), wait: l3('Kept aside for a safety check', 'सुरक्षा तपासणीसाठी बाजूला ठेवले', 'सुरक्षा जाँच के लिए अलग रखी गई') },
  thrown_away: { done: l3('It was not safe to eat, so it was removed', 'खाण्यास सुरक्षित नव्हते, म्हणून काढून टाकले', 'खाने लायक नहीं थी, इसलिए हटा दी गई'), wait: l3('It is removed safely', 'सुरक्षितपणे काढले जाईल', 'सुरक्षित तरीके से हटाई जाएगी') },
  safety_check: { done: l3('The safety check is done', 'सुरक्षा तपासणी झाली', 'सुरक्षा जाँच हो गई'), wait: l3('Our team checks if it is safe', 'आमची टीम पीक सुरक्षित आहे का ते तपासते', 'हमारी टीम जाँचती है कि फसल सुरक्षित है या नहीं') },
};

const fallback = {
  who: l3('The farmer company', 'शेतकरी कंपनी', 'किसान कंपनी'),
  place: l3('the buyer', 'खरेदीदार', 'खरीदार'),
};

export function stepText(t: Words, part: CropPart, code: string, done: boolean): string {
  const s = STEP[code];
  if (!s) return '';
  return t.w(done ? s.done : s.wait, {
    who: part.with?.name || part.asked_by?.name || t.w(fallback.who),
    place: placeName(t.lang, part.place?.id, part.place?.name) || t.w(fallback.place),
  });
}

/** The title of one part of a harvest: what is happening to these quintals. */
export function partTitle(t: Words, part: CropPart): string {
  const q = t.weight(part.qty_q);
  const place = placeName(t.lang, part.place?.id, part.place?.name) || t.w(fallback.place);
  const who = part.with?.name || t.w(fallback.who);
  const done = part.state === 'done';
  if (part.kind === 'donation') return t.w(done ? l3('{q} given to {place}', '{q} {place} ला दिले', '{q} {place} को दिया') : l3('{q} going to {place}', '{q} {place} कडे जात आहे', '{q} {place} को जा रहा है'), { q, place });
  if (part.kind === 'direct') return t.w(done ? l3('{q} sold to {place}', '{q} {place} ला विकले', '{q} {place} को बेचा') : l3('{q} for {place}', '{q} {place} साठी', '{q} {place} के लिए'), { q, place });
  if (part.kind === 'group') return t.w(l3('{q} with {who}', '{q} {who} कडे', '{q} {who} के पास'), { q, who });
  if (part.kind === 'store') return t.w(l3('{q} in cold storage', '{q} शीतगृहात', '{q} कोल्ड स्टोरेज में'), { q });
  if (part.kind === 'truck') return t.w(l3('Truck for {q}', '{q} साठी ट्रक', '{q} के लिए ट्रक'), { q });
  return t.w(l3('{q} under a safety check', '{q} सुरक्षा तपासणीत', '{q} सुरक्षा जाँच में'), { q });
}

/** The question a farmer answers with yes or no. */
export function askText(t: Words, part: CropPart): string {
  const slots = {
    who: part.asked_by?.name || part.with?.name || t.w(fallback.who),
    q: t.weight(part.qty_q),
    place: placeName(t.lang, part.place?.id, part.place?.name) || t.w(fallback.place),
    inr: t.money(part.money.net_inr ?? 0),
  };
  if (part.kind === 'donation')
    return t.w(l3('{who} asks: can {q} go to {place} as a gift? You will not be paid for it.', '{who} विचारते: {q} {place} ला दान द्यायचे का? याचे पैसे मिळणार नाहीत.', '{who} पूछती है: क्या {q} {place} को दान दें? इसके पैसे नहीं मिलेंगे।'), slots);
  if (part.kind === 'group' && !part.money.net_inr)
    return t.w(l3('{who} wants to pick up {q} of your crop. Do you agree?', '{who} ला तुमचे {q} पीक न्यायचे आहे. चालेल का?', '{who} आपकी {q} फसल लेना चाहती है। क्या आप सहमत हैं?'), slots);
  if (part.kind === 'group')
    return t.w(l3('{who} wants to pick up {q} and pay about {inr}. Do you agree?', '{who} ला {q} न्यायचे आहे आणि सुमारे {inr} देईल. चालेल का?', '{who} {q} लेना चाहती है और लगभग {inr} देगी। क्या आप सहमत हैं?'), slots);
  return t.w(l3('{who} asks: sell {q} to {place} for about {inr}?', '{who} विचारते: {q} {place} ला सुमारे {inr} ला विकायचे का?', '{who} पूछती है: {q} {place} को लगभग {inr} में बेचें?'), slots);
}

export interface Headline {
  text: string;
  /** Button words and where it leads. Empty when there is nothing to do. */
  go?: { label: string; to: string };
  urgent: boolean;
}

const WAIT: Record<string, L3> = {
  group: l3('Nothing to do now. Next: {step}.', 'आता काही करायचे नाही. पुढे: {step}.', 'अभी कुछ नहीं करना है। आगे: {step}।'),
};

/** One sentence that says what is going on with a crop, and the one button that helps. */
export function headline(t: Words, c: CropView): Headline {
  const h = c.headline;
  const part = c.parts.find((p) => p.part_id === h.part_id);
  const here = `/crop/${c.lot_id}`;
  const see = { label: t.w(l3('See where it is', 'पीक कुठे आहे ते पहा', 'देखें फसल कहाँ है')), to: here };
  const left = t.timeLeft(c.hours_left);
  switch (h.code) {
    case 'answer':
      return { text: part ? askText(t, part) : '', go: { label: t.w(l3('Answer', 'उत्तर द्या', 'जवाब दें')), to: here }, urgent: true };
    case 'safety_hold':
      return { text: t.w(l3('Kept aside for a safety check. Our team will tell you the result.', 'सुरक्षा तपासणीसाठी बाजूला ठेवले आहे. निकाल आम्ही सांगू.', 'सुरक्षा जाँच के लिए अलग रखी है। नतीजा हम बताएँगे।')), go: see, urgent: true };
    case 'choose':
      return {
        text: h.urgent
          ? t.w(l3('Sell it or keep it cold soon. It stays fresh for {left}.', 'लवकर विका किंवा थंड ठेवा. पीक {left} ताजे राहील.', 'जल्दी बेचें या ठंडा रखें। फसल {left} ताज़ा रहेगी।'), { left })
          : t.w(l3('Now choose who to sell {q} to.', 'आता {q} कोणाला विकायचे ते निवडा.', 'अब चुनें कि {q} किसे बेचना है।'), { q: t.weight(c.undecided_q) }),
        go: { label: t.w(l3('See who pays most', 'जास्त पैसे कोण देतो पहा', 'देखें कौन ज़्यादा देता है')), to: `/decisions?lot=${c.lot_id}` },
        urgent: Boolean(h.urgent),
      };
    case 'bring_to_store':
      return { text: t.w(l3('The store said yes. Bring your crop to {place}.', 'शीतगृहाने होकार दिला. पीक {place} येथे आणा.', 'कोल्ड स्टोरेज ने हाँ कहा। फसल {place} लाएँ।'), { place: part?.place?.name ?? '' }), go: { label: t.w(l3('See the way', 'रस्ता पहा', 'रास्ता देखें')), to: here }, urgent: false };
    case 'in_store':
      return { text: t.w(l3('Safe in {place}. Sell when the price is good.', '{place} मध्ये सुरक्षित. चांगला भाव आला की विका.', '{place} में सुरक्षित। अच्छा भाव आने पर बेचें।'), { place: c.at?.name ?? '' }), go: { label: t.w(l3('See who pays most', 'जास्त पैसे कोण देतो पहा', 'देखें कौन ज़्यादा देता है')), to: `/decisions?lot=${c.lot_id}` }, urgent: false };
    case 'store_ending':
      return { text: t.w(l3('Your time in the store ends {day}. Sell it or keep it longer.', 'शीतगृहातील मुदत {day} संपते. विका किंवा मुदत वाढवा.', 'कोल्ड स्टोरेज का समय {day} खत्म होता है। बेचें या समय बढ़ाएँ।'), { day: t.dayIn(c.at?.until) }), go: { label: t.w(l3('Decide now', 'आता ठरवा', 'अभी तय करें')), to: `/decisions?lot=${c.lot_id}` }, urgent: true };
    case 'book_store':
      return { text: t.w(l3('You want to keep it for a few days. Now book a cold room.', 'तुम्हाला काही दिवस ठेवायचे आहे. आता शीतगृह ठरवा.', 'आप कुछ दिन रखना चाहते हैं। अब कोल्ड रूम बुक करें।')), go: { label: t.w(l3('Book a cold room', 'शीतगृह ठरवा', 'कोल्ड रूम बुक करें')), to: `/storage?lot=${c.lot_id}&days=${c.plan?.days || 3}` }, urgent: false };
    case 'book_truck':
      return { text: t.w(l3('You chose {place}. Now book a truck to take it there.', 'तुम्ही {place} निवडले. आता तिथे नेण्यासाठी ट्रक ठरवा.', 'आपने {place} चुना। अब वहाँ ले जाने के लिए ट्रक बुक करें।'), { place: placeName(t.lang, c.plan?.place_id, c.plan?.place.name) }), go: { label: t.w(l3('Book a truck', 'ट्रक ठरवा', 'ट्रक बुक करें')), to: `/dispatch?lot=${c.lot_id}&buyer=${encodeURIComponent(c.plan?.place_id ?? '')}` }, urgent: false };
    case 'money_due':
      // Sold, but nobody has worked out the amount yet. Never show ₹0.
      if (!(part?.money.left_inr ?? part?.money.net_inr)) {
        return { text: t.w(l3('Sold. Your farmer company is now working out your money.', 'विकले. तुमची शेतकरी कंपनी आता पैशांचा हिशोब करत आहे.', 'बिक गई। आपकी किसान कंपनी अब पैसों का हिसाब कर रही है।')), go: see, urgent: false };
      }
      return { text: t.w(l3('Sold. {inr} is on its way to you.', 'विकले. {inr} तुम्हाला मिळायचे आहेत.', 'बिक गई। {inr} आपको मिलने वाले हैं।'), { inr: t.money(part?.money.left_inr ?? part?.money.net_inr ?? 0) }), go: see, urgent: false };
    case 'finished': {
      const ride = c.parts.find((p) => p.kind === 'truck' && p.place?.type === 'mandi');
      // At a mandi the trader pays the farmer there, so the app never sees that money.
      if (c.money.paid_inr <= 0 && ride) {
        return {
          text: t.w(l3('It reached {place}. You are paid at the market. Ask for a receipt.', '{place} येथे पोहोचले. पैसे बाजारातच मिळतात. पावती मागा.', '{place} पहुँच गई। पैसे मंडी में ही मिलते हैं। रसीद माँगें।'), { place: placeName(t.lang, ride.place?.id, ride.place?.name) }),
          go: { label: t.w(l3('See the record', 'नोंद पहा', 'रिकॉर्ड देखें')), to: here },
          urgent: false,
        };
      }
      return { text: c.money.paid_inr > 0 ? t.w(l3('Finished. You received {inr}.', 'पूर्ण झाले. तुम्हाला {inr} मिळाले.', 'पूरा हुआ। आपको {inr} मिले।'), { inr: t.money(c.money.paid_inr) }) : t.w(l3('Finished.', 'पूर्ण झाले.', 'पूरा हुआ।')), go: { label: t.w(l3('See the record', 'नोंद पहा', 'रिकॉर्ड देखें')), to: here }, urgent: false };
    }
    default:
      return { text: t.w(WAIT.group, { step: part?.now ? stepText(t, part, part.now, false) : '' }), go: see, urgent: false };
  }
}

const NEWS: Record<string, L3> = {
  group_said_no: l3('{name} could not take {q}. Choose someone else.', '{name} {q} घेऊ शकली नाही. दुसरे निवडा.', '{name} {q} नहीं ले सकी। किसी और को चुनें।'),
  store_said_no: l3('{name} has no place for {q}. Choose another store.', '{name} कडे {q} साठी जागा नाही. दुसरे शीतगृह निवडा.', '{name} में {q} के लिए जगह नहीं है। दूसरा कोल्ड स्टोरेज चुनें।'),
  truck_said_no: l3('{name} cannot take {q}. Choose another truck.', '{name} {q} नेऊ शकत नाही. दुसरा ट्रक निवडा.', '{name} {q} नहीं ले जा सकता। दूसरा ट्रक चुनें।'),
  buyer_said_no: l3('{name} did not buy {q}. The farmer company is looking for another buyer.', '{name} ने {q} घेतले नाही. शेतकरी कंपनी दुसरा खरेदीदार शोधत आहे.', '{name} ने {q} नहीं खरीदा। किसान कंपनी दूसरा खरीदार ढूँढ रही है।'),
};
export const newsText = (t: Words, n: CropView['news'][number]): string =>
  NEWS[n.code] ? t.w(NEWS[n.code], { name: n.name, q: t.weight(n.qty_q) }) : '';

export const mapLink = (p: CropPlace): string | null =>
  p.lat !== null && p.lng !== null && p.sure !== false ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : null;

export const GROUP_COSTS = l3('The company may take its truck and handling costs out of this. Ask them first.', 'कंपनी यातून ट्रक आणि हमालीचा खर्च कापू शकते. आधी विचारा.', 'कंपनी इसमें से ट्रक और मज़दूरी का ख़र्च काट सकती है। पहले पूछ लें।');

export const GRADE: Record<string, L3> = {
  A: l3('Very good', 'खूप चांगले', 'बहुत अच्छी'),
  B: l3('Good', 'चांगले', 'अच्छी'),
  C: l3('Some marks or soft', 'थोडे डाग किंवा मऊ', 'थोड़े दाग या नरम'),
};

export const KEEP: Record<string, L3> = {
  ambient: l3('In the shade', 'सावलीत', 'छाँव में'),
  zecc: l3('Brick cool room', 'विटांची थंड खोली', 'ईंट का ठंडा कमरा'),
  evaporative: l3('Water-cooled room', 'पाण्याने थंड खोली', 'पानी से ठंडा कमरा'),
  solar: l3('Solar cool room', 'सौर थंड खोली', 'सोलर ठंडा कमरा'),
  cold: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
  reefer: l3('Cold truck', 'थंड ट्रक', 'ठंडा ट्रक'),
};
