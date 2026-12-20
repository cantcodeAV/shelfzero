import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useSeen } from '../components/guide/PageGuide';
import { HOW_IT_WORKS } from '../components/help/howItWorks';
import type { IconName } from '../components/ui/Icon';
import { useShelfZeroState } from '../hooks';
import type { ProductRole } from '../types/shelfzero';
import { headline } from './cropWords';
import { cropsApi, useLive, type CropView } from './crops';
import { workProgress, type Progress } from './pathProgress';
import { l3, useWords, type L3, type Words } from './words';

/** One stop on the way from the farm to the money. The words are the same ones Help and the welcome use. */
export interface PathStop {
  icon: IconName;
  title: L3;
  text: L3;
  to: string;
  /** How many jobs wait at this stop. */
  waiting: number;
  state: 'done' | 'now' | 'next';
}

export interface Path {
  stops: PathStop[];
  /** The stop this person is at, counted from 1. One more than the last stop means finished. */
  at: number;
  /** What this path is about, such as "10 quintal tomato". */
  about?: string;
  now: { text: string; urgent?: boolean; go?: { label: string; to: string } };
}

const LINKS: Record<ProductRole, string[]> = {
  farmer: ['/add', '/decisions', '/dispatch', '/passport'],
  aggregator: ['/agg/listings', '/aggregator', '/aggregator'],
  buyer: ['/buyer', '/buyer', '/buyer'],
  storage: ['/store/details', '/store/bookings', '/store/bookings'],
  transport: ['/transport/trips', '/transport/bookings', '/transport/bookings'],
  operator: ['/command', '/rescue', '/analytics'],
};

/** Which of the four farmer stops a crop is at. 5 means it is finished. */
export function farmerStop(c: CropView): number {
  const part = c.parts.find((p) => p.part_id === c.headline.part_id);
  switch (c.headline.code) {
    case 'answer':
    case 'choose':
    case 'in_store':
    case 'store_ending':
      return 2;
    case 'book_store':
    case 'book_truck':
    case 'bring_to_store':
      return 3;
    case 'finished':
      return 5;
    case 'wait':
      if (part?.now === 'group_said_yes') return 2;
      return ['group_picked_up', 'store_said_yes', 'driver_said_yes', 'picked_up', 'truck_given'].includes(part?.now ?? '') ? 3 : 4;
    default:
      return 4;
  }
}

type Found = Pick<Path, 'at' | 'about' | 'now'> & { waiting: number[] };

function farmerPath(t: Words, crops: CropView[], lotId: string | null): Found {
  const { w } = t;
  // The crop on this screen, else the first one that needs the farmer, else one still on its way.
  const crop =
    crops.find((c) => c.lot_id === lotId) ??
    [...crops].filter((c) => c.headline.yours).sort((a, b) => a.hours_left - b.hours_left)[0] ??
    crops.find((c) => c.headline.code !== 'finished');
  if (!crop) {
    return {
      at: 1,
      waiting: [],
      now: {
        text: crops.length
          ? w(l3('All your crops are taken care of. Picked something new?', 'तुमच्या सर्व पिकांची सोय झाली. नवीन पीक काढले?', 'आपकी सभी फसलों का इंतज़ाम हो गया। नई फसल तोड़ी?'))
          : w(l3('Start here. Tell us the crop and the weight. It is free.', 'इथून सुरुवात करा. पीक आणि वजन सांगा. हे मोफत आहे.', 'यहाँ से शुरू करें। फसल और वज़न बताएँ। यह मुफ़्त है।')),
        go: { label: w(l3('Add harvest', 'पीक जोडा', 'फसल जोड़ें')), to: '/add' },
      },
    };
  }
  const say = headline(t, crop);
  return {
    at: farmerStop(crop),
    waiting: [],
    about: t.cropWeight(crop.crop, crop.headline.code === 'choose' ? crop.undecided_q : crop.qty_q),
    now: { text: say.text, urgent: say.urgent, go: say.go },
  };
}

function workPath(t: Words, p: Progress): Found {
  return {
    at: p.at,
    waiting: p.waiting,
    now: {
      text: t.w(p.text, p.n === undefined ? undefined : { n: t.num(p.n) }),
      urgent: p.urgent,
      go: { label: t.w(p.go.label), to: p.go.to },
    },
  };
}

interface PathState {
  path: Path | null;
  /** The farmer's crops as the server tracks them. Null until they are read, and for everyone else. */
  crops: CropView[] | null;
  /** True until the first answer arrives, so a page can keep room for the steps. */
  waiting: boolean;
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
}

const PathContext = createContext<PathState>({ path: null, crops: null, waiting: false, hidden: false, setHidden: () => undefined });

/** Reads the real progress once for the whole app, so every page shows the same step. */
export const PathProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { productRole, providerIds, authSession, activeFarmerId, lots } = useShelfZeroState();
  const t = useWords();
  const { pathname } = useLocation();
  const [query] = useSearchParams();
  const [hidden, setHidden] = useSeen(`path:${productRole}`);
  const org =
    (authSession?.role === productRole ? authSession?.org_id : undefined) ||
    (productRole === 'aggregator'
      ? providerIds.aggregatorId
      : productRole === 'storage'
        ? providerIds.hubId
        : productRole === 'transport'
          ? providerIds.transporterId
          : '');

  const load = useCallback(
    async (): Promise<{ role: ProductRole; crops?: CropView[]; work?: Progress }> =>
      productRole === 'farmer'
        ? { role: productRole, crops: await cropsApi.mine() }
        : { role: productRole, work: await workProgress(productRole, org) },
    // A new page, or a saved change, is when the step may have moved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [productRole, org, activeFarmerId, pathname, lots],
  );
  const { data, failed } = useLive(load);

  const lotId = query.get('lot') ?? pathname.match(/^\/(?:crop|passport|intelligence)\/([^/]+)/)?.[1] ?? null;
  const path = useMemo<Path | null>(() => {
    if (!data || data.role !== productRole) return null;
    const found = data.crops
      ? farmerPath(t, data.crops, lotId ? decodeURIComponent(lotId) : null)
      : data.work
        ? workPath(t, data.work)
        : null;
    if (!found) return null;
    return {
      at: found.at,
      about: found.about,
      now: found.now,
      stops: HOW_IT_WORKS[productRole].map((s, i) => ({
        icon: s.icon,
        title: s.title,
        text: s.text,
        to: LINKS[productRole][i],
        waiting: found.waiting[i] ?? 0,
        // One crop moves stop by stop. The others have many jobs at once, so no stop is ever "over" for them.
        state: i + 1 === found.at ? 'now' : productRole === 'farmer' && i + 1 < found.at ? 'done' : 'next',
      })),
    };
  }, [data, productRole, lotId, t]);

  const crops = data?.role === 'farmer' && productRole === 'farmer' ? data.crops ?? null : null;
  const waiting = !path && !failed;
  const value = useMemo(() => ({ path, crops, waiting, hidden, setHidden }), [path, crops, waiting, hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  return <PathContext.Provider value={value}>{children}</PathContext.Provider>;
};

export const usePath = () => useContext(PathContext);
