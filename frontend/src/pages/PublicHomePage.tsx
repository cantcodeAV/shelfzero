import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Icon, type IconName } from '../components/ui/Icon';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import { shelfZeroApi } from '../services/api';
import type { CropType, FarmerLanguage } from '../types/shelfzero';

interface CorridorRateRow {
  crop: CropType;
  market: string;
  district: string;
  modalInrQ: number;
  arrivalDate: string;
  isStale: boolean;
  freshnessStatus: string;
  provenance: string;
}

interface GeoInfraSummary {
  verified_maharashtra_apmcs: number;
  mofpi_mh_cold_chains: number;
  msamb_fpo_aggregators: number;
}

const PUB_COPY: Record<
  FarmerLanguage,
  {
    navOverview: string;
    navHow: string;
    navRoles: string;
    navRates: string;
    signIn: string;
    tryDemo: string;
    openWorkspace: string;
    eyebrow: string;
    heroLine1: string;
    heroLine2: string;
    heroSub: string;
    heroCtaPrimary: string;
    heroCtaSecondary: string;
    statApmcs: string;
    statCold: string;
    statRoles: string;
    statCrops: string;
    audienceFarmerTitle: string;
    audienceFarmerSub: string;
    audienceFarmerBullets: string[];
    audienceFarmerCta: string;
    audienceBuyerTitle: string;
    audienceBuyerSub: string;
    audienceBuyerBullets: string[];
    audienceBuyerCta: string;
    trust1: string;
    trust2: string;
    trust3: string;
    trust4: string;
    ratesTitle: string;
    ratesViewAll: string;
    produceTitle: string;
    produceCta: string;
    journeyTitle: string;
    journeySub: string;
    rolesTitle: string;
    rolesSub: string;
    capabilitiesTitle: string;
    capabilitiesSub: string;
    ctaFinalTitle: string;
    ctaFinalSub: string;
    qrVerifyBtn: string;
  }
> = {
  en: {
    navOverview: 'Overview',
    navHow: 'How It Works',
    navRoles: 'Six Roles',
    navRates: 'Market Rates',
    signIn: 'Sign In',
    tryDemo: 'Interactive Demo',
    openWorkspace: 'Open My Workspace',
    eyebrow: 'MAHARASHTRA POST-HARVEST INTELLIGENCE',
    heroLine1: 'Protect Every Harvest.',
    heroLine2: 'Profit at Every Mile.',
    heroSub:
      'One connected platform uniting biological spoilage intelligence, cooling hubs, pooled reefer transport, buyer matching, and tamper-evident crop records.',
    heroCtaPrimary: "I'm a Farmer — Protect & Sell",
    heroCtaSecondary: 'Explore 6 Roles & Demo',
    statApmcs: 'Maharashtra APMCs Indexed',
    statCold: 'Cooling Projects Tracked',
    statRoles: 'Connected Ecosystem Roles',
    statCrops: 'Tomato · Onion · Potato',
    audienceFarmerTitle: 'For Farmers & FPO Collectives',
    audienceFarmerSub:
      'Know when to sell vs store, book affordable cool rooms, join shared trucks, and receive transparent settlements.',
    audienceFarmerBullets: [
      'Real weather-adjusted shelf life checks before spoilage hits',
      'Compare mandi benchmarks vs direct FPO & buyer offers',
      'One-tap pooled transport & English, Marathi & Hindi voice support',
    ],
    audienceFarmerCta: 'Start as Farmer / FPO',
    audienceBuyerTitle: 'For Commercial Buyers & Storage Hubs',
    audienceBuyerSub:
      'Source graded horticultural consignments with verifiable quality logs, or turn unused cooling chambers into steady revenue.',
    audienceBuyerBullets: [
      'Direct contract procurement distinct from open APMC arrivals',
      'Chamber utilization gauges with crop-compatibility checks',
      'Digital Quality Passport tracing every stage from harvest',
    ],
    audienceBuyerCta: 'Procurement & Hubs',
    trust1: 'Weather-Adjusted Freshness',
    trust2: 'Zero Double-Allocation Ledger',
    trust3: 'Pooled Route Optimization',
    trust4: 'QR Custody Traceability',
    ratesTitle: "Today's Corridor Modal Rates",
    ratesViewAll: 'Compare in Seller Desk',
    produceTitle: 'Core Corridor Crops & Cooling Profiles',
    produceCta: 'Explore Crop Plan',
    journeyTitle: 'How ShelfZero Works — From Harvest to Final Settlement',
    journeySub:
      'Every step preserves produce freshness while keeping individual farmer crop identity and net payout calculations intact.',
    rolesTitle: 'Built for Every Role in the Agricultural Chain',
    rolesSub:
      'Six tailored workspaces connected by one authoritative inventory and reservation engine.',
    capabilitiesTitle: 'Post-Harvest Intelligence & Coordination Engines',
    capabilitiesSub:
      'Working Q10 biological modeling, CVRPTW route pooling, 4-tier surplus rescue, and verified digital records — designed clearly for real people.',
    ctaFinalTitle: 'Ready to experience the full post-harvest network?',
    ctaFinalSub:
      'Sign in with your account, test all 13 isolated multi-role demo accounts, or verify a live crop QR passport.',
    qrVerifyBtn: 'Verify Public QR Record',
  },
  mr: {
    navOverview: 'आढावा',
    navHow: 'कार्यपद्धती',
    navRoles: '६ भूमिका',
    navRates: 'बाजारभाव',
    signIn: 'लॉगिन करा',
    tryDemo: 'डेमो पहा',
    openWorkspace: 'माझ्या डॅशबोर्डवर जा',
    eyebrow: 'महाराष्ट्र काढणीपश्चात कृषी मंच',
    heroLine1: 'प्रत्येक पीक वाचवा.',
    heroLine2: 'जास्त नफा मिळवा.',
    heroSub:
      'पिकाचा ताजेपणा, जवळची थंड साठवणूक, सामायिक ट्रक, थेट खरेदीदार आणि पिकाची सुरक्षित नोंद एकाच सोप्या व्यासपीठावर.',
    heroCtaPrimary: 'शेतकरी म्हणून सुरू करा',
    heroCtaSecondary: 'सर्व ६ भूमिका आणि डेमो पहा',
    statApmcs: 'नोंदवलेल्या बाजार समित्या',
    statCold: 'शीतगृह प्रकल्प माहिती',
    statRoles: 'जोडलेल्या पुरवठा भूमिका',
    statCrops: 'टोमॅटो · कांदा · बटाटा',
    audienceFarmerTitle: 'शेतकरी आणि एफपीओ गटांसाठी',
    audienceFarmerSub:
      'माल आज विकावा की साठवावा हे ठरवा, स्वस्त शीतगृह बुक करा आणि एकत्रित वाहतुकीतून खर्च वाचवा.',
    audienceFarmerBullets: [
      'हवामानानुसार पिकाच्या ताजेपणाचा तात्काळ अंदाज',
      'थेट बाजार समिती व खरेदीदारांच्या दरांची स्वच्छ तुलना',
      'मराठी, हिंदी आणि इंग्रजी आवाज व सोपी मार्गदर्शक सुविधा',
    ],
    audienceFarmerCta: 'शेतकरी / गट प्रवेश',
    audienceBuyerTitle: 'खरेदीदार आणि शीतगृह चालकांसाठी',
    audienceBuyerSub:
      'तपासलेला आणि प्रतवारी केलेला शेतमाल थेट मिळवा किंवा आपल्या गोदामाची रिकामी जागा भरून उत्पन्न वाढवा.',
    audienceBuyerBullets: [
      'थेट मागणी नोंदवा आणि प्रतवारीनुसार खरेदी करार करा',
      'गोदामातील पिकांच्या सुरक्षिततेसाठी तापमान व जागा नियंत्रण',
      'प्रत्येक बॅचची QR पासपोर्ट तपासणी आणि हिशोब नोंद',
    ],
    audienceBuyerCta: 'खरेदी व गोदाम केंद्र',
    trust1: 'हवामान आधारित ताजेपणा',
    trust2: 'अचूक साठा व बुकिंग नोंद',
    trust3: 'सामायिक वाहतूक नियोजन',
    trust4: 'QR पीक प्रवास नोंद',
    ratesTitle: 'प्रमुख बाजारभाव आढावा',
    ratesViewAll: 'सर्व दर व खरेदीदार पहा',
    produceTitle: 'प्रमुख पिके व साठवणूक माहिती',
    produceCta: 'पर्याय पहा',
    journeyTitle: 'काढणीपासून पेमेंटपर्यंत ShelfZero कसे काम करते',
    journeySub:
      'शेतापासून बाजारापर्यंत प्रत्येक टप्प्यावर पिकाची सुरक्षितता आणि शेतकऱ्याचा नफा टिकवून ठेवला जातो.',
    rolesTitle: 'कृषी पुरवठा साखळीतील प्रत्येक घटकासाठी स्वतंत्र प्रणाली',
    rolesSub: 'सहा जोडलेले कार्यमंच आणि एकच अचूक हिशोब व्यवस्था.',
    capabilitiesTitle: 'प्रगत काढणीपश्चात सुविधा',
    capabilitiesSub: 'ताजेपणा अनुमान, मार्ग नियोजन, नुकसान बचाव आणि हवामान इशारे सोप्या भाषेत.',
    ctaFinalTitle: 'संपूर्ण कृषी नेटवर्कचा अनुभव घ्या',
    ctaFinalSub: 'तुमच्या खात्याने लॉगिन करा किंवा १३ डेमो खात्यांद्वारे सर्व ६ भूमिका तपासा.',
    qrVerifyBtn: 'QR नोंद तपासा',
  },
  hi: {
    navOverview: 'अवलोकन',
    navHow: 'कार्यप्रणाली',
    navRoles: '6 भूमिकाएं',
    navRates: 'मंडी भाव',
    signIn: 'साइन इन करें',
    tryDemo: 'इंटरैक्टिव डेमो',
    openWorkspace: 'मेरा कार्यक्षेत्र खोलें',
    eyebrow: 'महाराष्ट्र कटाई-पश्चात कृषि मंच',
    heroLine1: 'हर फसल सुरक्षित रखें.',
    heroLine2: 'हर मील पर लाभ कमाएं.',
    heroSub:
      'फसल की ताज़गी, नजदीकी कोल्ड स्टोरेज, साझा ट्रक, सीधे खरीदार और सत्यापित QR रिकॉर्ड एक सरल मंच पर।',
    heroCtaPrimary: 'किसान के रूप में शुरू करें',
    heroCtaSecondary: 'सभी 6 भूमिकाएं और डेमो देखें',
    statApmcs: 'मंडी डेटाबेस',
    statCold: 'कोल्ड चेन परियोजनाएं',
    statRoles: 'जुड़ी हुई भूमिकाएं',
    statCrops: 'टमाटर · प्याज़ · आलू',
    audienceFarmerTitle: 'किसानों और FPO समूहों के लिए',
    audienceFarmerSub:
      'तय करें कि आज बेचें या भंडारण करें, किफायती कूल रूम बुक करें और साझा ट्रक से खर्च बचाएं।',
    audienceFarmerBullets: [
      'मौसम के अनुसार फसल की ताज़गी और शेल्फ लाइफ की जांच',
      'मंडी भाव और सीधे खरीदार के प्रस्तावों की साफ तुलना',
      'हिंदी, मराठी और अंग्रेजी में आसान मार्गदर्शन व वॉइस सपोर्ट',
    ],
    audienceFarmerCta: 'किसान / FPO पोर्टल',
    audienceBuyerTitle: 'व्यापारिक खरीदारों और भंडारण केंद्रों के लिए',
    audienceBuyerSub:
      'ग्रेडेड और जांची गई फसल सीधे प्राप्त करें, या अपने कोल्ड स्टोरेज की खाली क्षमता का उपयोग बढ़ाएं।',
    audienceBuyerBullets: [
      'मंडी आवक से अलग सीधी खरीद मांग दर्ज करें',
      'चैंबर क्षमता, तापमान और फसल अनुकूलता ट्रैकिंग',
      'खेत से डिलीवरी तक QR गुणवत्ता पासपोर्ट',
    ],
    audienceBuyerCta: 'खरीद और स्टोरेज पोर्टल',
    trust1: 'मौसम-आधारित ताज़गी जांच',
    trust2: 'सटीक इन्वेंट्री और बुकिंग',
    trust3: 'साझा ट्रक रूट प्लानिंग',
    trust4: 'QR गुणवत्ता प्रमाणन',
    ratesTitle: 'प्रमुख मंडी मॉडल भाव',
    ratesViewAll: 'बिक्री डेस्क पर तुलना करें',
    produceTitle: 'प्रमुख फसलें और भंडारण प्रोफाइल',
    produceCta: 'विकल्प देखें',
    journeyTitle: 'कटाई से भुगतान तक ShelfZero कैसे काम करता है',
    journeySub:
      'हर चरण में फसल की गुणवत्ता और हर किसान की हिस्सेदारी सुरक्षित रहती है।',
    rolesTitle: 'कृषि आपूर्ति श्रृंखला की हर भूमिका के लिए विशेष पोर्टल',
    rolesSub: 'छह अलग कार्यक्षेत्र, एक साझा इन्वेंट्री और बुकिंग सिस्टम से जुड़े।',
    capabilitiesTitle: 'मुख्य कटाई-पश्चात क्षमताएं',
    capabilitiesSub: 'सरल और स्पष्ट रूप से प्रस्तुत की गई उन्नत कृषि तकनीक।',
    ctaFinalTitle: 'पूरा कृषि समन्वय नेटवर्क आज़माएं',
    ctaFinalSub: 'अपने खाते से साइन इन करें या 13 अलग डेमो खातों से सभी भूमिकाएं देखें।',
    qrVerifyBtn: 'QR रिकॉर्ड जांचें',
  },
};

const CROP_CARDS: {
  crop: CropType;
  img: string;
  name: Record<FarmerLanguage, string>;
  region: string;
  tip: Record<FarmerLanguage, string>;
  temp: string;
}[] = [
  {
    crop: 'tomato',
    img: '/images/tomato.jpg',
    name: { en: 'Tomatoes', mr: 'टोमॅटो', hi: 'टमाटर' },
    region: 'Nashik · Pimpalgaon Belt',
    tip: {
      en: 'Evaporative cooling (13–15°C) prevents chilling injury',
      mr: '१३–१५°C थंड साठवणूक सुरक्षित राहते',
      hi: '13–15°C ईवापोरेटिव कूलिंग चिलिंग से बचाती है',
    },
    temp: '13–15°C safe zone',
  },
  {
    crop: 'onion',
    img: '/images/onion.jpg',
    name: { en: 'Red Onions', mr: 'लाल कांदा', hi: 'लाल प्याज़' },
    region: 'Lasalgaon · Niphad',
    tip: {
      en: 'Dry ventilated curing slows sprouting & weight loss',
      mr: 'कोरडी हवाशीर साठवणूक वजन व दर्जा टिकवते',
      hi: 'सूखा हवादार भंडारण अंकुरण और नुकसान रोकता है',
    },
    temp: 'Low RH ventilated',
  },
  {
    crop: 'potato',
    img: '/images/potato.jpg',
    name: { en: 'Table Potatoes', mr: 'बटाटा', hi: 'आलू' },
    region: 'Pune · Khed Corridor',
    tip: {
      en: 'Cold vaults preserve starch quality across weeks',
      mr: 'शीतगृहात बटाटा दीर्घकाळ ताजा राहतो',
      hi: 'कोल्ड वॉल्ट में हफ्तों तक गुणवत्ता बनी रहती है',
    },
    temp: '4–10°C cold vault',
  },
];

const JOURNEY_STEPS = [
  { num: '01', title: 'Harvest Logged', desc: 'Voice, crop photo or guided tap records batch & grade' },
  { num: '02', title: 'FPO Collection', desc: 'Original farmer lot IDs stay intact when pooled' },
  { num: '03', title: 'Freshness Check', desc: 'Open-Meteo + crop biology estimates urgency' },
  { num: '04', title: 'Smart Storage', desc: 'Crop-safe cool chambers prevent chilling damage' },
  { num: '05', title: 'Market Matching', desc: 'Compares buyer contracts, mandis & cooling net return' },
  { num: '06', title: 'Pooled Transport', desc: 'Shares compatible reefer truck space along route' },
  { num: '07', title: 'QR & Settlement', desc: 'Buyer confirms weight & transparent net payout settles' },
];

const ROLE_SHOWCASE: {
  title: string;
  desc: string;
  icon: IconName;
  badge: string;
  dark?: boolean;
}[] = [
  {
    title: 'Farmer',
    desc: 'Visual crop freshness alerts, 4-step harvest logging, best price comparison, and one-tap storage/truck booking.',
    icon: 'sprout',
    badge: 'Mobile-First',
  },
  {
    title: 'FPO / Aggregator',
    desc: 'Review incoming farmer harvests, manage collected stock, bundle consignments, and disburse settlements.',
    icon: 'home',
    badge: 'Collection Hub',
  },
  {
    title: 'Commercial Buyer',
    desc: 'Browse graded pooled consignments, post procurement demands, confirm received weight, or flag disputes.',
    icon: 'store',
    badge: 'Direct Supply',
  },
  {
    title: 'Storage Owner',
    desc: 'Visualize occupied vs reserved chamber space, enforce crop-temperature compatibility, and approve bookings.',
    icon: 'warehouse',
    badge: 'Chamber Control',
  },
  {
    title: 'Transporter',
    desc: 'Publish shared reefer trips, fill remaining quintal space safely, and update transit deliveries.',
    icon: 'truck',
    badge: 'Pooled Fleet',
  },
  {
    title: 'Network Operator',
    desc: 'Dark obsidian control tower with corridor digital twin map, risk queues, incident triage, and audit trails.',
    icon: 'shield',
    badge: 'Dark Command',
    dark: true,
  },
];

const FLAGSHIP_ENGINES: { title: string; desc: string; icon: IconName }[] = [
  { title: 'Freshness Intelligence', desc: 'Weather-adjusted remaining freshness evaluation & spoilage risk triage.', icon: 'eye' },
  { title: 'Smart Storage Matching', desc: 'Separates ethylene/chilling-sensitive crops cleanly across rooms.', icon: 'warehouse' },
  { title: 'Market Matcher', desc: 'Ranks direct buyer demand vs wholesale mandi return net of freight & fees.', icon: 'chart' },
  { title: 'Collective Pooling', desc: 'Combines smallholder lots voluntarily while preserving per-farmer settlements.', icon: 'sprout' },
  { title: '4-Tier Surplus Rescue', desc: 'Redirects at-risk produce to buyers, processors, or food banks before waste.', icon: 'alert' },
  { title: 'QR Quality Passport', desc: 'Public privacy-consented verification page backed by chained event integrity.', icon: 'shield' },
  { title: 'What-If & Crisis Lab', desc: 'Sandbox simulator comparing compressor faults, rain delays & route detours.', icon: 'sliders' },
  { title: 'Corridor Digital Twin', desc: 'Geospatial map connecting batches, cooling hubs, mandis, buyers & active trips.', icon: 'globe' },
];

export const PublicHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { authSession, productRole, authConfig } = useShelfZeroContext();
  const { language, setLanguage } = useSiteLanguage();
  const t = PUB_COPY[language];

  const [rates, setRates] = useState<CorridorRateRow[]>([]);
  const [ratesLoaded, setRatesLoaded] = useState(false);
  const [ratesError, setRatesError] = useState(false);
  const [ratesStale, setRatesStale] = useState(false);
  const [latestArrivalDate, setLatestArrivalDate] = useState<string>('');
  const [provenanceNote, setProvenanceNote] = useState<string>('Snapshot check pending');
  const [geoCounts, setGeoCounts] = useState<GeoInfraSummary>({
    verified_maharashtra_apmcs: 82,
    mofpi_mh_cold_chains: 77,
    msamb_fpo_aggregators: 16,
  });

  useEffect(() => {
    let active = true;
    const crops: CropType[] = ['tomato', 'onion', 'potato'];

    Promise.allSettled([
      ...crops.map((c) => shelfZeroApi.getMandiIntelligence(c)),
      shelfZeroApi.getGeoInfrastructure(),
    ]).then((results) => {
      if (!active) return;
      const nextRates: CorridorRateRow[] = [];
      let anySuccess = false;
      let prov = '';

      crops.forEach((c, idx) => {
        const res = results[idx];
        if (res.status === 'fulfilled') {
          anySuccess = true;
          const payload = res.value as Record<string, unknown>;
          const list = Array.isArray(payload.corridor_markets)
            ? (payload.corridor_markets as Record<string, unknown>[])
            : Array.isArray(payload.market_comparisons)
              ? (payload.market_comparisons as Record<string, unknown>[])
              : [];
          const pInfo = (payload.provenance as Record<string, string> | undefined) ?? {};
          const fInfo = (payload.data_freshness as Record<string, unknown> | undefined) ?? {};
          if (!prov && pInfo.recent_market_spreads) {
            prov = pInfo.recent_market_spreads;
          }
          if (fInfo.is_stale === true) {
            setRatesStale(true);
          }
          if (typeof fInfo.latest_arrival_date === 'string' && fInfo.latest_arrival_date) {
            setLatestArrivalDate((prev) => (fInfo.latest_arrival_date as string) > prev ? (fInfo.latest_arrival_date as string) : prev);
          }
          const top = list[0];
          if (top) {
            nextRates.push({
              crop: c,
              market: String(top.market ?? 'Maharashtra APMC'),
              district: String(top.district ?? 'Maharashtra'),
              modalInrQ: Math.round(Number(top.modal_price_inr_q ?? 0)),
              arrivalDate: String(top.arrival_date ?? fInfo.latest_arrival_date ?? ''),
              isStale: Boolean(top.is_stale ?? fInfo.is_stale ?? false),
              freshnessStatus: String(top.freshness_status ?? fInfo.freshness_status ?? 'SNAPSHOT'),
              provenance: prov || 'Verified Market Record',
            });
          }
        }
      });

      const geoRes = results[3];
      if (geoRes.status === 'fulfilled') {
        const counts = (geoRes.value as { counts?: Partial<GeoInfraSummary> })?.counts;
        if (counts) {
          setGeoCounts({
            verified_maharashtra_apmcs: counts.verified_maharashtra_apmcs ?? 82,
            mofpi_mh_cold_chains: counts.mofpi_mh_cold_chains ?? 77,
            msamb_fpo_aggregators: counts.msamb_fpo_aggregators ?? 16,
          });
        }
      }

      setRates(nextRates);
      setRatesLoaded(true);
      setRatesError(!anySuccess);
      if (prov) setProvenanceNote(prov);
    });

    return () => {
      active = false;
    };
  }, []);

  const [activePreviewRole, setActivePreviewRole] = useState(0);
  const workspaceRoute = authSession ? getRoleHomeRoute(productRole) : '/login';

  return (
    <div data-no-translate="true" className="min-h-screen bg-[#F8F7F2] text-[#0F1B13] antialiased">
      {/* A. Sticky Clean Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E3E7DF] bg-[#F8F7F2]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
              <path d="M6 25C6 15.5 11.5 8 20 5C19 14.5 14 21.5 6 25Z" fill="#155734" />
              <path d="M14.5 10.5C21.5 13.5 25.5 20 26 27.5C19 24.5 14.5 18.5 14.5 10.5Z" fill="#D97706" />
            </svg>
            <span className="font-heading text-xl font-extrabold tracking-tight">
              <span className="text-[#155734]">Shelf</span>
              <span className="text-[#D97706]">Zero</span>
            </span>
          </Link>

          <nav aria-label="Public navigation" className="hidden items-center gap-6 whitespace-nowrap text-sm font-semibold text-[#4B5E50] lg:flex">
            <a href="#overview" className="transition-colors hover:text-[#155734]">{t.navOverview}</a>
            <a href="#rates" className="transition-colors hover:text-[#155734]">{t.navRates}</a>
            <a href="#how-it-works" className="transition-colors hover:text-[#155734]">{t.navHow}</a>
            <a href="#roles" className="transition-colors hover:text-[#155734]">{t.navRoles}</a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Compact EN / MR / HI Switcher (accessible on all viewports) */}
            <div className="inline-flex items-center rounded-[10px] border border-[#E5E9E2] bg-[#FAFAF7] p-0.5 text-[11px] font-semibold sm:text-xs">
              {(
                [
                  ['en', 'EN'],
                  ['mr', 'मराठी'],
                  ['hi', 'हिंदी'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={`whitespace-nowrap rounded-[8px] px-2 py-1 transition-colors sm:px-2.5 ${
                    language === code ? 'bg-[#155734] text-white' : 'text-[#4B5E50] hover:text-[#111C14]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authSession ? (
              <button
                type="button"
                onClick={() => navigate(workspaceRoute)}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#155734] px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#0F3F25] sm:px-4 sm:text-sm"
              >
                <span>{t.openWorkspace}</span>
                <span>→</span>
              </button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-[10px] border border-[#DCE2D7] bg-white px-3 text-xs font-semibold text-[#111C14] transition-colors hover:border-[#155734] hover:text-[#155734] sm:px-4 sm:text-sm"
                >
                  {t.signIn}
                </Link>
                {authConfig?.demo_mode_enabled !== false && (
                  <Link
                    to="/login"
                    className="hidden min-h-[40px] items-center whitespace-nowrap rounded-[10px] bg-[#155734] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0F3F25] sm:inline-flex"
                  >
                    {t.tryDemo}
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* B. Corridor Market Ticker Strip (Verified Backend Prices Only) */}
      <div className="overflow-hidden bg-[#155734] text-xs font-medium text-white">
        <div className="mx-auto flex h-9 max-w-[1280px] items-center gap-4 px-4 sm:px-6 lg:px-8">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] bg-white/15 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#A7F3D0]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            <span>CORRIDOR FEED</span>
          </span>

          {ratesError ? (
            <span className="truncate text-white/85">
              Market rate feed temporarily unavailable — view local corridor details inside Sign In.
            </span>
          ) : !ratesLoaded ? (
            <span className="text-white/80">Loading corridor modal quotes &amp; provenance...</span>
          ) : (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-4 overflow-hidden">
              <div className="flex items-center gap-5 overflow-x-auto whitespace-nowrap no-scrollbar">
                {rates.map((r) => (
                  <span key={r.crop} className="inline-flex items-center gap-1.5 tabular-nums">
                    <strong className="uppercase text-[#FDE68A]">{r.crop}</strong>
                    <span>{r.market}:</span>
                    <strong>₹{r.modalInrQ.toLocaleString('en-IN')}/q</strong>
                    <span className="text-white/75">(₹{(r.modalInrQ / 100).toFixed(1)}/kg)</span>
                  </span>
                ))}
              </div>
              <span className="hidden shrink-0 text-[11px] text-white/75 xl:inline">
                {ratesStale && latestArrivalDate
                  ? `Snapshot (${latestArrivalDate} · Not live today)`
                  : latestArrivalDate
                    ? `Observed ${latestArrivalDate} · APMC Registry`
                    : 'Snapshot · Verified APMC Registry'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* C. Full-Bleed Photographic Split Hero */}
      <section id="overview" className="relative overflow-hidden border-b border-[#E3E7DF] bg-[#F8F7F2]">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 items-center lg:grid-cols-12">
          {/* Left Editorial Typography */}
          <div className="relative z-10 px-4 py-12 sm:px-6 lg:col-span-6 lg:py-20 lg:pl-8 lg:pr-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#EEF3EE] px-3.5 py-1.5 font-mono text-[11px] font-bold tracking-[0.14em] text-[#134E2E]">
              <span className="h-2 w-2 rounded-full bg-[#134E2E]" />
              <span>{t.eyebrow}</span>
            </div>

            <h1 className="sz-editorial-title mt-5 text-4xl leading-[1.04] tracking-tight text-[#0F1B13] sm:text-5xl lg:text-[58px]">
              <span className="block">{t.heroLine1}</span>
              <span className="block text-[#134E2E]">{t.heroLine2}</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4B5E50] sm:text-lg">
              {t.heroSub}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => navigate(authSession ? '/farmer' : '/login')}
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[10px] bg-[#155734] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#0F3F25] sm:text-base"
              >
                <span>{t.heroCtaPrimary}</span>
                <span>→</span>
              </button>
              <Link
                to="/login"
                className="inline-flex min-h-[50px] items-center justify-center rounded-[10px] border border-[#CBD5CD] bg-white px-6 text-sm font-bold text-[#111C14] transition-colors hover:border-[#155734] hover:bg-[#F2F7F3] sm:text-base"
              >
                {t.heroCtaSecondary}
              </Link>
            </div>

            {/* Borderless Verified Infrastructure Proof Strip */}
            <div className="mt-10 grid grid-cols-2 gap-6 border-t border-[#E5E9E2]/80 pt-7 sm:grid-cols-4">
              <div>
                <div className="font-heading text-2xl font-extrabold text-[#155734] tabular-nums">
                  {geoCounts.verified_maharashtra_apmcs}
                </div>
                <div className="mt-0.5 text-xs font-medium text-[#4B5E50]">{t.statApmcs}</div>
              </div>
              <div>
                <div className="font-heading text-2xl font-extrabold text-[#111C14] tabular-nums">
                  {geoCounts.mofpi_mh_cold_chains}
                </div>
                <div className="mt-0.5 text-xs font-medium text-[#4B5E50]">{t.statCold}</div>
              </div>
              <div>
                <div className="font-heading text-2xl font-extrabold text-[#155734] tabular-nums">6</div>
                <div className="mt-0.5 text-xs font-medium text-[#4B5E50]">{t.statRoles}</div>
              </div>
              <div>
                <div className="font-heading text-2xl font-extrabold text-[#D97706] tabular-nums">3</div>
                <div className="mt-0.5 text-xs font-medium text-[#4B5E50]">{t.statCrops}</div>
              </div>
            </div>
          </div>

          {/* Right Editorial Harvest Portrait */}
          <div className="px-4 pb-8 sm:px-6 lg:col-span-6 lg:py-8 lg:pl-2 lg:pr-8">
            <div className="relative h-[320px] w-full overflow-hidden rounded-[22px] shadow-sm sm:h-[420px] lg:h-[500px]">
              <img
                src="/images/hero-farmer.jpg"
                alt="Maharashtra farmer holding a fresh basket of vine tomatoes, purple onions, and greens at morning harvest"
                className="h-full w-full object-cover object-center"
                loading="eager"
                decoding="async"
              />
            </div>
          </div>
        </div>
      </section>

      {/* D. Asymmetric Editorial Tonal Split — Zero Card Boxes */}
      <section className="border-b border-[#E3E7DF] bg-white">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 lg:grid-cols-2">
          {/* Left: Farmers & Collectives */}
          <div className="flex flex-col justify-between px-6 py-14 sm:px-10 lg:border-r lg:border-[#E3E7DF] lg:py-16">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#134E2E]">
                01 / Producers &amp; Collectives
              </span>
              <h2 className="sz-editorial-title mt-3 text-3xl text-[#0F1B13] sm:text-[34px]">
                {t.audienceFarmerTitle}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#425548] sm:text-base">
                {t.audienceFarmerSub}
              </p>
              <ul className="mt-6 space-y-3 border-t border-[#E3E7DF] pt-5 text-sm text-[#0F1B13]">
                {t.audienceFarmerBullets.map((b) => (
                  <li key={b} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EEF3EE] font-mono text-[11px] font-bold text-[#134E2E]">
                      ✓
                    </span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-8">
              <Link
                to="/login"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#134E2E] px-6 text-sm font-bold text-white transition-colors hover:bg-[#0B331D]"
              >
                <span>{t.audienceFarmerCta}</span>
                <span>→</span>
              </Link>
            </div>
          </div>

          {/* Right: Commercial Buyers & Cold Chains on Soft Canopy Wash */}
          <div className="flex flex-col justify-between bg-[#EEF3EE] px-6 py-14 sm:px-10 lg:py-16">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#B45309]">
                02 / Buyers &amp; Cold Infrastructure
              </span>
              <h2 className="sz-editorial-title mt-3 text-3xl text-[#0F1B13] sm:text-[34px]">
                {t.audienceBuyerTitle}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#425548] sm:text-base">
                {t.audienceBuyerSub}
              </p>
              <ul className="mt-6 space-y-3 border-t border-[#D7E2D8] pt-5 text-sm text-[#0F1B13]">
                {t.audienceBuyerBullets.map((b) => (
                  <li key={b} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] font-mono text-[11px] font-bold text-[#B45309]">
                      ✓
                    </span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-8">
              <Link
                to="/login"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#D97706] px-6 text-sm font-bold text-white transition-colors hover:bg-[#B45309]"
              >
                <span>{t.audienceBuyerCta}</span>
                <span>→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* E. Full-Bleed Dark Forest Trust Strip */}
      <section className="bg-[#0F2A1A] py-6 text-white">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 divide-y divide-white/10 px-4 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 sm:px-6 lg:px-8">
          {[
            ['globe', t.trust1],
            ['shield', t.trust2],
            ['truck', t.trust3],
            ['check-box', t.trust4],
          ].map(([ic, label]) => (
            <div key={label} className="flex items-center gap-3 px-4 py-2.5 lg:justify-center">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                <Icon name={ic as IconName} className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-emerald-50">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* F. Unified Corridor Market Ledger + Editorial Crop Showcase */}
      <section id="rates" className="border-b border-[#E3E7DF] bg-[#F8F7F2] py-16">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          {/* Left: Borderless Market Ledger */}
          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#134E2E]">
                  CORRIDOR BENCHMARKS
                </span>
                <Link
                  to={authSession ? '/decisions' : '/login'}
                  className="text-xs font-bold text-[#134E2E] hover:underline"
                >
                  {t.ratesViewAll} →
                </Link>
              </div>
              <h2 className="sz-editorial-title mt-2 text-2xl text-[#0F1B13] sm:text-3xl">{t.ratesTitle}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#425548]">
                Observed corridor APMC benchmarks (market supply reference, distinct from buyer contracts).
              </p>
              {ratesStale && latestArrivalDate && (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
                  <span>Stale Snapshot: Observed {latestArrivalDate} (not live today)</span>
                </div>
              )}

              {ratesError ? (
                <div className="mt-6 border-t border-[#E3E7DF] pt-5 text-sm text-[#425548]">
                  Mandi API benchmarks unavailable offline. Sign in to compute live estimates with local corridor packs.
                </div>
              ) : (
                <div className="mt-5 overflow-x-auto border-t border-[#0F1B13]/15">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E3E7DF] text-[11px] font-bold uppercase tracking-wider text-[#66786B]">
                        <th className="py-3">Produce</th>
                        <th className="py-3">Modal (₹/q)</th>
                        <th className="py-3 text-right">Per kg</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E7DF]">
                      {(ratesLoaded ? rates : []).map((r) => (
                        <tr key={r.crop} className="transition-colors hover:bg-white/60">
                          <td className="py-4">
                            <div className="font-bold capitalize text-[#0F1B13]">{r.crop}</div>
                            <div className="text-xs text-[#425548]">
                              {r.market}
                              {r.arrivalDate ? ` · ${r.arrivalDate}` : ''}
                            </div>
                          </td>
                          <td className="py-4 font-mono text-base font-bold text-[#134E2E] tabular-nums">
                            ₹{r.modalInrQ.toLocaleString('en-IN')}
                          </td>
                          <td className="py-4 text-right font-mono font-semibold text-[#0F1B13] tabular-nums">
                            ₹{(r.modalInrQ / 100).toFixed(1)}/kg
                          </td>
                        </tr>
                      ))}
                      {!ratesLoaded && (
                        <tr>
                          <td colSpan={3} className="py-6 text-center text-xs text-[#425548]">
                            Fetching verified market snapshot...
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-[#E3E7DF] pt-3 font-mono text-[11px] text-[#66786B]">
              Provenance: {provenanceNote.replace(/_/g, ' ')}
            </div>
          </div>

          {/* Right: Editorial Crop Photography Grid */}
          <div className="lg:col-span-7">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="sz-editorial-title text-2xl text-[#0F1B13] sm:text-3xl">{t.produceTitle}</h2>
              <Link to="/login" className="text-xs font-bold text-[#134E2E] hover:underline">
                View Demo Batches →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {CROP_CARDS.map((card) => {
                const quote = rates.find((r) => r.crop === card.crop);
                return (
                  <div
                    key={card.crop}
                    className="sz-spotlight-lift group flex flex-col justify-between overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5"
                  >
                    <div>
                      <div className="relative h-40 overflow-hidden bg-[#EEF3EE]">
                        <img
                          src={card.img}
                          alt={card.name.en}
                          className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                          loading="lazy"
                          decoding="async"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                        <span className="absolute bottom-2.5 left-3 rounded-full bg-white/95 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#134E2E]">
                          {card.temp}
                        </span>
                      </div>
                      <div className="px-4 pt-3.5">
                        <h3 className="font-heading text-base font-bold text-[#0F1B13]">
                          {card.name[language]}
                        </h3>
                        <div className="mt-0.5 text-xs text-[#425548]">{card.region}</div>
                        <p className="mt-2 text-xs leading-relaxed text-[#425548]">{card.tip[language]}</p>
                      </div>
                    </div>

                    <div className="p-4 pt-3">
                      {quote && (
                        <div className="mb-3 border-t border-[#E3E7DF] pt-2.5 font-mono text-sm font-bold text-[#D97706] tabular-nums">
                          ₹{quote.modalInrQ.toLocaleString('en-IN')}{' '}
                          <span className="font-sans text-xs font-medium text-[#66786B]">/ quintal</span>
                        </div>
                      )}
                      <Link
                        to="/login"
                        className="flex min-h-[38px] w-full items-center justify-center rounded-xl bg-[#134E2E] text-xs font-bold text-white transition-colors hover:bg-[#0B331D]"
                      >
                        {t.produceCta} →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* G. Connected Corridor Spine (7-Step Flow without square boxes) */}
      <section id="how-it-works" className="bg-white py-16">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#134E2E]">
              END-TO-END COORDINATION
            </span>
            <h2 className="sz-editorial-title mt-2 text-3xl text-[#0F1B13] sm:text-4xl">
              {t.journeyTitle}
            </h2>
            <p className="mt-2 text-sm text-[#425548] sm:text-base">{t.journeySub}</p>
          </div>

          <div className="relative mt-10">
            <div className="hidden lg:block lg:absolute lg:left-6 lg:right-6 lg:top-4 lg:h-px lg:bg-[#D5E2D6]" aria-hidden="true" />
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-7 lg:gap-4">
              {JOURNEY_STEPS.map((st) => (
                <div key={st.num} className="relative flex flex-col justify-between">
                  <div>
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#134E2E] font-mono text-xs font-bold text-white ring-4 ring-white">
                      {st.num}
                    </div>
                    <h3 className="mt-3 font-heading text-sm font-bold text-[#0F1B13]">{st.title}</h3>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#425548]">{st.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* H. Interactive Six-Role Live Workspace Switcher & Editorial Capabilities */}
      <section id="roles" className="border-t border-[#E3E7DF] bg-[#F8F7F2] py-16">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#134E2E]">
                ONE ECOSYSTEM · SIX PURPOSE-BUILT INTERFACES
              </span>
              <h2 className="sz-editorial-title mt-2 text-3xl text-[#0F1B13] sm:text-4xl">
                {t.rolesTitle}
              </h2>
              <p className="mt-2 text-sm text-[#425548] sm:text-base">{t.rolesSub}</p>
            </div>
            <Link
              to="/login"
              className="inline-flex min-h-[42px] items-center rounded-xl border border-[#134E2E]/30 bg-white px-4 text-sm font-bold text-[#134E2E] transition-colors hover:bg-[#134E2E] hover:text-white"
            >
              Switch Between 13 Demo Accounts →
            </Link>
          </div>

          {(() => {
            const activeRole = ROLE_SHOWCASE[activePreviewRole] ?? ROLE_SHOWCASE[0];
            return (
              <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left Role Selector Tabs */}
                <div className="flex flex-col gap-2 lg:col-span-5" role="tablist" aria-label="Platform roles">
                  {ROLE_SHOWCASE.map((r, idx) => {
                    const isSelected = idx === activePreviewRole;
                    return (
                      <button
                        key={r.title}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setActivePreviewRole(idx)}
                        className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-left transition-all ${
                          isSelected
                            ? r.dark
                              ? 'bg-[#070D0A] text-emerald-50 shadow-sm ring-1 ring-emerald-400/30'
                              : 'bg-[#134E2E] text-white shadow-sm'
                            : 'bg-white text-[#0F1B13] ring-1 ring-[#E3E7DF] hover:bg-[#EEF3EE]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              isSelected
                                ? 'bg-white/15 text-white'
                                : r.dark
                                  ? 'bg-[#0C1510] text-emerald-300'
                                  : 'bg-[#EEF3EE] text-[#134E2E]'
                            }`}
                          >
                            <Icon name={r.icon} className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="font-heading text-sm font-bold">{r.title}</div>
                            <div className={`text-[11px] ${isSelected ? 'text-white/75' : 'text-[#425548]'}`}>
                              {r.badge}
                            </div>
                          </div>
                        </div>
                        <span className={`font-mono text-xs font-bold ${isSelected ? 'text-amber-300' : 'text-[#66786B]'}`}>
                          0{idx + 1} →
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Right Live Role Stage */}
                <div
                  className={`flex flex-col justify-between rounded-2xl p-7 sm:p-9 lg:col-span-7 transition-colors ${
                    activeRole.dark
                      ? 'bg-[#070D0A] text-[#ECF3EE] ring-1 ring-emerald-400/25'
                      : 'bg-white text-[#0F1B13] shadow-sm ring-1 ring-black/5'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider ${
                          activeRole.dark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-[#EEF3EE] text-[#134E2E]'
                        }`}
                      >
                        <Icon name={activeRole.icon} className="h-3.5 w-3.5" />
                        <span>{activeRole.badge} Workspace</span>
                      </span>
                      <span className={`font-mono text-xs ${activeRole.dark ? 'text-emerald-200/70' : 'text-[#66786B]'}`}>
                        Role 0{activePreviewRole + 1} of 06
                      </span>
                    </div>

                    <h3 className={`sz-editorial-title mt-5 text-3xl sm:text-4xl ${activeRole.dark ? 'text-white' : 'text-[#0F1B13]'}`}>
                      {activeRole.title}
                    </h3>
                    <p className={`mt-3 text-base leading-relaxed ${activeRole.dark ? 'text-[#9CB5A4]' : 'text-[#425548]'}`}>
                      {activeRole.desc}
                    </p>

                    <div
                      className={`mt-6 grid grid-cols-1 gap-4 border-t pt-6 sm:grid-cols-2 ${
                        activeRole.dark ? 'border-emerald-900/60' : 'border-[#E3E7DF]'
                      }`}
                    >
                      <div>
                        <div className={`font-mono text-[10px] font-bold uppercase tracking-wider ${activeRole.dark ? 'text-emerald-300' : 'text-[#134E2E]'}`}>
                          Decision Model
                        </div>
                        <div className="mt-1 text-sm font-semibold">
                          AI Recommends · User Explicitly Confirms
                        </div>
                      </div>
                      <div>
                        <div className={`font-mono text-[10px] font-bold uppercase tracking-wider ${activeRole.dark ? 'text-amber-300' : 'text-[#B45309]'}`}>
                          Isolation &amp; Audit
                        </div>
                        <div className="mt-1 text-sm font-semibold">
                          Scoped Server RBAC + SHA-256 Chain
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      to="/login"
                      className={`inline-flex min-h-[46px] items-center gap-2 rounded-xl px-6 text-sm font-bold transition-colors ${
                        activeRole.dark
                          ? 'bg-emerald-400 text-[#070D0A] hover:bg-emerald-300'
                          : 'bg-[#134E2E] text-white hover:bg-[#0B331D]'
                      }`}
                    >
                      <span>Open {activeRole.title} Demo Workspace</span>
                      <span>→</span>
                    </Link>
                    <Link
                      to="/public/verify"
                      className={`text-xs font-bold underline ${activeRole.dark ? 'text-emerald-300' : 'text-[#425548]'}`}
                    >
                      Verify Public QR Passport
                    </Link>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 8 Flagship Capabilities — Clean Editorial Grid */}
          <div className="mt-16 border-t border-[#E3E7DF] pt-14">
            <div className="max-w-2xl">
              <h2 className="sz-editorial-title text-2xl text-[#0F1B13] sm:text-3xl">
                {t.capabilitiesTitle}
              </h2>
              <p className="mt-2 text-sm text-[#425548] sm:text-base">{t.capabilitiesSub}</p>
            </div>

            <div className="mt-8 grid grid-cols-1 divide-y divide-[#E3E7DF] border-y border-[#E3E7DF] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
              {FLAGSHIP_ENGINES.map((eng, idx) => (
                <div key={eng.title} className="p-5 sm:border-b sm:border-r sm:border-[#E3E7DF] lg:border-b-0">
                  <div className="flex items-center justify-between gap-2">
                    <Icon name={eng.icon} className="h-4 w-4 shrink-0 text-[#134E2E]" />
                    <span className="font-mono text-[10px] font-bold text-[#66786B]">0{idx + 1}</span>
                  </div>
                  <h3 className="mt-3 font-heading text-sm font-bold text-[#0F1B13]">{eng.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#425548]">{eng.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* I. Clean Final CTA + Honest Footer */}
      <section className="bg-[#134E2E] py-14 text-white">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8">
          <div className="max-w-2xl">
            <h2 className="sz-editorial-title text-2xl sm:text-3xl">{t.ctaFinalTitle}</h2>
            <p className="mt-2 text-sm text-white/85 sm:text-base">{t.ctaFinalSub}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/login"
              className="inline-flex min-h-[48px] items-center rounded-xl bg-white px-6 text-sm font-bold text-[#134E2E] shadow-sm transition-colors hover:bg-[#EEF3EE]"
            >
              {t.signIn} &amp; Demo Explorer →
            </Link>
            <Link
              to="/public/verify"
              className="inline-flex min-h-[48px] items-center rounded-xl border border-white/35 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              {t.qrVerifyBtn}
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E3E7DF] bg-[#F8F7F2] py-6 text-xs text-[#425548]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div>
            <strong>ShelfZero</strong> · Maharashtra Post-Harvest Intelligence &amp; Coordination Platform
          </div>
          <div>
            Data Transparency: Live corridor benchmarks, verified APMC registries &amp; labeled Q10/CQR modeled estimates.
          </div>
        </div>
      </footer>
    </div>
  );
};
