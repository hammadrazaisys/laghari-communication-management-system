import React from 'react';
import { ReportingCenterScreen } from './reporting-center-screen';

// Legacy duplicate screen consolidated into Reporting Center -> Branch Comparison
export const GlobalOverviewScreen: React.FC = () => {
  return <ReportingCenterScreen initialCategory="BRANCH_COMPARISON" />;
};
