import React from 'react';
import { useLocation } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { useWords } from '../../lib/words';
import { PageGuide } from '../guide/PageGuide';
import { navItemFor } from '../layout/nav';

interface PageBannerProps {
  image: string;
  imageAlt: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}

/** Page title over a photo of the real place. Uses the menu name of the page, like PageHeader. */
export const PageBanner: React.FC<PageBannerProps> = ({ image, imageAlt, title, subtitle, action }) => {
  const { pathname } = useLocation();
  const { productRole } = useShelfZeroState();
  const { w } = useWords();
  const item = navItemFor(pathname, productRole);
  return (
    <header>
      <div className="relative flex min-h-[132px] flex-wrap items-center justify-between gap-4 overflow-hidden rounded-lg bg-moss-dark px-5 py-6 text-white shadow-sm sm:px-8">
        <img src={image} alt={imageAlt} className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover opacity-60 sm:w-3/5" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-moss-dark via-moss-dark/90 to-moss-dark/20" />
        <div className="relative z-10 max-w-xl">
          <h1 className="sz-display text-3xl sm:text-4xl">{item ? w(item.label) : title}</h1>
          <p className="mt-1.5 text-sm text-white/90 sm:text-base">{item ? w(item.about) : subtitle}</p>
        </div>
        {action && <div className="relative z-10">{action}</div>}
      </div>
      <PageGuide />
    </header>
  );
};
