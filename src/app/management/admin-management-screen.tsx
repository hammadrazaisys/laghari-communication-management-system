import React from 'react';
import { UsersScreen } from './users-screen';

// Legacy entrypoint consolidated cleanly into Users & Access
export const AdminManagementScreen: React.FC = () => {
  return <UsersScreen />;
};
