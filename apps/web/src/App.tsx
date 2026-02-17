import { Navigate, RouterProvider, createBrowserRouter } from "react-router-dom";

import { AppShell } from "@/components/layout/app-shell";
import { ClusterBuilderPage } from "@/pages/cluster-builder-page";
import { ClusterDashboardPage } from "@/pages/cluster-dashboard-page";
import { ClustersPage } from "@/pages/clusters-page";
import { ProvisioningPage } from "@/pages/provisioning-page";

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      {
        index: true,
        element: <Navigate to="/clusters" replace />
      },
      {
        path: "clusters",
        element: <ClustersPage />
      },
      {
        path: "clusters/new",
        element: <ClusterBuilderPage />
      },
      {
        path: "clusters/:clusterId/provisioning",
        element: <ProvisioningPage />
      },
      {
        path: "clusters/:clusterId",
        element: <ClusterDashboardPage />
      }
    ]
  }
]);

export function App() {
  return <RouterProvider router={router} />;
}
