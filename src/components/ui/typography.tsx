import React from 'react';
import { cn } from '../../utils/cn';
import { TYPOGRAPHY } from '../../constants/theme';

export interface TypographyProps extends React.HTMLAttributes<HTMLElement> {
  variant?: keyof typeof TYPOGRAPHY;
  as?: React.ElementType;
}

export const Typography: React.FC<TypographyProps> = ({
  variant = 'body',
  as,
  className,
  children,
  ...props
}) => {
  const defaultTags: Record<keyof typeof TYPOGRAPHY, React.ElementType> = {
    display: 'h1',
    h1: 'h1',
    h2: 'h2',
    h3: 'h3',
    title: 'h4',
    body: 'p',
    bodyMedium: 'p',
    small: 'span',
    caption: 'span',
    numericKpi: 'span',
  };

  const Component = as || defaultTags[variant] || 'p';

  return (
    <Component className={cn(TYPOGRAPHY[variant], className)} {...props}>
      {children}
    </Component>
  );
};
