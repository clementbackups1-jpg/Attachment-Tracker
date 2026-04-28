import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { AuthProvider, useAuth, landingPathForRole } from "@/lib/auth-context";
import { ProtectedRoute } from "@/lib/protected-route";
import { Shell } from "@/components/layout/shell";

import Login from "@/pages/login";
import AdminDashboard from "@/pages/admin/dashboard";
import ChairmanDashboard from "@/pages/chairman/dashboard";
import AlampattiDashboard from "@/pages/alampatti/dashboard";
import TMillsDashboard from "@/pages/tmills/dashboard";
import UsersList from "@/pages/admin/users";
import VendorsList from "@/pages/admin/vendors";
import LogsList from "@/pages/admin/logs";
import StageMaster from "@/pages/admin/stage-master";
import NewBill from "@/pages/alampatti/new-bill";
import BillsList from "@/pages/bills/list";
import BillDetail from "@/pages/bills/detail";

function RoleHome() {
  const { role } = useAuth();
  if (!role) return <Redirect to="/login" />;
  return <Redirect to={landingPathForRole(role)} />;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      
      <Route path="/admin">
        <ProtectedRoute allow={["superadmin", "admin"]}>
          <Shell><AdminDashboard /></Shell>
        </ProtectedRoute>
      </Route>
      <Route path="/admin/users">
        <ProtectedRoute allow={["superadmin", "admin"]}><Shell><UsersList /></Shell></ProtectedRoute>
      </Route>
      <Route path="/admin/vendors">
        <ProtectedRoute allow={["superadmin", "admin"]}><Shell><VendorsList /></Shell></ProtectedRoute>
      </Route>
      <Route path="/admin/logs">
        <ProtectedRoute allow={["superadmin", "admin", "chairman"]}><Shell><LogsList /></Shell></ProtectedRoute>
      </Route>
      <Route path="/admin/stage-master">
        <ProtectedRoute allow={["superadmin", "admin"]}><Shell><StageMaster /></Shell></ProtectedRoute>
      </Route>

      <Route path="/alampatti">
        <ProtectedRoute allow={["alampatti"]}><Shell><AlampattiDashboard /></Shell></ProtectedRoute>
      </Route>
      <Route path="/alampatti/bills/new">
        <ProtectedRoute allow={["alampatti"]}><Shell><NewBill /></Shell></ProtectedRoute>
      </Route>

      <Route path="/tmills">
        <ProtectedRoute allow={["tmills"]}><Shell><TMillsDashboard /></Shell></ProtectedRoute>
      </Route>
      
      <Route path="/chairman">
        <ProtectedRoute allow={["chairman"]}>
          <Shell><ChairmanDashboard /></Shell>
        </ProtectedRoute>
      </Route>

      <Route path="/bills">
        <ProtectedRoute>
          <Shell><BillsList /></Shell>
        </ProtectedRoute>
      </Route>
      
      <Route path="/bills/:id">
        <ProtectedRoute>
          <Shell><BillDetail /></Shell>
        </ProtectedRoute>
      </Route>

      <Route path="/">
        <ProtectedRoute>
          <RoleHome />
        </ProtectedRoute>
      </Route>
      
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
        </AuthProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
