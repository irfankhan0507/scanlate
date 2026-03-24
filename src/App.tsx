/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import ScannerPage from './pages/ScannerPage';
import DashboardPage from './pages/DashboardPage';
import StudentDetailsPage from './pages/StudentDetailsPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Navigate to="/scanner" replace />} />
          <Route path="scanner" element={<ScannerPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="analytics" element={<StudentDetailsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
