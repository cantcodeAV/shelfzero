/** Finds the page a person is asking for, from a few everyday words in three languages. */
const ROUTES: { to: string; words: RegExp }[] = [
  { to: '/rescue', words: /spoil|rotting|rotten|donat|food bank|सड|नास|खराब|वाचव|दान|अन्न ?बँक|बचा|फूड बैंक/i },
  { to: '/passport', words: /money|paid|payment|owed|पैस|पेमेंट|रक्कम|हिशोब|भुगतान|हिसाब/i },
  { to: '/dispatch', words: /truck|transport|vehicle|lorry|ट्रक|गाडी|गाड़ी|वाहतूक|टेम्पो|भाडे|भाड़ा/i },
  { to: '/storage', words: /cold|storage|godown|warehouse|गोदाम|शीतगृह|साठव|कोल्ड|स्टोर/i },
  { to: '/weather', words: /weather|rain|heat|हवामान|पाऊस|ऊन|मौसम|बारिश|गर्मी/i },
  { to: '/collectives', words: /group|neighbou?r|गट|समूह|शेजार|पड़ोस/i },
  { to: '/together', words: /together|एकत्र|मिलकर/i },
  { to: '/notifications', words: /message|complain|alert|संदेश|तक्रार|सूचना|शिकायत/i },
  { to: '/decisions', words: /price|rate|sell|buyer|market|mandi|भाव|दर|विक|बाजार|बाज़ार|मंडी|बेच|खरीद|खरेदी/i },
  { to: '/add', words: /harvest|picked|काढणी|काढल|तोडणी|कटाई|तोड़/i },
];

export function guessRoute(text: string): string | null {
  return ROUTES.find((r) => r.words.test(text))?.to ?? null;
}
