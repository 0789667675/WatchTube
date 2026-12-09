'use client';
import type { ReactNode } from 'react';
import { StudioLayout } from '../../../web/src/pages/studio/StudioLayout';
import { RequireAuth } from '../../../web/src/auth/RequireAuth';
import { RouteChildren } from '../../lib/navigation';
export default function Layout({children}:{children:ReactNode}) { return <RequireAuth><RouteChildren value={children}><StudioLayout /></RouteChildren></RequireAuth>; }
