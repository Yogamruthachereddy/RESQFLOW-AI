import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { OfflineProvider } from './context/OfflineContext';
import { WebSocketProvider } from './context/WebSocketContext';
import { AgentCollaborationPage } from './pages/AgentCollaborationPage';
import { AnalyticsImpactPage } from './pages/AnalyticsImpactPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { DisasterIntelligencePage } from './pages/DisasterIntelligencePage';
import { EmergencyRequestPage } from './pages/EmergencyRequestPage';
import { FleetDeliveryPage } from './pages/FleetDeliveryPage';
import { InventoryWarehousePage } from './pages/InventoryWarehousePage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OrganisationNetworkPage } from './pages/OrganisationNetworkPage';
import { ReliefTwinPage } from './pages/ReliefTwinPage';
import { RouteIntelligencePage } from './pages/RouteIntelligencePage';

export function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <OfflineProvider>
          <WebSocketProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/command" element={<CommandCenterPage />} />
                <Route path="/disasters" element={<DisasterIntelligencePage />} />
                <Route path="/requests" element={<EmergencyRequestPage />} />
                <Route path="/inventory" element={<InventoryWarehousePage />} />
                <Route path="/agents" element={<AgentCollaborationPage />} />
                <Route path="/fleet" element={<FleetDeliveryPage />} />
                <Route path="/routes" element={<RouteIntelligencePage />} />
                <Route path="/relieftwin" element={<ReliefTwinPage />} />
                <Route path="/analytics" element={<AnalyticsImpactPage />} />
                <Route path="/organisations" element={<OrganisationNetworkPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </WebSocketProvider>
        </OfflineProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
