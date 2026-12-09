'use client';
import type { ReactNode } from 'react';
import { Layout } from '../../web/src/components/layout/Layout';
import { RouteChildren } from '../lib/navigation';
export function PublicLayout({children}:{children:ReactNode}) { return <RouteChildren value={children}><Layout /></RouteChildren>; }
