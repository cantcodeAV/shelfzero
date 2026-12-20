import { l3, type L3, type Words } from './words';
import { friendlyStage, friendlyStatus } from '../utils/friendlyNames';

const STATUS: Record<string, L3> = {
  REQUESTED: l3('Waiting for answer', 'उत्तराची वाट', 'जवाब का इंतज़ार'),
  BOOKED: l3('Booked', 'ठरले', 'बुक हो गया'),
  IN_TRANSIT: l3('On the road', 'वाटेत आहे', 'रास्ते में'),
  DELIVERED: l3('Delivered', 'पोहोचले', 'पहुँच गया'),
  STORED: l3('Stored', 'साठवलेले', 'रखा हुआ'),
  TAKEN_OUT: l3('Taken out', 'बाहेर नेले', 'ले गए'),
  APPROVED: l3('Approved', 'मंजूर', 'मंज़ूर'),
  RECEIVED_IN_STORAGE: l3('Stored', 'साठवलेले', 'रखा हुआ'),
  RELEASE_REQUESTED: l3('Pickup asked', 'नेण्याची विनंती', 'लेने का अनुरोध'),
  RELEASED: l3('Taken out', 'बाहेर नेले', 'ले गए'),
  REJECTED: l3('Declined', 'नाकारले', 'मना किया'),
  CANCELLED: l3('Cancelled', 'रद्द', 'रद्द'),
  READY_FOR_BUYER: l3('Ready to buy', 'खरेदीसाठी तयार', 'खरीदने के लिए तैयार'),
  ORDER_PENDING: l3('Offer sent', 'ऑफर आली', 'ऑफ़र आया'),
  OFFER_PENDING: l3('Waiting for answer', 'उत्तराची वाट', 'जवाब का इंतज़ार'),
  ACCEPTED: l3('Accepted', 'स्वीकारले', 'स्वीकार हुआ'),
  PARTIALLY_FULFILLED: l3('Part received', 'अर्धा माल आला', 'आधा माल मिला'),
  COMPLETED: l3('All received', 'सर्व मिळाले', 'सब मिल गया'),
  DISPUTED: l3('Problem reported', 'तक्रार नोंदवली', 'दिक्कत दर्ज हुई'),
  OPEN: l3('Open', 'चालू', 'चालू'),
  FULFILLED: l3('Done', 'पूर्ण', 'पूर्ण'),
};

export const statusText = (t: Words, status: string | null | undefined): string => {
  const key = String(status ?? '').toUpperCase();
  return STATUS[key] ? t.w(STATUS[key]) : friendlyStatus(status ?? '');
};

const READING_MODE: Record<string, L3> = {
  PHYSICAL_SENSOR: l3('Live sensor', 'थेट सेन्सर', 'लाइव सेंसर'),
  SIMULATED: l3('Estimated', 'अंदाजित', 'अनुमानित'),
  SIMULATED_TELEMETRY: l3('Estimated', 'अंदाजित', 'अनुमानित'),
  DEFAULT_AMBIENT: l3('Estimated', 'अंदाजित', 'अनुमानित'),
};

export const readingModeText = (t: Words, mode: string | null | undefined): string => {
  const key = String(mode ?? '').toUpperCase();
  return READING_MODE[key] ? t.w(READING_MODE[key]) : t.w(l3('Estimated', 'अंदाजित', 'अनुमानित'));
};

export const unitText = (t: Words, unit: string | null | undefined): string => {
  const raw = String(unit ?? '').toLowerCase();
  if (raw.includes('week')) return t.w(l3('per week', 'प्रति आठवडा', 'प्रति हफ़्ता'));
  if (raw.includes('day') && raw.includes('q')) return t.w(l3('per quintal / day', 'प्रति क्विंटल / दिवस', 'प्रति क्विंटल / दिन'));
  if (raw.includes('q')) return t.w(l3('per quintal', 'प्रति क्विंटल', 'प्रति क्विंटल'));
  if (raw.includes('crate')) return t.w(l3('per crate', 'प्रति क्रेट', 'प्रति क्रेट'));
  if (raw.includes('day')) return t.w(l3('per day', 'प्रति दिवस', 'प्रति दिन'));
  return raw ? `per ${raw}` : '';
};

const GRADE_MAP: Record<string, L3> = {
  A: l3('Grade A', 'प्रत अ', 'ग्रेड A'),
  B: l3('Grade B', 'प्रत ब', 'ग्रेड B'),
  C: l3('Grade C', 'प्रत क', 'ग्रेड C'),
};

export const gradeText = (t: Words, grade: string | null | undefined): string => {
  const key = String(grade ?? '').trim().toUpperCase();
  return GRADE_MAP[key] ? t.w(GRADE_MAP[key]) : key ? `Grade ${key}` : '';
};

const TIER_MAP: Record<string, L3> = {
  cold: l3('Cold room', 'शीतगृह', 'कोल्ड रूम'),
  solar: l3('Solar cool', 'सौर थंड खोली', 'सोलर ठंडा कमरा'),
  evaporative: l3('Water cool', 'पाण्याने थंड', 'पानी से ठंडा'),
  zecc: l3('Brick cool', 'विटांची खोली', 'ईंट का कमरा'),
  ambient: l3('Shade', 'सावली', 'छाँव'),
  reefer: l3('Cold truck', 'थंड ट्रक', 'ठंडा ट्रक'),
};

export const storageTierText = (t: Words, tier: string | null | undefined): string => {
  const key = String(tier ?? '').trim().toLowerCase();
  return TIER_MAP[key] ? t.w(TIER_MAP[key]) : String(tier ?? '');
};

const STAGE: Record<string, L3> = {
  HARVESTED: l3('Picked', 'काढणी', 'तुड़ाई'),
  LISTED_FOR_AGGREGATION: l3('Offered to company', 'कंपनीला पाठवले', 'कंपनी को भेजा'),
  CONSIGNMENT_CREATED: l3('Bundle made', 'गट तयार', 'बंडल बना'),
  BUYER_OFFER_CREATED: l3('Offer sent', 'ऑफर पाठवली', 'ऑफ़र भेजा'),
  BUYER_OFFER_ACCEPTED: l3('Offer accepted', 'ऑफर स्वीकारली', 'ऑफ़र स्वीकार'),
  BUYER_ORDER_COMPLETED: l3('Delivery confirmed', 'माल मिळाला', 'माल मिल गया'),
  BUYER_ORDER_DISPUTED: l3('Problem reported', 'तक्रार नोंदवली', 'समस्या दर्ज'),
  BUYER_ORDER_CANCELLED: l3('Order cancelled', 'ऑर्डर रद्द', 'ऑर्डर रद्द'),
  BUYER_DEMAND_POSTED: l3('Requirement posted', 'मागणी टाकली', 'माँग भेजी'),
  STORAGE_BOOKED: l3('Storage booked', 'शीतगृह ठरले', 'स्टोरेज बुक'),
  STORAGE_RECEIVED: l3('Stored', 'साठवलेले', 'रखा हुआ'),
  STORAGE_RELEASED: l3('Taken out', 'बाहेर नेले', 'ले गए'),
  TRANSPORT_BOOKED: l3('Truck booked', 'ट्रक ठरला', 'ट्रक बुक'),
  TRANSPORT_DISPATCHED: l3('On the road', 'वाटेत', 'रास्ते में'),
  TRANSPORT_DELIVERED: l3('Delivered', 'पोहोचले', 'पहुँच गया'),
};

export const stageText = (t: Words, eventType: string | null | undefined): string => {
  const key = String(eventType ?? '').toUpperCase();
  return STAGE[key] ? t.w(STAGE[key]) : friendlyStage(eventType ?? '', t.lang);
};
