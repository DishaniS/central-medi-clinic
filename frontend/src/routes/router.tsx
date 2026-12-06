import { NotFoundPage } from '../pages/NotFoundPage'
import { ArchivedItemsPage } from '../pages/ArchivedItemsPage'
import { ExpiryAlertsPage } from '../pages/ExpiryAlertsPage'
import { EditItemPage } from '../pages/EditItemPage'
import { AddItemPage } from '../pages/AddItemPage'
import { ItemsPage } from '../pages/ItemsPage'
import { createBrowserRouter } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import { AppLayout } from '../layouts/AppLayout'
import { HomePage } from '../pages/HomePage'
import { LoginPage } from '../pages/LoginPage'
import { ProtectedRoute } from './ProtectedRoute'

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/items', element: <ItemsPage /> },
          { path: '/items/new', element: <AddItemPage /> },
          { path: '/items/:id/edit', element: <EditItemPage /> },
          { path: '/expiry-alerts', element: <ExpiryAlertsPage /> },
          { path: '/items/archived', element: <ArchivedItemsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
