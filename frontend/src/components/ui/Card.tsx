import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
}

export const Card: React.FC<CardProps> = ({
  padded = true,
  className = '',
  children,
  ...rest
}) => (
  <div
    className={`rounded-lg border border-line bg-surface ${padded ? 'p-5' : ''} ${className}`}
    {...rest}
  >
    {children}
  </div>
);
