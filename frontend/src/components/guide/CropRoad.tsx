import React from 'react';
import type { ProductRole } from '../../types/shelfzero';
import { l3, useWords, type L3 } from '../../lib/words';
import { Icon, type IconName } from '../ui/Icon';

interface Stop {
  icon: IconName;
  name: L3;
  does: L3;
  role: ProductRole;
}

const STOPS: Stop[] = [
  { icon: 'sprout', name: l3('Farmer', 'शेतकरी', 'किसान'), does: l3('adds a crop', 'पीक जोडतो', 'फसल जोड़ता है'), role: 'farmer' },
  { icon: 'users', name: l3('Company', 'कंपनी', 'कंपनी'), does: l3('collects it', 'गोळा करते', 'इकट्ठा करती है'), role: 'aggregator' },
  { icon: 'warehouse', name: l3('Storage', 'गोदाम', 'गोदाम'), does: l3('keeps it fresh', 'ताजे ठेवते', 'ताज़ा रखता है'), role: 'storage' },
  { icon: 'truck', name: l3('Truck', 'ट्रक', 'ट्रक'), does: l3('carries it', 'घेऊन जातो', 'ले जाता है'), role: 'transport' },
  { icon: 'store', name: l3('Buyer', 'खरेदीदार', 'खरीदार'), does: l3('receives it', 'माल घेतो', 'माल लेता है'), role: 'buyer' },
  { icon: 'rupee', name: l3('Money', 'पैसे', 'पैसे'), does: l3('reaches the farmer', 'शेतकऱ्याला मिळतात', 'किसान को मिलते हैं'), role: 'farmer' },
];

/** The whole journey of a crop on one road, with this person's stop marked. */
export const CropRoad: React.FC<{ role: ProductRole }> = ({ role }) => {
  const { w } = useWords();
  return (
    <ol className="relative grid grid-cols-6">
      <span
        aria-hidden="true"
        className="absolute left-[8.333%] right-[8.333%] top-[22px] border-t-[3px] border-dashed border-sand sm:top-[29px]"
      />
      {STOPS.map((s) => {
        const you = s.role === role || role === 'operator';
        return (
          <li key={s.icon} className="relative flex flex-col items-center px-0.5 text-center">
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-full border-4 border-surface sm:h-[60px] sm:w-[60px] ${
                you ? 'bg-moss text-marigold' : 'bg-soil-tint text-ink-muted'
              }`}
            >
              <Icon name={s.icon} className="h-5 w-5 sm:h-7 sm:w-7" />
            </span>
            <span className={`mt-1 text-xs leading-tight sm:text-sm ${you ? 'font-extrabold text-moss-dark' : 'font-semibold text-ink'}`}>
              {w(s.name)}
            </span>
            <span className="hidden text-xs leading-tight text-ink-muted sm:block">{w(s.does)}</span>
            {you && role !== 'operator' && (
              <span className="mt-1 rounded-full bg-marigold px-2.5 text-xs font-bold text-on-marigold">{w(l3('You', 'तुम्ही', 'आप'))}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
};
