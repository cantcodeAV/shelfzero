import { l3, type L3 } from './words';

/** Market towns by id, in all three languages. */
const TOWN: Record<string, L3> = {
  'APMC-NSK': l3('Nashik', 'नाशिक', 'नासिक'),
  'APMC-LSG': l3('Lasalgaon', 'लासलगाव', 'लासलगाँव'),
  'APMC-PUNE': l3('Pune', 'पुणे', 'पुणे'),
  'APMC-MUM': l3('Mumbai (Vashi)', 'मुंबई (वाशी)', 'मुंबई (वाशी)'),
  'TOWN-PANVEL': l3('Panvel', 'पनवेल', 'पनवेल'),
  'TOWN-PIMPRI': l3('Pimpri', 'पिंपरी', 'पिंपरी'),
  'TOWN-MOSHI': l3('Moshi', 'मोशी', 'मोशी'),
  'TOWN-KHADKI': l3('Khadki', 'खडकी', 'खड़की'),
  'TOWN-CHAKAN': l3('Chakan', 'चाकण', 'चाकण'),
  'TOWN-SHRIRAMPUR': l3('Shrirampur', 'श्रीरामपूर', 'श्रीरामपुर'),
  'TOWN-RAHATA': l3('Rahata', 'राहाता', 'राहाता'),
  'TOWN-SANGAMNER': l3('Sangamner', 'संगमनेर', 'संगमनेर'),
  'TOWN-KALYAN': l3('Kalyan', 'कल्याण', 'कल्याण'),
  'TOWN-OTUR': l3('Otur', 'ओतूर', 'ओतूर'),
  'TOWN-NARAYANGAON': l3('Narayangaon', 'नारायणगाव', 'नारायणगाँव'),
  'TOWN-JUNNAR': l3('Junnar', 'जुन्नर', 'जुन्नर'),
  'TOWN-SHEVGAON': l3('Shevgaon', 'शेवगाव', 'शेवगाँव'),
  'TOWN-PARNER': l3('Parner', 'पारनेर', 'पारनेर'),
  'TOWN-VINCHUR': l3('Vinchur', 'विंचूर', 'विंचूर'),
  'TOWN-NIPHAD': l3('Niphad', 'निफाड', 'निफाड़'),
  'TOWN-KOPARGAON': l3('Kopargaon', 'कोपरगाव', 'कोपरगाँव'),
  'TOWN-SINNAR': l3('Sinnar', 'सिन्नर', 'सिन्नर'),
  'TOWN-PIMPALGAON': l3('Pimpalgaon Baswant', 'पिंपळगाव बसवंत', 'पिंपलगाँव बसवंत'),
};

/** The town's name in the chosen language, or the name we were given. */
export const placeName = (lang: keyof L3, id: string | null | undefined, name = ''): string => TOWN[id ?? '']?.[lang] ?? name;
