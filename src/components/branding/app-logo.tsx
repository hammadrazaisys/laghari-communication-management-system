import React from 'react';
import { BusinessLogo, BusinessLogoProps } from './business-logo';

export interface AppLogoProps extends BusinessLogoProps {}

export const AppLogo: React.FC<AppLogoProps> = (props) => {
  return <BusinessLogo {...props} />;
};

