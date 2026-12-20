import { friendlyMessage, friendlyPlace } from '../utils/friendlyNames';
import { GRADE } from './cropWords';
import { l3, type L3, type Words } from './words';

/**
 * The saved record is never changed: it keeps the exact sentence the server wrote.
 * Here that sentence is only said again in plain words, in the reader's language.
 */
type Say = (t: Words, m: RegExpMatchArray) => string;

const Q = '([\\d.]+)q';
const q = (t: Words, raw: string | undefined) => t.weight(Number(raw ?? 0));
const inr = (t: Words, raw: string | undefined) => t.money(Number((raw ?? '0').replace(/,/g, '')));
const place = (raw: string | undefined) => friendlyPlace((raw ?? '').trim());
const say = (t: Words, text: L3, slots?: Record<string, string>) => t.w(text, slots);

const RULES: Array<[RegExp, Say]> = [
  [
    new RegExp(`^(.+?) logged ${Q} Grade-([ABC]) (\\w+)`),
    (t, m) =>
      say(t, l3('{who} added {what}. Looks: {grade}.', '{who} यांनी {what} नोंदवले. दर्जा: {grade}.', '{who} ने {what} जोड़ी। हालत: {grade}।'), {
        who: m[1],
        what: t.cropWeight(m[4], Number(m[2])),
        grade: GRADE[m[3]] ? t.w(GRADE[m[3]]) : m[3],
      }),
  ],
  [
    new RegExp(`^(?:Logged|Registered) ${Q} (\\w+) \\(Grade ([ABC])\\)`),
    (t, m) =>
      say(t, l3('{what} added. Looks: {grade}.', '{what} नोंदवले. दर्जा: {grade}.', '{what} जोड़ी गई। हालत: {grade}।'), {
        what: t.cropWeight(m[2], Number(m[1])),
        grade: GRADE[m[3]] ? t.w(GRADE[m[3]]) : m[3],
      }),
  ],
  [
    new RegExp(`^(.+?) asked the farmer for ${Q}`),
    (t, m) => say(t, l3('{who} asked the farmer for {q}.', '{who} ने शेतकऱ्याकडे {q} मागितले.', '{who} ने किसान से {q} माँगा।'), { who: m[1], q: q(t, m[2]) }),
  ],
  [
    new RegExp(`^(.+?) said (yes|no) to ${Q}(?: for (.+))?`),
    (t, m) =>
      say(
        t,
        m[2] === 'yes'
          ? l3('{who} said yes to {q}.', '{who} यांनी {q} साठी होकार दिला.', '{who} ने {q} के लिए हाँ कहा।')
          : l3('{who} said no to {q}.', '{who} यांनी {q} साठी नकार दिला.', '{who} ने {q} के लिए मना किया।'),
        { who: m[1], q: q(t, m[3]) },
      ),
  ],
  [
    new RegExp(`^(.+?) accepted ${Q}`),
    (t, m) => say(t, l3('{who} will take {q}.', '{who} {q} घेईल.', '{who} {q} लेगी।'), { who: m[1], q: q(t, m[2]) }),
  ],
  [
    new RegExp(`^Listed ${Q} (\\w+) to (.+?)(?: at ₹([\\d,.]+)/q)?$`),
    (t, m) =>
      m[4]
        ? say(t, l3('{what} offered to {who} for {inr} a quintal.', '{what} {who} ला {inr} प्रति क्विंटल दराने दिले.', '{what} {who} को {inr} प्रति क्विंटल पर दी।'), { what: t.cropWeight(m[2], Number(m[1])), who: m[3], inr: inr(t, m[4]) })
        : say(t, l3('{what} offered to {who}.', '{what} {who} ला दिले.', '{what} {who} को दी।'), { what: t.cropWeight(m[2], Number(m[1])), who: m[3] }),
  ],
  [
    /^Collection requested|^Collection request /,
    (t) => say(t, l3('The farmer company was asked to pick up this crop.', 'शेतकरी कंपनीला पीक नेण्यास सांगितले.', 'किसान कंपनी से फसल ले जाने को कहा गया।')),
  ],
  [
    new RegExp(`^Collection (accepted|partially_accepted|rejected|cancelled|collected) \\(${Q}\\)`),
    (t, m) =>
      say(
        t,
        m[1] === 'collected'
          ? l3('The farmer company picked up {q}.', 'शेतकरी कंपनीने {q} नेले.', 'किसान कंपनी {q} ले गई।')
          : m[1] === 'rejected' || m[1] === 'cancelled'
            ? l3('This pick-up will not happen. The crop is still with the farmer.', 'हे पीक नेले जाणार नाही. पीक शेतकऱ्याकडेच आहे.', 'यह फसल नहीं ले जाई जाएगी। फसल किसान के पास ही है।')
            : l3('The farmer company will pick up {q}.', 'शेतकरी कंपनी {q} नेईल.', 'किसान कंपनी {q} ले जाएगी।'),
        { q: q(t, m[2]) },
      ),
  ],
  [
    new RegExp(`^Collected ${Q}(?: (\\w+))?(?: (?:at|by|into) (.+))?`),
    (t, m) => say(t, l3('{q} picked up from the farmer.', 'शेतकऱ्याकडून {q} नेले.', 'किसान से {q} उठाया गया।'), { q: q(t, m[1]) }),
  ],
  [
    new RegExp(`^(?:Pooled|Included) ${Q}.*? for (.+)$`),
    (t, m) =>
      say(t, l3('{q} put in a shared load going to {place}. Every farmer’s share is kept separate.', '{q} {place} ला जाणाऱ्या एकत्र मालात ठेवले. प्रत्येक शेतकऱ्याचा हिस्सा वेगळा आहे.', '{q} {place} जाने वाले साझा माल में रखा गया। हर किसान का हिस्सा अलग है।'), {
        q: q(t, m[1]),
        place: place(m[2]),
      }),
  ],
  [
    new RegExp(`^Buyer offer created with (.+?) at ₹([\\d,.]+)/q for ${Q}`),
    (t, m) => say(t, l3('{who} offered {inr} a quintal for {q}.', '{who} ने {q} साठी {inr} प्रति क्विंटल देऊ केले.', '{who} ने {q} के लिए {inr} प्रति क्विंटल की पेशकश की।'), { who: m[1], inr: inr(t, m[2]), q: q(t, m[3]) }),
  ],
  [
    new RegExp(`^Accepted (.+?) bid \\(${Q} @ \\(amount private\\)`),
    (t, m) => say(t, l3('Sold {q} to {who}. The price is private.', '{q} {who} ला विकले. भाव खासगी आहे.', '{q} {who} को बेचा। भाव निजी है।'), { who: m[1], q: q(t, m[2]) }),
  ],
  [
    new RegExp(`^Buyer confirmed ${Q} receipt \\(Gross \\(amount private`),
    (t, m) => say(t, l3('The buyer received {q}.', 'खरेदीदाराला {q} मिळाले.', 'खरीदार को {q} मिला।'), { q: q(t, m[1]) }),
  ],
  [
    new RegExp(`^Accepted (.+?) bid \\(${Q} @ (?:Rs|₹) ?([\\d,.]+)/q\\)`),
    (t, m) => say(t, l3('Sold {q} to {who} for {inr} a quintal.', '{q} {who} ला {inr} प्रति क्विंटल दराने विकले.', '{q} {who} को {inr} प्रति क्विंटल पर बेचा।'), { who: m[1], q: q(t, m[2]), inr: inr(t, m[3]) }),
  ],
  [
    new RegExp(`^Buyer order (\\w+) \\((.+?)\\)(?:, received ${Q})?`),
    (t, m) => {
      const slots = { who: m[2], q: m[3] ? q(t, m[3]) : '' };
      if (m[1] === 'accepted') return say(t, l3('The offer from {who} was accepted.', '{who} ची ऑफर स्वीकारली.', '{who} की पेशकश मान ली गई।'), slots);
      if (m[1] === 'rejected') return say(t, l3('The offer from {who} was not accepted.', '{who} ची ऑफर स्वीकारली नाही.', '{who} की पेशकश नहीं मानी गई।'), slots);
      if (m[1] === 'cancelled') return say(t, l3('The order from {who} was cancelled.', '{who} ची ऑर्डर रद्द झाली.', '{who} का ऑर्डर रद्द हुआ।'), slots);
      if (m[1] === 'disputed') return say(t, l3('{who} reported a problem with the crop.', '{who} ने पिकाबद्दल तक्रार केली.', '{who} ने फसल में दिक्कत बताई।'), slots);
      if (m[3]) return say(t, l3('{who} received {q}.', '{who} ला {q} मिळाले.', '{who} को {q} मिला।'), slots);
      return say(t, l3('The order from {who} changed.', '{who} च्या ऑर्डरमध्ये बदल झाला.', '{who} के ऑर्डर में बदलाव हुआ।'), slots);
    },
  ],
  [
    new RegExp(`^Buyer confirmed ${Q} receipt \\(Gross (?:Rs|₹) ?([\\d,.]+)`),
    (t, m) => say(t, l3('The buyer received {q}, worth {inr}.', 'खरेदीदाराला {inr} किमतीचे {q} मिळाले.', 'खरीदार को {inr} का {q} मिला।'), { q: q(t, m[1]), inr: inr(t, m[2]) }),
  ],
  [
    new RegExp(`^Sold (?:${Q} )?(?:\\w+ )?to (.+?) at ₹([\\d,.]+)/q`),
    (t, m) =>
      m[1]
        ? say(t, l3('{q} sold to {who} for {inr} a quintal.', '{q} {who} ला {inr} प्रति क्विंटल दराने विकले.', '{q} {who} को {inr} प्रति क्विंटल पर बेचा।'), { q: q(t, m[1]), who: m[2], inr: inr(t, m[3]) })
        : say(t, l3('Sold to {who} for {inr} a quintal.', '{who} ला {inr} प्रति क्विंटल दराने विकले.', '{who} को {inr} प्रति क्विंटल पर बेचा।'), { who: m[2], inr: inr(t, m[3]) }),
  ],
  [
    /^Settlement prepared: gross ₹([\d,.]+), deductions ₹([\d,.]+), net due ₹([\d,.]+)/,
    (t, m) => say(t, l3('Sold for {a}. Costs {b}. The farmer gets {c}.', '{a} ला विकले. खर्च {b}. शेतकऱ्याला {c} मिळतील.', '{a} में बिका। ख़र्च {b}। किसान को {c} मिलेंगे।'), { a: inr(t, m[1]), b: inr(t, m[2]), c: inr(t, m[3]) }),
  ],
  [
    /^Recorded ₹([\d,.]+) via (.+?) \(status/,
    (t, m) => say(t, l3('{inr} paid to the farmer.', 'शेतकऱ्याला {inr} दिले.', 'किसान को {inr} दिए गए।'), { inr: inr(t, m[1]) }),
  ],
  [
    new RegExp(`^(?:Storage requested: |Requested |Storage requested \\()${Q} in (.+?)(?:\\)| for (\\d+) days?)`),
    (t, m) => say(t, l3('Asked to keep {q} in {place}.', '{place} मध्ये {q} ठेवण्यासाठी विचारले.', '{place} में {q} रखने के लिए पूछा।'), { q: q(t, m[1]), place: place(m[2]) }),
  ],
  [
    /^Storage (\w+(?: \w+)*) at ([\w-]+)(?: — (.+))?$/,
    (t, m) => {
      const slots = { place: place(m[2]) };
      if (/received|checked in/.test(m[1])) return say(t, l3('The crop is inside {place}.', 'पीक {place} मध्ये ठेवले.', 'फसल {place} में रखी गई।'), slots);
      if (/release requested/.test(m[1])) return say(t, l3('The farmer wants to take the crop out of {place}.', 'शेतकऱ्याला {place} मधून पीक बाहेर काढायचे आहे.', 'किसान {place} से फसल निकालना चाहता है।'), slots);
      if (/released/.test(m[1])) return say(t, l3('The crop left {place}.', 'पीक {place} मधून बाहेर गेले.', 'फसल {place} से निकल गई।'), slots);
      if (/rejected|cancelled/.test(m[1])) return say(t, l3('No place at {place} this time.', 'या वेळी {place} मध्ये जागा नाही.', 'इस बार {place} में जगह नहीं।'), slots);
      return say(t, l3('{place} said yes.', '{place} ने होकार दिला.', '{place} ने हाँ कहा।'), slots);
    },
  ],
  [
    new RegExp(`^(?:Received|Checked in) ${Q} into (.+?)(?: \\(.*\\))?$`),
    (t, m) => say(t, l3('{q} put in {place}.', '{q} {place} मध्ये ठेवले.', '{q} {place} में रखा गया।'), { q: q(t, m[1]), place: place(m[2]) }),
  ],
  [
    /^(?:Booked micro-storage slot in|Direct storage check-in at|Moved to chamber) (.+?)(?: \(.*\))?$/,
    (t, m) => say(t, l3('Put in {place}.', '{place} मध्ये ठेवले.', '{place} में रखा गया।'), { place: place(m[1]) }),
  ],
  [
    new RegExp(`^(?:Released|Checked out) (?:${Q} )?from (.+?)(?: for .+)?$`),
    (t, m) =>
      m[1]
        ? say(t, l3('{q} taken out of {place}.', '{place} मधून {q} बाहेर काढले.', '{place} से {q} निकाला गया।'), { q: q(t, m[1]), place: place(m[2]) })
        : say(t, l3('Taken out of {place}.', '{place} मधून बाहेर काढले.', '{place} से निकाला गया।'), { place: place(m[2]) }),
  ],
  [/^Released onto /, (t) => say(t, l3('Put on the truck.', 'ट्रकमध्ये ठेवले.', 'ट्रक में रखा गया।'))],
  [
    new RegExp(`^Requested ${Q} on shared truck \\S+ \\((.+)\\)`),
    (t, m) => say(t, l3('Asked for space for {q} in a shared truck. Driver: {who}.', 'सामायिक ट्रकमध्ये {q} साठी जागा मागितली. चालक: {who}.', 'साझा ट्रक में {q} के लिए जगह माँगी। ड्राइवर: {who}।'), { q: q(t, m[1]), who: m[2] }),
  ],
  [
    new RegExp(`^(?:Requested|Booked) ${Q} on `),
    (t, m) => say(t, l3('Asked for space for {q} in a shared truck.', 'सामायिक ट्रकमध्ये {q} साठी जागा मागितली.', 'साझा ट्रक में {q} के लिए जगह माँगी।'), { q: q(t, m[1]) }),
  ],
  [
    new RegExp(`^Assigned (.+?) for ${Q} \\(driver: (.+?)\\) to (\\S+)`),
    (t, m) => say(t, l3('A truck to {place} is arranged for {q}. Driver: {who}.', '{place} ला {q} नेण्यासाठी ट्रक ठरला. चालक: {who}.', '{place} तक {q} ले जाने के लिए ट्रक तय हुआ। ड्राइवर: {who}।'), { place: place(m[4]), q: q(t, m[2]), who: m[3] }),
  ],
  [
    new RegExp(`^Assigned ${Q} to dispatch trip`),
    (t, m) => say(t, l3('A truck is arranged for {q}.', '{q} साठी ट्रक ठरला.', '{q} के लिए ट्रक तय हुआ।'), { q: q(t, m[1]) }),
  ],
  [/^(?:Dispatched on|In transit on|Pooled on) /, (t) => say(t, l3('It left on a truck.', 'ट्रकने निघाले.', 'ट्रक से निकल गई।'))],
  [
    new RegExp(`^Dispatched ${Q} on \\S+(?: towards (.+))?$`),
    (t, m) =>
      m[2]
        ? say(t, l3('{q} left on a truck to {place}.', '{q} ट्रकने {place} ला निघाले.', '{q} ट्रक से {place} के लिए निकला।'), { q: q(t, m[1]), place: place(m[2]) })
        : say(t, l3('{q} left on a truck.', '{q} ट्रकने निघाले.', '{q} ट्रक से निकला।'), { q: q(t, m[1]) }),
  ],
  [
    new RegExp(`^Delivered ${Q} (?:\\w+ )?to (.+?)(?: dock)?$`),
    (t, m) => say(t, l3('{q} reached {place}.', '{q} {place} येथे पोहोचले.', '{q} {place} पहुँचा।'), { q: q(t, m[1]), place: place(m[2]) }),
  ],
  [/^Delivered by /, (t) => say(t, l3('It reached the buyer.', 'खरेदीदाराकडे पोहोचले.', 'खरीदार के पास पहुँच गई।'))],
  [
    /^Trip \S+: delivered — received ([\d.]+)q by (.+?)(?: \(shortage\/damage: ([\d.]+)q\))?$/,
    (t, m) => {
      const main = say(t, l3('{who} received {q}.', '{who} ला {q} मिळाले.', '{who} को {q} मिला।'), { who: m[2], q: q(t, m[1]) });
      return m[3] ? `${main} ${say(t, l3('{q} was short or damaged.', '{q} कमी किंवा खराब होते.', '{q} कम या ख़राब था।'), { q: q(t, m[3]) })}` : main;
    },
  ],
  [
    /^Trip \S+?:? ([a-z][a-z_ ]*?)(?: — (.+))?$/,
    (t, m) => {
      const TRIP: Record<string, L3> = {
        'picked up': l3('The driver picked up the crop.', 'चालकाने पीक घेतले.', 'ड्राइवर ने फसल ले ली।'),
        'in transit': l3('The truck is on the road.', 'ट्रक रस्त्यावर आहे.', 'ट्रक रास्ते में है।'),
        arrived: l3('The truck has arrived.', 'ट्रक पोहोचला.', 'ट्रक पहुँच गया।'),
        delayed: l3('The truck is late.', 'ट्रकला उशीर झाला.', 'ट्रक देर से है।'),
        cancelled: l3('The trip was cancelled.', 'फेरी रद्द झाली.', 'फेरी रद्द हुई।'),
        delivered: l3('The truck reached.', 'ट्रक पोहोचला.', 'ट्रक पहुँच गया।'),
        returned: l3('The truck came back with the crop.', 'ट्रक पीक घेऊन परत आला.', 'ट्रक फसल लेकर लौट आया।'),
      };
      const known = TRIP[m[1].replace(/_/g, ' ')];
      const text = known ? say(t, known) : say(t, l3('The trip changed.', 'फेरीत बदल झाला.', 'फेरी में बदलाव हुआ।'));
      return m[2] ? `${text} ${m[2].trim()}` : text;
    },
  ],
  [
    /^Intent: (\w+) \| Buyer: (.+)$/,
    (t, m) =>
      m[1] === 'sell_now'
        ? say(t, l3('The farmer chose to sell at {place}.', 'शेतकऱ्याने {place} येथे विकायचे ठरवले.', 'किसान ने {place} में बेचना तय किया।'), { place: place(m[2]) })
        : say(t, l3('The farmer chose to keep the crop cool first, then sell at {place}.', 'शेतकऱ्याने आधी थंड ठेवून मग {place} येथे विकायचे ठरवले.', 'किसान ने पहले ठंडा रखकर फिर {place} में बेचना तय किया।'), { place: place(m[2]) }),
  ],
  [
    /^Farmer confirmed plan: (.+?) \(expected net ₹(-?[\d,.]+)\)/,
    (t, m) => say(t, l3('The farmer chose what to do. About {inr} will reach their hand.', 'शेतकऱ्याने निर्णय घेतला. सुमारे {inr} हातात येतील.', 'किसान ने तय किया। लगभग {inr} हाथ में आएँगे।'), { inr: inr(t, m[2]) }),
  ],
  [
    new RegExp(`^Rescued ${Q} to (.+?) \\(est net salvage ₹([\\d,.]+)\\)`),
    (t, m) => say(t, l3('{q} was about to spoil. It was sent to {place} and saved about {inr}.', '{q} खराब होणार होते. {place} ला पाठवून सुमारे {inr} वाचवले.', '{q} ख़राब होने वाला था। {place} भेजकर लगभग {inr} बचाए।'), { q: q(t, m[1]), place: place(m[2]), inr: inr(t, m[3]) }),
  ],
  [
    /^Diverted to (.+?) \(.+?\): salvage ₹([\d,.]+), loss avoided ₹([\d,.]+)/,
    (t, m) => say(t, l3('Sent to {place} before it spoiled. About {inr} saved.', 'खराब होण्याआधी {place} ला पाठवले. सुमारे {inr} वाचले.', 'ख़राब होने से पहले {place} भेजा। लगभग {inr} बचे।'), { place: m[1], inr: inr(t, m[3]) }),
  ],
  [
    /temp=([\d.]+)°C.*?effective_RSL=([\d.]+)h/,
    (t, m) => say(t, l3('The crop got warm ({c}°C). It stays fresh for {left}.', 'पीक गरम झाले ({c}°C). ते {left} ताजे राहील.', 'फसल गरम हो गई ({c}°C)। यह {left} ताज़ा रहेगी।'), { c: t.num(m[1]), left: t.timeLeft(Number(m[2])) }),
  ],
  [
    /^Inspection \S+: Grade ([ABC]), edible=(\w+)/,
    (t, m) =>
      say(t, /true/i.test(m[2]) ? l3('Checked by a person. Looks: {grade}. Safe to eat.', 'माणसाने तपासले. दर्जा: {grade}. खाण्यास सुरक्षित.', 'इंसान ने जाँचा। हालत: {grade}। खाने लायक।') : l3('Checked by a person. Looks: {grade}. Not safe to eat.', 'माणसाने तपासले. दर्जा: {grade}. खाण्यास सुरक्षित नाही.', 'इंसान ने जाँचा। हालत: {grade}। खाने लायक नहीं।'), {
        grade: GRADE[m[1]] ? t.w(GRADE[m[1]]) : m[1],
      }),
  ],
  [
    new RegExp(`^(?:Split ${Q}|Created child lot|Child lot)`),
    (t, m) =>
      m[1]
        ? say(t, l3('{q} was separated, so each part can go its own way.', '{q} वेगळे केले, म्हणजे प्रत्येक भाग वेगळा जाऊ शकतो.', '{q} अलग किया गया, ताकि हर हिस्सा अलग जा सके।'), { q: q(t, m[1]) })
        : say(t, l3('This is one part of a bigger harvest.', 'हा मोठ्या काढणीचा एक भाग आहे.', 'यह बड़ी फसल का एक हिस्सा है।')),
  ],
  [/^Accepted listing /, (t) => say(t, l3('The farmer company said yes.', 'शेतकरी कंपनीने होकार दिला.', 'किसान कंपनी ने हाँ कहा।'))],
  [/^Rejected listing /, (t) => say(t, l3('The farmer company said no. The crop is still with the farmer.', 'शेतकरी कंपनीने नकार दिला. पीक शेतकऱ्याकडेच आहे.', 'किसान कंपनी ने मना किया। फसल किसान के पास ही है।'))],
  [/took back (?:listing|[\d.]+q)/, (t) => say(t, l3('The farmer took the crop back.', 'शेतकऱ्याने पीक परत घेतले.', 'किसान ने फसल वापस ले ली।'))],
  [/^(?:Storage|Transport) booking \S+ rejected\/cancelled/, (t) => say(t, l3('This booking will not happen. The crop is free again.', 'हे बुकिंग रद्द झाले. पीक पुन्हा मोकळे आहे.', 'यह बुकिंग नहीं होगी। फसल फिर से खाली है।'))],
  [/^Shared trip \S+ confirmed booking/, (t) => say(t, l3('The driver said yes.', 'चालकाने होकार दिला.', 'ड्राइवर ने हाँ कहा।'))],
  [
    /^Shared truck \S+ marked (.+)$/,
    (t, m) =>
      /transit/.test(m[1])
        ? say(t, l3('The truck is on the road.', 'ट्रक रस्त्यावर आहे.', 'ट्रक रास्ते में है।'))
        : say(t, l3('The truck reached.', 'ट्रक पोहोचला.', 'ट्रक पहुँच गया।')),
  ],
  [/^Farmer identity redacted/, (t) => say(t, l3('Crop added. The farmer keeps their name private.', 'पीक नोंदवले. शेतकऱ्याने नाव खासगी ठेवले आहे.', 'फसल जोड़ी गई। किसान ने अपना नाम निजी रखा है।'))],
  // Sample data only.
  [/^Demo seed active storage hold/, (t) => say(t, l3('The crop is kept in the cool room.', 'पीक थंड खोलीत ठेवले आहे.', 'फसल ठंडे कमरे में रखी है।'))],
  [/^Demo seed partial/, (t) => say(t, l3('A part of the crop reached the buyer.', 'पिकाचा एक भाग खरेदीदाराकडे पोहोचला.', 'फसल का एक हिस्सा खरीदार के पास पहुँचा।'))],
  [/^Demo seed pooled/, (t) => say(t, l3('A part of the crop went into a shared load.', 'पिकाचा एक भाग एकत्र मालात गेला.', 'फसल का एक हिस्सा साझा माल में गया।'))],
];

/** One line of a crop's history. A sentence we do not know is shown as it was written. */
export function historyLine(t: Words, details: string | null | undefined): string {
  const raw = String(details ?? '').trim();
  for (const [pattern, words] of RULES) {
    const m = raw.match(pattern);
    if (m) return words(t, m);
  }
  return friendlyMessage(raw);
}

/** Who wrote the line. */
export const ROLE_NAME: Record<string, L3> = {
  FARMER: l3('Farmer', 'शेतकरी', 'किसान'),
  AGGREGATOR: l3('Farmer company', 'शेतकरी कंपनी', 'किसान कंपनी'),
  BUYER: l3('Buyer', 'खरेदीदार', 'खरीदार'),
  STORAGE: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
  TRANSPORT: l3('Truck company', 'ट्रक कंपनी', 'ट्रक कंपनी'),
  TRANSPORTER: l3('Truck company', 'ट्रक कंपनी', 'ट्रक कंपनी'),
  OPERATOR: l3('ShelfZero team', 'ShelfZero टीम', 'ShelfZero टीम'),
  SYSTEM: l3('ShelfZero', 'ShelfZero', 'ShelfZero'),
  LEDGER: l3('ShelfZero', 'ShelfZero', 'ShelfZero'),
};

export const roleName = (t: Words, role: string | null | undefined): string => {
  const found = ROLE_NAME[String(role ?? '').toUpperCase()];
  return found ? t.w(found) : String(role ?? '');
};

/** What the record proves, and what it does not. */
export const RECORD_PROMISE = l3(
  'Once a line is written here, nobody can change it without us noticing. It cannot prove that the line was true when it was written. A quality check by a person does that.',
  'इथे एकदा लिहिलेली ओळ कोणी बदलली तर आम्हाला कळते. पण लिहिताना ती खरी होती का हे यावरून सिद्ध होत नाही. त्यासाठी माणसाने केलेली तपासणी पहा.',
  'यहाँ एक बार लिखी बात कोई बदले तो हमें पता चल जाता है। पर लिखते समय वह सच थी या नहीं, यह इससे साबित नहीं होता। उसके लिए इंसान की जाँच देखें।',
);

const MILESTONE: Record<string, L3> = {
  'Harvest registered': l3('Crop added', 'पीक नोंदवले', 'फसल जोड़ी'),
  'Collection requested / accepted': l3('Company said yes', 'कंपनीने होकार दिला', 'कंपनी ने हाँ कहा'),
  'Collected by aggregator': l3('Company picked it up', 'कंपनीने पीक नेले', 'कंपनी फसल ले गई'),
  'Storage booking confirmed': l3('Cool room booked', 'थंड खोली ठरली', 'ठंडा कमरा बुक हुआ'),
  'Received into storage': l3('In the cool room', 'थंड खोलीत ठेवले', 'ठंडे कमरे में रखा'),
  'Released from storage': l3('Out of the cool room', 'थंड खोलीतून काढले', 'ठंडे कमरे से निकाला'),
  'Transport assigned': l3('Truck arranged', 'ट्रक ठरला', 'ट्रक तय हुआ'),
  'Picked up / in transit': l3('On the road', 'वाटेत', 'रास्ते में'),
  'Delivered to buyer': l3('Reached the buyer', 'खरेदीदाराकडे पोहोचले', 'खरीदार के पास पहुँचा'),
  'Awaiting delivery confirmation': l3('Money comes after the buyer gets it', 'खरेदीदाराला मिळाल्यावर पैसे', 'खरीदार को मिलने पर पैसे'),
  'Settlement pending': l3('Money is being worked out', 'पैशांचा हिशोब सुरू आहे', 'पैसों का हिसाब हो रहा है'),
  'Advance / Partial paid': l3('Part of the money paid', 'काही पैसे मिळाले', 'कुछ पैसे मिले'),
  'Paid in full': l3('Paid in full', 'पूर्ण पैसे मिळाले', 'पूरे पैसे मिले'),
};

export const milestone = (t: Words, label: string): string => (MILESTONE[label] ? t.w(MILESTONE[label]) : label);
