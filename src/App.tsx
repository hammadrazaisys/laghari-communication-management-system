/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AuthProvider } from './store/authContext';
import { BranchProvider } from './store/branchContext';
import { ToastProvider } from './components/ui/toast';
import { AppRouter } from './app/router';

export default function App() {
  return (
    <AuthProvider>
      <BranchProvider>
        <ToastProvider>
          <AppRouter />
        </ToastProvider>
      </BranchProvider>
    </AuthProvider>
  );
}
